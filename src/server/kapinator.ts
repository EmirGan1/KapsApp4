import type { Express, Request } from "express";
import type { Client } from "@libsql/client";
import {
  decide, questions, gameQuestions, nextProfileQuestions,
  PROFILE_BASE, PROFILE_LIMIT, MAX_GAME_TURNS, UNANSWERED,
  encodeProfile, decodeProfile, newEvidence, type Rejection, type Turn,
} from "../shared/kapinator";
const answer = (n: unknown) =>
  Number.isInteger(n) && Number(n) >= 0 && Number(n) <= 4;
const clean = (s: string) => s.normalize("NFC").trim().replace(/ +/g, " ");
export function registerKapinator(
  app: Express,
  db: Client,
  auth: (req: Request) => Promise<any>,
) {
  let ready: Promise<unknown> | undefined;
  const base = "/api/kapinator";
  const eligible =
    " FROM kapinator_profiles p JOIN users u ON u.id=p.user_id WHERE COALESCE(u.is_banned,0)=0 AND COALESCE(u.isBanned,0)=0 AND COALESCE(u.status,'approved')='approved'";
  const current = " AND json_extract(p.answers,'$.version')=3";
  const playersFor = async () => (await db.execute("SELECT p.user_id,p.name,p.answers" + eligible + current)).rows.map(p => ({
    id: Number(p.user_id), name: String(p.name), answers: decodeProfile(p.answers),
  }));
  function validHistory(h: any): h is Turn[] {
    return Array.isArray(h) && h.length <= MAX_GAME_TURNS &&
      h.every(t => t && Number.isInteger(t.index) && t.index >= 0 && t.index < gameQuestions.length && answer(t.value)) &&
      new Set(h.map(t => t.index)).size === h.length;
  }
  function validRejections(r: any, length: number): r is Rejection[] {
    return Array.isArray(r) && r.length <= MAX_GAME_TURNS &&
      r.every((x,i) => x && typeof x.name === "string" && x.name.length <= 24 &&
        Number.isInteger(x.at) && x.at >= 0 && x.at <= length && (!i || x.at >= r[i-1].at)) &&
      new Set(r.map(x => x.name)).size === r.length;
  }
  app.use(base, async (req, res) => {
    res.setHeader("Cache-Control", "private, no-store");
    try {
      const user = await auth(req);
      if (!user) return res.status(401).json({ error: "Oturum açmalısın." });
      const owner = String(user.username).toLowerCase() === "emirgan";
      ready ??= db
        .batch(
          [
            "CREATE TABLE IF NOT EXISTS kapinator_profiles(user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,name TEXT NOT NULL,name_key TEXT UNIQUE NOT NULL,answers TEXT NOT NULL)",
            "CREATE TABLE IF NOT EXISTS kapinator_settings(id INTEGER PRIMARY KEY,open INTEGER NOT NULL)",
            "INSERT OR IGNORE INTO kapinator_settings VALUES(1,1)",
            "CREATE TABLE IF NOT EXISTS kapinator_pending_v3(user_id INTEGER NOT NULL REFERENCES kapinator_profiles(user_id) ON DELETE CASCADE,question INTEGER NOT NULL,value INTEGER NOT NULL,PRIMARY KEY(user_id,question))",
          ],
          "write",
        )
        .catch((e) => {
          ready = undefined;
          throw e;
        });
      await ready;
      const route = req.method + " " + req.path;
      const body = req.body ?? {};
      if (route === "POST /settings") {
        if (!owner) return res.sendStatus(403);
        if (typeof body.open !== "boolean") return res.sendStatus(400);
        await db.execute({
          sql: "UPDATE kapinator_settings SET open=? WHERE id=1",
          args: [Number(body.open)],
        });
      } else if (route === "DELETE /profile") {
        await db.execute({sql:"DELETE FROM kapinator_pending_v3 WHERE user_id=?",args:[user.id]});
        await db.execute({
          sql: "DELETE FROM kapinator_profiles WHERE user_id=?",
          args: [user.id],
        });
      } else if (route === "POST /profile") {
        const name = typeof body.name === "string" ? clean(body.name) : "";
        const a = body.answers;
        if (
          !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ._-]{1,23}$/u.test(name) ||
          body.consent !== true ||
          !Array.isArray(a) ||
          a.length !== questions.length ||
          !a.every((x) => x === UNANSWERED || answer(x)) ||
          a.filter(answer).length !== PROFILE_LIMIT ||
          a.filter((x) => answer(x) && x !== 2).length < 8
        )
          return res
            .status(400)
            .json({
              error:
                "2–24 karakterlik isim, onay ve en az 8 belirgin yanıt gerekli.",
            });
        const previous = await db.execute({sql:"SELECT answers FROM kapinator_profiles WHERE user_id=?",args:[user.id]});
        const old = decodeProfile(previous.rows[0]?.answers);
        const merged = a.map((v: number, i: number) => v === UNANSWERED ? old[i] : v);
        const result = await db.execute({
          sql: `INSERT INTO kapinator_profiles(user_id,name,name_key,answers)
          SELECT ?,?,?,? WHERE (SELECT open FROM kapinator_settings WHERE id=1)=1
          ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key,answers=excluded.answers`,
          args: [
            user.id,
            name,
            name.toLocaleLowerCase("tr"),
            encodeProfile(merged),
          ],
        });
        if (!result.rowsAffected)
          return res.status(409).json({ error: "Tanıtım kapalı." });
      } else if (route === "POST /profile/questions") {
        const { answers: a, selected } = body;
        if (
          !Array.isArray(a) || a.length !== questions.length ||
          !a.every((x) => x === UNANSWERED || answer(x)) ||
          !Array.isArray(selected) || selected.length < PROFILE_BASE ||
          selected.length >= PROFILE_LIMIT ||
          new Set(selected).size !== selected.length ||
          !selected.every((i) => Number.isInteger(i) && i >= 0 && i < questions.length && answer(a[i]))
        ) return res.status(400).json({ error: "Geçersiz tanıtım soruları." });
        const players = await db.execute({
          sql: "SELECT p.name,p.answers" + eligible + current + " AND p.user_id<>?",
          args: [user.id],
        });
        return res.json({
          indices: nextProfileQuestions(
            players.rows.map(p => ({
              name: String(p.name),
              answers: decodeProfile(p.answers),
            })),
            a, selected,
          ),
        });
      } else if (route === "POST /play" || route === "POST /confirm") {
        const h = body.history, rejected = body.rejected ?? [], seed = body.seed ?? 0;
        if (!Number.isInteger(seed) || seed < 0 || seed > 4294967295 ||
            !validHistory(h) || !validRejections(rejected,h.length))
          return res.status(400).json({error:"Geçersiz tur."});
        const players = await playersFor();
        if (players.length < 2) return res.status(409).json({error:"Oyun için iki güncel kayıt gerekli."});
        const step = decide(players,h,rejected,seed);
        if (route === "POST /play") return res.json(step);
        if (body.confirmed !== true || typeof body.name !== "string" ||
            step.guess?.length !== 1 || step.guess[0] !== body.name)
          return res.status(400).json({error:"Önce tahmini doğrula."});
        const person = players.find(p => p.name === body.name)!;
        const proposed = newEvidence(person,h);
        let queued = 0;
        for (const t of proposed) {
          const result = await db.execute({
            sql:"INSERT OR IGNORE INTO kapinator_pending_v3(user_id,question,value) SELECT user_id,?,? FROM kapinator_profiles WHERE user_id=?",
            args:[t.index,t.value,person.id],
          });
          queued += result.rowsAffected;
        }
        return res.json({queued});
      } else if (route === "POST /review") {
        const index = body.index;
        if (!Number.isInteger(index) || index < 0 || index >= questions.length || typeof body.accept !== "boolean")
          return res.status(400).json({error:"Geçersiz onay."});
        const row = (await db.execute({sql:"SELECT p.answers,q.value FROM kapinator_profiles p JOIN kapinator_pending_v3 q ON q.user_id=p.user_id WHERE p.user_id=? AND q.question=?",args:[user.id,index]})).rows[0];
        if (!row) return res.status(404).json({error:"Öneri bulunamadı."});
        const a = decodeProfile(row.answers);
        if (body.accept && a[index] === UNANSWERED && answer(row.value)) {
          a[index] = Number(row.value);
          // Optimistic comparison prevents overwriting concurrent self-edits.
          const result = await db.execute({sql:"UPDATE kapinator_profiles SET answers=? WHERE user_id=? AND answers=?",args:[encodeProfile(a),user.id,String(row.answers)]});
          if (!result.rowsAffected) return res.status(409).json({error:"Profil değişti; tekrar dene."});
        }
        await db.execute({sql:"DELETE FROM kapinator_pending_v3 WHERE user_id=? AND question=?",args:[user.id,index]});
      } else if (route !== "GET /status") return res.sendStatus(404);
      const state = await db.execute({
        sql: `SELECT open,(SELECT COUNT(*)${eligible}${current}) AS total,
        (SELECT name FROM kapinator_profiles WHERE user_id=?) AS mine,
        (SELECT answers FROM kapinator_profiles WHERE user_id=?) AS answers FROM kapinator_settings WHERE id=1`,
        args: [user.id, user.id],
      });
      const row = state.rows[0];
      const pending = await db.execute({sql:"SELECT question,value FROM kapinator_pending_v3 WHERE user_id=? ORDER BY question LIMIT 60",args:[user.id]});
      return res.json({
        owner,
        open: !!row.open,
        total: Number(row.total),
        mine: row.mine,
        answers: row.answers ? decodeProfile(row.answers) : null,
        pending: pending.rows.map(p => ({index:Number(p.question),value:Number(p.value)})),
      });
    } catch (e: any) {
      if (String(e?.message).includes("UNIQUE constraint"))
        return res
          .status(409)
          .json({ error: "Bu oyun adı kullanımda. Başka bir takma ad seç." });
      return res
        .status(500)
        .json({ error: "Kapinatör verilerine erişilemedi. Tekrar dene." });
    }
  });
}
