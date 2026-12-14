import { test } from "node:test";
import assert from "node:assert/strict";
import { createClient } from "@libsql/client";
import express from "express";
import { once } from "node:events";
import { registerKapinator } from "../src/server/kapinator";
import {
  questions,
  decide,
  nextProfileQuestions,
  initialProfileOrder,
  questionCategory, IB_QUESTION_GAP,
  normalizeProfileAnswers,
  PROFILE_LIMIT,
  PROFILE_BASE,
  MAX_GAME_TURNS,
  encodeProfile, decodeProfile, newEvidence,
  type Person,
  responseFor,
  type Turn,
} from "../src/shared/kapinator";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const samples: Person[] = [{"name":"Test-A","answers":[0,1,4,4,4,4,0,1,3,4,4,0,1,4,4,4,0,0,1,0]},{"name":"Test-B","answers":[4,4,0,0,0,0,4,4,4,0,1,4,4,4,0,0,4,4,4,4]},{"name":"Test-C","answers":[4,0,4,4,4,0,4,4,1,4,0,4,0,1,4,0,4,0,4,0]},{"name":"Test-D","answers":[0,4,0,0,4,4,0,0,4,0,4,0,4,0,0,4,0,4,0,4]}];
const fullProfile = (value: number) => questions.map((_, i) => i < PROFILE_LIMIT ? value : -1);

test("1000 unique questions, legacy indices, adaptive batches and 100-answer limit", () => {
  assert.equal(questions.length, 1000);
  assert.equal(new Set(questions).size, 1000);
  const legacy = normalizeProfileAnswers(Array(20).fill(4));
  assert.equal(legacy[19], 4);
  assert.equal(decodeProfile(JSON.stringify(Array(20).fill(4)))[19], -1);
  assert.equal(decodeProfile(encodeProfile(legacy))[19], 4);
  assert.ok(questions.includes("Bu kişi Mathematics HL dersi alıyor mu?"));
  assert.equal(legacy[20], -1);
  assert.equal(responseFor({ name: "Test", answers: legacy }, 20), 2);
  const selected = initialProfileOrder(legacy);
  assert.equal(selected.length, PROFILE_BASE);
  const values = normalizeProfileAnswers(Array(PROFILE_BASE).fill(4));
  const similar = { name: "Test", answers: [...values] };
  similar.answers[950] = 4;
  similar.answers[970] = 0;
  const first = nextProfileQuestions([similar], values, selected);
  assert.equal(first.length, 20);
  assert.ok(first.includes(950) && first.includes(970));
  const next = nextProfileQuestions([similar], values, [...selected, ...first]);
  assert.equal(new Set([...selected, ...first, ...next]).size, PROFILE_LIMIT);
  assert.ok(next.every(i => i >= PROFILE_BASE && i < questions.length));
  assert.deepEqual(nextProfileQuestions([], values, [...selected, ...first, ...next]), []);
});

test("profile and play mix categories without consecutive IB questions", () => {
  const values = normalizeProfileAnswers([]);
  const courseSpacing = (indices: number[]) => {
    for (let i=0;i<indices.length;i++) if (questionCategory(indices[i]) === "ib") {
      assert.ok(indices.slice(Math.max(0,i-IB_QUESTION_GAP),i).every(x=>questionCategory(x)!=="ib"));
    }
  };
  const signatures = new Set<string>();
  const starts = new Set<number>();
  for (let seed=1;seed<=50;seed++) {
    const base=initialProfileOrder(values,seed);
    assert.equal(new Set(base).size,PROFILE_BASE);
    signatures.add(base.join(","));
    const first=nextProfileQuestions([],values,base);
    const next=nextProfileQuestions([],values,[...base,...first]);
    const combined=[...base,...first,...next];
    assert.equal(new Set(combined).size,PROFILE_LIMIT);
    courseSpacing(combined);
    const a={name:"A",answers:fullProfile(4)},b={name:"B",answers:fullProfile(0)};
    const h:Turn[]=[];
    for (let n=0;n<12;n++) {
      const step=decide([a,b],h,[],seed);
      if (step.guess) break;
      if (!h.length) starts.add(step.index);
      assert.ok(!h.some(t=>t.index===step.index));
      h.push({index:step.index,value:2});
    }
    courseSpacing(h.map(t=>t.index));
    assert.ok(new Set(h.map(t=>questionCategory(t.index))).size>=3);
  }
  assert.ok(signatures.size>1);
  assert.ok(starts.size>1);
});
test("trial converges without repeats and abstains with no evidence", () => {
  for (const p of samples) {
    const history: Turn[] = [];
    for (let i = 0; i < MAX_GAME_TURNS + 1; i++) {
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
test("rejected guesses continue and only missing definite answers are learned", () => {
  const a = {name:"A",answers:fullProfile(4)};
  const b = {name:"B",answers:fullProfile(0)};
  const history: Turn[] = [0,1,2].map(index => ({index,value:4}));
  // Exploration at the fourth turn is intentional; a fresh unknown is learned only on confirmation.
  history.push({index:100,value:4});
  const first = decide([a,b],history);
  assert.deepEqual(first.guess,["A"]);
  const continued = decide([a,b],history,[{name:"A",at:history.length}]);
  assert.ok(continued.index !== undefined);
  assert.ok(!history.some(t => t.index === continued.index));
  assert.deepEqual(newEvidence(a,history),[{index:100,value:4}]);
  assert.deepEqual(newEvidence(a,[{index:100,value:2},{index:101,value:3},{index:1,value:0}]),[]);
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
    answers: fullProfile(4),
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
          answers: fullProfile(0),
        })
      ).status,
      200,
    );
    const selected = initialProfileOrder([]);
    const partial = normalizeProfileAnswers(Array(PROFILE_BASE).fill(4));
    const batch = await send("profile/questions", 3, { answers: partial, selected });
    assert.equal(batch.status, 200);
    assert.equal((await batch.json()).indices.length, 20);
    assert.equal((await send("profile/questions", 3, { answers: partial, selected: [...selected, 0] })).status, 400);
    assert.equal((await send("profile", 3, { ...profile, name: "Invalid", answers: questions.map(() => 4) })).status, 400);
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
            history: [0, 1, 2, 100].map((index) => ({ index, value: 4 })),
          })
        ).json()
      ).guess,
      ["Ece"],
    );
    const history = [0,1,2,100].map(index => ({index,value:4}));
    const confirmation = await send("confirm",3,{history,name:"Ece",confirmed:true});
    assert.equal(confirmation.status,200);
    assert.equal((await confirmation.json()).queued,1);
    const target = await (await send("status",1)).json();
    assert.deepEqual(target.pending,[{index:100,value:4}]);
    assert.equal(target.answers[100],-1);
    assert.equal((await send("review",3,{index:100,accept:true})).status,404);
    assert.equal((await send("review",1,{index:100,accept:true})).status,200);
    assert.equal((await (await send("status",1)).json()).answers[100],4);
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
