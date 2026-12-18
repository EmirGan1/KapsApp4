import test from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import express from "express";
import { registerGuesser } from "../src/server/guesser";
import atlas from "../src/server/guesserAtlas.json";

test("165 complete matches across solo, private and ranked configurations", async (t) => {
  const db = createClient({ url: "file::memory:" });
  await db.execute("CREATE TABLE users(id INTEGER PRIMARY KEY, username TEXT)");
  await db.batch(
    Array.from({ length: 12 }, (_, i) => ({
      sql: "INSERT INTO users VALUES(?,?)",
      args: [i + 1, "Player" + (i + 1)],
    })),
  );
  const app = express();
  app.use(express.json());
  process.env.MAPILLARY_CLIENT_TOKEN = "simulation";
  t.mock.timers.enable({ apis: ["Date"], now: 1700000000000 });
  registerGuesser(app, db, async (req) => ({
    id: Number(req.headers.player),
    username: "Player" + req.headers.player,
  }));
  const srv = app.listen(0, "127.0.0.1");
  await new Promise<void>((resolve) => srv.once("listening", resolve));
  t.after(() => {
    srv.close();
    db.close();
  });
  const addr = srv.address() as { port: number };
  let code = "",
    calls = 0,
    roundCount = 0,
    timeouts = 0;
  async function call(player: number, op: string, body = {}, status = 200) {
    calls++;
    const r = await fetch("http://127.0.0.1:" + addr.port + "/api/guesser", {
      method: "POST",
      headers: { "Content-Type": "application/json", player: String(player) },
      body: JSON.stringify({ op, code, ...body }),
    });
    const data = await r.json();
    assert.equal(r.status, status, op + " " + (data.error ?? ""));
    return data;
  }
  const configs = new Set<string>(),
    used = new Set<string>();
  const regions = Object.keys((await call(1, "home")).counts);
  const pool = new Map<string, { region: string; point: number[] }>();
  for (const [region, , items] of atlas)
    for (const [id, x, y] of items as (string | number)[][])
      pool.set(String(id), { region: String(region), point: [+y, +x] });
  const capacities = [2, 4, 6, 8, 12];
  let previous = "";
  for (let i = 0; i < 165; i++) {
    const solo = i < 80,
      ranked = i >= 160;
    const capacity = solo ? 1 : capacities[i % 5];
    const rounds = ranked ? 5 : [1, 3, 5, 7, 10][Math.floor(i / 16) % 5];
    const region = ranked ? "Dünya" : regions[i % 8];
    const settings = {
      solo,
      ranked,
      capacity,
      region,
      rounds,
      seconds: ranked ? 90 : [30, 60, 90, 120, 180, 300][i % 6],
      move: ranked || i % 16 >= 8,
    };
    configs.add(JSON.stringify(settings));
    let g = await call(1, "create", settings);
    code = g.code;
    if (!solo) {
      for (let j = 2; j <= capacity; j++) await call(j, "join");
      await call(2, "start", {}, 400);
      g = await call(1, "start");
    }
    const seen = new Set<string>();
    for (let turn = 1; turn <= rounds; turn++) {
      roundCount++;
      assert.equal(g.phase, "play");
      assert.equal(g.round, turn);
      assert.equal(g.move, settings.move);
      assert.ok(!seen.has(g.image));
      assert.notEqual(g.image, previous);
      seen.add(g.image);
      used.add(g.image);
      previous = g.image;
      const p = pool.get(g.image)!;
      if (region !== "Dünya") assert.equal(p.region, region);
      assert.equal(g.answer, undefined);
      if ((turn + i) % 9 === 0) {
        t.mock.timers.tick(30001);
        g = await call(1, "state");
      } else
        for (let j = 1; j <= capacity; j++) {
          const x = await call(j, "loaded", { round: turn });
          assert.equal(x.image, g.image);
          g = x;
        }
      assert.equal(g.loading, false);
      assert.equal(g.until - g.now, settings.seconds * 1000);
      const expire = (turn + i) % 7 === 0;
      const n = expire ? capacity - 1 : capacity;
      for (let j = 1; j <= n; j++) {
        const guess = j === 1 ? p.point : [j, 10 * j];
        g = await call(j, "guess", { round: turn, guess });
        if (j < capacity) {
          assert.equal(g.answer, undefined);
          assert.ok(g.players.every((q: any) => !q.guess));
          if (j === 1) {
            await call(j, "guess", { round: turn, guess }, 400);
            assert.deepEqual((await call(j, "join")).ownPin, guess);
          }
        }
      }
      if (expire) {
        timeouts++;
        t.mock.timers.tick(settings.seconds * 1000 + 1);
        g = await call(1, "state");
        assert.equal(g.players.at(-1).points, 0);
      }
      assert.deepEqual(g.answer, p.point);
      if (n) assert.equal(g.players[0].points, 5000);
      if (turn < rounds) {
        assert.equal(g.phase, "result");
        t.mock.timers.tick(9001);
        g = await call(1, "state");
      }
    }
    assert.equal(g.phase, "end");
    assert.equal((await call(1, "home")).active, undefined);
  }
  assert.equal(configs.size, 165);
  assert.equal((await call(1, "home")).stats.games, 5);
  console.log({
    matches: configs.size,
    roundCount,
    calls,
    timeouts,
    locations: used.size,
  });
});
