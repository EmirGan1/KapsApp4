import path from 'node:path';
import { Worker } from 'node:worker_threads';
import { createRequire } from 'node:module';
import type { ResolvedDatabaseConfig } from './dbConfig';

// Payload encoding and SQLite I/O run outside the HTTP/socket event loop. Only
// paths/metadata cross the worker boundary, never a whole photo or video buffer.
const workerSource = String.raw`
const { parentPort, workerData } = require('node:worker_threads');
const { createClient } = require(workerData.clientModule);
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const source = createClient({url:workerData.sourceUrl,authToken:workerData.authToken});
const media = source;
let initialized;
const init = () => initialized ||= (async () => {
  if(workerData.local) {
    await media.execute('PRAGMA busy_timeout=5000');
    await media.execute('PRAGMA journal_mode=WAL');
    await media.execute('PRAGMA synchronous=NORMAL');
    await media.execute('PRAGMA cache_size=-4000');
  }
  await media.execute('CREATE TABLE IF NOT EXISTS media_backups(filename TEXT PRIMARY KEY,size INTEGER NOT NULL,complete INTEGER NOT NULL DEFAULT 0)');
  await media.execute('CREATE TABLE IF NOT EXISTS media_backup_chunks(filename TEXT NOT NULL,part INTEGER NOT NULL,data TEXT NOT NULL,PRIMARY KEY(filename,part))');
})();
const execute = (db,sql,args) => db.execute({sql,args});
async function run(job) {
  await init();
  const file = path.join(workerData.uploadsDir,job.filename);
  if(job.op==='backup') {
    const stat = await fsp.stat(file);
    if(stat.size>25*1024*1024) return {backedUp:false}; // existing backup eligibility; original file stays intact
    await execute(media,'INSERT OR REPLACE INTO media_backups(filename,size,complete) VALUES(?,?,0)',[job.filename,stat.size]);
    await execute(media,'DELETE FROM media_backup_chunks WHERE filename=?',[job.filename]);
    let part=0,total=0;
    for await (const chunk of fs.createReadStream(file,{highWaterMark:384*1024})) {
      await execute(media,'INSERT INTO media_backup_chunks(filename,part,data) VALUES(?,?,?)',[job.filename,part++,chunk.toString('base64')]);
      total+=chunk.length;
      // Leave a write window for messages and other short transactions.
      if(workerData.local) await new Promise(resolve=>setTimeout(resolve,10));
    }
    if(total!==stat.size) throw new Error('Media size changed during backup');
    await execute(media,'UPDATE media_backups SET complete=1 WHERE filename=?',[job.filename]);
    return {backedUp:true};
  }
  if(job.op==='delete') {
    await execute(media,'DELETE FROM media_backups WHERE filename=?',[job.filename]);
    await execute(media,'DELETE FROM media_backup_chunks WHERE filename=?',[job.filename]);
    await fsp.rm(file,{force:true});
    return {};
  }
  const backup = await execute(media,'SELECT size FROM media_backups WHERE filename=? AND complete=1',[job.filename]);
  const temp=path.join(workerData.uploadsDir,'.restore-'+randomUUID()+'.part');
  let handle,found=false,total=0;
  try {
    if(backup.rows.length) {
      found=true;handle=await fsp.open(temp,'wx',0o600);
      let part=0;
      while(true) {
        const rows=await execute(media,'SELECT data FROM media_backup_chunks WHERE filename=? AND part=?',[job.filename,part++]);
        if(!rows.rows.length) break;
        const chunk=Buffer.from(String(rows.rows[0].data),'base64');await handle.writeFile(chunk);total+=chunk.length;
      }
      if(total!==Number(backup.rows[0].size)) throw new Error('Incomplete media backup');
    } else {
      // Legacy base64 rows remain readable without bringing their large payload
      // into Node's HTTP process or loading the whole value in one query.
      const legacy=await execute(source,'SELECT length(data) AS n FROM uploaded_files WHERE filename=? AND data IS NOT NULL',[job.filename]);
      const length=Number(legacy.rows[0]?.n||0);
      if(length) {
        found=true;handle=await fsp.open(temp,'wx',0o600);
        const chars=512*1024; // divisible by 4; independent base64 slices decode exactly
        for(let offset=1;offset<=length;offset+=chars) {
          const result=await execute(source,'SELECT substr(data,?,?) AS part FROM uploaded_files WHERE filename=?',[offset,chars,job.filename]);
          const chunk=Buffer.from(String(result.rows[0].part),'base64');await handle.writeFile(chunk);
        }
      }
    }
    if(handle) {await handle.sync();await handle.close();handle=null;}
    if(found) await fsp.rename(temp,file);
    return {found};
  } finally {if(handle) await handle.close().catch(()=>{});await fsp.rm(temp,{force:true}).catch(()=>{});}
}
parentPort.on('message',async job=>{
  try {parentPort.postMessage({id:job.id,result:await run(job)});}
  catch(error) {parentPort.postMessage({id:job.id,error:String(error.message||error)});}
});
`;

