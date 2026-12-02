import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import http from "node:http";
import express from "express";
import { Server as SocketIOServer } from "socket.io";
import { io as createSocketClient, Socket as ClientSocket } from "socket.io-client";
import { createClient, Client } from "@libsql/client";
import { getAuthHeaders } from "../src/utils/api";
import {
  computeBoxSealTimesMs,
  DRAW_SCHEDULED_TARGET_ISO,
  FILM_MASTER_CUE_SHEET,
  FILM_SCENES,
  FILM_SUBTITLE_CUES,
  FILM_TITLE_TR,
  FILM_TOTAL_DURATION_MS,
  generateNewYearDrawShowPlan,
  getActiveSubtitleAt,
  getDrawCountdownParts,
  getFilmSceneAt,
  MAX_OFFICIAL_DRAW_DURATION_MS,
  NEW_YEAR_DRAW_KEY,
  NEW_YEAR_DRAW_PARTICIPANTS,
  NewYearDrawPublicState,
  NewYearDrawRevealResult,
} from "../src/shared/newYearDraw";
import {
  generateCryptographicAssignments,
  initNewYearDrawTables,
  registerNewYearDrawRoutes,
} from "../src/server/newYearDraw";

interface TestUser {
  id: number;
  username: string;
  token: string;
}

interface TestHarness {
  tempDir: string;
  dbPath: string;
  client: Client;
  server: http.Server;
  io: SocketIOServer;
  baseUrl: string;
  users: TestUser[];
  emirgan: TestUser;
  ugur: TestUser;
  regularUsers: TestUser[];
  close: () => Promise<void>;
}

async function seedUsersTable(client: Client): Promise<TestUser[]> {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password TEXT NOT NULL DEFAULT 'test',
      token TEXT,
      avatar TEXT,
      color TEXT DEFAULT '#3b82f6',
      roles TEXT DEFAULT '[]',
      is_admin INTEGER DEFAULT 0,
      status TEXT DEFAULT 'approved',
      is_approved INTEGER DEFAULT 1,
      is_banned INTEGER DEFAULT 0,
      isBanned INTEGER DEFAULT 0
    );
  `);
  await client.execute(`
    CREATE TABLE IF NOT EXISTS user_sessions (
      token TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      expires_at TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const usernames = [
    "emirgan",
    "ugur",
    ...Array.from({ length: 24 }, (_, i) => `ogrenci_${String(i + 1).padStart(2, "0")}`),
  ];

  const users: TestUser[] = [];
  for (let i = 0; i < usernames.length; i++) {
    const username = usernames[i];
    const token = `tok_${username}_${i + 1}`;
    const res = await client.execute({
      sql: `INSERT INTO users (username, password, token, is_approved, is_banned) VALUES (?, 'pw', ?, 1, 0)`,
      args: [username, token],
    });
    const id = Number(res.lastInsertRowid);
    await client.execute({
      sql: `INSERT INTO user_sessions (token, user_id) VALUES (?, ?)`,
      args: [token, id],
    });
    users.push({ id, username, token });
  }
  return users;
}

