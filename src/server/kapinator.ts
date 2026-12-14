import type { Express, Request } from "express";
import type { Client } from "@libsql/client";
import {
  decide, questions, gameQuestions, nextProfileQuestions, normalizeProfileAnswers,
  PROFILE_BASE, PROFILE_LIMIT, MAX_GAME_TURNS, UNANSWERED,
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
          !(
            (a.length === 20 && a.every(answer)) ||
            (a.length === questions.length &&
              a.every((x) => x === UNANSWERED || answer(x)) &&
              a.filter(answer).length === PROFILE_LIMIT)
          ) ||
          a.filter((x) => answer(x) && x !== 2).length < 8
        )
          return res
            .status(400)
            .json({
              error:
                "2–24 karakterlik isim, onay ve en az 8 belirgin yanıt gerekli.",
            });
        const result = await db.execute({
          sql: `INSERT INTO kapinator_profiles(user_id,name,name_key,answers)
          SELECT ?,?,?,? WHERE (SELECT open FROM kapinator_settings WHERE id=1)=1
          ON CONFLICT(user_id) DO UPDATE SET name=excluded.name,name_key=excluded.name_key,answers=excluded.answers`,
          args: [
            user.id,
            name,
            name.toLocaleLowerCase("tr"),
            JSON.stringify(a),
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
          sql: "SELECT p.name,p.answers" + eligible + " AND p.user_id<>?",
          args: [user.id],
        });
        return res.json({
          indices: nextProfileQuestions(
            players.rows.map(p => ({
              name: String(p.name),
              answers: normalizeProfileAnswers(JSON.parse(String(p.answers))),
            })),
            a, selected,
          ),
        });
      } else if (route === "POST /play") {
        const h = body.history;
        if (
          !Array.isArray(h) ||
          h.length > MAX_GAME_TURNS ||
          !h.every(
            (t) =>
              t &&
              Number.isInteger(t.index) &&
              t.index >= 0 &&
              t.index < gameQuestions.length &&
              answer(t.value),
          ) ||
          new Set(h.map((t) => t.index)).size !== h.length
        )
          return res.status(400).json({ error: "Geçersiz tur." });
        const players = await db.execute("SELECT p.name,p.answers" + eligible);
        if (players.rows.length < 2)
          return res
            .status(409)
            .json({ error: "Oyun için iki farklı kayıt gerekli." });
        return res.json(
          decide(
            players.rows.map((p) => ({
              name: String(p.name),
              answers: JSON.parse(String(p.answers)),
            })),
            h,
          ),
        );
      } else if (route !== "GET /status") return res.sendStatus(404);
      const state = await db.execute({
        sql: `SELECT open,(SELECT COUNT(*)${eligible}) AS total,
        (SELECT name FROM kapinator_profiles WHERE user_id=?) AS mine,
        (SELECT answers FROM kapinator_profiles WHERE user_id=?) AS answers FROM kapinator_settings WHERE id=1`,
        args: [user.id, user.id],
      });
      const row = state.rows[0];
      return res.json({
        owner,
        open: !!row.open,
        total: Number(row.total),
        mine: row.mine,
        answers: row.answers ? JSON.parse(String(row.answers)) : null,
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