type Job = { id: number; op: 'backup' | 'restore' | 'delete'; filename: string; resolve: (value: any) => void; reject: (error: Error) => void };
export class MediaStorage {
  private worker: Worker | null = null;
  private queue: Job[] = [];
  private active: Job | null = null;
  private nextId = 0;
  private restores = new Map<string, Promise<boolean>>();
  private closed = false;
  constructor(private config: ResolvedDatabaseConfig, private uploadsDir: string) {
    this.uploadsDir = path.resolve(uploadsDir);
  }
  private pump() {
    if (this.closed || this.active || !this.queue.length) return;
    if (!this.worker) {
      this.worker = new Worker(workerSource, { eval: true, resourceLimits: { maxOldGenerationSizeMb: 96 }, workerData: {
        clientModule: createRequire(typeof __filename === 'string' ? __filename : path.join(process.cwd(), 'package.json')).resolve('@libsql/client'),
        sourceUrl: this.config.url, authToken: this.config.authToken,
        local: this.config.kind !== 'remote', uploadsDir: this.uploadsDir,
      } });
      const worker = this.worker;
      worker.on('message', message => {
        const job = this.active;
        if (!job || message.id !== job.id) return;
        this.active = null;
        message.error ? job.reject(new Error(message.error)) : job.resolve(message.result);
        if (!this.queue.length) worker.unref();
        this.pump();
      });
      worker.on('error', error => this.fail(worker, error));
      worker.on('exit', code => { if (this.worker === worker) this.fail(worker, new Error(`Media worker exited (${code})`)); });
    }
    // Restores take priority over queued backups so a cold video need not wait for a gallery upload.
    const restore = this.queue.findIndex(job => job.op === 'restore');
    this.active = this.queue.splice(restore >= 0 ? restore : 0, 1)[0];
    this.worker.ref();
    this.worker.postMessage({ id: this.active.id, op: this.active.op, filename: this.active.filename });
  }
  private fail(worker: Worker, error: Error) {
    if (this.worker !== worker) return;
    this.worker = null;
    this.active?.reject(error); this.active = null;
    for (const job of this.queue.splice(0)) job.reject(error);
  }
  private submit(op: Job['op'], filename: string): Promise<any> {
    if (this.closed) return Promise.reject(new Error('Media storage is closed'));
    if (!filename || path.basename(filename) !== filename || filename.startsWith('.')) return Promise.reject(new Error('Invalid media filename'));
    return new Promise((resolve, reject) => { this.queue.push({ id: ++this.nextId, op, filename, resolve, reject }); this.pump(); });
  }
  // An in-memory database is connection-local. Its media belongs to the
  // ephemeral upload directory, not a second worker's unrelated RAM database.
  backup(filename: string) { return this.config.kind === 'memory' ? Promise.resolve({}) : this.submit('backup', filename); }
  delete(filename: string) { return this.config.kind === 'memory' ? Promise.resolve({}) : this.submit('delete', filename); }
  restore(filename: string): Promise<boolean> {
    if (this.config.kind === "memory") return Promise.resolve(false);
    const pending = this.restores.get(filename); if (pending) return pending;
    const result = this.submit('restore', filename).then(value => Boolean(value.found)).finally(() => this.restores.delete(filename));
    this.restores.set(filename, result); return result;
  }
  async close() {
    this.closed = true;
    const worker = this.worker;
    if (worker) { this.fail(worker, new Error('Media storage closed')); await worker.terminate(); }
  }
}

/** Keep application records small; bytes live on disk and in chunked backups, never one large application-row value. */
export async function persistUploadedFile(client: any, storage: MediaStorage, file: Pick<Express.Multer.File, 'filename' | 'originalname' | 'mimetype' | 'size'>, options: { backgroundBackup?: boolean } = {}) {
  await client.execute({ sql: `INSERT INTO uploaded_files (filename,original_name,mimetype,size,data,created_at) VALUES(?,?,?,?,NULL,?)
    ON CONFLICT(filename) DO UPDATE SET original_name=excluded.original_name,mimetype=excluded.mimetype,size=excluded.size`,
    args: [file.filename, file.originalname, file.mimetype, file.size, new Date().toISOString()] });
  if (file.size > 25 * 1024 * 1024) return;
  const backup = storage.backup(file.filename);
  if (options.backgroundBackup) {
    void backup.catch(error => console.error('Media backup failed:', file.filename, error));
    return;
  }
  await backup;
}
