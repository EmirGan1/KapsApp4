import crypto from "crypto";
import type { Express, Request, Response } from "express";
import type { Server } from "socket.io";
import { resolveAyvalikUser } from "./ayvalikAuth";
import {
  DRAW_MANAGER_USERNAME,
  DRAW_SCHEDULED_TARGET_MS,
  DRAW_STARTER_USERNAMES,
  NEW_YEAR_DRAW_KEY,
  NEW_YEAR_DRAW_PARTICIPANTS,
  generateNewYearDrawShowPlan,
  getNewYearDrawTiming,
  type NewYearDrawAssignableUser,
  type NewYearDrawCountdownTest,
  type NewYearDrawParticipantPublic,
  type NewYearDrawPublicState,
  type NewYearDrawResetEvent,
  type NewYearDrawRevealResult,
  type NewYearDrawShowPlan,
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

/** Uniform random permutation conditioned on having no self assignments.
 * Rejection sampling retains all cycle lengths, including chance two-way matches.
 */
export function generateCryptographicAssignments(ids: readonly number[]): Array<[number, number]> {
  if (ids.length < 2 || new Set(ids).size !== ids.length) {
    throw new Error("En az iki benzersiz katılımcı gereklidir.");
  }
  let recipients: number[];
  do { recipients = cryptoShuffle(ids); }
  while (recipients.some((id, index) => id === ids[index]));
  return ids.map((id, index) => [id, recipients[index]]);
}


function parseShowPlan(raw: unknown): NewYearDrawShowPlan | null {
  if (!raw || typeof raw !== "string") return null;
  try {
    const parsed = JSON.parse(raw);
    if (
      parsed &&
      parsed.version === 1 &&
      Array.isArray(parsed.boxSealTimesMs) &&
      typeof parsed.totalDurationMs === "number" &&
      parsed.totalDurationMs > 0
    ) {
      return parsed as NewYearDrawShowPlan;
    }
    return null;
  } catch {
    return null;
  }
}

function timingFromShowPlan(showPlan: NewYearDrawShowPlan | null, count: number) {
  if (!showPlan) return getNewYearDrawTiming(count);
  const sealSpan = Math.max(
    1000,
    showPlan.totalDurationMs - showPlan.countdownStartMs - showPlan.countdownMs
  );
  return {
    countdownMs: showPlan.countdownMs,
    stepIntervalMs: Math.max(250, Math.round(sealSpan / Math.max(1, count))),
    totalDurationMs: showPlan.totalDurationMs,
  };
}

export async function resetOfficialDrawInternal(
  client: any,
  actor: NewYearDrawUser | null,
  io?: Server,
  reason = "manual_reset"
): Promise<{ deletedNotifications: number; resetAt: string }> {
  const resetAt = new Date().toISOString();
  let deletedNotifications = 0;

  const tx = await client.transaction("write");
  try {
    await tx.execute({
      sql: `INSERT OR REPLACE INTO new_year_draw_control (draw_key, allow_reset) VALUES (?, 1)`,
      args: [NEW_YEAR_DRAW_KEY],
    });

    // Delete all notifications sent by previous official draw(s)
    try {
      const delTracked = await tx.execute({
        sql: `DELETE FROM notifications
              WHERE type = 'new_year_draw_result'
                 OR id IN (
                   SELECT notification_id
                   FROM new_year_draw_result_notifications
                   WHERE draw_key = ?
                 )`,
        args: [NEW_YEAR_DRAW_KEY],
      });
      deletedNotifications = Number(delTracked.rowsAffected || 0);
    } catch {
      // Ignore if notifications table doesn't exist in an isolated schema
    }

    await tx.execute({
      sql: `DELETE FROM new_year_draw_result_notifications WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    await tx.execute({
      sql: `DELETE FROM new_year_draw_recipients WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    await tx.execute({
      sql: `DELETE FROM new_year_draw_pairs WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    await tx.execute({
      sql: `UPDATE new_year_draw_participants SET revealed_at = NULL WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    await tx.execute({
      sql: `UPDATE new_year_draw_meta
            SET status = 'waiting',
                started_by_user_id = NULL,
                started_by_username = NULL,
                started_at = NULL,
                started_at_ms = NULL,
                completed_at = NULL,
                assignments_locked = 0,
                show_plan_json = NULL,
                updated_at = CURRENT_TIMESTAMP
            WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    await tx.execute({
      sql: `UPDATE new_year_draw_control SET allow_reset = 0 WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });

    await tx.execute({
      sql: `INSERT INTO new_year_draw_audit (draw_key, action, actor_user_id, actor_username, details_json)
            VALUES (?, 'official_draw_reset', ?, ?, ?)`,
      args: [
        NEW_YEAR_DRAW_KEY,
        actor ? actor.id : null,
        actor ? actor.username : "system",
        JSON.stringify({ reason, resetAt, deletedNotifications }),
      ],
    });

    await tx.commit();
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // ignore rollback error
    }
    throw err;
  }

  if (io) {
    const resetEvent: NewYearDrawResetEvent = {
      drawKey: NEW_YEAR_DRAW_KEY,
      resetByUsername: actor ? actor.username : "system",
      resetAt,
    };
    io.emit("new_year_draw:reset", resetEvent);
    io.emit("notifications_updated");
  }

  return { deletedNotifications, resetAt };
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

  const columns = await client.execute("PRAGMA table_info(new_year_draw_participants)");
  if (!columns.rows.some((r: any) => r.name === "included")) {
    await client.execute("ALTER TABLE new_year_draw_participants ADD COLUMN included INTEGER NOT NULL DEFAULT 1");
  }
  const metaColumns = await client.execute("PRAGMA table_info(new_year_draw_meta)");
  if (!metaColumns.rows.some((r: any) => r.name === "show_plan_json")) {
    await client.execute("ALTER TABLE new_year_draw_meta ADD COLUMN show_plan_json TEXT");
  }

  await client.execute(`CREATE TABLE IF NOT EXISTS new_year_draw_recipients (
    draw_key TEXT NOT NULL, giver_id INTEGER NOT NULL, recipient_id INTEGER NOT NULL,
    PRIMARY KEY(draw_key,giver_id), UNIQUE(draw_key,recipient_id), CHECK(giver_id <> recipient_id))`);
  // Preserve previously completed draws; never silently redraw existing results.
  await client.execute(`INSERT OR IGNORE INTO new_year_draw_recipients
    SELECT draw_key,participant_a_id,participant_b_id FROM new_year_draw_pairs`);
  await client.execute(`INSERT OR IGNORE INTO new_year_draw_recipients
    SELECT draw_key,participant_b_id,participant_a_id FROM new_year_draw_pairs`);
  await client.execute(`CREATE TABLE IF NOT EXISTS new_year_draw_result_notifications (
    draw_key TEXT NOT NULL,user_id INTEGER NOT NULL,notification_id INTEGER NOT NULL,
    PRIMARY KEY(draw_key,user_id))`);
  await client.execute(`CREATE TABLE IF NOT EXISTS new_year_draw_control (
    draw_key TEXT PRIMARY KEY,
    allow_reset INTEGER NOT NULL DEFAULT 0
  )`);
  await client.execute({
    sql: `INSERT OR IGNORE INTO new_year_draw_control (draw_key, allow_reset) VALUES (?, 0)`,
    args: [NEW_YEAR_DRAW_KEY],
  });
  await client.execute(`CREATE TABLE IF NOT EXISTS new_year_draw_migrations (
    name TEXT PRIMARY KEY,
    applied_at TEXT NOT NULL
  )`);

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
  }

  // Recreate DB-level immutability guards with explicit authorized-reset bypass gate.
  // Any unauthorized direct mutation still aborts; only the authorized reset transaction toggles allow_reset=1.
  for (const trig of [
    "nyd_meta_frozen",
    "nyd_meta_no_delete",
    "nyd_results_no_update",
    "nyd_results_no_delete",
    "nyd_results_insert_guard",
    "nyd_roster_frozen",
    "nyd_roster_no_delete",
    "nyd_roster_no_insert",
  ]) {
    await client.execute(`DROP TRIGGER IF EXISTS ${trig}`);
  }

  await client.execute(`CREATE TRIGGER nyd_meta_frozen BEFORE UPDATE ON new_year_draw_meta
    WHEN NOT EXISTS(SELECT 1 FROM new_year_draw_control c WHERE c.draw_key=OLD.draw_key AND c.allow_reset=1)
      AND (OLD.status <> 'waiting' OR OLD.started_at_ms IS NOT NULL) AND (
      NEW.draw_key IS NOT OLD.draw_key OR NEW.started_at IS NOT OLD.started_at OR
      NEW.started_at_ms IS NOT OLD.started_at_ms OR NEW.started_by_user_id IS NOT OLD.started_by_user_id OR
      NEW.started_by_username IS NOT OLD.started_by_username OR NEW.assignments_locked <> 1 OR
      NEW.status NOT IN ('drawing','completed') OR (OLD.status='completed' AND NEW.status<>'completed') OR
      (OLD.completed_at IS NOT NULL AND NEW.completed_at IS NOT OLD.completed_at))
    BEGIN SELECT RAISE(ABORT,'Official draw is permanently locked'); END`);
  await client.execute(`CREATE TRIGGER nyd_meta_no_delete BEFORE DELETE ON new_year_draw_meta
    WHEN NOT EXISTS(SELECT 1 FROM new_year_draw_control c WHERE c.draw_key=OLD.draw_key AND c.allow_reset=1)
      AND (OLD.status <> 'waiting' OR OLD.started_at_ms IS NOT NULL)
    BEGIN SELECT RAISE(ABORT,'Official draw is permanently locked'); END`);
  for (const operation of ['UPDATE','DELETE']) {
    await client.execute(`CREATE TRIGGER nyd_results_no_${operation.toLowerCase()}
      BEFORE ${operation} ON new_year_draw_recipients
      WHEN NOT EXISTS(SELECT 1 FROM new_year_draw_control c WHERE c.draw_key=OLD.draw_key AND c.allow_reset=1)
        AND EXISTS(SELECT 1 FROM new_year_draw_meta WHERE draw_key=OLD.draw_key AND status<>'waiting')
      BEGIN SELECT RAISE(ABORT,'Official results are immutable'); END`);
  }
  await client.execute(`CREATE TRIGGER nyd_results_insert_guard BEFORE INSERT ON new_year_draw_recipients
    WHEN NOT (
      EXISTS(SELECT 1 FROM new_year_draw_meta m WHERE m.draw_key=NEW.draw_key AND m.status='drawing') AND
      EXISTS(SELECT 1 FROM new_year_draw_participants p WHERE p.draw_key=NEW.draw_key AND p.id=NEW.giver_id AND p.included=1) AND
      EXISTS(SELECT 1 FROM new_year_draw_participants p WHERE p.draw_key=NEW.draw_key AND p.id=NEW.recipient_id AND p.included=1) AND
      (SELECT COUNT(*) FROM new_year_draw_recipients WHERE draw_key=NEW.draw_key) <
      (SELECT COUNT(*) FROM new_year_draw_participants WHERE draw_key=NEW.draw_key AND included=1))
    AND NOT EXISTS(SELECT 1 FROM new_year_draw_pairs p WHERE p.draw_key=NEW.draw_key AND
      ((p.participant_a_id=NEW.giver_id AND p.participant_b_id=NEW.recipient_id) OR
       (p.participant_b_id=NEW.giver_id AND p.participant_a_id=NEW.recipient_id)))
    BEGIN SELECT RAISE(ABORT,'Official results cannot be added outside the draw transaction'); END`);
  await client.execute(`CREATE TRIGGER nyd_roster_frozen BEFORE UPDATE ON new_year_draw_participants
    WHEN NOT EXISTS(SELECT 1 FROM new_year_draw_control c WHERE c.draw_key=OLD.draw_key AND c.allow_reset=1)
      AND EXISTS(SELECT 1 FROM new_year_draw_meta WHERE draw_key=OLD.draw_key AND status<>'waiting') AND (
      NEW.id IS NOT OLD.id OR NEW.draw_key IS NOT OLD.draw_key OR NEW.full_name IS NOT OLD.full_name OR
      NEW.user_id IS NOT OLD.user_id OR NEW.included IS NOT OLD.included OR NEW.display_order IS NOT OLD.display_order OR
      NEW.assigned_at IS NOT OLD.assigned_at OR NEW.assigned_by IS NOT OLD.assigned_by)
    BEGIN SELECT RAISE(ABORT,'Official roster is permanently locked'); END`);
  await client.execute(`CREATE TRIGGER nyd_roster_no_delete BEFORE DELETE ON new_year_draw_participants
    WHEN NOT EXISTS(SELECT 1 FROM new_year_draw_control c WHERE c.draw_key=OLD.draw_key AND c.allow_reset=1)
      AND EXISTS(SELECT 1 FROM new_year_draw_meta WHERE draw_key=OLD.draw_key AND status<>'waiting')
    BEGIN SELECT RAISE(ABORT,'Official roster is permanently locked'); END`);
  await client.execute(`CREATE TRIGGER nyd_roster_no_insert BEFORE INSERT ON new_year_draw_participants
    WHEN NOT EXISTS(SELECT 1 FROM new_year_draw_control c WHERE c.draw_key=NEW.draw_key AND c.allow_reset=1)
      AND EXISTS(SELECT 1 FROM new_year_draw_meta WHERE draw_key=NEW.draw_key AND status<>'waiting')
    BEGIN SELECT RAISE(ABORT,'Official roster is permanently locked'); END`);

  // One-time startup migration: cleanly reset any prior official draw & delete its result notifications
  // so existing production DBs start completely fresh with 100% uniform fair matching.
  const migName = "reset_official_draw_fair_v1";
  const migRes = await client.execute({
    sql: `SELECT 1 FROM new_year_draw_migrations WHERE name = ? LIMIT 1`,
    args: [migName],
  });
  if (!migRes.rows?.length) {
    const metaCheck = await client.execute({
      sql: `SELECT status FROM new_year_draw_meta WHERE draw_key = ? LIMIT 1`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    const pairCheck = await client.execute({
      sql: `SELECT COUNT(*) AS c FROM new_year_draw_recipients WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    const oldPairCheck = await client.execute({
      sql: `SELECT COUNT(*) AS c FROM new_year_draw_pairs WHERE draw_key = ?`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    const hasPriorDraw =
      String(metaCheck.rows?.[0]?.status || "waiting") !== "waiting" ||
      Number(pairCheck.rows?.[0]?.c || 0) > 0 ||
      Number(oldPairCheck.rows?.[0]?.c || 0) > 0;

    if (hasPriorDraw) {
      await resetOfficialDrawInternal(client, null, undefined, "one_time_fair_reset_migration");
    } else {
      // Still clean up any stray legacy new_year_draw_result notifications if present
      try {
        await client.execute(`DELETE FROM notifications WHERE type = 'new_year_draw_result'`);
        await client.execute({
          sql: `DELETE FROM new_year_draw_result_notifications WHERE draw_key = ?`,
          args: [NEW_YEAR_DRAW_KEY],
        });
      } catch {
        // Ignore if notifications table doesn't exist yet
      }
    }

    await client.execute({
      sql: `INSERT OR IGNORE INTO new_year_draw_migrations (name, applied_at) VALUES (?, ?)`,
      args: [migName, new Date().toISOString()],
    });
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

async function deliverDrawNotifications(client: any, io?: Server) {
  const tx = await client.transaction("write");
  const outgoing: any[] = [];
  try {
    const results = await tx.execute({
      sql: `SELECT p.user_id,r.full_name FROM new_year_draw_recipients a
        JOIN new_year_draw_participants p ON p.id=a.giver_id AND p.draw_key=a.draw_key
        JOIN new_year_draw_participants r ON r.id=a.recipient_id AND r.draw_key=a.draw_key
        WHERE a.draw_key=? AND p.user_id IS NOT NULL
        AND EXISTS(SELECT 1 FROM new_year_draw_meta m WHERE m.draw_key=a.draw_key AND m.status='completed')
        AND NOT EXISTS(SELECT 1 FROM new_year_draw_result_notifications n WHERE n.draw_key=a.draw_key AND n.user_id=p.user_id)`,
      args: [NEW_YEAR_DRAW_KEY],
    });
    for (const row of results.rows) {
      const notification = { user_id: Number(row.user_id), type: "new_year_draw_result",
        content: `Yılbaşı çekilişinde hediye alacağın kişi: ${row.full_name}`, read: 0, created_at: new Date().toISOString() };
      const inserted = await tx.execute({
        sql: "INSERT INTO notifications(user_id,type,content,read,created_at) VALUES(?,?,?,0,?)",
        args: [notification.user_id, notification.type, notification.content, notification.created_at],
      });
      const id = Number(inserted.lastInsertRowid);
      await tx.execute({sql:"INSERT INTO new_year_draw_result_notifications(draw_key,user_id,notification_id) VALUES(?,?,?)",
        args:[NEW_YEAR_DRAW_KEY,notification.user_id,id]});
      outgoing.push({ ...notification, id });
    }
    await tx.commit();
  } catch (err) { await tx.rollback(); throw err; }
  // Never use a global broadcast for private recipient names.
  for (const notification of outgoing) io?.to(`dm-user:${notification.user_id}`).emit("new_notification", notification);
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

  const countRes = await client.execute({sql:"SELECT COUNT(*) c FROM new_year_draw_participants WHERE draw_key=? AND included=1",args:[NEW_YEAR_DRAW_KEY]});
  const countNum = Number(countRes.rows[0]?.c || 0);
  const showPlan = parseShowPlan(meta?.show_plan_json);
  const timing = timingFromShowPlan(showPlan, countNum);

  // If the server restarted mid-animation or timer elapsed, reconcile drawing -> completed cleanly
  if (
    meta &&
    String(meta.status) === "drawing" &&
    Number(meta.started_at_ms || 0) > 0 &&
    Date.now() - Number(meta.started_at_ms) >= timing.totalDurationMs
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

  let notificationsPending = false;
  if (String(meta?.status) === "completed") {
    try { await deliverDrawNotifications(client, io); }
    catch (error) {
      // A temporary notification failure must never hide or invalidate results.
      notificationsPending = true;
      console.error("[NewYearDraw] Result notifications pending retry", error);
    }
  }
  return { ...meta, timing, showPlan, notificationsPending };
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
    sql: `SELECT p.id, p.full_name, p.display_order, p.user_id, p.revealed_at, p.included,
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
    if (isAssigned && Number(row.included) === 1) assignedCount++;

    const isCurrentUser = Number(row.included) === 1 && uid !== null && uid === Number(user.id);
    if (isCurrentUser) {
      myParticipantId = Number(row.id);
      myParticipantName = String(row.full_name);
      hasRevealed = Boolean(row.revealed_at);
    }

    const base: NewYearDrawParticipantPublic = {
      included: Number(row.included) === 1,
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

  const includedParticipants = participants.filter(p => p.included);
  const status = (String(meta?.status || "waiting") as NewYearDrawStatus);

  return {
    drawKey: NEW_YEAR_DRAW_KEY,
    status,
    participantCount: includedParticipants.length,
    assignedCount,
    allAssigned: includedParticipants.length >= 2 && assignedCount === includedParticipants.length,
    assignmentsLocked: Number(meta?.assignments_locked || 0) === 1 || status !== "waiting",
    startedAt: meta?.started_at ? String(meta.started_at) : null,
    startedAtMs: meta?.started_at_ms != null ? Number(meta.started_at_ms) : null,
    completedAt: meta?.completed_at ? String(meta.completed_at) : null,
    startedByUsername: meta?.started_by_username ? String(meta.started_by_username) : null,
    serverNowMs: Date.now(),
    timing: meta.timing,
    showPlan: meta.showPlan ?? null,
    participants: includedParticipants,
    ...(viewerIsEmirgan ? { managementParticipants: participants } : {}),
    viewer: {
      userId: Number(user.id),
      username: String(user.username),
      isEmirgan: viewerIsEmirgan,
      canManageParticipants: viewerIsEmirgan,
      canStartDraw: viewerCanStart,
      canRunDemo: viewerIsEmirgan,
      canResetDraw: viewerIsEmirgan,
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

  // In-memory lock against simultaneous official draw triggers + isolated ephemeral demo & countdown test state
  let officialStartInFlight = false;
  let completionTimer: ReturnType<typeof setTimeout> | null = null;
  let scheduledAutoStartTimer: ReturnType<typeof setTimeout> | null = null;
  let schedule = { targetMs: DRAW_SCHEDULED_TARGET_MS, paused: false, remainingMs: 0 };
  const scheduleReady = (async () => {
    await client.execute('CREATE TABLE IF NOT EXISTS new_year_draw_schedule (id INTEGER PRIMARY KEY CHECK(id=1), target_ms INTEGER NOT NULL, paused INTEGER NOT NULL, remaining_ms INTEGER NOT NULL)');
    const row = (await client.execute('SELECT * FROM new_year_draw_schedule WHERE id=1')).rows[0];
    if (row) schedule = { targetMs: Number(row.target_ms), paused: Boolean(Number(row.paused)), remainingMs: Number(row.remaining_ms) };
  })();
  let scheduleUpdating = false;
  let activeCountdownTest: NewYearDrawCountdownTest | null = null;
  let countdownTestEndTimer: ReturnType<typeof setTimeout> | null = null;
  const demoSessionsByUserId = new Map<number, DemoSessionState>();

  const clearCountdownTest = (emitEnd = false) => {
    const prevId = activeCountdownTest?.testId ?? null;
    if (countdownTestEndTimer) {
      clearTimeout(countdownTestEndTimer);
      countdownTestEndTimer = null;
    }
    activeCountdownTest = null;
    if (emitEnd && prevId) {
      io?.emit("new_year_draw:countdown_test_ended", {
        drawKey: NEW_YEAR_DRAW_KEY,
        testId: prevId,
      });
    }
  };

  const getActiveCountdownTest = (): NewYearDrawCountdownTest | null => {
    if (!activeCountdownTest) return null;
    const now = Date.now();
    if (now >= activeCountdownTest.endsAtMs) {
      clearCountdownTest(true);
      return null;
    }
    return {
      ...activeCountdownTest,
      serverNowMs: now,
    };
  };

  const scheduleOfficialCompletion = (delayMs: number) => {
    if (completionTimer) clearTimeout(completionTimer);
    completionTimer = setTimeout(async () => {
      try {
        const meta = await getAndReconcileMeta(client, io);
        if (meta.status === 'drawing') scheduleOfficialCompletion(
          meta.timing.totalDurationMs - (Date.now() - Number(meta.started_at_ms)));
        else if (meta.notificationsPending) scheduleOfficialCompletion(5000);
      } catch (err) {
        console.error("[NewYearDraw] Completion retry", err);
        scheduleOfficialCompletion(5000);
      }
    }, Math.max(200, delayMs));
    if (typeof completionTimer.unref === "function") {
      completionTimer.unref();
    }
  };

  type OfficialStartResult =
    | { ok: true; startedAt: string; startedAtMs: number; timing: ReturnType<typeof timingFromShowPlan>; showPlan: NewYearDrawShowPlan }
    | { ok: false; status: number; error: string; missingCount?: number };

  const executeOfficialDrawStart = async (actor: {
    id: number | null;
    username: string;
  }): Promise<OfficialStartResult> => {
    if (officialStartInFlight) {
      return {
        ok: false,
        status: 409,
        error: "Çekiliş şu anda başlatılıyor, lütfen bekleyin.",
      };
    }
    officialStartInFlight = true;

    try {
      const meta = await getAndReconcileMeta(client, io);
      if (String(meta?.status) !== "waiting") {
        return {
          ok: false,
          status: 409,
          error: "Resmi yılbaşı çekilişi daha önce gerçekleştirildi ve yeniden başlatılamaz.",
        };
      }

      // Verify no pairs already exist
      const existingPairsRes = await client.execute({
        sql: `SELECT COUNT(*) AS cnt FROM new_year_draw_recipients WHERE draw_key = ?`,
        args: [NEW_YEAR_DRAW_KEY],
      });
      if (Number(existingPairsRes.rows?.[0]?.cnt || 0) > 0) {
        return {
          ok: false,
          status: 409,
          error: "Resmi çekiliş eşleşmeleri zaten kaydedilmiş.",
        };
      }

      // Validate all included participants have valid, unique, active KapsApp accounts
      const partRes = await client.execute({
        sql: `SELECT p.id, p.full_name, p.user_id, u.id AS valid_user_id
              FROM new_year_draw_participants p
              LEFT JOIN users u
                ON u.id = p.user_id
               AND COALESCE(u.isBanned, 0) = 0
               AND COALESCE(u.is_banned, 0) = 0
               AND COALESCE(u.status, 'approved') = 'approved'
              WHERE p.draw_key = ? AND p.included = 1
              ORDER BY p.display_order ASC, p.id ASC`,
        args: [NEW_YEAR_DRAW_KEY],
      });

      const rows = partRes.rows || [];
      if (rows.length < 2) {
        return {
          ok: false,
          status: 400,
          error: "En az iki katılımcı dahil edilmelidir.",
        };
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
          return {
            ok: false,
            status: 409,
            error: "Mükerrer hesap ataması tespit edildi. Her katılımcıya benzersiz bir hesap atanmalıdır.",
          };
        }
        seenUserIds.add(uid);
        participantIds.push(pid);
      }

      if (unassignedNames.length > 0) {
        return {
          ok: false,
          status: 400,
          error: `Dahil edilen tüm katılımcılara geçerli hesap atanmadan resmi çekiliş başlatılamaz (${unassignedNames.length} katılımcı eksik).`,
          missingCount: unassignedNames.length,
        };
      }

      // 100% Fair, uniform cryptographic derangement (equal probability for EVERY participant pair!)
      const pairs = generateCryptographicAssignments(participantIds);
      const showPlan = generateNewYearDrawShowPlan(
        participantIds.length,
        "official",
        (min, max) => crypto.randomInt(min, max)
      );
      const timing = timingFromShowPlan(showPlan, participantIds.length);
      const startedAtMs = Date.now();
      const startedAt = new Date(startedAtMs).toISOString();

      // Atomic write transaction: lock roster, persist assignments & showPlan, record audit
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
                    show_plan_json = ?,
                    updated_at = CURRENT_TIMESTAMP
                WHERE draw_key = ? AND status = 'waiting'`,
          args: [
            actor.id,
            actor.username,
            startedAt,
            startedAtMs,
            JSON.stringify(showPlan),
            NEW_YEAR_DRAW_KEY,
          ],
        });

        if ((lockRes.rowsAffected || 0) !== 1) {
          await tx.rollback();
          return {
            ok: false,
            status: 409,
            error: "Resmi çekiliş zaten başlatıldı.",
          };
        }

        const currentRoster = await tx.execute({
          sql: "SELECT id, user_id FROM new_year_draw_participants WHERE draw_key=? AND included=1 ORDER BY display_order,id",
          args: [NEW_YEAR_DRAW_KEY],
        });
        if (
          JSON.stringify(currentRoster.rows.map((r: any) => [Number(r.id), Number(r.user_id)])) !==
          JSON.stringify(rows.map((r: any) => [Number(r.id), Number(r.user_id)]))
        ) {
          await tx.rollback();
          return {
            ok: false,
            status: 409,
            error: "Katılımcı listesi değişti. Lütfen yeniden başlatın.",
          };
        }

        for (const [aId, bId] of pairs) {
          await tx.execute({
            sql: `INSERT INTO new_year_draw_recipients (draw_key, giver_id, recipient_id)
                  VALUES (?, ?, ?)`,
            args: [NEW_YEAR_DRAW_KEY, aId, bId],
          });
        }

        await tx.execute({
          sql: `INSERT INTO new_year_draw_audit (draw_key, action, actor_user_id, actor_username, details_json)
                VALUES (?, 'official_draw_started', ?, ?, ?)`,
          args: [
            NEW_YEAR_DRAW_KEY,
            actor.id,
            actor.username,
            JSON.stringify({ startedAt, startedAtMs, pairCount: pairs.length, showSeed: showPlan.seed }),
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

      if (scheduledAutoStartTimer) {
        clearTimeout(scheduledAutoStartTimer);
        scheduledAutoStartTimer = null;
      }
      clearCountdownTest(true);

      // Broadcast synchronized ceremony start event to ALL connected users — strictly ZERO pairing data!
      const eventPayload: NewYearDrawStartedEvent = {
        drawKey: NEW_YEAR_DRAW_KEY,
        status: "drawing",
        startedAt,
        startedAtMs,
        startedByUsername: actor.username,
        timing,
        showPlan,
      };
      io?.emit("new_year_draw:started", eventPayload);

      scheduleOfficialCompletion(timing.totalDurationMs);

      return { ok: true, startedAt, startedAtMs, timing, showPlan };
    } finally {
      officialStartInFlight = false;
    }
  };

  // Automatically trigger the official ceremony right at Dec 3, 2026 10:46 TR if still waiting & all assigned!
  const armScheduledAutoStart = () => {
    if (scheduledAutoStartTimer) {
      clearTimeout(scheduledAutoStartTimer);
      scheduledAutoStartTimer = null;
    }
    if (schedule.paused) return;
    const delayMs = schedule.targetMs - Date.now();
    // Guard against past timestamps or 32-bit setTimeout overflow
    if (delayMs <= 0 || delayMs > 2_147_483_647) return;
    scheduledAutoStartTimer = setTimeout(async () => {
      scheduledAutoStartTimer = null;
      try {
        if (schedule.paused || Date.now() < schedule.targetMs - 1000) return;
        const result = await executeOfficialDrawStart({ id: null, username: "ugur" });
        if (result.ok) {
          console.log("[NewYearDraw] Scheduled Dec 3 10:46 TR ceremony started automatically.");
        }
      } catch (err) {
        console.error("[NewYearDraw] Scheduled auto-start error:", err);
      }
    }, delayMs);
    if (typeof scheduledAutoStartTimer.unref === "function") {
      scheduledAutoStartTimer.unref();
    }
  };

  void scheduleReady.then(() => getAndReconcileMeta(client, io)).then(meta => {
    if (String(meta?.status) === "drawing") scheduleOfficialCompletion(
      meta.timing.totalDurationMs - (Date.now() - Number(meta.started_at_ms)));
    else if (meta.notificationsPending) scheduleOfficialCompletion(5000);
    else if (String(meta?.status) === "waiting") armScheduledAutoStart();
  }).catch(err => console.error("[NewYearDraw] Startup reconciliation", err));

  // State contains viewer-specific permissions and account assignments as well
  // as private reveal responses. Never cache it across accounts or devices.
  app.use("/api/new-year-draw", (_req, res, next) => {
    res.setHeader("Cache-Control", "no-store, private");
    res.vary("Authorization");
    next();
  });

  app.get('/api/new-year-draw/schedule', async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) return res.status(401).json({ error: 'Giriş gerekli.' });
      await scheduleReady;
      const meta = await getAndReconcileMeta(client, io);
      return res.json({ ...schedule, serverNowMs: Date.now(), canManage: isNewYearDrawManager(user.username) && String(meta.status) === 'waiting' });
    } catch { return res.status(500).json({error:'Sayaç yüklenemedi.'}); }
  });
  app.post('/api/new-year-draw/schedule', async (req: Request, res: Response) => {
    let locked = false;
    try {
      const user = await resolveUser(req);
      if (!user) return res.status(401).json({error:'Giriş gerekli.'});
      if (!isNewYearDrawManager(user.username)) return res.status(403).json({error:'Sayacı yalnızca emirgan yönetebilir.'});
      await scheduleReady;
      if (scheduleUpdating || officialStartInFlight) return res.status(409).json({error:'İşlem sürüyor.'});
      scheduleUpdating = true; locked = true;
      const meta = await getAndReconcileMeta(client, io);
      if (String(meta.status) !== 'waiting') return res.status(409).json({error:'Başlamış çekilişin sayacı değiştirilemez.'});
      const now = Date.now();
      let next = { ...schedule };
      if (req.body?.action === 'pause') next = { ...next, paused: true, remainingMs: next.paused ? next.remainingMs : Math.max(0, next.targetMs - now) };
      else if (req.body?.action === 'resume') next = { ...next, paused: false, targetMs: next.paused ? now + Math.max(1000, next.remainingMs) : next.targetMs };
      else if (req.body?.action === 'set') {
        const targetMs = Number(req.body.targetMs);
        if (!Number.isFinite(targetMs) || targetMs < now + 1000 || targetMs > now + 30*86400000) return res.status(400).json({error:'Gelecekteki 30 gün içinde bir saat seç.'});
        next = { targetMs, paused: false, remainingMs: 0 };
      } else return res.status(400).json({error:'Geçersiz sayaç işlemi.'});
      await client.execute({sql:'INSERT OR REPLACE INTO new_year_draw_schedule (id,target_ms,paused,remaining_ms) VALUES(1,?,?,?)',args:[next.targetMs,next.paused?1:0,next.remainingMs]});
      schedule = next;
      armScheduledAutoStart();
      io?.emit('new_year_draw:schedule_changed', { ...schedule, serverNowMs: Date.now() });
      return res.json({ ...schedule, serverNowMs: Date.now(), canManage: true });
    } catch { return res.status(500).json({error:'Sayaç değiştirilemedi.'}); }
    finally { if (locked) scheduleUpdating = false; }
  });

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
      const currentTest = getActiveCountdownTest();
      return res.json({
        ...state,
        countdownTest: state.status === "waiting" ? currentTest : null,
      });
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
        const updateResult = await client.execute({
          sql: `UPDATE new_year_draw_participants
                SET user_id = NULL, assigned_at = NULL, assigned_by = NULL
                WHERE id = ? AND draw_key = ? AND EXISTS (SELECT 1 FROM new_year_draw_meta m WHERE m.draw_key=new_year_draw_participants.draw_key AND m.status='waiting')`,
          args: [participantId, NEW_YEAR_DRAW_KEY],
        });
        if (!updateResult.rowsAffected) return res.status(409).json({error:"Çekiliş başladı; atama değiştirilemez."});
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

        const updateResult = await client.execute({
          sql: `UPDATE new_year_draw_participants
                SET user_id = ?, assigned_at = ?, assigned_by = ?
                WHERE id = ? AND draw_key = ? AND EXISTS (SELECT 1 FROM new_year_draw_meta m WHERE m.draw_key=new_year_draw_participants.draw_key AND m.status='waiting')`,
          args: [targetUserId, new Date().toISOString(), user.username, participantId, NEW_YEAR_DRAW_KEY],
        });
        if (!updateResult.rowsAffected) return res.status(409).json({error:"Çekiliş başladı; atama değiştirilemez."});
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
  const editRoster = async (req: Request, res: Response) => {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({error:"Giriş yapmanız gerekiyor."});
    if (!isNewYearDrawManager(user.username)) return res.status(403).json({error:"Katılımcıları yalnızca emirgan düzenleyebilir."});
    const tx = await client.transaction("write");
    try {
      const meta = await tx.execute({sql:"SELECT status FROM new_year_draw_meta WHERE draw_key=?",args:[NEW_YEAR_DRAW_KEY]});
      if (String(meta.rows[0]?.status) !== "waiting") {
        await tx.rollback(); return res.status(409).json({error:"Çekiliş başladıktan sonra liste değiştirilemez."});
      }
      if (req.method === "PATCH") {
        const id = Number(req.params.id);
        if (!Number.isInteger(id) || typeof req.body?.included !== "boolean") {
          await tx.rollback(); return res.status(400).json({error:"Geçerli katılımcı ve dahil edilme durumu gereklidir."});
        }
        const updated = await tx.execute({sql:"UPDATE new_year_draw_participants SET included=? WHERE id=? AND draw_key=?",
          args:[req.body.included ? 1 : 0,id,NEW_YEAR_DRAW_KEY]});
        if (!updated.rowsAffected) { await tx.rollback(); return res.status(404).json({error:"Katılımcı bulunamadı."}); }
      } else {
        const id = Number(req.body?.userId);
        if (!Number.isInteger(id) || id <= 0) { await tx.rollback(); return res.status(400).json({error:"Geçerli bir hesap seçin."}); }
        const found = await tx.execute({sql:`SELECT id,username FROM users WHERE id=? AND COALESCE(isBanned,0)=0
          AND COALESCE(is_banned,0)=0 AND COALESCE(status,'approved')='approved'`,args:[id]});
        if (!found.rows.length) { await tx.rollback(); return res.status(400).json({error:"Geçerli bir hesap seçin."}); }
        const existing = await tx.execute({sql:"SELECT id FROM new_year_draw_participants WHERE draw_key=? AND user_id=?",args:[NEW_YEAR_DRAW_KEY,id]});
        if (existing.rows.length) {
          await tx.execute({sql:"UPDATE new_year_draw_participants SET included=1 WHERE id=?",args:[existing.rows[0].id]});
        } else {
          const fullName = String(req.body?.fullName || found.rows[0].username).trim().slice(0,120);
          if (!fullName) { await tx.rollback(); return res.status(400).json({error:"Katılımcı adı boş olamaz."}); }
          await tx.execute({sql:`INSERT INTO new_year_draw_participants(draw_key,full_name,display_order,user_id,included,assigned_by,assigned_at)
            SELECT ?,?,COALESCE(MAX(display_order),-1)+1,?,1,?,? FROM new_year_draw_participants WHERE draw_key=?`,
            args:[NEW_YEAR_DRAW_KEY,fullName,id,user.username,new Date().toISOString(),NEW_YEAR_DRAW_KEY]});
        }
      }
      await tx.commit();
      await logAudit(client,"roster_updated",user,{participantId:req.params.id,userId:req.body?.userId,included:req.body?.included});
      io?.emit("new_year_draw:assignments_updated",{drawKey:NEW_YEAR_DRAW_KEY});
      return res.json(await buildPublicDrawState(client,user,io));
    } catch (err) {
      await tx.rollback();
      if (String(err).includes("UNIQUE")) return res.status(409).json({error:"Bu kişi zaten katılımcı listesinde."});
      throw err;
    }
  };
  const rosterHandler = (req: Request,res: Response) => { void editRoster(req,res).catch(err => {
    console.error("[NewYearDraw] Roster update",err); if (!res.headersSent) res.status(500).json({error:"Katılımcı listesi güncellenemedi."});
  }); };
  app.post("/api/new-year-draw/participants",rosterHandler);
  app.patch("/api/new-year-draw/participants/:id",rosterHandler);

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

      const startResult = await executeOfficialDrawStart({
        id: user.id,
        username: user.username,
      });
      if (!startResult.ok) {
        return res.status(startResult.status).json({
          error: startResult.error,
          ...(startResult.missingCount !== undefined ? { missingCount: startResult.missingCount } : {}),
        });
      }

      const state = await buildPublicDrawState(client, user, io);
      return res.json(state);
    } catch (err: any) {
      console.error("[NewYearDraw] POST /start error:", err);
      return res.status(500).json({ error: "Resmi çekiliş başlatılırken bir hata oluştu." });
    }
  });

  // ---------------------------------------------------------------------------
  // 4B. RESET / DISCARD OFFICIAL DRAW (Exclusively emirgan — deletes old draw & its notifications)
  // ---------------------------------------------------------------------------
  app.post("/api/new-year-draw/reset", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
      }
      if (!isNewYearDrawManager(user.username)) {
        return res.status(403).json({
          error: "Resmi çekilişi yalnızca emirgan sıfırlayıp yeniden başlatabilir.",
        });
      }

      if (officialStartInFlight) {
        return res.status(409).json({ error: "Çekiliş işlemi devam ediyor, lütfen bekleyin." });
      }
      officialStartInFlight = true;
      try {
        if (completionTimer) {
          clearTimeout(completionTimer);
          completionTimer = null;
        }
        await resetOfficialDrawInternal(client, user, io, "emirgan_manual_reset");
        armScheduledAutoStart();
        const state = await buildPublicDrawState(client, user, io);
        return res.json(state);
      } finally {
        officialStartInFlight = false;
      }
    } catch (err: any) {
      console.error("[NewYearDraw] POST /reset error:", err);
      return res.status(500).json({ error: "Resmi çekiliş sıfırlanırken bir hata oluştu." });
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
        String(meta.status) === "completed" || elapsedMs >= meta.timing.totalDurationMs;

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

      const pairRes = await client.execute({
        sql: `SELECT recipient_id FROM new_year_draw_recipients WHERE draw_key=? AND giver_id=? LIMIT 1`,
        args: [NEW_YEAR_DRAW_KEY, myParticipantId],
      });
      if (!pairRes.rows?.length) return res.status(404).json({error:"Eşleşme kaydı bulunamadı."});
      const partnerId = Number(pairRes.rows[0].recipient_id);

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

      // Read current participant list (read-only) to simulate the included names & randomized order
      const partRes = await client.execute({
        sql: `SELECT id, full_name, display_order FROM new_year_draw_participants
              WHERE draw_key = ? AND included = 1
              ORDER BY display_order ASC, id ASC`,
        args: [NEW_YEAR_DRAW_KEY],
      });

      const participants = (partRes.rows || []).map((r: any) => ({
        id: Number(r.id),
        fullName: String(r.full_name),
        displayOrder: Number(r.display_order),
      }));

      const pairs = generateCryptographicAssignments(participants.map((p: any) => p.id));
      const partnerByParticipantId = new Map<number, number>();
      for (const [a, b] of pairs) {
        partnerByParticipantId.set(a, b);
      }

      const showPlan = generateNewYearDrawShowPlan(
        participants.length,
        "demo",
        (min, max) => crypto.randomInt(min, max)
      );
      const timing = timingFromShowPlan(showPlan, participants.length);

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
        timing,
        showPlan,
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

  // ---------------------------------------------------------------------------
  // 7. GLOBAL COUNTDOWN FINISH REHEARSAL (Exclusively emirgan — broadcasts to ALL users,
  //    never mutates official DB, automatically reverts countdown to Dec 3 10:46 when done!)
  // ---------------------------------------------------------------------------
  app.post("/api/new-year-draw/countdown-test/start", async (req: Request, res: Response) => {
    try {
      const user = await resolveUser(req);
      if (!user) {
        return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
      }
      if (!isNewYearDrawManager(user.username)) {
        return res.status(403).json({
          error: "Sayaç bitiş denemesini yalnızca emirgan başlatabilir.",
        });
      }

      const meta = await getAndReconcileMeta(client, io);
      if (String(meta?.status) === "drawing") {
        return res.status(409).json({
          error: "Resmi çekiliş şu anda yayındayken sayaç denemesi başlatılamaz.",
        });
      }

      const partRes = await client.execute({
        sql: `SELECT id, full_name, display_order FROM new_year_draw_participants
              WHERE draw_key = ? AND included = 1
              ORDER BY display_order ASC, id ASC`,
        args: [NEW_YEAR_DRAW_KEY],
      });

      const participants = (partRes.rows || []).map((r: any) => ({
        id: Number(r.id),
        fullName: String(r.full_name),
        displayOrder: Number(r.display_order),
      }));

      const requestedLeadSec = Number(req.body?.leadSeconds);
      const leadSec = Number.isFinite(requestedLeadSec)
        ? Math.max(3, Math.min(60, Math.round(requestedLeadSec)))
        : 10;
      const leadMs = leadSec * 1000;

      const showPlan = generateNewYearDrawShowPlan(
        Math.max(2, participants.length),
        "demo",
        (min, max) => crypto.randomInt(min, max)
      );
      const timing = timingFromShowPlan(showPlan, Math.max(2, participants.length));

      const now = Date.now();
      const targetMs = now + leadMs;
      const endsAtMs = targetMs + timing.totalDurationMs + 1200;
      const testId = `cdtest_${crypto.randomBytes(6).toString("hex")}`;

      clearCountdownTest(false);
      activeCountdownTest = {
        testId,
        startedByUsername: user.username,
        countdownStartedAtMs: now,
        leadMs,
        targetMs,
        endsAtMs,
        serverNowMs: now,
        timing,
        showPlan,
        participants,
      };

      // Broadcast to EVERY connected user across ALL KapsApp pages!
      io?.emit("new_year_draw:countdown_test_started", activeCountdownTest);

      // Automatically end & revert countdown back to Dec 3 10:46 once animation finishes!
      const autoEndDelayMs = Math.max(250, endsAtMs - Date.now() + 150);
      countdownTestEndTimer = setTimeout(() => {
        if (activeCountdownTest?.testId === testId) {
          clearCountdownTest(true);
        }
      }, autoEndDelayMs);
      if (typeof countdownTestEndTimer.unref === "function") {
        countdownTestEndTimer.unref();
      }

      res.setHeader("Cache-Control", "no-store, private");
      return res.json({
        ok: true,
        countdownTest: activeCountdownTest,
      });
    } catch (err: any) {
      console.error("[NewYearDraw] POST /countdown-test/start error:", err);
      return res.status(500).json({ error: "Sayaç denemesi başlatılamadı." });
    }
  });

  app.post("/api/new-year-draw/countdown-test/stop", async (req: Request, res: Response) => {
    const user = await resolveUser(req);
    if (!user) return res.status(401).json({ error: "Giriş yapmanız gerekiyor." });
    if (!isNewYearDrawManager(user.username)) {
      return res.status(403).json({ error: "Sayaç denemesini yalnızca emirgan durdurabilir." });
    }
    clearCountdownTest(true);
    return res.json({ ok: true });
  });
}
