import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import express from "express";
import { once } from "node:events";
import { registerKapinator } from "../src/server/kapinator";
import {
  questions,
  decide,
  samples,
  responseFor,
  type Turn,
} from "../src/shared/kapinator";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

test("trial converges without repeats and abstains with no evidence", () => {
  for (const p of samples) {
    const history: Turn[] = [];
    for (let i = 0; i < 16; i++) {
      const s = decide(samples, history);
      if (s.guess) {
        assert.deepEqual(s.guess, [p.name]);
        break;
      }
      assert.ok(!history.some((h) => h.index === s.index));
      history.push({ index: s.index, value: responseFor(p, s.index) });
    }
    assert.ok(decide(samples, history).guess?.includes(p.name));
  }
  assert.deepEqual(
    decide(
      samples,
      questions.map((_, index) => ({ index, value: 2 })),
    ).guess,
    [],
  );
});
test("identical preferences use name hints without extra private data", () => {
  const answers = questions.map(() => 4);
  const step = decide(
    [
      { name: "Ali", answers },
      { name: "Deniz", answers },
    ],
    [],
  );
  assert.ok(step.index !== undefined && step.index >= questions.length);
});
test("registration, ownership, activation, isolation, restart and removal", async () => {
  const dir = await mkdtemp(join(tmpdir(), "kapinator-"));
  const db = createClient({ url: "file:" + join(dir, "test.db") });
  await db.execute(
    "CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT, is_banned INTEGER DEFAULT 0,isBanned INTEGER DEFAULT 0,status TEXT DEFAULT 'approved')",
  );
  await db.execute(
    "INSERT INTO users(id,username) VALUES(1,'emirgan'),(2,'other'),(3,'guest')",
  );
  const app = express();
  app.use(express.json());
  registerKapinator(
    app,
    db,
    async (req) =>
      (
        await db.execute({
          sql: "SELECT * FROM users WHERE id=?",
          args: [req.headers.authorization || ""],
        })
      ).rows[0],
  );
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const url =
    "http://127.0.0.1:" + (server.address() as any).port + "/api/kapinator/";
  const send = async (
    path: string,
    id: number,
    body?: object,
    method = body ? "POST" : "GET",
  ) =>
    fetch(url + path, {
      method,
      headers: {
        "Content-Type": "application/json",
        authorization: String(id),
      },
      body: body && JSON.stringify(body),
    });
  const profile = {
    name: "Ece",
    answers: questions.map(() => 4),
    consent: true,
  };
  try {
    assert.equal((await send("status", 0)).status, 401);
    assert.equal((await send("settings", 2, { open: false })).status, 403);
    assert.equal(
      (await send("profile", 1, { ...profile, consent: false })).status,
      400,
    );
    assert.equal((await send("profile", 1, profile)).status, 200);
    assert.equal((await (await send("profile", 1, profile)).json()).total, 1);
    assert.equal((await send("play", 1, { history: [] })).status, 409);
    assert.equal((await send("settings", 1, { open: false })).status, 200);
    assert.equal((await send("profile", 2, profile)).status, 409);
    await send("settings", 1, { open: true });
    assert.equal((await send("profile", 2, profile)).status, 409);
    assert.equal(
      (
        await send("profile", 2, {
          ...profile,
          name: "Can",
          answers: questions.map(() => 0),
        })
      ).status,
      200,
    );
    const outsider = await (await send("status", 3)).json();
    assert.equal(outsider.total, 2);
    assert.equal(outsider.mine, null);
    assert.equal(outsider.answers, null);
    assert.equal(
      (await send("play", 3, { history: [{ index: 0, value: 8 }] })).status,
      400,
    );
    const first = await (await send("play", 3, { history: [] })).json();
    assert.deepEqual(Object.keys(first).sort(), ["index", "remaining"]);
    assert.deepEqual(
      (
        await (
          await send("play", 3, {
            history: [0, 1, 2].map((index) => ({ index, value: 4 })),
          })
        ).json()
      ).guess,
      ["Ece"],
    );
    const reader = createClient({ url: "file:" + join(dir, "test.db") });
    assert.equal(
      (await reader.execute("SELECT * FROM kapinator_profiles")).rows.length,
      2,
    );
    reader.close();
    await send("settings", 1, { open: false });
    assert.equal((await send("profile", 1, undefined, "DELETE")).status, 200);
    assert.equal((await send("play", 2, { history: [] })).status, 409);
  } finally {
    server.close();
    db.close();
    await rm(dir, { recursive: true, force: true });
  }
});
