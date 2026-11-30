import crypto from "crypto";
import type { Express, Request, Response } from "express";
import type { Server } from "socket.io";
import { resolveAyvalikUser } from "./ayvalikAuth";
import {
  DRAW_MANAGER_USERNAME,
  DRAW_STARTER_USERNAMES,
  NEW_YEAR_DRAW_KEY,
  NEW_YEAR_DRAW_PARTICIPANTS,
  NEW_YEAR_DRAW_TIMING,
  type NewYearDrawAssignableUser,
  type NewYearDrawParticipantPublic,
  type NewYearDrawPublicState,
  type NewYearDrawRevealResult,
  type NewYearDrawStartedEvent,
  type NewYearDrawStatus,
} from "../shared/newYearDraw";

export interface NewYearDrawUser {
  id: number;
  username: string;
  avatar?: string | null;
  color?: string | null;
  is_admin?: number;
}

export type NewYearDrawUserResolver = (req: Request) => Promise<NewYearDrawUser | null>;

interface DemoSessionState {
  demoId: string;
  startedAt: string;
  startedAtMs: number;
  participants: Array<{ id: number; fullName: string; displayOrder: number }>;
  /** Map participantId -> partnerParticipantId (kept strictly in server memory, never broadcast) */
  partnerByParticipantId: Map<number, number>;
}

const normalizeUsername = (username: unknown): string =>
  String(username || "").trim().toLowerCase();

export const isNewYearDrawManager = (username: unknown): boolean =>
  normalizeUsername(username) === DRAW_MANAGER_USERNAME;

export const canStartNewYearDraw = (username: unknown): boolean =>
  (DRAW_STARTER_USERNAMES as readonly string[]).includes(normalizeUsername(username));

/**
 * Cryptographically secure Fisher-Yates shuffle using crypto.randomInt.
 */
export function cryptoShuffle<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Generates N/2 strictly unique, fair, reciprocal pairs using CSPRNG.
 * Guarantees:
 *  - No self-pairings (a !== b)
 *  - Every participant belongs to exact 1 pair
 *  - Reciprocal symmetry (A <-> B)
 *  - Normalized order (a < b)
 */
export function generateCryptographicReciprocalPairs(
  participantIds: readonly number[],
): Array<[number, number]> {
  const uniqueIds = Array.from(new Set(participantIds));
  if (uniqueIds.length !== participantIds.length) {
    throw new Error("Katılımcı listesinde mükerrer kimlik tespit edildi.");
  }
  if (uniqueIds.length < 2 || uniqueIds.length % 2 !== 0) {
    throw new Error("Eşleştirme için çift sayıda katılımcı gereklidir.");
  }

  const shuffled = cryptoShuffle(uniqueIds);
  const pairs: Array<[number, number]> = [];
  const seen = new Set<number>();

  for (let i = 0; i < shuffled.length; i += 2) {
    const first = shuffled[i];
    const second = shuffled[i + 1];
    if (first === second || seen.has(first) || seen.has(second)) {
      throw new Error("Eşleştirme bütünlüğü doğrulanamadı.");
    }
    seen.add(first);
    seen.add(second);
    pairs.push(first < second ? [first, second] : [second, first]);
  }

  if (pairs.length !== uniqueIds.length / 2 || seen.size !== uniqueIds.length) {
    throw new Error("Tüm katılımcılar eksiksiz eşleştirilemedi.");
  }
  return pairs;
}

