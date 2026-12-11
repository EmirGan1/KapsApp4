import express from 'express';
import { createServer } from 'node:http';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { Server as SocketServer } from 'socket.io';
import { Chess } from 'chess.js';
import { BUILTIN_CURRICULUM } from '../german/curriculum';

export const DEMO_ORIGIN = 'https://demo.kapsapp.online';
const LIFETIME = 2 * 60 * 60 * 1000;
const MAX_USERS = 100;
const TOKEN = /^kapsdemo_[a-f0-9]{64}$/;
const hash = (value: string) => createHash('sha256').update(value).digest('hex');
const cards = BUILTIN_CURRICULUM.filter(c => ['A1', 'A2', 'B1'].includes(c.level))
  .filter((c, i, all) => all.findIndex(a => a.tr === c.tr) === i);
const deck = ['A1', 'A2', 'B1'].flatMap(level => cards.filter(c => c.level === level).slice(0, 30));
const samples = [
  { title: 'Doğrusal fonksiyonlar', subject: 'Matematik', content: 'y = mx + b. m doğrunun eğimi, b y eksenini kestiği noktadır. Örnek: y = 2x + 1. x = 3 için y = 7.' },
  { title: 'Basit sarkaç', subject: 'Fizik', content: 'Küçük salınımlarda T ≈ 2π√(L/g). Uzunluk arttıkça periyot artar. Ölçümde birkaç salınımın toplam süresini kullan.' },
  { title: 'Dijital toplum', subject: 'Digital Society', content: 'Bir öneri algoritmasının faydalarını, önyargı riskini ve kullanıcıların verileri üzerindeki kontrolünü tartışın.' },
];
type User = { id: string; name: string };
type State = { id: string; expiresAt: number; db: DatabaseSync };
type Game = { id: string; kind: string; p1: string; p2: string; turn: string; board: string; moves: string; status: string; winner: string | null };
class Rejection extends Error { constructor(public status: number, message: string) { super(message); } }
const reject = (status: number, message: string): never => { throw new Rejection(status, message); };
function boundedText(value: unknown, max: number, label: string) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) reject(400, label + ' geçersiz.');
  return (value as string).trim();
}
function parseId(value: unknown) {
  if (typeof value !== 'string' || !/^[a-f0-9-]{36}$/.test(value)) reject(400, 'Kimlik geçersiz.');
  return value as string;
}
function createState(): State {
  // No filename, database URL, shared client, production schema or filesystem access.
  const db = new DatabaseSync(':memory:');
  try {
    db.exec('PRAGMA foreign_keys=ON; PRAGMA temp_store=MEMORY; PRAGMA journal_mode=MEMORY; PRAGMA max_page_count=4096;');
    db.exec("CREATE TABLE accounts(id TEXT PRIMARY KEY, name TEXT NOT NULL UNIQUE COLLATE NOCASE, token_hash TEXT UNIQUE NOT NULL);" +
      "CREATE TABLE friends(sender TEXT REFERENCES accounts(id), receiver TEXT REFERENCES accounts(id), accepted INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(sender,receiver), CHECK(sender<>receiver));" +
      "CREATE TABLE messages(id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT REFERENCES accounts(id), recipient TEXT REFERENCES accounts(id), body TEXT NOT NULL, created INTEGER NOT NULL);" +
      "CREATE TABLE progress(user_id TEXT REFERENCES accounts(id), card TEXT, attempts INTEGER, correct INTEGER, PRIMARY KEY(user_id,card));" +
      "CREATE TABLE materials(id TEXT PRIMARY KEY, owner TEXT REFERENCES accounts(id), title TEXT, subject TEXT, content TEXT);" +
      "CREATE TABLE games(id TEXT PRIMARY KEY, kind TEXT, p1 TEXT REFERENCES accounts(id), p2 TEXT REFERENCES accounts(id), turn TEXT, board TEXT, moves TEXT, status TEXT, winner TEXT);");
    const add = db.prepare('INSERT INTO materials VALUES (?,NULL,?,?,?)');
    for (const sample of samples) add.run(randomUUID(), sample.title, sample.subject, sample.content);
    return { id: randomUUID(), expiresAt: Date.now() + LIFETIME, db };
  } catch (err) { db.close(); throw err; }
}
function cardOptions(card: typeof deck[number]) {
  const others = deck.filter(c => c.tr !== card.tr && c.level === card.level);
  const offset = parseInt(card.id.slice(0, 6), 16);
  const options = [card.tr, ...Array.from({length: Math.min(3, others.length)}, (_, i) => others[(offset+i)%others.length].tr)];
  const shift = offset % options.length;
  return [...options.slice(shift), ...options.slice(0, shift)];
}

