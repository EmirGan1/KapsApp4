import { registerAmong } from "./among";
import type { Express, Request } from "express";
import type { Client } from "@libsql/client";
import { randomInt, randomBytes } from "node:crypto";
import atlas from "./guesserAtlas.json";

type Point = [number, number];
type Place = { region: string; city: string; image: string; point: Point };
type Player = {
  id: number;
  name: string;
  total: number;
  loaded?: boolean;
  guess?: Point;
  km?: number;
  points?: number;
  left?: boolean;
  delta?: number;
};
type Room = {
  publicId?: string;
  hostSeen: number;
  code: string;
  host: number;
  players: Player[];
  solo: boolean;
  ranked: boolean;
  region: string;
  rounds: number;
  seconds: number;
  move: boolean;
  capacity: number;
  round: number;
  phase: "lobby" | "play" | "result" | "end";
  until: number;
  touched: number;
  place?: Place;
  seen: Set<string>;
  cities: string[];
  busy?: boolean;
  loading?: boolean;
};
const places: Place[] = atlas.flatMap(([region, city, items]) =>
  (items as (string | number)[][]).map(([image, x, y]) => ({
    region: String(region),
    city: String(city),
    image: String(image),
    point: [Number(y), Number(x)] as Point,
  })),
);
export function distance([a, b]: Point, [x, y]: Point) {
  const d = Math.PI / 180;
  return (
    12742 *
    Math.asin(
      Math.sqrt(
        Math.min(
          1,
          Math.sin(((x - a) * d) / 2) ** 2 +
            Math.cos(a * d) *
              Math.cos(x * d) *
              Math.sin(((y - b) * d) / 2) ** 2,
        ),
      ),
    )
  );
}
export function choose(
  pool: Place[],
  seen: Set<string>,
  recent: string[],
  lastCities: string[],
) {
  const fresh = pool.filter((p) => !seen.has(p.image));
  const preferred = fresh.filter((p) => !recent.includes(p.image));
  const available = preferred.length ? preferred : fresh;
  const distinct = available.filter((p) => !lastCities.includes(p.city));
  const candidates = distinct.length ? distinct : available;
  if (!candidates.length) throw Error("Bu bölgede yeterli konum yok.");
  return candidates[randomInt(candidates.length)];
}
export function registerGuesser(
  app: Express,
  db: Client,
  auth: (req: Request) => Promise<any>,
) {
  registerAmong(app, auth);
  const rooms = new Map<string, Room>();
  const active = new Map<number, string>();
  const listed = (r: Room) =>
    !!r.publicId &&
    !r.solo &&
    r.phase === "lobby" &&
    r.players.length < r.capacity &&
    Date.now() - r.hostSeen < 45000;
  const openRooms = () =>
    Array.from(rooms.values())
      .reverse()
      .filter(listed)
      .map((r) => ({
        publicId: r.publicId,
        hostName: r.players.find((p) => p.id === r.host)?.name,
        ranked: r.ranked,
        region: r.region,
        rounds: r.rounds,
        seconds: r.seconds,
        move: r.move,
        capacity: r.capacity,
        count: r.players.length,
      }));
  const counts = Object.fromEntries(
    ["Dünya", ...new Set(places.map((p) => p.region))].map((r) => [
      r,
      places.filter((p) => r === "Dünya" || p.region === r).length,
    ]),
  );
  let savedToken = "";
  let init: Promise<unknown> | undefined;
  const table = () =>
    (init ??= db
      .execute(
        'CREATE TABLE IF NOT EXISTS guesser_stats(id INTEGER PRIMARY KEY, rating INTEGER DEFAULT 1000, games INTEGER DEFAULT 0, recent TEXT DEFAULT "[]")',
      )
      .then(async () => {
        await db.execute(
          "CREATE TABLE IF NOT EXISTS guesser_config (id INTEGER PRIMARY KEY, client_token TEXT NOT NULL)",
        );
        const row = (
          await db.execute("SELECT client_token FROM guesser_config WHERE id=1")
        ).rows[0];
        savedToken = String(row?.client_token || "");
      })
      .catch((e) => {
        init = undefined;
        throw e;
      }));
  async function next(r: Room) {
    const team = r.players.filter((p) => !p.left);
    const history = await db.execute({
      sql:
        "SELECT id,recent FROM guesser_stats WHERE id IN (" +
        team.map(() => "?").join(",") +
        ")",
      args: team.map((p) => p.id),
    });
    const past = team.map(
      (p) =>
        JSON.parse(
          String(
            history.rows.find((x) => Number(x.id) === p.id)?.recent || "[]",
          ),
        ) as string[],
    );
    const pool = places.filter(
      (p) => r.region === "Dünya" || r.region === p.region,
    );
    const last = past.map((h) => h[0]);
    const eligible = pool.filter(
      (p) => !last.includes(p.image) && !r.seen.has(p.image),
    );
    const place = choose(
      eligible.length ? eligible : pool,
      r.seen,
      past.flat(),
      [
        ...r.cities.slice(-1),
        ...places.filter((p) => last.includes(p.image)).map((p) => p.city),
      ],
    );
    await db.batch(
      team.map((p, i) => ({
        sql: "INSERT INTO guesser_stats(id,recent) VALUES(?,?) ON CONFLICT(id) DO UPDATE SET recent=excluded.recent",
        args: [p.id, JSON.stringify([place.image, ...past[i]].slice(0, 30))],
      })),
      "write",
    );
    r.place = place;
    r.seen.add(place.image);
    r.cities.push(place.city);
    r.round++;
    r.phase = "play";
    r.loading = true;
    r.until = Date.now() + 30000;
    for (const p of r.players) {
      delete p.loaded;
      delete p.guess;
      delete p.km;
      delete p.points;
    }
  }
  async function finish(r: Room) {
    if (r.ranked) {
      const rows = (
        await db.execute(
          "SELECT id,rating FROM guesser_stats WHERE id IN (" +
            r.players.map((p) => p.id).join(",") +
            ")",
        )
      ).rows;
      const rating = (p: Player) =>
        Number(rows.find((q) => Number(q.id) === p.id)?.rating ?? 1000);
      const score = (p: Player) => (p.left ? -1 : p.total);
      await db.batch(
        r.players.map((p) => {
          const others = r.players.filter((q) => q !== p);
          p.delta = Math.round(
            (32 *
              others.reduce(
                (n, q) =>
                  n +
                  (0.5 + 0.5 * Math.sign(score(p) - score(q))) -
                  1 / (1 + 10 ** ((rating(q) - rating(p)) / 400)),
                0,
              )) /
              others.length,
          );
          return {
            sql: "UPDATE guesser_stats SET rating=rating+?,games=games+1 WHERE id=?",
            args: [p.delta, p.id],
          };
        }),
        "write",
      );
    }
    r.phase = "end";
    r.until = 0;
    for (const p of r.players)
      if (active.get(p.id) === r.code) active.delete(p.id);
  }
  async function advance(r: Room) {
    const team = r.players.filter((p) => !p.left);
    if (r.loading) {
      if (
        team.every((p) => p.loaded) ||
        Date.now() >= r.until ||
        team.length < (r.solo ? 1 : 2)
      ) {
        r.loading = false;
        r.until = Date.now() + r.seconds * 1000;
      } else return;
    }
    if (
      r.phase === "play" &&
      (Date.now() >= r.until ||
        team.every((p) => p.guess) ||
        (!r.solo && team.length < 2))
    ) {
      for (const p of r.players) {
        p.km = p.guess ? distance(p.guess, r.place!.point) : undefined;
        p.points =
          p.km === undefined ? 0 : Math.round(5000 * Math.exp(-p.km / 1500));
        p.total += p.points;
      }
      r.phase = "result";
      r.until = Date.now() + 9000;
    }
    if (r.phase === "result") {
      if (r.round >= r.rounds || team.length < (r.solo ? 1 : 2))
        await finish(r);
      else if (Date.now() >= r.until) await next(r);
    }
  }
  setInterval(() => {
    for (const [code, r] of rooms) {
      if (r.busy) continue;
      if (r.phase === "end" || r.phase === "lobby") {
        if (Date.now() - r.touched > 1800000) {
          rooms.delete(code);
          for (const p of r.players)
            if (active.get(p.id) === code) active.delete(p.id);
        }
      } else if (Date.now() >= r.until) {
        r.busy = true;
        advance(r)
          .catch(() => {
            r.until = Date.now() + 5000;
          })
          .finally(() => {
            r.busy = false;
          });
      }
    }
  }, 1000).unref();
  app.post("/api/guesser", async (req, res) => {
    res.set("Cache-Control", "no-store");
    let lock: Room | undefined;
    try {
      const u = await auth(req);
      if (!u) return res.sendStatus(401);
      await table();
      const id = Number(u.id),
        me: Player = { id, name: String(u.username), total: 0 };
      const b = req.body || {},
        op = b.op,
        envToken = process.env.MAPILLARY_CLIENT_TOKEN?.trim(),
        token = envToken || savedToken,
        canConfigure =
          !envToken &&
          Number(u.is_admin) === 1 &&
          me.name.toLowerCase() === "emirgan";
      const fail = (error: string) => res.status(400).json({ error });
      if (op === "configure") {
        if (!canConfigure)
          return res.status(403).json({ error: "Bu ayar için yetkin yok." });
        const key =
          typeof b.clientToken === "string" ? b.clientToken.trim() : "";
        if (!/^MLY[|][0-9]{5,24}[|][a-zA-Z0-9_-]{20,128}$/.test(key))
          return fail(
            "Mapillary panelinden Access Token değerinin tamamını kopyala.",
          );
        await db.execute({
          sql: "INSERT INTO guesser_config(id,client_token) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET client_token=excluded.client_token",
          args: [key],
        });
        savedToken = key;
        return res.json({ saved: true });
      }
      if (op === "rooms") return res.json({ rooms: openRooms() });
      if (op === "home") {
        const leaders = (
          await db.execute(
            "SELECT username,rating,games FROM guesser_stats s JOIN users u ON s.id=u.id WHERE games>0 ORDER BY rating DESC,games DESC LIMIT 10",
          )
        ).rows;
        const stats = (
          await db.execute({
            sql: "SELECT rating,games FROM guesser_stats WHERE id=?",
            args: [id],
          })
        ).rows[0];
        return res.json({
          counts,
          rooms: openRooms(),
          leaders,
          stats,
          active: active.get(id),
          configured: !!token,
          canConfigure,
        });
      }
      if (!token) return fail("Sunucuda MAPILLARY_CLIENT_TOKEN ayarlanmalı.");
      let r = rooms.get(String(b.code).toUpperCase());
      if (op === "join" && b.publicId !== undefined) {
        r = Array.from(rooms.values()).find(
          (room) => listed(room) && room.publicId === b.publicId,
        );
        if (!r) return fail("Oda doldu veya artık açık değil.");
      }
      if (op === "create") {
        if (active.has(id)) return fail("Önce açık odana dön.");
        if (rooms.size >= 500) return fail("Odalar dolu.");
        const solo = !!b.solo,
          ranked = !solo && !!b.ranked;
        const region = ranked ? "Dünya" : String(b.region);
        const rounds = ranked ? 5 : Number(b.rounds),
          seconds = ranked ? 90 : Number(b.seconds),
          capacity = solo ? 1 : Number(b.capacity);
        if (
          ![1, 3, 5, 7, 10].includes(rounds) ||
          ![30, 60, 90, 120, 180, 300].includes(seconds) ||
          ![1, 2, 4, 6, 8, 12].includes(capacity) ||
          (!solo && capacity < 2) ||
          !(counts[region] >= rounds + capacity)
        )
          return fail("Bölge veya ayarlar uygun değil. Daha az tur seç.");
        let code: string;
        do {
          code = randomBytes(4).toString("hex").toUpperCase();
        } while (rooms.has(code));
        r = {
          code,
          host: id,
          hostSeen: Date.now(),
          publicId:
            !solo && b.isPublic === true
              ? randomBytes(12).toString("hex")
              : undefined,
          players: [me],
          solo,
          ranked,
          region,
          rounds,
          seconds,
          capacity,
          move: ranked || !!b.move,
          round: 0,
          phase: "lobby",
          until: 0,
          touched: Date.now(),
          seen: new Set(),
          cities: [],
        };
        rooms.set(code, r);
        active.set(id, code);
      }
      if (!r) return fail("Oda bulunamadı.");
      if (r.busy) return res.status(409).json({ error: "Oda güncelleniyor." });
      lock = r;
      r.busy = true;
      let p = r.players.find((p) => p.id === id);
      if (op === "join" && !p) {
        if (
          active.has(id) ||
          r.phase !== "lobby" ||
          r.players.length >= r.capacity
        )
          return fail("Oda dolu, maç başladı veya zaten başka odadasın.");
        r.players.push(me);
        active.set(id, r.code);
        p = me;
      }
      if (!p || p.left) return fail("Odaya katılamadın.");
      r.touched = Date.now();
      if (id === r.host) r.hostSeen = r.touched;
      if (op === "leave" && r.phase !== "end") {
        if (r.phase === "lobby") {
          r.players = r.players.filter((q) => q !== p);
          if (!r.players.length) rooms.delete(r.code);
          else if (r.host === id) {
            r.host = r.players[0].id;
            r.hostSeen = Date.now();
          }
        } else p.left = true;
        active.delete(id);
        await advance(r);
        return res.json({ left: true });
      }
      if (op === "start" || (op === "create" && r.solo)) {
        if (
          r.host !== id ||
          r.phase !== "lobby" ||
          (!r.solo && r.players.length < 2)
        )
          return fail("Başlatmak için en az iki oyuncu gerekli.");
        await next(r);
      }
      if (op === "loaded" && r.loading && b.round === r.round) p.loaded = true;
      if (op === "guess") {
        const g = b.guess;
        if (
          r.loading ||
          r.phase !== "play" ||
          Date.now() >= r.until ||
          b.round !== r.round ||
          p.guess ||
          !Array.isArray(g) ||
          g.length !== 2 ||
          !g.every(Number.isFinite) ||
          Math.abs(g[0]) > 90 ||
          Math.abs(g[1]) > 180
        )
          return fail("Tahmin geçersiz veya süre doldu.");
        p.guess = g as Point;
      }
      await advance(r);
      const {
        seen,
        cities,
        place,
        busy,
        touched,
        hostSeen,
        players,
        ...publicRoom
      } = r;
      res.json({
        ...publicRoom,
        me: id,
        now: Date.now(),
        players: players.map(({ guess, ...q }) => ({
          ...q,
          ready: !!guess,
          guess: r.phase === "play" ? undefined : guess,
        })),
        ...(r.phase === "play"
          ? { image: place?.image, token, ownPin: p.guess }
          : { answer: place?.point }),
      });
    } catch (e) {
      res.status(500).json({ error: "Oda güncellenemedi. Tekrar dene." });
    } finally {
      if (lock) lock.busy = false;
    }
  });
}