export async function initNewYearDrawTables(client: any): Promise<void> {
  await client.execute(`
    CREATE TABLE IF NOT EXISTS new_year_draw_meta (
      draw_key TEXT PRIMARY KEY,
      status TEXT NOT NULL DEFAULT 'waiting',
      started_by_user_id INTEGER,
      started_by_username TEXT,
      started_at TEXT,
      started_at_ms INTEGER,
      completed_at TEXT,
      assignments_locked INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS new_year_draw_participants (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_key TEXT NOT NULL DEFAULT 'yilbasi_2026',
      full_name TEXT NOT NULL,
      display_order INTEGER NOT NULL,
      user_id INTEGER,
      assigned_at TEXT,
      assigned_by TEXT,
      revealed_at TEXT,
      UNIQUE(draw_key, full_name)
    )
  `);

  await client.execute(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_nyd_participant_user
    ON new_year_draw_participants(draw_key, user_id)
    WHERE user_id IS NOT NULL
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS new_year_draw_pairs (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_key TEXT NOT NULL DEFAULT 'yilbasi_2026',
      participant_a_id INTEGER NOT NULL,
      participant_b_id INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(draw_key, participant_a_id),
      UNIQUE(draw_key, participant_b_id),
      CHECK(participant_a_id < participant_b_id)
    )
  `);

  await client.execute(`
    CREATE TABLE IF NOT EXISTS new_year_draw_audit (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      draw_key TEXT NOT NULL DEFAULT 'yilbasi_2026',
      action TEXT NOT NULL,
      actor_user_id INTEGER,
      actor_username TEXT,
      details_json TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Ensure singleton draw meta exists
  await client.execute({
    sql: `INSERT OR IGNORE INTO new_year_draw_meta (draw_key, status, assignments_locked) VALUES (?, 'waiting', 0)`,
    args: [NEW_YEAR_DRAW_KEY],
  });

  // Seed all 24 participants in a cryptographically randomized display_order (only when missing)
  const existingRes = await client.execute({
    sql: `SELECT full_name FROM new_year_draw_participants WHERE draw_key = ?`,
    args: [NEW_YEAR_DRAW_KEY],
  });
  const existingNames = new Set<string>(
    (existingRes.rows || []).map((r: any) => String(r.full_name)),
  );

  if (existingNames.size === 0) {
    // Ensure randomized order never accidentally equals the exact input list order
    let randomizedNames = cryptoShuffle(NEW_YEAR_DRAW_PARTICIPANTS);
    if (randomizedNames.every((name, idx) => name === NEW_YEAR_DRAW_PARTICIPANTS[idx])) {
      randomizedNames = [...randomizedNames.slice(1), randomizedNames[0]];
    }

    for (let i = 0; i < randomizedNames.length; i++) {
      await client.execute({
        sql: `INSERT OR IGNORE INTO new_year_draw_participants (draw_key, full_name, display_order) VALUES (?, ?, ?)`,
        args: [NEW_YEAR_DRAW_KEY, randomizedNames[i], i],
      });
    }
  } else {
    // Safety net: if any official name is missing, insert it cleanly at the end without disturbing existing order
    let nextOrder = existingNames.size;
    for (const fullName of NEW_YEAR_DRAW_PARTICIPANTS) {
      if (!existingNames.has(fullName)) {
        await client.execute({
          sql: `INSERT OR IGNORE INTO new_year_draw_participants (draw_key, full_name, display_order) VALUES (?, ?, ?)`,
          args: [NEW_YEAR_DRAW_KEY, fullName, nextOrder++],
        });
      }
    }
  }
}

async function logAudit(
  client: any,
  action: string,
  actor: NewYearDrawUser | null,
  details?: Record<string, unknown>,
): Promise<void> {
  try {
    await client.execute({
      sql: `INSERT INTO new_year_draw_audit (draw_key, action, actor_user_id, actor_username, details_json)
            VALUES (?, ?, ?, ?, ?)`,
      args: [
        NEW_YEAR_DRAW_KEY,
        action,
        actor ? actor.id : null,
        actor ? actor.username : null,
        details ? JSON.stringify(details) : null,
      ],
    });
  } catch (err) {
    console.error("[NewYearDraw] Audit log error:", err);
  }
}

async function getAndReconcileMeta(client: any, io?: Server) {
  const res = await client.execute({
    sql: `SELECT * FROM new_year_draw_meta WHERE draw_key = ? LIMIT 1`,
    args: [NEW_YEAR_DRAW_KEY],
  });
  let meta = res.rows?.[0];
  if (!meta) {
    await initNewYearDrawTables(client);
    const retry = await client.execute({
      sql: `SELECT * FROM new_year_draw_meta WHERE draw_key = ? LIMIT 1`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    meta = retry.rows?.[0];
  }

  // If the server restarted mid-animation or timer elapsed, reconcile drawing -> completed cleanly
  if (
    meta &&
    String(meta.status) === "drawing" &&
    Number(meta.started_at_ms || 0) > 0 &&
    Date.now() - Number(meta.started_at_ms) >= NEW_YEAR_DRAW_TIMING.totalDurationMs
  ) {
    const completedAt = new Date().toISOString();
    const upd = await client.execute({
      sql: `UPDATE new_year_draw_meta
            SET status = 'completed', completed_at = COALESCE(completed_at, ?), updated_at = CURRENT_TIMESTAMP
            WHERE draw_key = ? AND status = 'drawing'`,
      args: [completedAt, NEW_YEAR_DRAW_KEY],
    });
    if ((upd.rowsAffected || 0) > 0) {
      await logAudit(client, "official_draw_completed", null, { completedAt });
      io?.emit("new_year_draw:completed", {
        drawKey: NEW_YEAR_DRAW_KEY,
        status: "completed",
        completedAt,
      });
    }
    const refreshed = await client.execute({
      sql: `SELECT * FROM new_year_draw_meta WHERE draw_key = ? LIMIT 1`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    meta = refreshed.rows?.[0] || meta;
  }

  return meta;
}

export async function buildPublicDrawState(
  client: any,
  user: NewYearDrawUser,
  io?: Server,
): Promise<NewYearDrawPublicState> {
  const meta = await getAndReconcileMeta(client, io);
  const viewerIsEmirgan = isNewYearDrawManager(user.username);
  const viewerCanStart = canStartNewYearDraw(user.username);

  const partRes = await client.execute({
    sql: `SELECT p.id, p.full_name, p.display_order, p.user_id, p.revealed_at,
                 u.username AS assigned_username, u.avatar AS assigned_avatar, u.color AS assigned_color
          FROM new_year_draw_participants p
          LEFT JOIN users u ON u.id = p.user_id
          WHERE p.draw_key = ?
          ORDER BY p.display_order ASC, p.id ASC`,
    args: [NEW_YEAR_DRAW_KEY],
  });

  let assignedCount = 0;
  let myParticipantId: number | null = null;
  let myParticipantName: string | null = null;
  let hasRevealed = false;

  const participants: NewYearDrawParticipantPublic[] = (partRes.rows || []).map((row: any) => {
    const uid = row.user_id != null ? Number(row.user_id) : null;
    const isAssigned = uid !== null && uid > 0 && Boolean(row.assigned_username);
    if (isAssigned) assignedCount++;

    const isCurrentUser = uid !== null && uid === Number(user.id);
    if (isCurrentUser) {
      myParticipantId = Number(row.id);
      myParticipantName = String(row.full_name);
      hasRevealed = Boolean(row.revealed_at);
    }

    const base: NewYearDrawParticipantPublic = {
      id: Number(row.id),
      fullName: String(row.full_name),
      displayOrder: Number(row.display_order),
      isAssigned,
      isCurrentUser,
    };

    // Only emirgan receives account assignment metadata for the management panel.
    // Pairing data is NEVER attached here for anyone (not even emirgan).
    if (viewerIsEmirgan) {
      base.assignedUserId = isAssigned ? uid : null;
      base.assignedUsername = isAssigned ? String(row.assigned_username) : null;
      base.assignedAvatar = isAssigned && row.assigned_avatar ? String(row.assigned_avatar) : null;
      base.assignedColor = isAssigned && row.assigned_color ? String(row.assigned_color) : null;
    }

    return base;
  });

  const status = (String(meta?.status || "waiting") as NewYearDrawStatus);

  return {
    drawKey: NEW_YEAR_DRAW_KEY,
    status,
    participantCount: participants.length,
    assignedCount,
    allAssigned: participants.length === NEW_YEAR_DRAW_PARTICIPANTS.length && assignedCount === participants.length,
    assignmentsLocked: Number(meta?.assignments_locked || 0) === 1 || status !== "waiting",
    startedAt: meta?.started_at ? String(meta.started_at) : null,
    startedAtMs: meta?.started_at_ms != null ? Number(meta.started_at_ms) : null,
    completedAt: meta?.completed_at ? String(meta.completed_at) : null,
    startedByUsername: meta?.started_by_username ? String(meta.started_by_username) : null,
    serverNowMs: Date.now(),
    timing: {
      countdownMs: NEW_YEAR_DRAW_TIMING.countdownMs,
      stepIntervalMs: NEW_YEAR_DRAW_TIMING.stepIntervalMs,
      totalDurationMs: NEW_YEAR_DRAW_TIMING.totalDurationMs,
    },
    participants,
    viewer: {
      userId: Number(user.id),
      username: String(user.username),
      isEmirgan: viewerIsEmirgan,
      canManageParticipants: viewerIsEmirgan,
      canStartDraw: viewerCanStart,
      canRunDemo: viewerIsEmirgan,
      myParticipantId,
      myParticipantName,
      hasRevealed,
    },
  };
}

export function registerNewYearDrawRoutes(
  app: Express,
  client: any,
  io?: Server,
  customResolver?: NewYearDrawUserResolver,
): void {
  const resolveUser: NewYearDrawUserResolver =
    customResolver ||
    (async (req: Request) => {
      const u = await resolveAyvalikUser(req, client);
      return u
        ? {
            id: Number(u.id),
            username: String(u.username),
            avatar: u.avatar ? String(u.avatar) : null,
            color: u.color ? String(u.color) : null,
            is_admin: Number(u.is_admin || 0),
          }
        : null;
    });

  // In-memory lock against simultaneous official draw triggers + isolated ephemeral demo state
  let officialStartInFlight = false;
  let completionTimer: ReturnType<typeof setTimeout> | null = null;
  const demoSessionsByUserId = new Map<number, DemoSessionState>();

  const scheduleOfficialCompletion = (delayMs: number) => {
    if (completionTimer) clearTimeout(completionTimer);
    completionTimer = setTimeout(async () => {
      try {
        const completedAt = new Date().toISOString();
        const upd = await client.execute({
          sql: `UPDATE new_year_draw_meta
                SET status = 'completed', completed_at = COALESCE(completed_at, ?), updated_at = CURRENT_TIMESTAMP
                WHERE draw_key = ? AND status = 'drawing'`,
          args: [completedAt, NEW_YEAR_DRAW_KEY],
        });
        if ((upd.rowsAffected || 0) > 0) {
          await logAudit(client, "official_draw_completed", null, { completedAt });
          io?.emit("new_year_draw:completed", {
            drawKey: NEW_YEAR_DRAW_KEY,
            status: "completed",
            completedAt,
          });
        }
      } catch (err) {
        console.error("[NewYearDraw] Completion finalize error:", err);
      }
    }, Math.max(200, delayMs));
    if (typeof completionTimer.unref === "function") {
      completionTimer.unref();
    }
  };

  // ---------------------------------------------------------------------------
  // 1. GET PUBLIC DRAW STATE (Zero partner/pairing data ever leaves server)
  // ---------------------------------------------------------------------------
  app.get("/api/new-year-draw/state", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Bu sayfayı görüntülemek için giriş yapmanız gerekiyor." });
      }
      const state = await buildPublicDrawState(client, user, io);
      return res.json(state);
    } catch (err: any) {
      console.error("[NewYearDraw] GET /state error:", err);
      return res.status(500).json({ error: "Çekiliş durumu yüklenemedi." });
    }
  });

  // ---------------------------------------------------------------------------
  // 2. GET SEARCHABLE KAPSAPP ACCOUNTS (Exclusively emirgan)
  // ---------------------------------------------------------------------------
  app.get("/api/new-year-draw/users", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
      }
      if (!isNewYearDrawManager(user.username)) {
        return res.status(403).json({ error: "Katılımcı hesap yönetimine yalnızca emirgan erişebilir." });
      }

      const q = String(req.query.q || "").trim().toLowerCase();
      const usersRes = await client.execute({
        sql: `SELECT u.id, u.username, u.avatar, u.color,
                     p.id AS assigned_participant_id, p.full_name AS assigned_participant_name
              FROM users u
              LEFT JOIN new_year_draw_participants p
                ON p.user_id = u.id AND p.draw_key = ?
              WHERE COALESCE(u.isBanned, 0) = 0
                AND COALESCE(u.is_banned, 0) = 0
                AND COALESCE(u.status, 'approved') = 'approved'
              ORDER BY LOWER(u.username) ASC`,
        args: [NEW_YEAR_DRAW_KEY],
      });

      const list: NewYearDrawAssignableUser[] = (usersRes.rows || [])
        .map((r: any) => ({
          id: Number(r.id),
          username: String(r.username),
          avatar: r.avatar ? String(r.avatar) : null,
          color: r.color ? String(r.color) : null,
          assignedParticipantId: r.assigned_participant_id != null ? Number(r.assigned_participant_id) : null,
          assignedParticipantName: r.assigned_participant_name ? String(r.assigned_participant_name) : null,
        }))
        .filter((u: NewYearDrawAssignableUser) =>
          !q ||
          u.username.toLowerCase().includes(q) ||
          (u.assignedParticipantName && u.assignedParticipantName.toLowerCase().includes(q)),
        );

      return res.json({ users: list });
    } catch (err: any) {
      console.error("[NewYearDraw] GET /users error:", err);
      return res.status(500).json({ error: "Kullanıcı listesi alınamadı." });
    }
  });

  // ---------------------------------------------------------------------------
  // 3. ASSIGN / UNASSIGN PARTICIPANT TO KAPSAPP ACCOUNT (Exclusively emirgan)
  // ---------------------------------------------------------------------------
  app.post("/api/new-year-draw/assign", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
      }
      if (!isNewYearDrawManager(user.username)) {
        return res.status(403).json({ error: "Katılımcı eşleştirmelerini yalnızca emirgan düzenleyebilir." });
      }

      const meta = await getAndReconcileMeta(client, io);
      if (Number(meta?.assignments_locked || 0) === 1 || String(meta?.status) !== "waiting") {
        return res.status(409).json({
          error: "Resmi çekiliş başlatıldıktan sonra katılımcı hesap atamaları kilitlenir ve değiştirilemez.",
        });
      }

      const participantId = Number(req.body?.participantId);
      const rawUserId =
        req.body?.userId !== undefined ? req.body.userId : req.body?.assignedUserId;
      const targetUserId =
        rawUserId === null || rawUserId === undefined || rawUserId === ""
          ? null
          : Number(rawUserId);

      if (!Number.isInteger(participantId) || participantId <= 0) {
        return res.status(400).json({ error: "Geçerli bir katılımcı seçmelisiniz." });
      }

      const participantRes = await client.execute({
        sql: `SELECT id, full_name FROM new_year_draw_participants WHERE id = ? AND draw_key = ? LIMIT 1`,
        args: [participantId, NEW_YEAR_DRAW_KEY],
      });
      if (!participantRes.rows?.length) {
        return res.status(404).json({ error: "Katılımcı bulunamadı." });
      }
      const participantName = String(participantRes.rows[0].full_name);

      if (targetUserId === null) {
        await client.execute({
          sql: `UPDATE new_year_draw_participants
                SET user_id = NULL, assigned_at = NULL, assigned_by = NULL
                WHERE id = ? AND draw_key = ?`,
          args: [participantId, NEW_YEAR_DRAW_KEY],
        });
        await logAudit(client, "unassign", user, { participantId, participantName });
      } else {
        if (!Number.isInteger(targetUserId) || targetUserId <= 0) {
          return res.status(400).json({ error: "Geçerli bir kullanıcı hesabı seçmelisiniz." });
        }

        const targetUserRes = await client.execute({
          sql: `SELECT id, username FROM users
                WHERE id = ?
                  AND COALESCE(isBanned, 0) = 0
                  AND COALESCE(is_banned, 0) = 0
                  AND COALESCE(status, 'approved') = 'approved'
                LIMIT 1`,
          args: [targetUserId],
        });
        if (!targetUserRes.rows?.length) {
          return res.status(404).json({ error: "Seçilen KapsApp hesabı bulunamadı veya aktif değil." });
        }
        const targetUsername = String(targetUserRes.rows[0].username);

        // Prevent duplicate account assignments
        const dupRes = await client.execute({
          sql: `SELECT id, full_name FROM new_year_draw_participants
                WHERE draw_key = ? AND user_id = ? AND id != ? LIMIT 1`,
          args: [NEW_YEAR_DRAW_KEY, targetUserId, participantId],
        });
        if (dupRes.rows?.length) {
          return res.status(409).json({
            error: `@${targetUsername} hesabı zaten "${String(dupRes.rows[0].full_name)}" katılımcısına atanmış.`,
          });
        }

        await client.execute({
          sql: `UPDATE new_year_draw_participants
                SET user_id = ?, assigned_at = ?, assigned_by = ?
                WHERE id = ? AND draw_key = ?`,
          args: [targetUserId, new Date().toISOString(), user.username, participantId, NEW_YEAR_DRAW_KEY],
        });
        await logAudit(client, "assign", user, {
          participantId,
          participantName,
          assignedUserId: targetUserId,
          assignedUsername: targetUsername,
        });
      }

      const updatedState = await buildPublicDrawState(client, user, io);
      // Broadcast only sanitized assignment count update (no sensitive user mapping or pairings)
      io?.emit("new_year_draw:assignments_updated", {
        drawKey: NEW_YEAR_DRAW_KEY,
        assignedCount: updatedState.assignedCount,
        participantCount: updatedState.participantCount,
        allAssigned: updatedState.allAssigned,
      });

      return res.json(updatedState);
    } catch (err: any) {
      if (String(err?.message || "").includes("UNIQUE")) {
        return res.status(409).json({ error: "Bu hesap zaten başka bir katılımcıya atanmış." });
      }
      console.error("[NewYearDraw] POST /assign error:", err);
      return res.status(500).json({ error: "Hesap ataması kaydedilemedi." });
    }
  });

  // ---------------------------------------------------------------------------
  // 4. START OFFICIAL DRAW (Exclusively emirgan or ugur, one-time atomic)
  // ---------------------------------------------------------------------------
  app.post("/api/new-year-draw/start", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
      }
      if (!canStartNewYearDraw(user.username)) {
        return res.status(403).json({
          error: "Resmi yılbaşı çekilişini yalnızca yetkili yöneticiler (emirgan veya ugur) başlatabilir.",
        });
      }

      if (officialStartInFlight) {
        return res.status(409).json({ error: "Çekiliş şu anda başlatılıyor, lütfen bekleyin." });
      }
      officialStartInFlight = true;

      try {
        const meta = await getAndReconcileMeta(client, io);
        if (String(meta?.status) !== "waiting") {
          return res.status(409).json({
            error: "Resmi yılbaşı çekilişi daha önce gerçekleştirildi ve yeniden başlatılamaz.",
          });
        }

        // Verify no pairs already exist
        const existingPairsRes = await client.execute({
          sql: `SELECT COUNT(*) AS cnt FROM new_year_draw_pairs WHERE draw_key = ?`,
          args: [NEW_YEAR_DRAW_KEY],
        });
        if (Number(existingPairsRes.rows?.[0]?.cnt || 0) > 0) {
          return res.status(409).json({
            error: "Resmi çekiliş eşleşmeleri zaten kaydedilmiş.",
          });
        }

        // Validate ALL 24 participants have valid, unique, active KapsApp accounts
        const partRes = await client.execute({
          sql: `SELECT p.id, p.full_name, p.user_id, u.id AS valid_user_id
                FROM new_year_draw_participants p
                LEFT JOIN users u
                  ON u.id = p.user_id
                 AND COALESCE(u.isBanned, 0) = 0
                 AND COALESCE(u.is_banned, 0) = 0
                 AND COALESCE(u.status, 'approved') = 'approved'
                WHERE p.draw_key = ?
                ORDER BY p.display_order ASC, p.id ASC`,
          args: [NEW_YEAR_DRAW_KEY],
        });

        const rows = partRes.rows || [];
        if (rows.length !== NEW_YEAR_DRAW_PARTICIPANTS.length) {
          return res.status(400).json({
            error: `Katılımcı listesi eksik (${rows.length}/${NEW_YEAR_DRAW_PARTICIPANTS.length}).`,
          });
        }

        const unassignedNames: string[] = [];
        const seenUserIds = new Set<number>();
        const participantIds: number[] = [];

        for (const r of rows) {
          const pid = Number(r.id);
          const uid = r.valid_user_id != null ? Number(r.valid_user_id) : null;
          if (!uid || uid <= 0) {
            unassignedNames.push(String(r.full_name));
            continue;
          }
          if (seenUserIds.has(uid)) {
            return res.status(409).json({
              error: "Mükerrer hesap ataması tespit edildi. Her katılımcıya benzersiz bir hesap atanmalıdır.",
            });
          }
          seenUserIds.add(uid);
          participantIds.push(pid);
        }

        if (unassignedNames.length > 0) {
          return res.status(400).json({
            error: `Tüm 24 katılımcıya geçerli hesap atanmadan resmi çekiliş başlatılamaz (${unassignedNames.length} katılımcı eksik).`,
            missingCount: unassignedNames.length,
          });
        }

        // Generate 12 cryptographically secure reciprocal pairs
        const pairs = generateCryptographicReciprocalPairs(participantIds);
        const startedAtMs = Date.now();
        const startedAt = new Date(startedAtMs).toISOString();

        // Atomic write transaction: lock meta, insert all 12 pairs, record audit
        const tx = await client.transaction("write");
        try {
          const lockRes = await tx.execute({
            sql: `UPDATE new_year_draw_meta
                  SET status = 'drawing',
                      started_by_user_id = ?,
                      started_by_username = ?,
                      started_at = ?,
                      started_at_ms = ?,
                      assignments_locked = 1,
                      updated_at = CURRENT_TIMESTAMP
                  WHERE draw_key = ? AND status = 'waiting'`,
            args: [user.id, user.username, startedAt, startedAtMs, NEW_YEAR_DRAW_KEY],
          });

          if ((lockRes.rowsAffected || 0) !== 1) {
            await tx.rollback();
            return res.status(409).json({
              error: "Resmi çekiliş zaten başlatıldı.",
            });
          }

          for (const [aId, bId] of pairs) {
            await tx.execute({
              sql: `INSERT INTO new_year_draw_pairs (draw_key, participant_a_id, participant_b_id)
                    VALUES (?, ?, ?)`,
              args: [NEW_YEAR_DRAW_KEY, aId, bId],
            });
          }

          await tx.execute({
            sql: `INSERT INTO new_year_draw_audit (draw_key, action, actor_user_id, actor_username, details_json)
                  VALUES (?, 'official_draw_started', ?, ?, ?)`,
            args: [
              NEW_YEAR_DRAW_KEY,
              user.id,
              user.username,
              JSON.stringify({ startedAt, startedAtMs, pairCount: pairs.length }),
            ],
          });

          await tx.commit();
        } catch (txErr) {
          try {
            await tx.rollback();
          } catch {
            // ignore rollback error
          }
          throw txErr;
        }

        // Broadcast synchronized ceremony start event — strictly ZERO pairing data!
        const eventPayload: NewYearDrawStartedEvent = {
          drawKey: NEW_YEAR_DRAW_KEY,
          status: "drawing",
          startedAt,
          startedAtMs,
          startedByUsername: user.username,
          timing: {
            countdownMs: NEW_YEAR_DRAW_TIMING.countdownMs,
            stepIntervalMs: NEW_YEAR_DRAW_TIMING.stepIntervalMs,
            totalDurationMs: NEW_YEAR_DRAW_TIMING.totalDurationMs,
          },
        };
        io?.emit("new_year_draw:started", eventPayload);

        scheduleOfficialCompletion(NEW_YEAR_DRAW_TIMING.totalDurationMs);

        const state = await buildPublicDrawState(client, user, io);
        return res.json(state);
      } finally {
        officialStartInFlight = false;
      }
    } catch (err: any) {
      console.error("[NewYearDraw] POST /start error:", err);
      return res.status(500).json({ error: "Resmi çekiliş başlatılırken bir hata oluştu." });
    }
  });

  // ---------------------------------------------------------------------------
  // 5. PRIVATE RESULT REVEAL (Strictly authenticated participant's OWN partner)
  // ---------------------------------------------------------------------------
  app.post("/api/new-year-draw/reveal", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Sonucunuzu görmek için giriş yapmanız gerekiyor." });
      }

      const meta = await getAndReconcileMeta(client, io);
      if (!meta || String(meta.status) === "waiting") {
        return res.status(409).json({ error: "Resmi çekiliş henüz başlamadı." });
      }

      const elapsedMs = meta.started_at_ms ? Date.now() - Number(meta.started_at_ms) : 0;
      const animationFinished =
        String(meta.status) === "completed" || elapsedMs >= NEW_YEAR_DRAW_TIMING.totalDurationMs;

      if (!animationFinished) {
        return res.status(409).json({
          error: "Çekiliş animasyonu tamamlandıktan sonra kendi sonucunuzu açabilirsiniz.",
        });
      }

      // Resolve participant STRICTLY from the authenticated user's own account ID
      const myRes = await client.execute({
        sql: `SELECT id, full_name, revealed_at FROM new_year_draw_participants
              WHERE draw_key = ? AND user_id = ? LIMIT 1`,
        args: [NEW_YEAR_DRAW_KEY, user.id],
      });

      if (!myRes.rows?.length) {
        return res.status(403).json({
          error: "Hesabınız bu yılbaşı çekilişinde bir katılımcıyla eşleştirilmemiş.",
        });
      }

      const myParticipant = myRes.rows[0];
      const myParticipantId = Number(myParticipant.id);
      const myFullName = String(myParticipant.full_name);

      // Explicitly block any attempt to request another participant's slot
      if (
        req.body?.participantId !== undefined &&
        req.body?.participantId !== null &&
        Number(req.body.participantId) !== myParticipantId
      ) {
        return res.status(403).json({
          error: "Yalnızca kendi isminizin altındaki gizli kutuyu açabilirsiniz.",
        });
      }

      // Query ONLY the single pair containing this user's own participant ID
      const pairRes = await client.execute({
        sql: `SELECT participant_a_id, participant_b_id
              FROM new_year_draw_pairs
              WHERE draw_key = ? AND (participant_a_id = ? OR participant_b_id = ?)
              LIMIT 1`,
        args: [NEW_YEAR_DRAW_KEY, myParticipantId, myParticipantId],
      });

      if (!pairRes.rows?.length) {
        return res.status(404).json({ error: "Eşleşme kaydı bulunamadı." });
      }

      const row = pairRes.rows[0];
      const partnerId =
        Number(row.participant_a_id) === myParticipantId
          ? Number(row.participant_b_id)
          : Number(row.participant_a_id);

      const partnerRes = await client.execute({
        sql: `SELECT id, full_name FROM new_year_draw_participants
              WHERE draw_key = ? AND id = ? LIMIT 1`,
        args: [NEW_YEAR_DRAW_KEY, partnerId],
      });

      if (!partnerRes.rows?.length) {
        return res.status(404).json({ error: "Eşleşilen katılımcı bulunamadı." });
      }

      const revealedAt = myParticipant.revealed_at
        ? String(myParticipant.revealed_at)
        : new Date().toISOString();

      if (!myParticipant.revealed_at) {
        await client.execute({
          sql: `UPDATE new_year_draw_participants SET revealed_at = ? WHERE id = ? AND draw_key = ?`,
          args: [revealedAt, myParticipantId, NEW_YEAR_DRAW_KEY],
        });
        await logAudit(client, "private_reveal", user, { participantId: myParticipantId });
      }

      const result: NewYearDrawRevealResult = {
        myParticipantId,
        myFullName,
        partnerParticipantId: Number(partnerRes.rows[0].id),
        partnerFullName: String(partnerRes.rows[0].full_name),
        messageTr: "Yılbaşı Çekilişindeki Eşin!",
        revealedAt,
      };

      res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
      return res.json(result);
    } catch (err: any) {
      console.error("[NewYearDraw] POST /reveal error:", err);
      return res.status(500).json({ error: "Sonuç açılırken bir hata oluştu." });
    }
  });

  // ---------------------------------------------------------------------------
  // 6. EXCLUSIVE DEMO MODE (Exclusively emirgan, isolated in-memory, NO broadcast)
  // ---------------------------------------------------------------------------
  app.post("/api/new-year-draw/demo/start", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
      }
      if (!isNewYearDrawManager(user.username)) {
        return res.status(403).json({ error: "Deneme çekilişi yalnızca emirgan tarafından kullanılabilir." });
      }

      // Read current participant list (read-only) to simulate exact 24 names & randomized order
      const partRes = await client.execute({
        sql: `SELECT id, full_name, display_order FROM new_year_draw_participants
              WHERE draw_key = ?
              ORDER BY display_order ASC, id ASC`,
        args: [NEW_YEAR_DRAW_KEY],
      });

      const participants = (partRes.rows || []).map((r: any) => ({
        id: Number(r.id),
        fullName: String(r.full_name),
        displayOrder: Number(r.display_order),
      }));

      const pairs = generateCryptographicReciprocalPairs(participants.map((p: any) => p.id));
      const partnerByParticipantId = new Map<number, number>();
      for (const [a, b] of pairs) {
        partnerByParticipantId.set(a, b);
        partnerByParticipantId.set(b, a);
      }

      const demoId = `demo_${crypto.randomBytes(8).toString("hex")}`;
      const startedAtMs = Date.now();
      const startedAt = new Date(startedAtMs).toISOString();

      // Stored strictly in isolated ephemeral memory; NEVER persisted to DB or broadcast to clients!
      demoSessionsByUserId.set(user.id, {
        demoId,
        startedAt,
        startedAtMs,
        participants,
        partnerByParticipantId,
      });

      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        demoId,
        isDemo: true,
        startedAt,
        startedAtMs,
        serverNowMs: Date.now(),
        participants,
        timing: {
          countdownMs: NEW_YEAR_DRAW_TIMING.countdownMs,
          stepIntervalMs: NEW_YEAR_DRAW_TIMING.stepIntervalMs,
          totalDurationMs: NEW_YEAR_DRAW_TIMING.totalDurationMs,
        },
      });
    } catch (err: any) {
      console.error("[NewYearDraw] POST /demo/start error:", err);
      return res.status(500).json({ error: "Deneme çekilişi başlatılamadı." });
    }
  });

  app.post("/api/new-year-draw/demo/reveal", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
      }
      if (!isNewYearDrawManager(user.username)) {
        return res.status(403).json({ error: "Deneme çekilişi yalnızca emirgan tarafından kullanılabilir." });
      }

      const demo = demoSessionsByUserId.get(user.id);
      if (!demo) {
        return res.status(404).json({ error: "Aktif bir deneme çekilişi bulunamadı." });
      }

      const participantId = Number(req.body?.participantId);
      const participant = demo.participants.find((p) => p.id === participantId);
      if (!participant) {
        return res.status(400).json({ error: "Geçerli bir deneme katılımcısı seçin." });
      }

      const partnerId = demo.partnerByParticipantId.get(participant.id);
      const partner = demo.participants.find((p) => p.id === partnerId);
      if (!partner) {
        return res.status(404).json({ error: "Deneme eşleşmesi bulunamadı." });
      }

      const result: NewYearDrawRevealResult = {
        myParticipantId: participant.id,
        myFullName: participant.fullName,
        partnerParticipantId: partner.id,
        partnerFullName: partner.fullName,
        messageTr: "Yılbaşı Çekilişindeki Eşin! (Demo)",
        revealedAt: new Date().toISOString(),
        isDemo: true,
      };

      res.setHeader("Cache-Control", "no-store, private");
      return res.json(result);
    } catch (err: any) {
      console.error("[NewYearDraw] POST /demo/reveal error:", err);
      return res.status(500).json({ error: "Deneme sonucu açılamadı." });
    }
  });

  app.post("/api/new-year-draw/demo/reset", async (req: Request, res: Response) => {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
    if (!isNewYearDrawManager(user.username)) {
      return res.status(403).json({ error: "Yetkiniz yok." });
    }
    demoSessionsByUserId.delete(user.id);
    return res.json({ ok: true });
  });
}