export function createPresentationDemo(origin: string, assets: { html: string; js: string; css: string }) {
  const expectedHost = new URL(origin).host;
  let state: State | null = null;
  let windowStart = Date.now();
  const limits = new Map<string, number>();
  function allow(key: string, max: number) {
    const now = Date.now();
    if (now - windowStart >= 60_000) { windowStart = now; limits.clear(); }
    if (!limits.has(key) && limits.size >= 4096) return false;
    const count = (limits.get(key) ?? 0) + 1;
    limits.set(key, count);
    return count <= max;
  }
  function peer(req: { headers: any }) {
    // Dedicated Unix-socket proxy overwrites X-Real-IP. Never accept X-Forwarded-For.
    const value = req.headers['x-real-ip'];
    return typeof value === 'string' && /^[0-9a-fA-F:.]{1,64}$/.test(value) ? value : 'unknown';
  }
  function authenticate(s: State, token: unknown): User | null {
    if (typeof token !== 'string' || !TOKEN.test(token)) return null;
    return (s.db.prepare('SELECT id,name FROM accounts WHERE token_hash=?').get(hash(token)) as unknown as User | undefined) ?? null;
  }
  const status = () => {
    if (state && Date.now() >= state.expiresAt) stop();
    return { active: state !== null, expiresAt: state?.expiresAt ?? null };
  };
  function current() {
    if (!status().active || !state) reject(410, 'Deneme modu kapalı.');
    return state!;
  }
  function user(s: State, auth: unknown) {
    const token = typeof auth === 'string' && auth.startsWith('Bearer ') ? auth.slice(7) : null;
    const u = authenticate(s, token);
    if (!u) reject(401, 'Deneme oturumu geçersiz.');
    return u!;
  }
  function friend(s: State, a: string, b: string) {
    return !!s.db.prepare('SELECT 1 FROM friends WHERE accepted=1 AND ((sender=? AND receiver=?) OR (sender=? AND receiver=?))').get(a,b,b,a);
  }
  function getGame(s: State, id: string) {
    const g = s.db.prepare('SELECT * FROM games WHERE id=?').get(id) as unknown as Game | undefined;
    if (!g) reject(404,'Oyun bulunamadı.');
    return g!;
  }
  function gameFor(s: State, id: string, u: User) {
    const g = getGame(s,id);
    if (g.p1!==u.id && g.p2!==u.id) reject(403,'Bu oyuna erişimin yok.');
    return g;
  }
  const app = express();
  app.disable('x-powered-by');
  const publicServer = createServer(app);
  publicServer.requestTimeout=10_000;
  publicServer.headersTimeout=5_000;
  publicServer.keepAliveTimeout=3_000;
  publicServer.maxHeadersCount=40;
  publicServer.maxConnections=180;
  const io = new SocketServer(publicServer, {
    serveClient: false, transports: ['websocket'], maxHttpBufferSize: 4096,
    connectTimeout: 5000, pingInterval: 15000, pingTimeout: 10000,
    allowRequest: (req, cb) => cb(null, status().active && req.headers.host === expectedHost &&
      req.headers.origin === origin && allow('ws-all', 200) && allow('ws-ip:'+peer(req), 50)),
  });
  io.use((socket, next) => {
    if (!state || !status().active) return next(new Error('DEMO_CLOSED'));
    const u = authenticate(state, socket.handshake.auth?.token);
    if (!u) return next(new Error('DEMO_AUTH'));
    if (io.sockets.sockets.size >= MAX_USERS*2 ||
        [...io.sockets.sockets.values()].filter(s => s.data.userId === u.id).length >= 2) return next(new Error('DEMO_LIMIT'));
    socket.data.userId=u.id;
    socket.data.generation=state.id;
    next();
  });
  io.on('connection', socket => {
    // No production event handlers, client event API, rooms, or forwarded credentials.
    socket.onAny(() => socket.disconnect(true));
  });
  function changed() { io.emit('changed'); }
  function start() {
    if (!status().active) { state=createState(); limits.clear(); windowStart=Date.now(); }
    return status();
  }
  function stop() {
    const old = state;
    state=null; // Reject all new requests before invalidating sockets or releasing storage.
    io.disconnectSockets(true);
    limits.clear();
    if (old) old.db.close();
    return {active:false,expiresAt:null};
  }
  const expiry=setInterval(status,1000);
  expiry.unref();
  app.use((req,res,next) => {
    res.set({
      'Cache-Control':'no-store, max-age=0',
      'X-Content-Type-Options':'nosniff',
      'Referrer-Policy':'no-referrer',
      'X-Frame-Options':'DENY',
      'Cross-Origin-Resource-Policy':'same-origin',
      'Permissions-Policy':'camera=(), microphone=(), geolocation=(), payment=()',
      'Content-Security-Policy':"default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self' "+origin.replace(/^http/,'ws')+"; img-src 'self' data:; base-uri 'none'; form-action 'self'; frame-ancestors 'none'",
    });
    if (req.headers.host!==expectedHost) return res.status(421).json({error:'Wrong host'});
    if (req.method!=='GET' && req.method!=='HEAD' && req.headers.origin!==origin) return res.status(403).json({error:'Wrong origin'});
    if (!allow('http-all',3000) || !allow('http-ip:'+peer(req),600)) return res.status(429).json({error:'Çok fazla istek.'});
    next();
  });
  app.get('/', (_req,res) => res.set('Content-Type','text/html; charset=utf-8').send(assets.html));
  app.get('/demo.js', (_req,res) => res.set('Content-Type','application/javascript; charset=utf-8').send(assets.js));
  app.get('/demo.css', (_req,res) => res.set('Content-Type','text/css; charset=utf-8').send(assets.css));
  app.get('/api/status', (_req,res) => { const s=status(); res.json({...s,generation:state?.id??null}); });
  // Only the routes explicitly declared below exist in this separate process.
  app.use('/api', (req,res,next) => {
    if (!status().active) return res.status(410).json({error:'Deneme modu kapalı.'});
    next();
  });
  app.use(express.json({limit:'12kb', strict:true}));
  app.post('/api/register', (req,res) => {
    const s=current();
    if (!allow('register-all',40)||!allow('register-ip:'+peer(req),20)) reject(429,'Kayıt sınırına ulaşıldı.');
    const name=boundedText(req.body?.name,24,'Kullanıcı adı').normalize('NFKC');
    if (!/^[\p{L}\p{N}_-]{3,24}$/u.test(name) || /^(emirgan|admin|root|moderator|system|kapsapp)$/i.test(name)) reject(400,'Başka bir takma ad seç.');
    if (Number(s.db.prepare('SELECT COUNT(*) AS n FROM accounts').get()!.n)>=MAX_USERS) reject(429,'Deneme dolu.');
    if (s.db.prepare('SELECT 1 FROM accounts WHERE name=? COLLATE NOCASE').get(name)) reject(409,'Bu takma ad kullanımda.');
    const id=randomUUID(), token='kapsdemo_'+randomBytes(32).toString('hex');
    s.db.prepare('INSERT INTO accounts VALUES(?,?,?)').run(id,name,hash(token));
    changed(); res.status(201).json({id,name,token,expiresAt:s.expiresAt,generation:s.id});
  });
  app.post('/api/logout',(req,res)=>{
    const s=current(),u=user(s,req.headers.authorization);
    s.db.prepare('UPDATE accounts SET token_hash=? WHERE id=?').run(hash(randomBytes(32).toString('hex')),u.id);
    for(const socket of io.sockets.sockets.values())if(socket.data.userId===u.id)socket.disconnect(true);
    res.json({ok:true});
  });
  app.get('/api/workspace', (req,res) => {
    const s=current(), u=user(s,req.headers.authorization);
    const people=s.db.prepare('SELECT id,name FROM accounts WHERE id<>? ORDER BY name').all(u.id);
    const friends=s.db.prepare('SELECT sender,receiver,accepted FROM friends WHERE sender=? OR receiver=?').all(u.id,u.id);
    const messages=s.db.prepare('SELECT m.id,m.sender,m.recipient,m.body,m.created,a.name FROM messages m JOIN accounts a ON m.sender=a.id WHERE m.recipient IS NULL OR m.sender=? OR m.recipient=? ORDER BY m.id DESC LIMIT 150').all(u.id,u.id).reverse();
    const materials=s.db.prepare('SELECT id,owner,title,subject,content FROM materials ORDER BY rowid').all();
    const progress=s.db.prepare('SELECT card,attempts,correct FROM progress WHERE user_id=?').all(u.id);
    const games=s.db.prepare('SELECT id,kind,p1,p2,turn,board,status,winner FROM games WHERE p1=? OR p2=? ORDER BY rowid DESC LIMIT 30').all(u.id,u.id);
    res.json({user:u,people,friends,messages,materials,progress,games,expiresAt:s.expiresAt});
  });
  app.get('/api/german/cards', (req,res) => {
    const s=current(); user(s,req.headers.authorization);
    res.json(deck.map(c => ({id:c.id,de:c.de,level:c.level,options:cardOptions(c)})));
  });
  app.post('/api/german/answer', (req,res) => {
    const s=current(), u=user(s,req.headers.authorization);
    if (!allow('study:'+u.id,90)) reject(429,'Biraz sonra tekrar dene.');
    const card=deck.find(c=>c.id===req.body?.id);
    if (!card) reject(404,'Alıştırma bulunamadı.');
    const c=card!, answer=boundedText(req.body?.answer,200,'Yanıt');
    if (!cardOptions(c).includes(answer)) reject(400,'Geçersiz seçenek.');
    const correct=answer===c.tr;
    s.db.prepare('INSERT INTO progress VALUES(?,?,1,?) ON CONFLICT(user_id,card) DO UPDATE SET attempts=MIN(1000,attempts+1),correct=MIN(1000,correct+excluded.correct)').run(u.id,c.id,Number(correct));
    res.json({correct,answer:c.tr,example:c.exampleDe,translation:c.exampleTr}); 
  });
  app.post('/api/friends', (req,res) => {
    const s=current(), u=user(s,req.headers.authorization), target=parseId(req.body?.target);
    if (!allow('friend:'+u.id,20)) reject(429,'İstek sınırı.');
    if (target===u.id || !s.db.prepare('SELECT 1 FROM accounts WHERE id=?').get(target)) reject(404,'Kullanıcı bulunamadı.');
    if (req.body?.action==='request') {
      if (!s.db.prepare('SELECT 1 FROM friends WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)').get(u.id,target,target,u.id))
        s.db.prepare('INSERT INTO friends VALUES(?,?,0)').run(u.id,target);
    } else if (req.body?.action==='accept') {
      s.db.prepare('UPDATE friends SET accepted=1 WHERE sender=? AND receiver=?').run(target,u.id);
    } else if (req.body?.action==='remove') {
      s.db.prepare('DELETE FROM friends WHERE (sender=? AND receiver=?) OR (sender=? AND receiver=?)').run(u.id,target,target,u.id);
    } else reject(400,'Geçersiz işlem.');
    changed(); res.json({ok:true});
  });
  app.post('/api/chat', (req,res) => {
    const s=current(), u=user(s,req.headers.authorization);
    if (!allow('chat:'+u.id,15)) reject(429,'Mesaj sınırına ulaşıldı.');
    const body=boundedText(req.body?.body,300,'Mesaj');
    const target=req.body?.recipient == null ? null : parseId(req.body.recipient);
    if (target && !friend(s,u.id,target)) reject(403,'Yalnızca arkadaşlarına özel mesaj gönderebilirsin.');
    s.db.prepare('INSERT INTO messages(sender,recipient,body,created) VALUES(?,?,?,?)').run(u.id,target,body,Date.now());
    s.db.exec('DELETE FROM messages WHERE id NOT IN (SELECT id FROM messages ORDER BY id DESC LIMIT 500)');
    changed(); res.json({ok:true});
  });
  app.post('/api/materials', (req,res) => {
    const s=current(), u=user(s,req.headers.authorization);
    if (!allow('material:'+u.id,5)) reject(429,'Paylaşım sınırı.');
    if (Number(s.db.prepare('SELECT COUNT(*) n FROM materials').get()!.n)>=100) reject(429,'Materyal sınırı.');
    const title=boundedText(req.body?.title,80,'Başlık'), subject=boundedText(req.body?.subject,40,'Ders'), content=boundedText(req.body?.content,4000,'İçerik');
    s.db.prepare('INSERT INTO materials VALUES(?,?,?,?,?)').run(randomUUID(),u.id,title,subject,content);
    changed(); res.status(201).json({ok:true});
  });
  app.post('/api/games', (req,res) => {
    const s=current(),u=user(s,req.headers.authorization), target=parseId(req.body?.target);
    if (!allow('game:'+u.id,10)) reject(429,'Oyun sınırı.');
    const kind=req.body?.kind;
    if (kind!=='chess'&&kind!=='ttt') reject(400,'Bilinmeyen oyun.');
    if (!friend(s,u.id,target)) reject(403,'Önce arkadaş olmalısınız.');
    if (Number(s.db.prepare('SELECT COUNT(*) n FROM games').get()!.n)>=150 ||
        Number(s.db.prepare("SELECT COUNT(*) n FROM games WHERE status IN ('pending','active') AND (p1=? OR p2=? OR p1=? OR p2=?)").get(u.id,u.id,target,target)!.n)>=4) reject(429,'Oyun kapasitesi dolu.');
    const id=randomUUID();
    s.db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,NULL)').run(id,kind,u.id,target,u.id,kind==='chess'?new Chess().fen():'.........','[]','pending');
    changed(); res.status(201).json({id});
  });
  app.post('/api/games/:id/accept', (req,res) => {
    const s=current(),u=user(s,req.headers.authorization),g=gameFor(s,parseId(req.params.id),u);
    if (g.p2!==u.id || g.status!=='pending') reject(403,'Davet geçersiz.');
    s.db.prepare("UPDATE games SET status='active' WHERE id=?").run(g.id);
    changed(); res.json({ok:true});
  });
  app.post('/api/games/:id/move', (req,res) => {
    const s=current(),u=user(s,req.headers.authorization),g=gameFor(s,parseId(req.params.id),u);
    if (!allow('move:'+u.id,90)) reject(429,'Hamle sınırı.');
    if (g.status!=='active' || g.turn!==u.id) reject(409,'Sıra sende değil.');
    let board=g.board, winner:string|null=null, finished=false, moves=g.moves;
    if (g.kind==='ttt') {
      const i=req.body?.index;
      if (!Number.isInteger(i)||i<0||i>8||board[i]!=='.') reject(400,'Geçersiz hamle.');
      const mark=u.id===g.p1?'X':'O';
      board=board.slice(0,i)+mark+board.slice(i+1);
      if ([[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]].some(a=>a.every(j=>board[j]===mark))) { finished=true; winner=u.id; }
      else finished=!board.includes('.');
    } else {
      const c=new Chess();
      const history=JSON.parse(g.moves) as Array<{from:string,to:string,promotion?:string}>;
      for (const move of history) c.move(move);
      const {from,to,promotion='q'}=req.body??{};
      if (typeof from!=='string'||typeof to!=='string'||!/^[a-h][1-8]$/.test(from)||!/^[a-h][1-8]$/.test(to)||!['q','r','b','n'].includes(promotion)) reject(400,'Geçersiz hamle.');
      try { c.move({from,to,promotion}); } catch { reject(400,'Yasal olmayan hamle.'); }
      history.push({from,to,promotion}); moves=JSON.stringify(history); board=c.fen();
      finished=c.isGameOver()||history.length>=200;
      if (c.isCheckmate()) winner=u.id;
    }
    s.db.prepare('UPDATE games SET board=?,moves=?,turn=?,status=?,winner=? WHERE id=?').run(board,moves,u.id===g.p1?g.p2:g.p1,finished?'finished':'active',winner,g.id);
    changed(); res.json({ok:true});
  });
  app.use((_req,res) => res.status(404).json({error:'Bu özellik deneme ortamında yok.'}));
  app.use((err:any,_req:express.Request,res:express.Response,_next:express.NextFunction) => {
    if (err instanceof Rejection) return res.status(err.status).json({error:err.message});
    if (err?.type==='entity.too.large') return res.status(413).json({error:'İstek çok büyük.'});
    if (err?.type==='entity.parse.failed') return res.status(400).json({error:'Geçersiz JSON.'});
    // Never serialize exception details, SQL, files, credentials, or user content.
    console.error('[presentation-demo] request failed',err?.code??'internal');
    res.status(500).json({error:'Deneme işlemi başarısız.'});
  });
  // Control listener never shares the public HTTP or WebSocket listener.
  const controlServer=createServer((req,res) => {
    res.setHeader('Content-Type','application/json'); res.setHeader('Cache-Control','no-store');
    try {
      if (req.method==='GET' && req.url==='/status') return res.end(JSON.stringify(status()));
      if (req.method==='POST' && req.url==='/start') return res.end(JSON.stringify(start()));
      if (req.method==='POST' && req.url==='/stop') return res.end(JSON.stringify(stop()));
      res.statusCode=404; res.end('{}');
    } catch { res.statusCode=500; res.end('{"error":"demo control failed"}'); }
  });
  controlServer.requestTimeout=5000;
  controlServer.headersTimeout=3000;
  return { publicServer, controlServer, status, start, stop, io, close:async()=>{
    clearInterval(expiry); stop();
    await new Promise<void>(resolve=>io.close(()=>resolve()));
    await new Promise<void>(resolve=>controlServer.close(()=>resolve()));
  }};
}
