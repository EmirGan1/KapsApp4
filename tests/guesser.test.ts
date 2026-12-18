import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import { createClient } from "@libsql/client";
import { registerGuesser, choose, distance } from "../src/server/guesser";
import atlas from "../src/server/guesserAtlas.json";

test("geodesic distance and exclusions", () => {
  assert.equal(distance([0, 0], [0, 0]), 0);
  assert.ok(Math.abs(distance([0, 179], [0, -179]) - 222.39) < 0.1);
  const pool = ["a", "b", "c", "d"].map((image) => ({
    image,
    city: image,
    point: [1, 2] as [number, number],
    region: "x",
  }));
  for (let i = 0; i < 100; i++)
    assert.equal(choose(pool, new Set(["a"]), ["b"], ["c"]).image, "d");
  const ids = atlas.flatMap((row) => (row[2] as any[]).map((x) => x[0]));
  assert.equal(ids.length, new Set(ids).size);
});
test("rooms, private guesses, server scoring, ranked forfeits and reconnect", async (t) => {
  const db = createClient({ url: "file::memory:" });
  await db.execute("CREATE TABLE users(id INTEGER PRIMARY KEY,username TEXT)");
  await db.execute("INSERT INTO users VALUES(1,'A'),(2,'B'),(3,'C')");
  delete process.env.MAPILLARY_CLIENT_TOKEN;
  const app = express();
  app.use(express.json());
  registerGuesser(app, db, async (req) =>
    req.headers.user
      ? {
          id: Number(req.headers.user),
          username: req.headers.user === "1" ? "Emirgan" : "B",
          is_admin: 1,
        }
      : null,
  );
  const srv = app.listen(0, "127.0.0.1");
  await new Promise((resolve) => srv.once("listening", () => resolve(true)));
  t.after(() => {
    srv.close();
    db.close();
  });
  let code = "";
  async function call(user: number, op: string, params = {}, status = 200) {
    const resp = await fetch(
      "http://127.0.0.1:" + (srv.address() as any).port + "/api/guesser",
      {
        method: "POST",
        headers: { user: String(user), "Content-Type": "application/json" },
        body: JSON.stringify({ op, code, ...params }),
      },
    );
    const x = await resp.json();
    assert.equal(resp.status, status, JSON.stringify(x));
    return x;
  }
  const clientToken = "MLY|123456|" + "x".repeat(32);
  assert.equal((await call(1, "home")).configured, false);
  await call(2, "configure", { clientToken }, 403);
  await call(1, "configure", { clientToken: "secret" }, 400);
  await call(1, "configure", { clientToken });
  const setup = await call(2, "home");
  assert.equal(setup.configured, true);
  assert.equal(JSON.stringify(setup).includes(clientToken), false);
  const settings = {
    region: "Türkiye",
    rounds: 1,
    capacity: 2,
    seconds: 60,
    move: true,
  };
  for (const ranked of [false, true]) {
    const open = await call(1, "create", {
      ...settings,
      ranked,
      isPublic: true,
    });
    code = open.code;
    const list = (await call(2, "home")).rooms;
    assert.equal(list.length, 1);
    assert.equal(list[0].ranked, ranked);
    assert.equal(list[0].code, undefined);
    assert.equal(list[0].hostName, "Emirgan");
    const publicId = list[0].publicId;
    code = "";
    assert.equal((await call(2, "join", { publicId })).code, open.code);
    assert.deepEqual((await call(3, "rooms")).rooms, []);
    await call(3, "join", { publicId }, 400);
    code = open.code;
    await call(2, "leave");
    assert.equal((await call(3, "rooms")).rooms.length, 1);
    await call(1, "leave");
    await call(3, "join", { publicId }, 400);
  }
  code = (await call(1, "create", { ...settings, capacity: 4, isPublic: true }))
    .code;
  await call(2, "join");
  await call(1, "start");
  assert.deepEqual((await call(3, "rooms")).rooms, []);
  await call(2, "leave");
  code = (await call(1, "create", settings)).code;
  assert.deepEqual((await call(3, "rooms")).rooms, []);
  await call(3, "join", { publicId: "invalid" }, 400);
  await call(2, "join");
  await call(3, "join", {}, 400);
  await call(2, "start", {}, 400);
  const g = await call(1, "start");
  assert.equal(g.image, (await call(2, "state")).image);
  assert.equal(g.answer, undefined);
  await call(3, "state", {}, 400);
  await call(1, "guess", { guess: [91, 0], round: 1 }, 400);
  assert.equal((await call(1, "loaded", { round: 1 })).loading, true);
  assert.equal((await call(2, "loaded", { round: 1 })).loading, false);
  const [_, lon, lat] = atlas
    .flatMap((row) => row[2] as any[])
    .find((x) => x[0] === g.image);
  await call(1, "guess", { guess: [lat, lon], round: 1 });
  await call(1, "guess", { guess: [0, 0], round: 1 }, 400);
  assert.deepEqual((await call(1, "join")).ownPin, [lat, lon]);
  const peer = await call(2, "state");
  assert.equal(peer.ownPin, undefined);
  assert.equal(peer.players[0].guess, undefined);
  const final = await call(2, "guess", { guess: [0, 0], round: 1 });
  assert.equal(final.players[0].total, 5000);
  assert.equal(final.phase, "end");
  const solo = await call(1, "create", { ...settings, solo: true });
  assert.notEqual(solo.image, g.image);
  code = solo.code;
  await call(1, "leave");
  code = (await call(1, "create", { ...settings, ranked: true })).code;
  await call(2, "join");
  assert.equal((await call(1, "start")).rounds, 5);
  await call(2, "leave");
  assert.equal((await call(1, "state")).phase, "end");
  const home = await call(1, "home");
  assert.equal(home.stats.rating, 1016);
  assert.equal(home.leaders.length, 2);
});