async function createTestHarness(existingDbPath?: string): Promise<TestHarness> {
  const tempDir = existingDbPath
    ? path.dirname(existingDbPath)
    : fs.mkdtempSync(path.join(os.tmpdir(), "kapsapp-nyd-test-"));
  const dbPath = existingDbPath ?? path.join(tempDir, "test-draw.db");

  const client = createClient({ url: `file:${dbPath}` });
  let users: TestUser[];
  if (!existingDbPath) {
    users = await seedUsersTable(client);
  } else {
    const rows = await client.execute(`SELECT id, username, token FROM users ORDER BY id ASC`);
    users = rows.rows.map((r) => ({
      id: Number(r.id),
      username: String(r.username),
      token: String(r.token),
    }));
  }

  await client.execute(`CREATE TABLE IF NOT EXISTS notifications(id INTEGER PRIMARY KEY AUTOINCREMENT,user_id INTEGER,type TEXT,content TEXT,read INTEGER DEFAULT 0,created_at TEXT)`);
  await initNewYearDrawTables(client);

  const app = express();
  app.use(express.json());
  const server = http.createServer(app);
  const io = new SocketIOServer(server, { cors: { origin: "*" } });

  io.on("connection", socket => {
    const user = users.find(u => u.token === socket.handshake.auth.token);
    if (user) socket.join(`dm-user:${user.id}`);
  });
  registerNewYearDrawRoutes(app, client, io);

  await new Promise<void>((resolve) => {
    server.listen(0, "127.0.0.1", () => resolve());
  });
  const addr = server.address();
  assert.ok(addr && typeof addr !== "string");
  const baseUrl = `http://127.0.0.1:${addr.port}`;

  const emirgan = users.find((u) => u.username === "emirgan")!;
  const ugur = users.find((u) => u.username === "ugur")!;
  const regularUsers = users.filter((u) => u.username !== "emirgan" && u.username !== "ugur");

  return {
    tempDir,
    dbPath,
    client,
    server,
    io,
    baseUrl,
    users,
    emirgan,
    ugur,
    regularUsers,
    close: async () => {
      io.disconnectSockets(true);
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      await new Promise<void>((resolve) => {
        io.close(() => resolve());
      });
      if (server.listening) {
        if (typeof server.closeAllConnections === "function") {
          server.closeAllConnections();
        }
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
      client.close();
    },
  };
}

async function apiFetch(
  baseUrl: string,
  route: string,
  token?: string,
  init: RequestInit = {}
): Promise<{ status: number; json: any; headers: Headers }> {
  const res = await fetch(`${baseUrl}${route}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init.headers || {}),
    },
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, headers: res.headers };
}

test("Draw API accepts the app's login headers and rejects unrelated or missing tokens", async () => {
  const h = await createTestHarness();
  const originalStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const stored = new Map<string, string>([["kapsapp_token", "unrelated-stale-token"]]);
  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: { getItem: (key: string) => stored.get(key) ?? null },
  });
  try {
    for (const key of ["lan_token", "token", "auth_token"]) {
      stored.set(key, h.emirgan.token);
      const headers = getAuthHeaders({ "Content-Type": "application/json" });
      const state = await fetch(`${h.baseUrl}/api/new-year-draw/state`, { headers });
      assert.equal(state.status, 200, `${key} must authenticate the draw page and home card`);
      assert.equal((await state.json()).viewer.canManageParticipants, true);
      stored.delete(key);
    }

    // Read storage for every request: an account change must not retain admin access.
    stored.set("lan_token", h.regularUsers[0].token);
    const denied = await fetch(`${h.baseUrl}/api/new-year-draw/users`, { headers: getAuthHeaders() });
    assert.equal(denied.status, 403);
    stored.set("lan_token", h.emirgan.token);
    const allowed = await fetch(`${h.baseUrl}/api/new-year-draw/users`, { headers: getAuthHeaders() });
    assert.equal(allowed.status, 200);

    // The shared header builder must preserve JSON bodies on authenticated writes.
    const initial = await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.emirgan.token);
    const assigned = await fetch(`${h.baseUrl}/api/new-year-draw/assign`, {
      method: "POST",
      headers: getAuthHeaders({ "Content-Type": "application/json" }),
      body: JSON.stringify({ participantId: initial.json.participants[0].id, userId: h.regularUsers[0].id }),
    });
    assert.equal(assigned.status, 200);
    assert.equal((await assigned.json()).assignedCount, 1);

    stored.delete("lan_token");
    const missing = await fetch(`${h.baseUrl}/api/new-year-draw/state`, { headers: getAuthHeaders() });
    assert.equal(missing.status, 401, "An unrelated kapsapp_token must not authorize a request");
  } finally {
    if (originalStorage) Object.defineProperty(globalThis, "localStorage", originalStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
    await h.close();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});

test("Uniform derangements support odd counts, long cycles, and chance reciprocal assignments", () => {
  for (const count of [2,3,5,24,27]) {
    const ids = Array.from({length:count},(_,i)=>i+1);
    let reciprocalSeen = false, nonReciprocalSeen = false;
    for (let run=0;run<250;run++) {
      const pairs = generateCryptographicAssignments(ids);
      assert.equal(pairs.length,count);
      assert.equal(new Set(pairs.map(p=>p[0])).size,count);
      assert.equal(new Set(pairs.map(p=>p[1])).size,count);
      const mapping = new Map(pairs);
      for (const [a,b] of pairs) {
        assert.notEqual(a,b);
        if (mapping.get(b)===a) reciprocalSeen=true; else nonReciprocalSeen=true;
      }
    }
    if(count>=4) { assert.ok(reciprocalSeen); assert.ok(nonReciprocalSeen); }
    if(count===3) assert.ok(nonReciprocalSeen);
  }
});

test("Participant seeding, Turkish characters, randomized order, permissions, and assignment rules", async () => {
  const h = await createTestHarness();
  try {
    // Unauthenticated request rejected
    const unauth = await apiFetch(h.baseUrl, "/api/new-year-draw/state");
    assert.equal(unauth.status, 401);

    // Fetch public state as Emirgan
    const stateRes = await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.emirgan.token);
    assert.equal(stateRes.status, 200);
    const state = stateRes.json as NewYearDrawPublicState;

    assert.equal(state.drawKey, NEW_YEAR_DRAW_KEY);
    assert.equal(state.status, "waiting");
    assert.equal(state.participantCount, 24);
    assert.equal(state.assignedCount, 0);
    assert.equal(state.allAssigned, false);
    assert.equal(state.viewer.canManageParticipants, true);
    assert.equal(state.viewer.canStartDraw, true);
    assert.equal(state.viewer.canRunDemo, true);

    // Exact 24 names preserved including all Turkish characters
    const actualNames = state.participants.map((p) => p.fullName);
    assert.deepEqual([...actualNames].sort(), [...NEW_YEAR_DRAW_PARTICIPANTS].sort());

    // Randomized display order (extremely unlikely to equal exact prompt order: 1 / 24!)
    assert.notDeepEqual(
      actualNames,
      [...NEW_YEAR_DRAW_PARTICIPANTS],
      "Display order must be randomized rather than preserving prompt order"
    );

    // Ugur can start draw, CANNOT manage participants, CANNOT run demo
    const ugurStateRes = await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.ugur.token);
    assert.equal(ugurStateRes.status, 200);
    assert.equal(ugurStateRes.json.viewer.canManageParticipants, false);
    assert.equal(ugurStateRes.json.viewer.canStartDraw, true);
    assert.equal(ugurStateRes.json.viewer.canRunDemo, false);

    // Regular user has no admin/starter/demo capabilities
    const regStateRes = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/state",
      h.regularUsers[0].token
    );
    assert.equal(regStateRes.status, 200);
    assert.equal(regStateRes.json.viewer.canManageParticipants, false);
    assert.equal(regStateRes.json.viewer.canStartDraw, false);
    assert.equal(regStateRes.json.viewer.canRunDemo, false);

    // Only emirgan can list assignable users or assign participants
    const ugurUsersRes = await apiFetch(h.baseUrl, "/api/new-year-draw/users", h.ugur.token);
    assert.equal(ugurUsersRes.status, 403);
    const regUsersRes = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/users",
      h.regularUsers[0].token
    );
    assert.equal(regUsersRes.status, 403);

    const emirganUsersRes = await apiFetch(h.baseUrl, "/api/new-year-draw/users", h.emirgan.token);
    assert.equal(emirganUsersRes.status, 200);
    assert.ok(emirganUsersRes.json.users.length >= 26);

    const firstParticipant = state.participants[0];
    const secondParticipant = state.participants[1];

    // Non-emirgan assign attempt blocked
    const ugurAssignRes = await apiFetch(h.baseUrl, "/api/new-year-draw/assign", h.ugur.token, {
      method: "POST",
      body: JSON.stringify({
        participantId: firstParticipant.id,
        assignedUserId: h.regularUsers[0].id,
      }),
    });
    assert.equal(ugurAssignRes.status, 403);

    // Emirgan assigns participant #1 to regularUsers[0]
    const assign1 = await apiFetch(h.baseUrl, "/api/new-year-draw/assign", h.emirgan.token, {
      method: "POST",
      body: JSON.stringify({
        participantId: firstParticipant.id,
        assignedUserId: h.regularUsers[0].id,
      }),
    });
    assert.equal(assign1.status, 200);
    assert.equal(assign1.json.assignedCount, 1);

    // Duplicate user assignment to participant #2 rejected with 409
    const dupAssign = await apiFetch(h.baseUrl, "/api/new-year-draw/assign", h.emirgan.token, {
      method: "POST",
      body: JSON.stringify({
        participantId: secondParticipant.id,
        assignedUserId: h.regularUsers[0].id,
      }),
    });
    assert.equal(dupAssign.status, 409);

    // Unassign works cleanly
    const unassign1 = await apiFetch(h.baseUrl, "/api/new-year-draw/assign", h.emirgan.token, {
      method: "POST",
      body: JSON.stringify({
        participantId: firstParticipant.id,
        assignedUserId: null,
      }),
    });
    assert.equal(unassign1.status, 200);
    assert.equal(unassign1.json.assignedCount, 0);

    // Starting official draw before all 24 are assigned is blocked (400)
    const prematureStart = await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.emirgan.token, {
      method: "POST",
    });
    assert.equal(prematureStart.status, 400);

    // Unauthorized user attempting to start official draw is rejected (403)
    const regStart = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/start",
      h.regularUsers[0].token,
      { method: "POST" }
    );
    assert.equal(regStart.status, 403);
  } finally {
    await h.close();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});

test("Demo mode is Emirgan-only, repeatable, broadcasts nothing, and never mutates official DB", async () => {
  const h = await createTestHarness();
  let listenerSocket: ClientSocket | null = null;
  try {
    listenerSocket = createSocketClient(h.baseUrl, { transports: ["websocket"] });
    await new Promise<void>((resolve) => listenerSocket!.on("connect", () => resolve()));

    const receivedEvents: string[] = [];
    listenerSocket.on("new_year_draw:started", () => receivedEvents.push("started"));
    listenerSocket.on("new_year_draw:completed", () => receivedEvents.push("completed"));
    listenerSocket.on("new_year_draw:assignments_updated", () => receivedEvents.push("assigned"));

    // Ugur and regular user rejected from demo endpoints
    for (const user of [h.ugur, h.regularUsers[0]]) {
      const startDenied = await apiFetch(h.baseUrl, "/api/new-year-draw/demo/start", user.token, {
        method: "POST",
      });
      assert.equal(startDenied.status, 403);

      const revealDenied = await apiFetch(h.baseUrl, "/api/new-year-draw/demo/reveal", user.token, {
        method: "POST",
        body: JSON.stringify({ participantId: 1 }),
      });
      assert.equal(revealDenied.status, 403);

      const resetDenied = await apiFetch(h.baseUrl, "/api/new-year-draw/demo/reset", user.token, {
        method: "POST",
      });
      assert.equal(resetDenied.status, 403);
    }

    // Emirgan starts Demo Run #1
    const demo1 = await apiFetch(h.baseUrl, "/api/new-year-draw/demo/start", h.emirgan.token, {
      method: "POST",
    });
    assert.equal(demo1.status, 200);
    assert.equal(demo1.json.isDemo, true);
    assert.equal(demo1.json.participants.length, 24);
    assert.equal(JSON.stringify(demo1.json).includes("partner"), false);

    // Reveal demo partner for first participant and verify reciprocal partner matches
    const p1Id = demo1.json.participants[0].id;
    const demoReveal1 = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/demo/reveal",
      h.emirgan.token,
      {
        method: "POST",
        body: JSON.stringify({ participantId: p1Id }),
      }
    );
    assert.equal(demoReveal1.status, 200);
    assert.equal(demoReveal1.json.isDemo, true);
    assert.notEqual(demoReveal1.json.partnerParticipantId, p1Id);

    const demoRevealReciprocal = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/demo/reveal",
      h.emirgan.token,
      {
        method: "POST",
        body: JSON.stringify({ participantId: demoReveal1.json.partnerParticipantId }),
      }
    );
    assert.equal(demoRevealReciprocal.status, 200);
    assert.notEqual(demoRevealReciprocal.json.partnerParticipantId, demoReveal1.json.partnerParticipantId);

    // Emirgan can restart Demo unlimited times
    const demo2 = await apiFetch(h.baseUrl, "/api/new-year-draw/demo/start", h.emirgan.token, {
      method: "POST",
    });
    assert.equal(demo2.status, 200);
    assert.notEqual(demo2.json.demoId, demo1.json.demoId);

    // Reset demo
    const demoReset = await apiFetch(h.baseUrl, "/api/new-year-draw/demo/reset", h.emirgan.token, {
      method: "POST",
    });
    assert.equal(demoReset.status, 200);

    // Wait briefly and assert ZERO Socket.IO broadcasts occurred
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(receivedEvents.length, 0, "Demo mode must never broadcast Socket.IO events");

    // Official DB tables completely untouched
    const pairsCount = await h.client.execute(`SELECT COUNT(*) as c FROM new_year_draw_pairs`);
    const metaRow = await h.client.execute(
      `SELECT status, started_at FROM new_year_draw_meta WHERE draw_key = ?`,
      [NEW_YEAR_DRAW_KEY]
    );
    const auditCount = await h.client.execute(`SELECT COUNT(*) as c FROM new_year_draw_audit`);
    assert.equal(Number(pairsCount.rows[0].c), 0);
    assert.equal(String(metaRow.rows[0].status), "waiting");
    assert.equal(metaRow.rows[0].started_at, null);
    assert.equal(Number(auditCount.rows[0].c), 0);
  } finally {
    if (listenerSocket) listenerSocket.disconnect();
    await h.close();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});

test("Official draw: simultaneous Socket.IO sync, zero-leak security, private reveal, lock, and restart persistence", async () => {
  const h = await createTestHarness();
  let socketA: ClientSocket | null = null;
  let socketB: ClientSocket | null = null;

  try {
    // Fetch initial participants and assign all 24 uniquely (including emirgan & ugur among the 24!)
    const initialRes = await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.emirgan.token);
    const participants = initialRes.json.participants as Array<{ id: number; fullName: string }>;
    assert.equal(participants.length, 24);

    // Map 24 distinct accounts: emirgan, ugur, plus 22 regularUsers
    const assignedAccounts: TestUser[] = [h.emirgan, h.ugur, ...h.regularUsers.slice(0, 22)];
    assert.equal(assignedAccounts.length, 24);

    const participantToUser = new Map<number, TestUser>();
    const userToParticipant = new Map<number, { id: number; fullName: string }>();

    for (let i = 0; i < participants.length; i++) {
      const p = participants[i];
      const u = assignedAccounts[i];
      const res = await apiFetch(h.baseUrl, "/api/new-year-draw/assign", h.emirgan.token, {
        method: "POST",
        body: JSON.stringify({ participantId: p.id, assignedUserId: u.id }),
      });
      assert.equal(res.status, 200);
      participantToUser.set(p.id, u);
      userToParticipant.set(u.id, p);
    }

    // Connect two simultaneous Socket.IO clients
    socketA = createSocketClient(h.baseUrl, { transports: ["websocket"], auth: {token:h.emirgan.token} });
    socketB = createSocketClient(h.baseUrl, { transports: ["websocket"], auth: {token:h.ugur.token} });
    await Promise.all([
      new Promise<void>((r) => socketA!.on("connect", () => r())),
      new Promise<void>((r) => socketB!.on("connect", () => r())),
    ]);

    const startedEventA = new Promise<any>((resolve) =>
      socketA!.once("new_year_draw:started", resolve)
    );
    const startedEventB = new Promise<any>((resolve) =>
      socketB!.once("new_year_draw:started", resolve)
    );

    const privateNotificationsA: any[] = [], privateNotificationsB: any[] = [];
    socketA.on("new_notification", n => privateNotificationsA.push(n));
    socketB.on("new_notification", n => privateNotificationsB.push(n));

    // Ugur starts the official draw (proving ugur has start permission!)
    const startRes = await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.ugur.token, {
      method: "POST",
    });
    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.startedByUsername, "ugur");

    // Both simultaneous clients receive identical startedAtMs with ZERO pairing info
    const [evtA, evtB] = await Promise.all([startedEventA, startedEventB]);
    assert.equal(evtA.startedAtMs, evtB.startedAtMs);
    assert.equal(evtA.startedByUsername, "ugur");
    assert.equal(JSON.stringify(evtA).toLowerCase().includes("partner"), false);
    assert.equal(JSON.stringify(evtA).toLowerCase().includes("pair"), false);

    // Second official draw start attempt rejected atomically (409)
    const doubleStart = await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.emirgan.token, {
      method: "POST",
    });
    assert.equal(doubleStart.status, 409);

    // Assignments are now permanently locked (409 even for emirgan)
    const lockedAssign = await apiFetch(h.baseUrl, "/api/new-year-draw/assign", h.emirgan.token, {
      method: "POST",
      body: JSON.stringify({
        participantId: participants[0].id,
        assignedUserId: null,
      }),
    });
    assert.equal(lockedAssign.status, 409);

    // Reveal while animation is still in progress is blocked (409)
    const earlyReveal = await apiFetch(h.baseUrl, "/api/new-year-draw/reveal", h.emirgan.token, {
      method: "POST",
      body: JSON.stringify({ participantId: userToParticipant.get(h.emirgan.id)!.id }),
    });
    assert.equal(earlyReveal.status, 409);

    const realNow = Date.now;
    Date.now = () => realNow() + 300_000;
    try { await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token); }
    finally { Date.now = realNow; }

    // ZERO-LEAK CHECK: Public state for regular user, ugur, AND emirgan contains zero partner/pair data
    for (const viewer of [h.regularUsers[0], h.ugur, h.emirgan]) {
      const sRes = await apiFetch(h.baseUrl, "/api/new-year-draw/state", viewer.token);
      assert.equal(sRes.status, 200);
      assert.equal(sRes.json.status, "completed");
      const raw = JSON.stringify(sRes.json).toLowerCase();
      assert.equal(raw.includes("partner"), false, `Leaked 'partner' key to ${viewer.username}`);
      assert.equal(raw.includes("pair"), false, `Leaked 'pair' key to ${viewer.username}`);
    }

    // Socket delivery goes only to each recipient account, while offline accounts
    // already have their results stored in notifications.
    await new Promise<void>(resolve => {
      const deadline=Date.now()+1000;
      const check = () => (privateNotificationsA.length && privateNotificationsB.length) || Date.now()>deadline ? resolve() : setTimeout(check,5);
      check();
    });
    assert.equal(privateNotificationsA.length,1);
    assert.equal(privateNotificationsB.length,1);
    assert.equal(privateNotificationsA[0].user_id,h.emirgan.id);
    assert.equal(privateNotificationsB[0].user_id,h.ugur.id);

    // Cross-user reveal blocked (403) — even for Emirgan and Ugur!
    const emirganOwnP = userToParticipant.get(h.emirgan.id)!;
    const ugurOwnP = userToParticipant.get(h.ugur.id)!;
    const emirganSnoopingUgur = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/reveal",
      h.emirgan.token,
      {
        method: "POST",
        body: JSON.stringify({ participantId: ugurOwnP.id }),
      }
    );
    assert.equal(emirganSnoopingUgur.status, 403);

    const ugurSnoopingEmirgan = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/reveal",
      h.ugur.token,
      {
        method: "POST",
        body: JSON.stringify({ participantId: emirganOwnP.id }),
      }
    );
    assert.equal(ugurSnoopingEmirgan.status, 403);

    // Every single one of the 24 participants privately reveals their own partner
    const revealedPartnerByParticipant = new Map<number, number>();
    for (const user of assignedAccounts) {
      const ownP = userToParticipant.get(user.id)!;
      const rev = await apiFetch(h.baseUrl, "/api/new-year-draw/reveal", user.token, {
        method: "POST",
        body: JSON.stringify({ participantId: ownP.id }),
      });
      assert.equal(rev.status, 200, `Reveal failed for ${user.username}`);
      assert.ok(
        rev.headers.get("cache-control")?.includes("no-store"),
        "Private reveal response must send Cache-Control: no-store"
      );
      const data = rev.json as NewYearDrawRevealResult;
      assert.equal(data.myParticipantId, ownP.id);
      assert.equal(data.myFullName, ownP.fullName);
      assert.notEqual(data.partnerParticipantId, ownP.id, "Self-pairing forbidden");
      assert.equal(data.messageTr, "Yılbaşı Çekilişindeki Eşin!");
      revealedPartnerByParticipant.set(ownP.id, data.partnerParticipantId);
    }

    assert.equal(revealedPartnerByParticipant.size,24);
    assert.equal(new Set(revealedPartnerByParticipant.values()).size,24);
    const notifications = await h.client.execute("SELECT * FROM notifications ORDER BY user_id");
    assert.equal(notifications.rows.length,24);
    for (const notification of notifications.rows) {
      const own = userToParticipant.get(Number(notification.user_id))!;
      const recipientId = revealedPartnerByParticipant.get(own.id)!;
      const recipient = participants.find((p: any) => p.id === recipientId)!;
      assert.ok(String(notification.content).endsWith(recipient.fullName));
    }
    await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token);
    assert.equal(Number((await h.client.execute("SELECT COUNT(*) c FROM notifications")).rows[0].c),24);

    // Audit log recorded official_draw_started by ugur and private_reveal events
    const auditRows = await h.client.execute(
      `SELECT action, actor_username FROM new_year_draw_audit ORDER BY id ASC`
    );
    assert.ok(
      auditRows.rows.some(
        (r) => String(r.action) === "official_draw_started" && String(r.actor_username) === "ugur"
      )
    );
    assert.ok(auditRows.rows.some((r) => String(r.action) === "private_reveal"));

    // Snapshot displayOrder before simulated server restart
    const preRestartState = await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.emirgan.token);
    const preRestartOrder = preRestartState.json.participants.map(
      (p: any) => `${p.id}:${p.displayOrder}`
    );

    // Close server & reopen a brand-new server instance against the same SQLite DB file
    socketA.disconnect();
    socketB.disconnect();
    socketA = null;
    socketB = null;
    await h.close();

    const restarted = await createTestHarness(h.dbPath);
    try {
      const postState = await apiFetch(
        restarted.baseUrl,
        "/api/new-year-draw/state",
        restarted.regularUsers[5].token
      );
      assert.equal(postState.status, 200);
      assert.equal(postState.json.status, "completed");
      assert.equal(postState.json.startedByUsername, "ugur");
      assert.equal(postState.json.assignmentsLocked, true);

      const postRestartOrder = postState.json.participants.map(
        (p: any) => `${p.id}:${p.displayOrder}`
      );
      assert.deepEqual(
        postRestartOrder,
        preRestartOrder,
        "Randomized display order must persist across server restarts"
      );

      // Late-joining participant after restart still reveals exact same partner
      const lateUser = restarted.regularUsers[5];
      const lateP = userToParticipant.get(lateUser.id)!;
      const lateReveal = await apiFetch(
        restarted.baseUrl,
        "/api/new-year-draw/reveal",
        lateUser.token,
        {
          method: "POST",
          body: JSON.stringify({ participantId: lateP.id }),
        }
      );
      assert.equal(lateReveal.status, 200);
      assert.equal(
        lateReveal.json.partnerParticipantId,
        revealedPartnerByParticipant.get(lateP.id)
      );
      assert.equal(Number((await restarted.client.execute("SELECT COUNT(*) c FROM notifications")).rows[0].c),24,"Restart must not duplicate notifications");
    } finally {
      await restarted.close();
    }
  } finally {
    if (socketA) socketA.disconnect();
    if (socketB) socketB.disconnect();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});


test("Roster inclusion, additions, odd participant counts, and restart persistence", async () => {
  const h = await createTestHarness();
  try {
    const initial = (await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).json;
    const id = initial.participants[0].id;
    const patch = (token: string,included: boolean) => apiFetch(h.baseUrl,`/api/new-year-draw/participants/${id}`,token,{method:"PATCH",body:JSON.stringify({included})});
    assert.equal((await patch(h.ugur.token,false)).status,403);
    const excluded = await patch(h.emirgan.token,false);
    assert.equal(excluded.json.participantCount,23);
    assert.equal(excluded.json.managementParticipants.find((p:any)=>p.id===id).included,false);
    await initNewYearDrawTables(h.client);
    assert.equal((await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).json.participantCount,23);
    assert.equal((await patch(h.emirgan.token,true)).json.participantCount,24);
    const add = () => apiFetch(h.baseUrl,"/api/new-year-draw/participants",h.emirgan.token,{method:"POST",body:JSON.stringify({userId:h.regularUsers[23].id})});
    assert.equal((await add()).json.participantCount,25);
    assert.equal((await add()).json.participantCount,25);
    await patch(h.emirgan.token,false);
    const state = (await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).json;
    // Include only three people: odd rosters are valid and form a directed cycle.
    for (const p of state.participants.slice(3)) await apiFetch(h.baseUrl,`/api/new-year-draw/participants/${p.id}`,h.emirgan.token,{method:"PATCH",body:JSON.stringify({included:false})});
    const three = (await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).json;
    for (let i=0;i<3;i++) await apiFetch(h.baseUrl,"/api/new-year-draw/assign",h.emirgan.token,{method:"POST",body:JSON.stringify({participantId:three.participants[i].id,userId:h.regularUsers[i].id})});
    assert.equal((await apiFetch(h.baseUrl,"/api/new-year-draw/start",h.ugur.token,{method:"POST"})).status,200);
    const assignments=await h.client.execute("SELECT * FROM new_year_draw_recipients");
    assert.equal(assignments.rows.length,3);
    assert.equal((await patch(h.emirgan.token,true)).status,409);
    assert.equal((await add()).status,409);
    assert.equal(Number((await h.client.execute("SELECT COUNT(*) c FROM notifications")).rows[0].c),0,"No early result notification");
  } finally { await h.close(); fs.rmSync(h.tempDir,{recursive:true,force:true}); }
});

test("Legacy completed reciprocal draws migrate without redrawing or duplicating results", async () => {
  const h = await createTestHarness();
  try {
    const rows = (await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).json.participants;
    const [a,b] = [rows[0],rows[1]].sort((a:any,b:any)=>a.id-b.id);
    for (const [participant,user] of [[a,h.emirgan],[b,h.ugur]] as const) {
      await apiFetch(h.baseUrl,"/api/new-year-draw/assign",h.emirgan.token,{method:"POST",body:JSON.stringify({participantId:participant.id,userId:user.id})});
    }
    await h.client.execute({sql:"INSERT INTO new_year_draw_pairs(draw_key,participant_a_id,participant_b_id) VALUES(?,?,?)",args:[NEW_YEAR_DRAW_KEY,a.id,b.id]});
    await h.client.execute("UPDATE new_year_draw_meta SET status='completed',assignments_locked=1");
    await initNewYearDrawTables(h.client);
    await initNewYearDrawTables(h.client);
    assert.equal(Number((await h.client.execute("SELECT COUNT(*) c FROM new_year_draw_recipients")).rows[0].c),2);
    const own = await apiFetch(h.baseUrl,"/api/new-year-draw/reveal",h.emirgan.token,{method:"POST",body:JSON.stringify({participantId:a.id})});
    assert.equal(own.status,200);
    assert.equal(own.json.partnerParticipantId,b.id);
    assert.equal(Number((await h.client.execute("SELECT COUNT(*) c FROM notifications")).rows[0].c),2);
  } finally { await h.close(); fs.rmSync(h.tempDir,{recursive:true,force:true}); }
});

async function prepareSmallRoster(h: TestHarness, count = 3) {
  const state = (await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).json;
  const users=[h.emirgan,h.ugur,...h.regularUsers];
  for (let i=0;i<state.participants.length;i++) {
    const p=state.participants[i];
    if (i>=count) await apiFetch(h.baseUrl,`/api/new-year-draw/participants/${p.id}`,h.emirgan.token,{method:"PATCH",body:JSON.stringify({included:false})});
    else assert.equal((await apiFetch(h.baseUrl,"/api/new-year-draw/assign",h.emirgan.token,{method:"POST",body:JSON.stringify({participantId:p.id,userId:users[i].id})})).status,200);
  }
  return state.participants.slice(0,count);
}

async function finishCeremony(h: TestHarness) {
  const now=Date.now;
  Date.now=()=>now()+300_000;
  try { return await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token); }
  finally { Date.now=now; }
}

async function savedAssignments(h: TestHarness) {
  return (await h.client.execute("SELECT giver_id,recipient_id FROM new_year_draw_recipients ORDER BY giver_id")).rows;
}

test("Concurrent starts commit exactly once; DB locks prevent resets and edits before/after restart",async()=>{
  const h=await createTestHarness();
  try {
    const participants=await prepareSmallRoster(h);
    const responses=await Promise.all(Array.from({length:16},(_,i)=>apiFetch(h.baseUrl,"/api/new-year-draw/start",i%2?h.emirgan.token:h.ugur.token,{method:"POST"})));
    assert.equal(responses.filter(r=>r.status===200).length,1);
    assert.equal(responses.filter(r=>r.status===409).length,15);
    const snapshot=await savedAssignments(h);
    assert.equal(snapshot.length,3);
    for(const sql of [
      "UPDATE new_year_draw_meta SET status='waiting',assignments_locked=0",
      "UPDATE new_year_draw_meta SET started_at_ms=0",
      "DELETE FROM new_year_draw_meta",
      "DELETE FROM new_year_draw_recipients",
      "UPDATE new_year_draw_recipients SET recipient_id=giver_id",
      "UPDATE new_year_draw_participants SET included=0",
      "DELETE FROM new_year_draw_participants",
      "INSERT INTO new_year_draw_participants(draw_key,full_name,display_order) VALUES('yilbasi_2026','Injected',100)",
    ]) await assert.rejects(h.client.execute(sql));
    assert.equal((await finishCeremony(h)).status,200);
    assert.deepEqual(await savedAssignments(h),snapshot);
    await assert.rejects(h.client.execute("UPDATE new_year_draw_meta SET status='drawing'"));
    const replay=await apiFetch(h.baseUrl,"/api/new-year-draw/start",h.ugur.token,{method:"POST"});
    assert.equal(replay.status,409);
    const edit=await apiFetch(h.baseUrl,`/api/new-year-draw/participants/${participants[0].id}`,h.emirgan.token,{method:"PATCH",body:JSON.stringify({included:false})});
    assert.equal(edit.status,409);
    // Demo resets are ephemeral and cannot unlock or alter the official snapshot.
    await apiFetch(h.baseUrl,"/api/new-year-draw/demo/start",h.emirgan.token,{method:"POST"});
    await apiFetch(h.baseUrl,"/api/new-year-draw/demo/reset",h.emirgan.token,{method:"POST"});
    assert.deepEqual(await savedAssignments(h),snapshot);
    await h.close();
    const restarted=await createTestHarness(h.dbPath);
    try {
      assert.equal((await apiFetch(restarted.baseUrl,"/api/new-year-draw/start",restarted.ugur.token,{method:"POST"})).status,409);
      assert.deepEqual(await savedAssignments(restarted),snapshot);
      await assert.rejects(restarted.client.execute("DELETE FROM new_year_draw_recipients"));
    } finally { await restarted.close(); }
  } finally { await h.close().catch(()=>{});fs.rmSync(h.tempDir,{recursive:true,force:true}); }
});

test("A mid-write failure rolls back the entire start; Ugur can safely retry",async()=>{
  const h=await createTestHarness();
  try {
    const participants=await prepareSmallRoster(h);
    await h.client.execute(`CREATE TRIGGER simulate_write_failure BEFORE INSERT ON new_year_draw_recipients
      WHEN NEW.giver_id=${Number(participants[1].id)} BEGIN SELECT RAISE(ABORT,'simulated write failure'); END`);
    assert.equal((await apiFetch(h.baseUrl,"/api/new-year-draw/start",h.ugur.token,{method:"POST"})).status,500);
    assert.equal((await savedAssignments(h)).length,0);
    const state=(await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).json;
    assert.equal(state.status,"waiting");assert.equal(state.assignmentsLocked,false);
    assert.equal(Number((await h.client.execute("SELECT COUNT(*) c FROM new_year_draw_audit WHERE action='official_draw_started'")).rows[0].c),0);
    await h.client.execute("DROP TRIGGER simulate_write_failure");
    assert.equal((await apiFetch(h.baseUrl,"/api/new-year-draw/start",h.ugur.token,{method:"POST"})).status,200);
    assert.equal((await savedAssignments(h)).length,3);
  } finally {await h.close();fs.rmSync(h.tempDir,{recursive:true,force:true});}
});

test("Notification failure cannot break completed results and retries without duplicate messages",async()=>{
  const h=await createTestHarness();
  try {
    const participants=await prepareSmallRoster(h);
    await apiFetch(h.baseUrl,"/api/new-year-draw/start",h.ugur.token,{method:"POST"});
    const snapshot=await savedAssignments(h);
    await h.client.execute("CREATE TRIGGER simulate_notification_failure BEFORE INSERT ON notifications BEGIN SELECT RAISE(ABORT,'simulated notification failure'); END");
    const state=await finishCeremony(h);
    assert.equal(state.status,200);assert.equal(state.json.status,"completed");
    const own=await apiFetch(h.baseUrl,"/api/new-year-draw/reveal",h.emirgan.token,{method:"POST",body:JSON.stringify({participantId:participants[0].id})});
    assert.equal(own.status,200);
    assert.deepEqual(await savedAssignments(h),snapshot);
    assert.equal(Number((await h.client.execute("SELECT COUNT(*) c FROM notifications")).rows[0].c),0);
    await h.client.execute("DROP TRIGGER simulate_notification_failure");
    for(let i=0;i<3;i++) assert.equal((await apiFetch(h.baseUrl,"/api/new-year-draw/state",h.emirgan.token)).status,200);
    assert.equal(Number((await h.client.execute("SELECT COUNT(*) c FROM notifications")).rows[0].c),3);
    assert.equal((await apiFetch(h.baseUrl,"/api/new-year-draw/start",h.ugur.token,{method:"POST"})).status,409);
  }finally{await h.close();fs.rmSync(h.tempDir,{recursive:true,force:true});}
});

test("Restart during the live ceremony resumes the same frozen draw and delivers results once",async()=>{
  const h=await createTestHarness();
  try {
    await prepareSmallRoster(h);
    const first=await apiFetch(h.baseUrl,"/api/new-year-draw/start",h.ugur.token,{method:"POST"});
    assert.equal(first.status,200);
    const snapshot=await savedAssignments(h);
    await h.close();
    const restarted=await createTestHarness(h.dbPath);
    try {
      const state=await apiFetch(restarted.baseUrl,"/api/new-year-draw/state",restarted.ugur.token);
      assert.equal(state.status,200);
      assert.ok(state.headers.get('Cache-Control')?.includes('no-store'));
      assert.equal(state.json.startedAtMs,first.json.startedAtMs);
      assert.equal(state.json.startedByUsername,'ugur');
      assert.deepEqual(await savedAssignments(restarted),snapshot);
      assert.equal((await apiFetch(restarted.baseUrl,"/api/new-year-draw/start",restarted.ugur.token,{method:"POST"})).status,409);
      const done=await finishCeremony(restarted);
      assert.equal(done.json.status,'completed');
      assert.deepEqual(await savedAssignments(restarted),snapshot);
      assert.equal(Number((await restarted.client.execute("SELECT COUNT(*) c FROM notifications")).rows[0].c),3);
    } finally {await restarted.close();}
  }finally{await h.close().catch(()=>{});fs.rmSync(h.tempDir,{recursive:true,force:true});}
});

test("100% fair uniform matching: every participant can match every other participant with equal probability", () => {
  const ids = Array.from({ length: 24 }, (_, i) => i + 1);
  const giverOneCounts = new Map<number, number>();
  for (const id of ids) giverOneCounts.set(id, 0);

  const runs = 1200;
  for (let r = 0; r < runs; r++) {
    const pairs = generateCryptographicAssignments(ids);
    const giverOneTarget = pairs.find(([g]) => g === 1)![1];
    assert.notEqual(giverOneTarget, 1);
    giverOneCounts.set(giverOneTarget, (giverOneCounts.get(giverOneTarget) ?? 0) + 1);
  }

  // Every other participant (2..24) must be reachable and well-balanced around 1200/23 (~52.2)
  assert.equal(giverOneCounts.get(1), 0);
  for (let target = 2; target <= 24; target++) {
    const count = giverOneCounts.get(target) ?? 0;
    assert.ok(count >= 20 && count <= 95, `Expected fair count for target ${target}, got ${count}`);
  }
});

test("220-second short film showPlan enforces exact 10-scene master timeline, 18s box sealing curve, zero fake crashes, and zero recipient leaks", () => {
  const officialPlan = generateNewYearDrawShowPlan(24, "official");
  const demoPlan = generateNewYearDrawShowPlan(24, "demo");

  // Exact 10 scenes covering 00:00 -> 03:40 seamlessly with zero gaps
  assert.equal(FILM_SCENES.length, 10);
  const expectedBounds: Array<[string, number, number]> = [
    ["opening", 0, 18_000],
    ["mission", 18_000, 42_000],
    ["archive", 42_000, 72_000],
    ["pendulum", 72_000, 110_000],
    ["derby", 110_000, 154_000],
    ["return", 154_000, 180_000],
    ["anticipation", 180_000, 188_000],
    ["countdown", 188_000, 191_000],
    ["boxes", 191_000, 209_000],
    ["finale", 209_000, 220_000],
  ];
  for (let i = 0; i < expectedBounds.length; i++) {
    const [id, startMs, endMs] = expectedBounds[i];
    assert.equal(FILM_SCENES[i].id, id);
    assert.equal(FILM_SCENES[i].startMs, startMs);
    assert.equal(FILM_SCENES[i].endMs, endMs);
    assert.equal(getFilmSceneAt(startMs + 250).id, id);
  }

  for (const plan of [officialPlan, demoPlan]) {
    assert.equal(plan.version, 2);
    assert.equal(plan.filmTitle, FILM_TITLE_TR);
    assert.equal(plan.totalDurationMs, FILM_TOTAL_DURATION_MS);
    assert.equal(plan.totalDurationMs, 220_000);
    assert.ok(plan.totalDurationMs <= MAX_OFFICIAL_DRAW_DURATION_MS);

    assert.equal(plan.countdownStartMs, 188_000);
    assert.equal(plan.countdownMs, 3_000);
    assert.equal(plan.boxSequenceStartMs, 191_000);
    assert.equal(plan.boxSequenceEndMs, 209_000);
    assert.equal(plan.finaleStartMs, 209_000);

    // Zero mid-draw fake crashes or interruptions during the real 18s box sequence
    assert.deepEqual(plan.midEvents, []);

    // Exact 24-participant 18s curve: first 4 (~4s), middle 16 (~9s), final 4 (~5s)
    assert.equal(plan.boxSealTimesMs.length, 24);
    assert.ok(plan.boxSealTimesMs[0] >= 191_000);
    assert.ok(plan.boxSealTimesMs[3] <= 195_000, `First 4 boxes should seal within ~4s, got ${plan.boxSealTimesMs[3]}`);
    assert.ok(plan.boxSealTimesMs[19] <= 204_000, `Middle 16 boxes should seal within ~9s, got ${plan.boxSealTimesMs[19]}`);
    assert.ok(plan.boxSealTimesMs[23] < 209_000, `All 24 boxes must finish before 03:29 finale, got ${plan.boxSealTimesMs[23]}`);
    for (let i = 1; i < plan.boxSealTimesMs.length; i++) {
      assert.ok(plan.boxSealTimesMs[i] > plan.boxSealTimesMs[i - 1]);
    }

    // Interpolated box counts (3 and 15) stay strictly monotonic inside 191_000..209_000
    for (const count of [3, 15]) {
      const times = computeBoxSealTimesMs(count);
      assert.equal(times.length, count);
      assert.ok(times[0] >= 191_000);
      assert.ok(times[count - 1] < 209_000);
      for (let i = 1; i < count; i++) assert.ok(times[i] > times[i - 1]);
    }

    // Zero recipient/pairing leaks in showPlan, subtitles, and cue sheet
    for (const blob of [
      JSON.stringify(plan),
      JSON.stringify(FILM_SUBTITLE_CUES),
      JSON.stringify(FILM_MASTER_CUE_SHEET),
    ]) {
      const lower = blob.toLowerCase();
      assert.equal(lower.includes("partner"), false);
      assert.equal(lower.includes("recipient"), false);
    }
  }

  // Verify iconic Turkish subtitle cues and intentional silence beats
  assert.equal(getActiveSubtitleAt(4_500)?.textTr, "Yılbaşı modülü yanıt vermiyor.");
  assert.equal(getActiveSubtitleAt(56_400), null, "Deadpan camera look in archive must hold silence");
  assert.equal(getActiveSubtitleAt(141_000), null, "Winning shot flight must hold beat of near silence");
  assert.equal(getActiveSubtitleAt(161_000), null, "Brief comedic silence after 'Maç kaç kaç?'");
  assert.equal(getActiveSubtitleAt(184_000)?.textTr, "Herkes hazırsa…");
});

test("Official 220-second ceremony keeps results strictly locked during archive, stadium, boxes, and finale, unlocking only at 220s", async () => {
  const h = await createTestHarness();
  try {
    const participants = await prepareSmallRoster(h, 4);
    const start = await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.ugur.token, { method: "POST" });
    assert.equal(start.status, 200);
    assert.equal(start.json.timing.totalDurationMs, 220_000);

    // Check reveal lock across Archive (54s), Stadium (128s), Boxes (199s), and Finale (215s)
    const origNow = Date.now;
    try {
      for (const elapsedSec of [54, 128, 199, 215]) {
        Date.now = () => origNow() + elapsedSec * 1000;
        const st = await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.emirgan.token);
        assert.equal(st.status, 200);
        assert.equal(st.json.status, "drawing", `Must remain drawing at ${elapsedSec}s`);
        assert.equal(JSON.stringify(st.json).toLowerCase().includes("partner"), false);

        const lockedReveal = await apiFetch(h.baseUrl, "/api/new-year-draw/reveal", h.emirgan.token, {
          method: "POST",
          body: JSON.stringify({ participantId: participants[0].id }),
        });
        assert.equal(lockedReveal.status, 409, `Reveal must stay locked (409) at ${elapsedSec}s`);
      }
    } finally {
      Date.now = origNow;
    }

    // Advance past 220s -> server completes ceremony and unlocks private reveal
    const done = await finishCeremony(h);
    assert.equal(done.json.status, "completed");
    const unlockedReveal = await apiFetch(h.baseUrl, "/api/new-year-draw/reveal", h.emirgan.token, {
      method: "POST",
      body: JSON.stringify({ participantId: participants[0].id }),
    });
    assert.equal(unlockedReveal.status, 200);
    assert.ok(unlockedReveal.json.partnerFullName);
  } finally {
    await h.close();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});

test("Scheduled Dec 3 2026 10:46 TR countdown computes remaining time and final-60s Uğur creep progress", () => {
  assert.equal(DRAW_SCHEDULED_TARGET_ISO, "2026-12-03T10:46:00+03:00");

  // 2 hours before target -> not in final minute
  const before = getDrawCountdownParts(Date.parse("2026-12-03T08:46:00+03:00"));
  assert.equal(before.isReached, false);
  assert.equal(before.inFinalMinute, false);
  assert.equal(before.creepProgress, 0);
  assert.equal(before.hours, 2);
  assert.equal(before.minutes, 0);

  // 30 seconds before target (10:45:30 TR) -> halfway through final-60s Uğur creep-out
  const midCreep = getDrawCountdownParts(Date.parse("2026-12-03T10:45:30+03:00"));
  assert.equal(midCreep.isReached, false);
  assert.equal(midCreep.inFinalMinute, true);
  assert.ok(Math.abs(midCreep.creepProgress - 0.5) < 0.001);
  assert.equal(midCreep.seconds, 30);

  // Exact target 10:46:00 TR -> reached!
  const reached = getDrawCountdownParts(Date.parse("2026-12-03T10:46:00+03:00"));
  assert.equal(reached.isReached, true);
  assert.equal(reached.totalMs, 0);
  assert.equal(reached.creepProgress, 1);
});

test("Emirgan-only global countdown finish test broadcasts to all users, leaves official DB untouched, and cleanly reverts", async () => {
  const h = await createTestHarness();
  let socketUgur: ClientSocket | null = null;
  let socketRegular: ClientSocket | null = null;
  try {
    // Non-emirgan users (including ugur) cannot trigger or stop the countdown test
    for (const user of [h.ugur, h.regularUsers[0]]) {
      const deniedStart = await apiFetch(
        h.baseUrl,
        "/api/new-year-draw/countdown-test/start",
        user.token,
        { method: "POST", body: JSON.stringify({ leadSeconds: 6 }) }
      );
      assert.equal(deniedStart.status, 403);

      const deniedStop = await apiFetch(
        h.baseUrl,
        "/api/new-year-draw/countdown-test/stop",
        user.token,
        { method: "POST" }
      );
      assert.equal(deniedStop.status, 403);
    }

    socketUgur = createSocketClient(h.baseUrl, { transports: ["websocket"], auth: { token: h.ugur.token } });
    socketRegular = createSocketClient(h.baseUrl, {
      transports: ["websocket"],
      auth: { token: h.regularUsers[0].token },
    });
    await Promise.all([
      new Promise<void>((r) => socketUgur!.on("connect", () => r())),
      new Promise<void>((r) => socketRegular!.on("connect", () => r())),
    ]);

    const startedUgur = new Promise<any>((r) =>
      socketUgur!.once("new_year_draw:countdown_test_started", r)
    );
    const startedRegular = new Promise<any>((r) =>
      socketRegular!.once("new_year_draw:countdown_test_started", r)
    );

    const startRes = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/countdown-test/start",
      h.emirgan.token,
      { method: "POST", body: JSON.stringify({ leadSeconds: 8 }) }
    );
    assert.equal(startRes.status, 200);
    assert.equal(startRes.json.ok, true);
    assert.equal(startRes.json.countdownTest.leadMs, 8000);

    // Every connected user receives the exact same countdown test payload with ZERO pairing leaks
    const [evtU, evtR] = await Promise.all([startedUgur, startedRegular]);
    assert.equal(evtU.testId, startRes.json.countdownTest.testId);
    assert.equal(evtR.testId, startRes.json.countdownTest.testId);
    assert.equal(JSON.stringify(evtR).toLowerCase().includes("partner"), false);
    assert.equal(JSON.stringify(evtR).toLowerCase().includes("recipient"), false);

    // Public state exposes active countdownTest while keeping official status strictly 'waiting'
    const stateWhileActive = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/state",
      h.regularUsers[0].token
    );
    assert.equal(stateWhileActive.status, 200);
    assert.equal(stateWhileActive.json.status, "waiting");
    assert.equal(stateWhileActive.json.countdownTest.testId, evtR.testId);

    // Official DB tables completely untouched
    const pairCount = await h.client.execute(`SELECT COUNT(*) AS c FROM new_year_draw_recipients`);
    assert.equal(Number(pairCount.rows[0].c), 0);

    // Stopping reverts countdownTest to null and notifies all clients
    const endedRegular = new Promise<any>((r) =>
      socketRegular!.once("new_year_draw:countdown_test_ended", r)
    );
    const stopRes = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/countdown-test/stop",
      h.emirgan.token,
      { method: "POST" }
    );
    assert.equal(stopRes.status, 200);
    const endEvt = await endedRegular;
    assert.equal(endEvt.testId, evtR.testId);

    const stateAfterStop = await apiFetch(
      h.baseUrl,
      "/api/new-year-draw/state",
      h.regularUsers[0].token
    );
    assert.equal(stateAfterStop.status, 200);
    assert.equal(stateAfterStop.json.countdownTest, null);
    assert.equal(stateAfterStop.json.status, "waiting");
  } finally {
    if (socketUgur) socketUgur.disconnect();
    if (socketRegular) socketRegular.disconnect();
    await h.close();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});

test("Emirgan-only official draw reset wipes draw + old draw notifications, keeps account assignments, and allows a fresh official draw", async () => {
  const h = await createTestHarness();
  let socketA: ClientSocket | null = null;
  try {
    const participants = await prepareSmallRoster(h, 4);

    // Seed an unrelated notification that MUST survive draw reset
    await h.client.execute({
      sql: `INSERT INTO notifications (user_id, type, content, read) VALUES (?, 'like', 'Unrelated notification', 0)`,
      args: [h.emirgan.id],
    });

    // Connect socket to verify broadcast events
    socketA = createSocketClient(h.baseUrl, { transports: ["websocket"], auth: { token: h.emirgan.token } });
    await new Promise<void>((resolve) => socketA!.on("connect", () => resolve()));

    // Start & complete Official Draw #1
    const start1 = await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.ugur.token, { method: "POST" });
    assert.equal(start1.status, 200);
    assert.ok(start1.json.showPlan, "Start response must include randomized showPlan");
    assert.ok(start1.json.timing.totalDurationMs < 240_000);

    const completed1 = await finishCeremony(h);
    assert.equal(completed1.status, 200);
    assert.equal(completed1.json.status, "completed");
    assert.equal(completed1.json.viewer.canResetDraw, true);

    // Verify Ugur & regular users see canResetDraw=false and get 403 on /reset
    const ugurState = await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.ugur.token);
    assert.equal(ugurState.json.viewer.canResetDraw, false);
    const ugurReset = await apiFetch(h.baseUrl, "/api/new-year-draw/reset", h.ugur.token, { method: "POST" });
    assert.equal(ugurReset.status, 403);
    const regReset = await apiFetch(h.baseUrl, "/api/new-year-draw/reset", h.regularUsers[0].token, { method: "POST" });
    assert.equal(regReset.status, 403);
    const unauthReset = await apiFetch(h.baseUrl, "/api/new-year-draw/reset", undefined, { method: "POST" });
    assert.equal(unauthReset.status, 401);

    // Verify 4 draw notifications + 1 unrelated notification exist before reset
    const drawNotifsBefore = await h.client.execute(
      `SELECT COUNT(*) AS c FROM notifications WHERE type = 'new_year_draw_result'`
    );
    assert.equal(Number(drawNotifsBefore.rows[0].c), 4);

    // Emirgan triggers private reveal first so revealed_at is set
    const rev1 = await apiFetch(h.baseUrl, "/api/new-year-draw/reveal", h.emirgan.token, {
      method: "POST",
      body: JSON.stringify({ participantId: participants[0].id }),
    });
    assert.equal(rev1.status, 200);

    const resetEvtPromise = new Promise<any>((resolve) => socketA!.once("new_year_draw:reset", resolve));
    const notifUpdatedPromise = new Promise<void>((resolve) => socketA!.once("notifications_updated", () => resolve()));

    // Emirgan resets the official draw
    const resetRes = await apiFetch(h.baseUrl, "/api/new-year-draw/reset", h.emirgan.token, { method: "POST" });
    assert.equal(resetRes.status, 200);
    assert.equal(resetRes.json.status, "waiting");
    assert.equal(resetRes.json.assignmentsLocked, false);
    assert.equal(resetRes.json.assignedCount, 4, "Participant account assignments must be preserved on reset");
    assert.equal(resetRes.json.allAssigned, true);
    assert.equal(resetRes.json.showPlan, null);

    const [resetEvt] = await Promise.all([resetEvtPromise, notifUpdatedPromise]);
    assert.equal(resetEvt.resetByUsername, "emirgan");

    // All official pairings & draw notifications are wiped, unrelated notification stays
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM new_year_draw_recipients`)).rows[0].c), 0);
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM new_year_draw_pairs`)).rows[0].c), 0);
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM new_year_draw_result_notifications`)).rows[0].c), 0);
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM notifications WHERE type = 'new_year_draw_result'`)).rows[0].c), 0);
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM notifications WHERE type = 'like'`)).rows[0].c), 1);

    // Direct unauthorized SQL tampering is STILL blocked after a new draw starts!
    const start2 = await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.emirgan.token, { method: "POST" });
    assert.equal(start2.status, 200);
    assert.equal(start2.json.status, "drawing");
    await assert.rejects(h.client.execute("DELETE FROM new_year_draw_recipients"));

    // Emirgan can also reset an in-progress ('drawing') draw cleanly
    const midReset = await apiFetch(h.baseUrl, "/api/new-year-draw/reset", h.emirgan.token, { method: "POST" });
    assert.equal(midReset.status, 200);
    assert.equal(midReset.json.status, "waiting");

    // Start & complete Official Draw #3 cleanly
    const start3 = await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.ugur.token, { method: "POST" });
    assert.equal(start3.status, 200);
    const completed3 = await finishCeremony(h);
    assert.equal(completed3.json.status, "completed");
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM notifications WHERE type = 'new_year_draw_result'`)).rows[0].c), 4);
  } finally {
    if (socketA) socketA.disconnect();
    await h.close();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});

test("One-time startup migration resets legacy completed official draw and deletes its notifications exactly once", async () => {
  const h = await createTestHarness();
  try {
    await prepareSmallRoster(h, 4);
    assert.equal((await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.ugur.token, { method: "POST" })).status, 200);
    assert.equal((await finishCeremony(h)).json.status, "completed");
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM notifications WHERE type = 'new_year_draw_result'`)).rows[0].c), 4);

    // Simulate pre-upgrade DB by removing the one-time migration record
    await h.client.execute(`DELETE FROM new_year_draw_migrations WHERE name = 'reset_official_draw_fair_v1'`);

    // Re-running initNewYearDrawTables (boot) MUST reset the old completed draw & delete its notifications
    await initNewYearDrawTables(h.client);
    const afterMigrationState = (await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.emirgan.token)).json;
    assert.equal(afterMigrationState.status, "waiting");
    assert.equal(afterMigrationState.assignedCount, 4);
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM new_year_draw_recipients`)).rows[0].c), 0);
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM notifications WHERE type = 'new_year_draw_result'`)).rows[0].c), 0);

    // Now conduct a fresh fair official draw and simulate a SECOND restart: MUST NOT wipe the new draw!
    assert.equal((await apiFetch(h.baseUrl, "/api/new-year-draw/start", h.emirgan.token, { method: "POST" })).status, 200);
    assert.equal((await finishCeremony(h)).json.status, "completed");
    await initNewYearDrawTables(h.client);
    const afterSecondBoot = (await apiFetch(h.baseUrl, "/api/new-year-draw/state", h.emirgan.token)).json;
    assert.equal(afterSecondBoot.status, "completed");
    assert.equal(Number((await h.client.execute(`SELECT COUNT(*) AS c FROM notifications WHERE type = 'new_year_draw_result'`)).rows[0].c), 4);
  } finally {
    await h.close();
    fs.rmSync(h.tempDir, { recursive: true, force: true });
  }
});

