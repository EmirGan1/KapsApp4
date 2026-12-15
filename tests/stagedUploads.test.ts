import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import multer from "multer";
import { createHash } from "node:crypto";
import { mkdtemp, mkdir, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { registerStagedUploads } from "../src/server/stagedUploads";
import { UPLOAD_CHUNK_BYTES } from "../src/utils/uploadLimits";

test("a 1 MiB gateway still permits a 1.69 MB MP4 and a 46.65 MB course ZIP, preserving bytes and metadata", async () => {
  const temp = await mkdtemp(path.join(tmpdir(), "kaps-upload-test-"));
  const uploads = path.join(temp, "uploads");
  await mkdir(uploads);
  const app = express();
  app.use((req, res, next) => {
    if (Number(req.headers["content-length"]) > 1024 * 1024) res.sendStatus(413);
    else next();
  });
  app.use(express.json());
  const auth = (token: string | undefined) => token === "Bearer user" ? 1 : token === "Bearer other" ? 2 : null;
  const receive = registerStagedUploads(app, uploads, async req => {
    const id = auth(req.headers.authorization);
    return id ? { id } : null;
  });
  const legacy = multer({ dest: uploads }).single("file");
  app.post(["/api/upload", "/api/courses/Physics/files"], async (req, res) => {
    const owner = auth(req.headers.authorization);
    if (!owner) return void res.sendStatus(401);
    await receive(req, res, owner, legacy, async error => {
      assert.ifError(error);
      assert.ok(req.file);
      const bytes = await readFile(req.file.path);
      res.json({ size: req.file.size, name: req.file.originalname, mime: req.file.mimetype, fields: req.body,
        sha: createHash("sha256").update(bytes).digest("hex") });
    });
  });

  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise<void>((resolve, reject) => { server.once("listening", resolve); server.once("error", reject); });
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const base = `http://127.0.0.1:${address.port}`;
    const request = (url: string, method: string, body?: unknown, user = "user") => {
      const bytes = body instanceof Uint8Array;
      return fetch(base + url, { method, headers: { Authorization: `Bearer ${user}`,
        "Content-Type": bytes ? "application/octet-stream" : "application/json" },
        body: bytes ? body as Buffer<ArrayBuffer> : body === undefined ? undefined : JSON.stringify(body) });
    };
    const stage = "/api/upload/staged";
    for (const [name,mime,size,route] of [
      ["video.mp4", "video/mp4", 1_690_000, "/api/upload"],
      ["lecture.zip", "application/zip", 46_650_000, "/api/courses/Physics/files"],
    ] as const) {
      assert.equal((await request(route,"POST",Buffer.alloc(1_100_000))).status,413);
      const start = await request(stage,"POST",{ filename:name,mimetype:mime,size });
      assert.equal(start.status,201);
      const { id } = await start.json() as { id: string };
      const session = stage + "/" + id;
      const fields = { docType: "other", allTopics: "true", "topics[]": "ALL" };
      const final = { stagedUploadId:id,fields };
      assert.equal((await request(route,"POST",final)).status,409);
      assert.equal((await request(session+"?offset=0","PUT",Buffer.alloc(UPLOAD_CHUNK_BYTES),"other")).status,404);
      assert.equal((await request(session+"?offset=1","PUT",Buffer.alloc(UPLOAD_CHUNK_BYTES))).status,409);
      const hash = createHash("sha256");
      for(let offset=0;offset<size;offset+=UPLOAD_CHUNK_BYTES) {
        const chunk=Buffer.alloc(Math.min(UPLOAD_CHUNK_BYTES,size-offset),offset/UPLOAD_CHUNK_BYTES);
        hash.update(chunk);
        assert.equal((await request(session+"?offset="+offset,"PUT",chunk)).status,204);
      }
      assert.equal((await request(route,"POST",final,"other")).status,409);
      const finished = await request(route,"POST",final);
      assert.equal(finished.status,200);
      assert.deepEqual(await finished.json(),{ name,mime,size,fields,sha:hash.digest("hex") });
      assert.equal((await request(route,"POST",final)).status,409);
    }
    assert.deepEqual(await readdir(path.join(temp,".upload-staging")),[]);
  } finally {
    await new Promise<void>(resolve => server.close(() => resolve()));
    await rm(temp,{recursive:true,force:true});
  }
});

test('only authenticated Emirgan can reserve files up to 20 GiB, including arbitrary binary types', async () => {
  const temp = await mkdtemp(path.join(tmpdir(), 'kaps-large-upload-'));
  const app = express(); app.use(express.json());
  // Exercise the actual production identity adapter, not a hand-written test copy.
  // Omitting username here caused production to fall back to the 300 MB limit.
  const serverSource = await readFile(new URL('../server.ts', import.meta.url), 'utf8');
  const registration = serverSource.match(/const receiveSingleUpload = registerStagedUploads\(app, uploadsDir, (async req => \{[\s\S]*?\n  \})\);/);
  assert.ok(registration, 'production staged-upload registration must be present');
  const authenticate = async (req: express.Request) => {
    if (req.headers.authorization === 'Bearer emirgan') return { id: 1, username: 'Emirgan' };
    if (req.headers.authorization === 'Bearer user') return { id: 2, username: 'normal-user' };
    return null;
  };
  const productionAdapter = new Function('authenticateToken', `return (${registration[1]})`)(authenticate);
  registerStagedUploads(app, path.join(temp, 'uploads'), productionAdapter, undefined, { freeBytes: async () => 50 * 1024 ** 3 });
  const server = app.listen(0, '127.0.0.1');
  await new Promise<void>(resolve => server.once('listening', resolve));
  const base = `http://127.0.0.1:${(server.address() as any).port}/api/upload/staged`;
  const start = (token: string, size: number) => fetch(base, { method: 'POST', headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' }, body: JSON.stringify({ filename: 'backup.anything', mimetype: 'application/octet-stream', size, username: 'emirgan' }) });
  try {
    assert.equal((await start('user', 301 * 1024 * 1024)).status, 413, 'client-provided username cannot raise the quota');
    assert.equal((await start('missing', 20 * 1024 ** 3)).status, 401);
    assert.equal((await start('emirgan', 20 * 1024 ** 3 + 1)).status, 413);
    const accepted = await start('emirgan', 20 * 1024 ** 3);
    assert.equal(accepted.status, 201);
    const { id } = await accepted.json();
    assert.equal((await fetch(`${base}/${id}`, { method: 'DELETE', headers: { authorization: 'Bearer emirgan' } })).status, 204);
    const normal = await start('user', 300 * 1024 * 1024);
    assert.equal(normal.status, 201);
    const normalId = (await normal.json()).id;
    await fetch(`${base}/${normalId}`, { method: 'DELETE', headers: { authorization: 'Bearer user' } });
  } finally { await new Promise<void>(resolve => server.close(() => resolve())); await rm(temp, { recursive: true, force: true }); }
});