import {
  clickHeading,
  destinations,
} from "../src/components/guesserNavigation";
test("street headings, intersections, short routes and fallback steps", () => {
  const ids = Array.from({ length: 20 }, (_, i) => String(i));
  const frame = {
    id: "10",
    compassAngle: 0,
    spatialEdges: { cached: true, edges: [] },
    sequenceEdges: { cached: true, edges: [] },
  };
  assert.equal(clickHeading(355, 60, 500, 1000, 600), 355);
  assert.ok(clickHeading(355, 60, 900, 1000, 600) < 60);
  assert.deepEqual(destinations(frame, ids, "next", 5), ["15", "13", "11"]);
  assert.equal(destinations(frame, ids, 180, 5)[0], "5");
  assert.equal(destinations(frame, ids, "next", 10)[0], "19");
  assert.deepEqual(destinations({ ...frame, id: "19" }, ids, "next", 5), []);
  const branch = {
    source: "10",
    target: "side",
    data: { direction: 9, worldMotionAzimuth: 0 },
  };
  assert.deepEqual(
    destinations(
      { ...frame, spatialEdges: { cached: true, edges: [branch] } },
      ids,
      90,
      5,
    ),
    ["side"],
  );
});

test("144 measured street moves in both directions, independent of camera mounting", () => {
  const ids = Array.from({ length: 49 }, (_, i) => String(i));
  const frame = {
    id: "24",
    compassAngle: 270,
    spatialEdges: { cached: true, edges: [] },
    sequenceEdges: { cached: true, edges: [] },
  };
  let cases = 0;
  for (const heading of [0, 45, 90, 135, 180, 225, 270, 315]) {
    for (const gap of [2, 4, 9]) {
      const points = new Map<string, [number, number]>();
      ids.forEach((id, i) =>
        points.set(id, [
          ((i - 24) * gap * Math.sin((heading * Math.PI) / 180)) / 111195,
          ((i - 24) * gap * Math.cos((heading * Math.PI) / 180)) / 111195,
        ]),
      );
      for (const sign of [-1, 1])
        for (const [step, m] of [
          [1, 5],
          [5, 30],
          [10, 60],
        ]) {
          const [target] = destinations(
            frame,
            ids,
            (heading + (sign < 0 ? 180 : 0)) % 360,
            step,
            points,
          );
          assert.equal(Math.sign(+target - 24), sign);
          assert.ok(
            Math.abs(Math.abs(+target - 24) * gap - Math.min(24 * gap, m)) <=
              gap / 2 + 0.01,
          );
          cases++;
        }
    }
  }
  assert.equal(cases, 144);
});
test("known capture gaps and identical GPS points are skipped", () => {
  const ids = ["a", "b", "c", "d"];
  const frame = {
    id: "a",
    compassAngle: 0,
    spatialEdges: { cached: true, edges: [] },
    sequenceEdges: { cached: true, edges: [] },
  };
  const points = new Map<string, [number, number]>([
    ["a", [1, 1]],
    ["b", [1, 1]],
    ["c", [1, 1.00027]],
    ["d", [1, 1.01]],
  ]);
  assert.equal(destinations(frame, ids, "next", 5, points)[0], "c");
  assert.deepEqual(
    destinations({ ...frame, id: "c" }, ids, "next", 5, points),
    [],
  );
});

import { guesserStyle, english } from "../src/components/guesserMap";
test("all place, road and water labels prefer English and exclude bilingual name fields", () => {
  const labels = guesserStyle().layers.filter((l) => l.type === "symbol");
  assert.ok(labels.length >= 7);
  for (const l of labels)
    if (l.type === "symbol")
      assert.deepEqual(l.layout?.["text-field"], english);
  assert.deepEqual(english, [
    "coalesce",
    ["get", "name:en"],
    ["get", "name_en"],
    ["get", "name:latin"],
    "",
  ]);
});
