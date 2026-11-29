import { createHash, randomUUID } from "node:crypto";
import type { Client } from "@libsql/client";
import type {
  StudioAnswerFeedback,
  StudioCefrLevel,
  StudioConfigInput,
  StudioExerciseType,
  StudioFollowUpKind,
  StudioJobProgress,
  StudioJobStatus,
  StudioMiniLesson,
  StudioMode,
  StudioPerformanceSummary,
  StudioRelevanceCategory,
  StudioSavedExerciseSummary,
  StudioSessionLengthPreset,
  StudioTopicPlan,
  StudioTopicProgressSummary,
  StudioVisualOption,
  StudioVisualSpec,
  StudioVisualVariant,
  StudioVocabItem,
} from "../../shared/germanStudio";
import {
  buildPersonalSenseKey,
  canonicalPersonalKey,
  stablePersonalVocabId,
  syncCanonicalMasteryAcrossModulesTx,
} from "./personalStore";
import { masteryToMemory } from "./learning";
import { resolvePronunciation } from "./pronunciation";

export interface StudioQuestionRelevanceMeta {
  primaryTopic: string;
  secondaryTopics?: string[];
  subtopicId: string;
  targetVocabKeys: string[];
  targetGrammar?: string | null;
  learningObjective: string;
  context?: string | null;
  relevanceJustification: string;
  relevanceCategory: StudioRelevanceCategory;
  relevanceReasons?: string[];
}

export interface StoredStudioQuestion {
  id: string;
  index: number;
  type: StudioExerciseType;
  cefrLevel: StudioCefrLevel;
  subtopicId: string;
  subtopicTitleTr: string;
  promptTr: string;
  promptDe?: string | null;
  contextTr?: string | null;
  passageDe?: string | null;
  dialogueLines?: Array<{ speaker: string; textDe: string; isBlank?: boolean }> | null;
  options?: string[] | null;
  wordBank?: string[] | null;
  matchingPairs?: Array<{ id: string; vocabId: string; left: string; right: string }> | null;
  matchingLeft?: Array<{ id: string; text: string }> | null;
  matchingRight?: Array<{ id: string; text: string }> | null;
  visualVariant?: StudioVisualVariant | null;
  visual?: StudioVisualSpec | null;
  visualOptions?: StudioVisualOption[] | null;
  correctAnswer: string;
  acceptedAnswers: string[];
  explanationTr: string;
  grammarRuleTr?: string | null;
  exampleDe?: string | null;
  exampleTr?: string | null;
  audioText?: string | null;
  transcriptDe?: string | null;
  hintTr?: string | null;
  flashcardBack?: {
    de: string;
    tr: string;
    article?: string | null;
    plural?: string | null;
    exampleDe: string;
    exampleTr: string;
    grammarNoteTr?: string | null;
  } | null;
  countsTowardMastery: boolean;
  targetVocabIds: string[];
  fingerprint: string;
  stemTokens: string[];
  isAdaptiveReinforcement?: boolean;
  reinforcementReasonTr?: string | null;
  relevanceMeta?: StudioQuestionRelevanceMeta | null;
  excludedFromScoring?: boolean;
  replacedByQuestionId?: string | null;
}

export function normalizeTopicKey(raw: string, cefrLevel: StudioCefrLevel): string {
  const cleaned = String(raw || "")
    .toLocaleLowerCase("tr")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/ı/g, "i")
    .replace(/ğ/g, "g")
    .replace(/ş/g, "s")
    .replace(/ç/g, "c")
    .replace(/ö/g, "o")
    .replace(/ü/g, "u")
    .replace(/ß/g, "ss")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 64);
  return `${cefrLevel.toLowerCase()}_${cleaned || "genel_almanca"}`;
}

export function stableStudioVocabId(userId: number, de: string, tr: string): string {
  const sense = buildPersonalSenseKey(de, tr);
  const hash = createHash("sha256")
    .update(`studio:${userId}:${sense}`)
    .digest("hex")
    .slice(0, 18);
  return `stv_${hash}`;
}

export function computeQuestionFingerprint(
  type: StudioExerciseType,
  promptTr: string,
  promptDe: string | null | undefined,
  correctAnswer: string,
  targetVocabIds: string[],
): string {
  const norm = (s: string) =>
    s
      .toLocaleLowerCase("de")
      .replace(/[^\p{L}\p{N}]+/gu, " ")
      .replace(/\s+/g, " ")
      .trim();
  const payload = [
    type,
    norm(promptTr),
    norm(promptDe || ""),
    norm(correctAnswer),
    [...targetVocabIds].sort().join(","),
  ].join("|");
  return createHash("sha256").update(payload).digest("hex").slice(0, 24);
}

export function extractStemTokens(text: string): string[] {
  const stop = new Set([
    "bir",
    "ve",
    "ile",
    "icin",
    "için",
    "hangisi",
    "hangisidir",
    "asagidaki",
    "aşağıdaki",
    "cumleyi",
    "cümleyi",
    "secin",
    "seçin",
    "dogru",
    "doğru",
    "almanca",
    "turkce",
    "türkçe",
    "anlami",
    "anlamı",
    "nedir",
    "der",
    "die",
    "das",
    "den",
    "dem",
    "ein",
    "eine",
    "und",
    "ist",
    "sind",
  ]);
  const tokens = String(text || "")
    .toLocaleLowerCase("de")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 3 && !stop.has(t));
  return Array.from(new Set(tokens)).slice(0, 28);
}

export async function initGermanStudioSchema(db: Client): Promise<void> {
  const stmts = [
    `CREATE TABLE IF NOT EXISTS german_studio_topics (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      normalized_topic_key TEXT NOT NULL,
      title_tr TEXT NOT NULL,
      title_de TEXT NOT NULL DEFAULT '',
      cefr_level TEXT NOT NULL,
      category TEXT NOT NULL DEFAULT 'mixed',
      plan_json TEXT NOT NULL DEFAULT '{}',
      vocab_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      last_studied_at DATETIME,
      UNIQUE(user_id, normalized_topic_key)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_studio_topics_user ON german_studio_topics(user_id, updated_at DESC)`,

    `CREATE TABLE IF NOT EXISTS german_studio_vocab (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      topic_id TEXT NOT NULL,
      canonical_key TEXT NOT NULL,
      de TEXT NOT NULL,
      tr TEXT NOT NULL,
      article TEXT,
      gender TEXT,
      plural TEXT,
      pos TEXT NOT NULL DEFAULT 'other',
      verb_forms TEXT,
      separable INTEGER NOT NULL DEFAULT 0,
      reflexive INTEGER NOT NULL DEFAULT 0,
      preposition_case TEXT,
      cefr_level TEXT NOT NULL,
      subtopic_id TEXT NOT NULL DEFAULT 'core',
      example_de TEXT NOT NULL DEFAULT '',
      example_tr TEXT NOT NULL DEFAULT '',
      notes_tr TEXT,
      source TEXT NOT NULL DEFAULT 'ai_discovered',
      global_word_id TEXT,
      personal_vocab_id TEXT,
      saved_to_personal INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS idx_studio_vocab_user_topic ON german_studio_vocab(user_id, topic_id)`,
    `CREATE INDEX IF NOT EXISTS idx_studio_vocab_user_key ON german_studio_vocab(user_id, canonical_key)`,

    `CREATE TABLE IF NOT EXISTS german_studio_jobs (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      session_id TEXT,
      status TEXT NOT NULL DEFAULT 'analyzing',
      stage_key TEXT NOT NULL DEFAULT 'analyzing',
      stage_message_tr TEXT NOT NULL DEFAULT 'Konu analiz ediliyor...',
      generated_count INTEGER NOT NULL DEFAULT 0,
      validated_count INTEGER NOT NULL DEFAULT 0,
      target_count INTEGER NOT NULL DEFAULT 20,
      avg_batch_ms INTEGER,
      remaining_batches INTEGER,
      ai_mode TEXT NOT NULL DEFAULT 'hybrid',
      config_json TEXT NOT NULL DEFAULT '{}',
      error_message_tr TEXT,
      cancelled INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      finished_at DATETIME
    )`,
    `CREATE INDEX IF NOT EXISTS idx_studio_jobs_user ON german_studio_jobs(user_id, created_at DESC)`,

    `CREATE TABLE IF NOT EXISTS german_studio_sessions (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      topic_id TEXT NOT NULL,
      title_tr TEXT NOT NULL,
      cefr_level TEXT NOT NULL,
      mode TEXT NOT NULL DEFAULT 'learning',
      length_preset TEXT NOT NULL DEFAULT 'standard',
      status TEXT NOT NULL DEFAULT 'generating',
      target_count INTEGER NOT NULL DEFAULT 20,
      current_index INTEGER NOT NULL DEFAULT 0,
      mini_lesson_completed INTEGER NOT NULL DEFAULT 0,
      config_json TEXT NOT NULL DEFAULT '{}',
      topic_plan_json TEXT NOT NULL DEFAULT '{}',
      vocab_json TEXT NOT NULL DEFAULT '[]',
      mini_lesson_json TEXT,
      questions_json TEXT NOT NULL DEFAULT '[]',
      answers_json TEXT NOT NULL DEFAULT '{}',
      summary_json TEXT,
      parent_session_id TEXT,
      follow_up_kind TEXT,
      adaptive_round INTEGER NOT NULL DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      completed_at DATETIME
    )`,
    `CREATE INDEX IF NOT EXISTS idx_studio_sessions_user ON german_studio_sessions(user_id, updated_at DESC)`,
    `CREATE INDEX IF NOT EXISTS idx_studio_sessions_topic ON german_studio_sessions(user_id, topic_id)`,

    `CREATE TABLE IF NOT EXISTS german_studio_attempts (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      session_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      idempotency_key TEXT NOT NULL,
      exercise_type TEXT NOT NULL,
      subtopic_id TEXT NOT NULL DEFAULT 'core',
      assessed_vocab_ids_json TEXT NOT NULL DEFAULT '[]',
      user_answer TEXT NOT NULL DEFAULT '',
      is_correct INTEGER,
      evaluation_status TEXT NOT NULL DEFAULT 'graded',
      score REAL,
      mistake_category TEXT NOT NULL DEFAULT 'none',
      feedback_json TEXT NOT NULL DEFAULT '{}',
      streak_credited INTEGER NOT NULL DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, session_id, question_id, idempotency_key)
    )`,
    `CREATE INDEX IF NOT EXISTS idx_studio_attempts_session ON german_studio_attempts(user_id, session_id)`,

    `CREATE TABLE IF NOT EXISTS german_studio_question_history (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      normalized_topic_key TEXT NOT NULL,
      session_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      exercise_type TEXT NOT NULL,
      prompt_fingerprint TEXT NOT NULL,
      stem_tokens_json TEXT NOT NULL DEFAULT '[]',
      target_vocab_ids_json TEXT NOT NULL DEFAULT '[]',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS idx_studio_qhist_user_topic ON german_studio_question_history(user_id, normalized_topic_key, created_at DESC)`,

    `CREATE TABLE IF NOT EXISTS german_studio_reports (
      id TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      session_id TEXT NOT NULL,
      question_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      comment TEXT NOT NULL DEFAULT '',
      question_snapshot_json TEXT NOT NULL DEFAULT '{}',
      user_answer TEXT NOT NULL DEFAULT '',
      status TEXT NOT NULL DEFAULT 'open',
      reeval_result_json TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )`,
    `CREATE INDEX IF NOT EXISTS idx_studio_reports_user ON german_studio_reports(user_id, created_at DESC)`,
  ];

  for (const sql of stmts) {
    await db.execute(sql);
  }

  // Additive upgrade columns for unrelated-question reporting & replacement tracking
  const alterCols = [
    "ALTER TABLE german_studio_reports ADD COLUMN topic_prompt TEXT NOT NULL DEFAULT ''",
    "ALTER TABLE german_studio_reports ADD COLUMN relevance_meta_json TEXT",
    "ALTER TABLE german_studio_reports ADD COLUMN replacement_question_id TEXT",
    "ALTER TABLE german_studio_reports ADD COLUMN excluded_from_scoring INTEGER NOT NULL DEFAULT 0",
  ];
  for (const alterSql of alterCols) {
    try {
      await db.execute(alterSql);
    } catch (err: any) {
      if (!/duplicate column|already exists/i.test(String(err?.message || ""))) {
        throw err;
      }
    }
  }
}

/**
 * Safely clears an unfair incorrect mastery penalty if a question is confirmed unrelated/invalid.
 * Never deletes user history; decrements total_incorrect by at most 1 where applicable.
 */
export async function revertInvalidQuestionMasteryPenalty(
  db: Client,
  userId: number,
  vocabIds: string[],
): Promise<void> {
  if (vocabIds.length === 0) return;
  for (const vid of vocabIds) {
    const res = await db.execute({
      sql: `SELECT consecutive_correct, total_correct, total_incorrect, mastery_status
            FROM german_mastery
            WHERE user_id = ? AND word_id = ?`,
      args: [userId, vid],
    });
    if (res.rows.length === 0) continue;
    const row = res.rows[0];
    const currStreak = Number(row.consecutive_correct || 0);
    const totalCorrect = Number(row.total_correct || 0);
    const totalIncorrect = Number(row.total_incorrect || 0);
    const nextIncorrect = Math.max(0, totalIncorrect - 1);
    // If the invalid off-topic question wiped out an existing streak, restore conservatively
    const restoredStreak =
      currStreak === 0 && totalCorrect > 0 ? Math.min(4, totalCorrect) : currStreak;
    const nextStatus =
      String(row.mastery_status) === "mastered"
        ? "mastered"
        : masteryStatusFromStreak(restoredStreak);

    await db.execute({
      sql: `UPDATE german_mastery
            SET total_incorrect = ?,
                consecutive_correct = ?,
                mastery_status = ?
            WHERE user_id = ? AND word_id = ?`,
      args: [nextIncorrect, restoredStreak, nextStatus, userId, vid],
    });
  }
}

function safeJsonParse<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== "string" || !raw.trim()) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function masteryStatusFromStreak(streak: number): "not_learned" | "learning" | "almost_mastered" | "mastered" {
  if (streak >= 5) return "mastered";
  if (streak >= 3) return "almost_mastered";
  if (streak >= 1) return "learning";
  return "not_learned";
}

function todayKeyUtc(): string {
  return new Date().toISOString().slice(0, 10);
}

export async function upsertStudioTopic(
  db: Client,
  userId: number,
  plan: StudioTopicPlan,
  vocabItems: StudioVocabItem[],
): Promise<string> {
  const existing = await db.execute({
    sql: `SELECT id, vocab_ids_json FROM german_studio_topics WHERE user_id = ? AND normalized_topic_key = ? LIMIT 1`,
    args: [userId, plan.normalizedTopicKey],
  });

  const mergedVocabIds = new Set<string>(
    existing.rows.length > 0 ? safeJsonParse<string[]>(existing.rows[0].vocab_ids_json, []) : [],
  );
  for (const v of vocabItems) mergedVocabIds.add(v.id);

  const topicId = existing.rows.length > 0 ? String(existing.rows[0].id) : `stt_${randomUUID().slice(0, 12)}`;

  if (existing.rows.length > 0) {
    await db.execute({
      sql: `UPDATE german_studio_topics
            SET title_tr = ?, title_de = ?, cefr_level = ?, category = ?,
                plan_json = ?, vocab_ids_json = ?, updated_at = CURRENT_TIMESTAMP,
                last_studied_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?`,
      args: [
        plan.titleTr,
        plan.titleDe,
        plan.cefrLevel,
        plan.category,
        JSON.stringify(plan),
        JSON.stringify(Array.from(mergedVocabIds)),
        topicId,
        userId,
      ],
    });
  } else {
    await db.execute({
      sql: `INSERT INTO german_studio_topics (
              id, user_id, normalized_topic_key, title_tr, title_de, cefr_level,
              category, plan_json, vocab_ids_json, last_studied_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)`,
      args: [
        topicId,
        userId,
        plan.normalizedTopicKey,
        plan.titleTr,
        plan.titleDe,
        plan.cefrLevel,
        plan.category,
        JSON.stringify(plan),
        JSON.stringify(Array.from(mergedVocabIds)),
      ],
    });
  }

  for (const item of vocabItems) {
    await db.execute({
      sql: `INSERT INTO german_studio_vocab (
              id, user_id, topic_id, canonical_key, de, tr, article, gender, plural, pos,
              verb_forms, separable, reflexive, preposition_case, cefr_level, subtopic_id,
              example_de, example_tr, notes_tr, source, global_word_id, personal_vocab_id,
              saved_to_personal, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)
            ON CONFLICT(id) DO UPDATE SET
              topic_id = excluded.topic_id,
              tr = excluded.tr,
              article = COALESCE(excluded.article, german_studio_vocab.article),
              plural = COALESCE(excluded.plural, german_studio_vocab.plural),
              example_de = CASE WHEN excluded.example_de != '' THEN excluded.example_de ELSE german_studio_vocab.example_de END,
              example_tr = CASE WHEN excluded.example_tr != '' THEN excluded.example_tr ELSE german_studio_vocab.example_tr END,
              subtopic_id = excluded.subtopic_id,
              updated_at = CURRENT_TIMESTAMP`,
      args: [
        item.id,
        userId,
        topicId,
        item.canonicalKey,
        item.de,
        item.tr,
        item.article ?? null,
        item.gender ?? null,
        item.plural ?? null,
        item.pos,
        item.verbForms ?? null,
        item.separable ? 1 : 0,
        item.reflexive ? 1 : 0,
        item.prepositionCase ?? null,
        item.cefrLevel,
        item.subtopicId,
        item.exampleDe,
        item.exampleTr,
        item.notesTr ?? null,
        item.source,
        item.globalWordId ?? null,
        item.personalVocabId ?? null,
        item.source === "personal" || item.savedToPersonal ? 1 : 0,
      ],
    });
  }

  return topicId;
}

export async function recordStudioQuestionHistory(
  db: Client,
  userId: number,
  normalizedTopicKey: string,
  sessionId: string,
  questions: StoredStudioQuestion[],
): Promise<void> {
  for (const q of questions) {
    await db.execute({
      sql: `INSERT INTO german_studio_question_history (
              id, user_id, normalized_topic_key, session_id, question_id, exercise_type,
              prompt_fingerprint, stem_tokens_json, target_vocab_ids_json
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        `sqh_${randomUUID().slice(0, 12)}`,
        userId,
        normalizedTopicKey,
        sessionId,
        q.id,
        q.type,
        q.fingerprint,
        JSON.stringify(q.stemTokens),
        JSON.stringify(q.targetVocabIds),
      ],
    });
  }
}

export async function loadRecentQuestionHistory(
  db: Client,
  userId: number,
  normalizedTopicKey: string,
  limit = 160,
): Promise<{
  fingerprints: Set<string>;
  tokenSets: Array<Set<string>>;
}> {
  const res = await db.execute({
    sql: `SELECT prompt_fingerprint, stem_tokens_json
          FROM german_studio_question_history
          WHERE user_id = ? AND normalized_topic_key = ?
          ORDER BY created_at DESC
          LIMIT ?`,
    args: [userId, normalizedTopicKey, limit],
  });
  const fingerprints = new Set<string>();
  const tokenSets: Array<Set<string>> = [];
  for (const row of res.rows) {
    fingerprints.add(String(row.prompt_fingerprint));
    const tokens = safeJsonParse<string[]>(row.stem_tokens_json, []);
    if (tokens.length > 0) tokenSets.push(new Set(tokens));
  }
  return { fingerprints, tokenSets };
}

export async function loadMasteryMapForIds(
  db: Client,
  userId: number,
  wordIds: string[],
): Promise<
  Map<
    string,
    {
      consecutiveCorrect: number;
      totalCorrect: number;
      totalIncorrect: number;
      masteryStatus: "not_learned" | "learning" | "almost_mastered" | "mastered";
    }
  >
> {
  const map = new Map<
    string,
    {
      consecutiveCorrect: number;
      totalCorrect: number;
      totalIncorrect: number;
      masteryStatus: "not_learned" | "learning" | "almost_mastered" | "mastered";
    }
  >();
  if (wordIds.length === 0) return map;
  const unique = Array.from(new Set(wordIds));
  const placeholders = unique.map(() => "?").join(",");
  const res = await db.execute({
    sql: `SELECT word_id, consecutive_correct, total_correct, total_incorrect, mastery_status
          FROM german_mastery
          WHERE user_id = ? AND word_id IN (${placeholders})`,
    args: [userId, ...unique],
  });
  for (const r of res.rows) {
    const cc = Number(r.consecutive_correct || 0);
    map.set(String(r.word_id), {
      consecutiveCorrect: cc,
      totalCorrect: Number(r.total_correct || 0),
      totalIncorrect: Number(r.total_incorrect || 0),
      masteryStatus: masteryStatusFromStreak(cc),
    });
  }
  return map;
}

export interface StudioVocabAssessmentItem {
  vocabId: string;
  de: string;
  tr: string;
  cefrLevel: StudioCefrLevel;
  correct: boolean;
}

/**
 * Atomic, idempotent global vocabulary mastery update for KapsGerman AI Studio.
 * Enforces the exact KapsGerman 5-consecutive-correct-answer mastery rule and
 * synchronizes progress across global german_words & german_personal_vocab via
 * syncCanonicalMasteryAcrossModulesTx.
 */
export async function recordStudioAttemptAndApplyMastery(
  db: Client,
  params: {
    userId: number;
    sessionId: string;
    question: StoredStudioQuestion;
    idempotencyKey: string;
    userAnswer: string;
    isCorrect: boolean | null;
    evaluationStatus: "graded" | "pending_review" | "viewed";
    score: number | null;
    mistakeCategory: NonNullable<StudioAnswerFeedback["mistakeCategory"]>;
    feedback: StudioAnswerFeedback;
    assessedItems: StudioVocabAssessmentItem[];
  },
): Promise<{
  alreadyProcessed: boolean;
  feedback: StudioAnswerFeedback;
  masteryUpdates: NonNullable<StudioAnswerFeedback["masteryUpdates"]>;
}> {
  const tx = await db.transaction("write");
  try {
    // 1. Idempotency check (same user + session + question + idempotency key)
    const dupRes = await tx.execute({
      sql: `SELECT feedback_json FROM german_studio_attempts
            WHERE user_id = ? AND session_id = ? AND question_id = ? AND idempotency_key = ?
            LIMIT 1`,
      args: [params.userId, params.sessionId, params.question.id, params.idempotencyKey],
    });
    if (dupRes.rows.length > 0) {
      const existingFb = safeJsonParse<StudioAnswerFeedback>(dupRes.rows[0].feedback_json, params.feedback);
      await tx.commit();
      return {
        alreadyProcessed: true,
        feedback: existingFb,
        masteryUpdates: existingFb.masteryUpdates || [],
      };
    }

    // 2. Prevent duplicate mastery credit if this exact questionId was already graded in this session
    // OR if an identical prompt fingerprint was already credited in this session (immediate retry guard).
    const prevCreditedRes = await tx.execute({
      sql: `SELECT id FROM german_studio_attempts
            WHERE user_id = ? AND session_id = ? AND question_id = ? AND streak_credited = 1
            LIMIT 1`,
      args: [params.userId, params.sessionId, params.question.id],
    });
    const alreadyCreditedThisQuestion = prevCreditedRes.rows.length > 0;

    const allowMasteryCredit =
      params.question.countsTowardMastery &&
      params.question.type !== "flashcard" &&
      params.evaluationStatus === "graded" &&
      params.isCorrect !== null &&
      !alreadyCreditedThisQuestion &&
      params.assessedItems.length > 0;

    const masteryUpdates: NonNullable<StudioAnswerFeedback["masteryUpdates"]> = [];
    let newlyMasteredCount = 0;

    if (allowMasteryCredit) {
      for (const item of params.assessedItems) {
        const curRes = await tx.execute({
          sql: `SELECT consecutive_correct, total_correct, total_incorrect, mastery_status, mastered_at
                FROM german_mastery
                WHERE user_id = ? AND word_id = ?
                LIMIT 1`,
          args: [params.userId, item.vocabId],
        });
        const prevStreak = curRes.rows.length > 0 ? Number(curRes.rows[0].consecutive_correct || 0) : 0;
        const prevCorrect = curRes.rows.length > 0 ? Number(curRes.rows[0].total_correct || 0) : 0;
        const prevIncorrect = curRes.rows.length > 0 ? Number(curRes.rows[0].total_incorrect || 0) : 0;
        const prevStatus = curRes.rows.length > 0 ? String(curRes.rows[0].mastery_status || "not_learned") : "not_learned";

        const nextStreak = item.correct ? prevStreak + 1 : 0;
        const nextCorrect = prevCorrect + (item.correct ? 1 : 0);
        const nextIncorrect = prevIncorrect + (item.correct ? 0 : 1);
        const nextStatus = masteryStatusFromStreak(nextStreak);
        const newlyMastered = prevStatus !== "mastered" && nextStatus === "mastered";
        if (newlyMastered) newlyMasteredCount++;
        const nowIso = new Date().toISOString();
        const masteredAt =
          nextStatus === "mastered"
            ? (curRes.rows[0]?.mastered_at ? String(curRes.rows[0].mastered_at) : nowIso)
            : null;

        await tx.execute({
          sql: `INSERT INTO german_mastery (
                  user_id, word_id, cefr_level, consecutive_correct, total_correct,
                  total_incorrect, mastery_status, last_practiced_at, mastered_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(user_id, word_id) DO UPDATE SET
                  cefr_level = excluded.cefr_level,
                  consecutive_correct = excluded.consecutive_correct,
                  total_correct = excluded.total_correct,
                  total_incorrect = excluded.total_incorrect,
                  mastery_status = excluded.mastery_status,
                  last_practiced_at = excluded.last_practiced_at,
                  mastered_at = excluded.mastered_at`,
          args: [
            params.userId,
            item.vocabId,
            item.cefrLevel,
            nextStreak,
            nextCorrect,
            nextIncorrect,
            nextStatus,
            nowIso,
            masteredAt,
          ],
        });

        // Keep legacy german_memory JSON synchronized with KapsGerman spaced repetition
        const nextMemory = masteryToMemory({
          wordId: item.vocabId,
          cefrLevel: item.cefrLevel === "C2" ? "C1" : item.cefrLevel,
          consecutiveCorrect: nextStreak,
          totalCorrect: nextCorrect,
          totalIncorrect: nextIncorrect,
          masteryStatus: nextStatus,
          lastPracticedAt: nowIso,
          masteredAt,
        });
        await tx.execute({
          sql: `INSERT INTO german_memory VALUES(?,?,?) ON CONFLICT(user_id,word_id) DO UPDATE SET data=excluded.data`,
          args: [params.userId, item.vocabId, JSON.stringify(nextMemory)],
        });

        // Mirror canonical mastery across KapsGerman main vocabulary & personal library
        const key = canonicalPersonalKey(item.de);
        await syncCanonicalMasteryAcrossModulesTx(tx, {
          userId: params.userId,
          sourceWordId: item.vocabId,
          canonicalKey: key,
          tr: item.tr,
          consecutiveCorrect: nextStreak,
          totalCorrect: nextCorrect,
          totalIncorrect: nextIncorrect,
          masteryStatus: nextStatus,
          lastPracticedAt: nowIso,
          masteredAt,
        });

        masteryUpdates.push({
          vocabId: item.vocabId,
          de: item.de,
          tr: item.tr,
          consecutiveCorrect: nextStreak,
          masteryStatus: nextStatus,
          newlyMastered,
          credited: true,
        });
      }

      // Daily activity & user stats XP update
      const dayKey = todayKeyUtc();
      const xpGain = (params.isCorrect ? 10 : 3) + newlyMasteredCount * 15;
      await tx.execute({
        sql: `INSERT INTO german_daily_activity (user_id, day_key, xp_earned, exercises_completed, answers_correct, answers_total, words_mastered)
              VALUES (?, ?, ?, 1, ?, 1, ?)
              ON CONFLICT(user_id, day_key) DO UPDATE SET
                xp_earned = xp_earned + excluded.xp_earned,
                exercises_completed = exercises_completed + 1,
                answers_correct = answers_correct + excluded.answers_correct,
                answers_total = answers_total + 1,
                words_mastered = words_mastered + excluded.words_mastered`,
        args: [params.userId, dayKey, xpGain, params.isCorrect ? 1 : 0, newlyMasteredCount],
      });
      await tx.execute({
        sql: `INSERT INTO german_user_stats (user_id, total_xp, current_streak, longest_streak, last_active_day)
              VALUES (?, ?, 1, 1, ?)
              ON CONFLICT(user_id) DO UPDATE SET
                total_xp = total_xp + ?,
                last_active_day = ?`,
        args: [params.userId, xpGain, dayKey, xpGain, dayKey],
      });
    }

    const enrichedFeedback: StudioAnswerFeedback = {
      ...params.feedback,
      masteryUpdates,
    };

    await tx.execute({
      sql: `INSERT INTO german_studio_attempts (
              id, user_id, session_id, question_id, idempotency_key, exercise_type,
              subtopic_id, assessed_vocab_ids_json, user_answer, is_correct,
              evaluation_status, score, mistake_category, feedback_json, streak_credited
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      args: [
        `sta_${randomUUID().slice(0, 12)}`,
        params.userId,
        params.sessionId,
        params.question.id,
        params.idempotencyKey,
        params.question.type,
        params.question.subtopicId,
        JSON.stringify(params.assessedItems.map((a) => a.vocabId)),
        params.userAnswer,
        params.isCorrect === null ? null : params.isCorrect ? 1 : 0,
        params.evaluationStatus,
        params.score,
        params.mistakeCategory,
        JSON.stringify(enrichedFeedback),
        allowMasteryCredit ? 1 : 0,
      ],
    });

    await tx.commit();
    return {
      alreadyProcessed: false,
      feedback: enrichedFeedback,
      masteryUpdates,
    };
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // ignore rollback errors
    }
    throw err;
  }
}

/**
 * Save a user-discovered Studio vocabulary item into the user's personal library
 * (german_personal_vocab + german_personal_sources) WITHOUT ever modifying shared german_words.
 */
export async function saveStudioVocabToPersonalLibrary(
  db: Client,
  userId: number,
  vocabId: string,
): Promise<{ ok: boolean; personalVocabId: string; alreadySaved: boolean; de: string; tr: string }> {
  const rowRes = await db.execute({
    sql: `SELECT * FROM german_studio_vocab WHERE id = ? AND user_id = ? LIMIT 1`,
    args: [vocabId, userId],
  });
  if (rowRes.rows.length === 0) {
    throw new Error("Kelime bulunamadı veya bu kullanıcıya ait değil.");
  }
  const row = rowRes.rows[0];
  const de = String(row.de);
  const tr = String(row.tr);
  const cefrLevel = String(row.cefr_level || "A1");
  const canonicalKey = canonicalPersonalKey(de);
  const senseKey = buildPersonalSenseKey(de, tr);
  const personalVocabId = stablePersonalVocabId(userId, senseKey);
  const nowIso = new Date().toISOString();

  const tx = await db.transaction("write");
  try {
    // Ensure a dedicated personal source for KapsGerman AI Studio exists for this user
    const sourceKey = `studio_personal_${userId}`;
    const srcRes = await tx.execute({
      sql: `SELECT id FROM german_personal_sources WHERE user_id = ? AND source_type = 'ai_studio' AND deleted_at IS NULL LIMIT 1`,
      args: [userId],
    });
    const sourceId =
      srcRes.rows.length > 0
        ? String(srcRes.rows[0].id)
        : `psrc_${createHash("sha256").update(sourceKey).digest("hex").slice(0, 14)}`;
    if (srcRes.rows.length === 0) {
      await tx.execute({
        sql: `INSERT INTO german_personal_sources (id, user_id, title, source_type, raw_text, content_hash, sync_status, created_at, updated_at)
              VALUES (?, ?, ?, 'ai_studio', '', ?, 'synced', ?, ?)`,
        args: [sourceId, userId, "KapsGerman AI Studio", sourceKey, nowIso, nowIso],
      });
    }

    const existingPersonal = await tx.execute({
      sql: `SELECT id FROM german_personal_vocab WHERE (id = ? OR sense_key = ?) AND user_id = ? LIMIT 1`,
      args: [personalVocabId, senseKey, userId],
    });
    const alreadySaved = existingPersonal.rows.length > 0;
    const resolvedPersonalId = alreadySaved ? String(existingPersonal.rows[0].id) : personalVocabId;

    if (!alreadySaved) {
      await tx.execute({
        sql: `INSERT INTO german_personal_vocab (
                id, user_id, canonical_key, sense_key, de, tr, part_of_speech, article, plural,
                reflexive, separable, required_case, cefr_level, cefr_confidence, cefr_source,
                category, example_de, example_tr, notes, created_at, updated_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0.9, 'ai_studio', 'AI Studio', ?, ?, ?, ?, ?)`,
        args: [
          resolvedPersonalId,
          userId,
          canonicalKey,
          senseKey,
          de,
          tr,
          String(row.pos || "other"),
          row.article ? String(row.article) : "",
          row.plural ? String(row.plural) : "",
          Number(row.reflexive || 0),
          Number(row.separable || 0),
          row.preposition_case ? String(row.preposition_case) : "",
          cefrLevel,
          String(row.example_de || ""),
          String(row.example_tr || ""),
          String(row.notes_tr || "KapsGerman AI Studio ile keşfedildi."),
          nowIso,
          nowIso,
        ],
      });

      await tx.execute({
        sql: `INSERT OR IGNORE INTO german_personal_source_items (id, source_id, user_id, vocab_id, original_excerpt, line_number, excluded, active, created_at, updated_at)
              VALUES (?, ?, ?, ?, ?, 0, 0, 1, ?, ?)`,
        args: [`psi_${randomUUID().slice(0, 12)}`, sourceId, userId, resolvedPersonalId, `${de} — ${tr}`, nowIso, nowIso],
      });
    }

    // Carry over existing mastery from studio vocabId to resolvedPersonalId if present
    const stMastery = await tx.execute({
      sql: `SELECT * FROM german_mastery WHERE user_id = ? AND word_id = ? LIMIT 1`,
      args: [userId, vocabId],
    });
    if (stMastery.rows.length > 0) {
      const m = stMastery.rows[0];
      await tx.execute({
        sql: `INSERT INTO german_mastery (
                user_id, word_id, cefr_level, consecutive_correct, total_correct,
                total_incorrect, mastery_status, last_practiced_at, mastered_at
              ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
              ON CONFLICT(user_id, word_id) DO UPDATE SET
                consecutive_correct = MAX(german_mastery.consecutive_correct, excluded.consecutive_correct),
                total_correct = MAX(german_mastery.total_correct, excluded.total_correct),
                mastery_status = CASE
                  WHEN MAX(german_mastery.consecutive_correct, excluded.consecutive_correct) >= 5 THEN 'mastered'
                  WHEN MAX(german_mastery.consecutive_correct, excluded.consecutive_correct) >= 3 THEN 'almost_mastered'
                  WHEN MAX(german_mastery.consecutive_correct, excluded.consecutive_correct) >= 1 THEN 'learning'
                  ELSE 'not_learned'
                END`,
        args: [
          userId,
          resolvedPersonalId,
          String(m.cefr_level || cefrLevel),
          Number(m.consecutive_correct || 0),
          Number(m.total_correct || 0),
          Number(m.total_incorrect || 0),
          String(m.mastery_status || "not_learned"),
          m.last_practiced_at ? String(m.last_practiced_at) : null,
          m.mastered_at ? String(m.mastered_at) : null,
        ],
      });
    }

    await tx.execute({
      sql: `UPDATE german_studio_vocab
            SET saved_to_personal = 1, personal_vocab_id = ?, updated_at = CURRENT_TIMESTAMP
            WHERE id = ? AND user_id = ?`,
      args: [resolvedPersonalId, vocabId, userId],
    });

    await tx.commit();
    return { ok: true, personalVocabId: resolvedPersonalId, alreadySaved, de, tr };
  } catch (err) {
    try {
      await tx.rollback();
    } catch {
      // ignore
    }
    throw err;
  }
}

export async function computeStudioTopicProgress(
  db: Client,
  userId: number,
  topicId: string,
): Promise<StudioTopicProgressSummary | null> {
  const topicRes = await db.execute({
    sql: `SELECT * FROM german_studio_topics WHERE id = ? AND user_id = ? LIMIT 1`,
    args: [topicId, userId],
  });
  if (topicRes.rows.length === 0) return null;
  const t = topicRes.rows[0];
  const plan = safeJsonParse<StudioTopicPlan>(t.plan_json, {
    normalizedTopicKey: String(t.normalized_topic_key),
    titleTr: String(t.title_tr),
    titleDe: String(t.title_de || ""),
    originalPrompt: String(t.title_tr),
    cefrLevel: (String(t.cefr_level || "A1") as StudioCefrLevel),
    category: "mixed",
    summaryTr: "",
    learningObjectivesTr: [],
    subtopics: [],
    grammarFocuses: [],
    scenarioContextsTr: [],
    expandedFromBroadTopic: false,
  });

  const vocabRes = await db.execute({
    sql: `SELECT id, de, tr, subtopic_id FROM german_studio_vocab WHERE user_id = ? AND topic_id = ?`,
    args: [userId, topicId],
  });
  const vocabRows = vocabRes.rows.map((r) => ({
    id: String(r.id),
    de: String(r.de),
    tr: String(r.tr),
    subtopicId: String(r.subtopic_id || "core"),
  }));
  const masteryMap = await loadMasteryMapForIds(
    db,
    userId,
    vocabRows.map((v) => v.id),
  );

  let masteredVocab = 0;
  let almostMasteredVocab = 0;
  let learningVocab = 0;
  let unseenVocab = 0;
  const weakVocab: Array<{ vocabId: string; de: string; tr: string; consecutiveCorrect: number }> = [];

  for (const v of vocabRows) {
    const m = masteryMap.get(v.id);
    if (!m || (m.totalCorrect === 0 && m.totalIncorrect === 0)) {
      unseenVocab++;
    } else if (m.masteryStatus === "mastered") {
      masteredVocab++;
    } else if (m.masteryStatus === "almost_mastered") {
      almostMasteredVocab++;
    } else {
      learningVocab++;
    }
    if (m && (m.totalIncorrect > 0 || (m.consecutiveCorrect < 3 && m.totalCorrect + m.totalIncorrect > 0))) {
      weakVocab.push({
        vocabId: v.id,
        de: v.de,
        tr: v.tr,
        consecutiveCorrect: m.consecutiveCorrect,
      });
    }
  }

  const totalVocab = vocabRows.length;
  const masteryPercent = totalVocab > 0 ? Math.round((masteredVocab / totalVocab) * 100) : 0;

  const sessRes = await db.execute({
    sql: `SELECT id, status, summary_json FROM german_studio_sessions WHERE user_id = ? AND topic_id = ?`,
    args: [userId, topicId],
  });
  let sessionsCompleted = 0;
  const accValues: number[] = [];
  for (const s of sessRes.rows) {
    if (String(s.status) === "completed") {
      sessionsCompleted++;
      const sum = safeJsonParse<StudioPerformanceSummary | null>(s.summary_json, null);
      if (sum && typeof sum.accuracyPercent === "number") accValues.push(sum.accuracyPercent);
    }
  }
  const averageAccuracy =
    accValues.length > 0 ? Math.round(accValues.reduce((a, b) => a + b, 0) / accValues.length) : null;

  // Subtopic accuracy from studio attempts across sessions in this topic
  const attemptRes = await db.execute({
    sql: `SELECT a.subtopic_id, a.is_correct
          FROM german_studio_attempts a
          JOIN german_studio_sessions s ON s.id = a.session_id
          WHERE a.user_id = ? AND s.topic_id = ? AND a.evaluation_status = 'graded' AND a.is_correct IS NOT NULL`,
    args: [userId, topicId],
  });
  const subStats = new Map<string, { correct: number; total: number }>();
  for (const r of attemptRes.rows) {
    const sid = String(r.subtopic_id || "core");
    const cur = subStats.get(sid) || { correct: 0, total: 0 };
    cur.total++;
    if (Number(r.is_correct) === 1) cur.correct++;
    subStats.set(sid, cur);
  }

  const subtopics = (plan.subtopics || []).map((st) => {
    const stVocab = vocabRows.filter((v) => v.subtopicId === st.id);
    const stMastered = stVocab.filter((v) => masteryMap.get(v.id)?.masteryStatus === "mastered").length;
    const stats = subStats.get(st.id);
    return {
      subtopicId: st.id,
      titleTr: st.titleTr,
      totalVocab: stVocab.length,
      masteredVocab: stMastered,
      accuracy: stats && stats.total > 0 ? Math.round((stats.correct / stats.total) * 100) : null,
    };
  });

  weakVocab.sort((a, b) => a.consecutiveCorrect - b.consecutiveCorrect);

  return {
    topicId,
    normalizedTopicKey: String(t.normalized_topic_key),
    titleTr: String(t.title_tr),
    titleDe: String(t.title_de || ""),
    cefrLevel: String(t.cefr_level || "A1") as StudioCefrLevel,
    totalVocab,
    masteredVocab,
    almostMasteredVocab,
    learningVocab,
    unseenVocab,
    masteryPercent,
    sessionsCompleted,
    sessionsTotal: sessRes.rows.length,
    averageAccuracy,
    lastStudiedAt: t.last_studied_at ? String(t.last_studied_at) : null,
    subtopics,
    weakVocab: weakVocab.slice(0, 12),
  };
}

export async function attachMasteryAndPronunciationToVocab(
  db: Client,
  userId: number,
  vocab: StudioVocabItem[],
): Promise<StudioVocabItem[]> {
  const masteryMap = await loadMasteryMapForIds(
    db,
    userId,
    vocab.map((v) => v.id),
  );
  const savedRes = await db.execute({
    sql: `SELECT id, saved_to_personal, personal_vocab_id FROM german_studio_vocab WHERE user_id = ?`,
    args: [userId],
  });
  const savedMap = new Map<string, { saved: boolean; personalId: string | null }>();
  for (const r of savedRes.rows) {
    savedMap.set(String(r.id), {
      saved: Number(r.saved_to_personal || 0) === 1,
      personalId: r.personal_vocab_id ? String(r.personal_vocab_id) : null,
    });
  }

  return vocab.map((v) => {
    const m = masteryMap.get(v.id);
    const sv = savedMap.get(v.id);
    return {
      ...v,
      savedToPersonal: v.source === "personal" || Boolean(sv?.saved) || Boolean(v.savedToPersonal),
      personalVocabId: sv?.personalId ?? v.personalVocabId ?? null,
      pronunciation: v.pronunciation || resolvePronunciation(v.de),
      masteryStatus: m?.masteryStatus || "not_learned",
      consecutiveCorrect: m?.consecutiveCorrect || 0,
    };
  });
}

export function mapJobRowToProgress(row: Record<string, unknown>, sessionMode: StudioMode): StudioJobProgress {
  const generatedCount = Number(row.generated_count || 0);
  const validatedCount = Number(row.validated_count || 0);
  const targetCount = Number(row.target_count || 20);
  const avgBatchMs = row.avg_batch_ms !== null && row.avg_batch_ms !== undefined ? Number(row.avg_batch_ms) : null;
  const remainingBatches =
    row.remaining_batches !== null && row.remaining_batches !== undefined ? Number(row.remaining_batches) : null;

  let estimatedRemainingSeconds: number | null = null;
  if (
    avgBatchMs &&
    avgBatchMs > 0 &&
    remainingBatches !== null &&
    remainingBatches > 0 &&
    (String(row.status) === "generating" || String(row.status) === "validating")
  ) {
    estimatedRemainingSeconds = Math.max(2, Math.round((avgBatchMs * remainingBatches) / 1000));
  }

  const status = String(row.status || "analyzing") as StudioJobStatus;
  const canStartEarly =
    sessionMode === "learning" &&
    Boolean(row.session_id) &&
    validatedCount >= Math.min(5, targetCount) &&
    (status === "generating" || status === "validating");

  return {
    jobId: String(row.id),
    status,
    stageKey: String(row.stage_key || status),
    stageMessageTr: String(row.stage_message_tr || "Hazırlanıyor..."),
    generatedCount,
    validatedCount,
    targetCount,
    estimatedRemainingSeconds,
    canStartEarly,
    sessionId: row.session_id ? String(row.session_id) : null,
    errorMessageTr: row.error_message_tr ? String(row.error_message_tr) : null,
    aiMode: (String(row.ai_mode || "hybrid") as StudioJobProgress["aiMode"]),
    createdAt: String(row.created_at || new Date().toISOString()),
    updatedAt: String(row.updated_at || new Date().toISOString()),
  };
}

export async function listUserSavedExercises(
  db: Client,
  userId: number,
  filters?: { search?: string; cefrLevel?: StudioCefrLevel | "all" },
): Promise<StudioSavedExerciseSummary[]> {
  const res = await db.execute({
    sql: `SELECT s.id, s.topic_id, s.title_tr, s.cefr_level, s.mode, s.length_preset, s.status,
                 s.questions_json, s.answers_json, s.summary_json, s.mini_lesson_json,
                 s.follow_up_kind, s.created_at, s.updated_at, s.completed_at,
                 t.title_tr AS topic_title_tr
          FROM german_studio_sessions s
          LEFT JOIN german_studio_topics t ON t.id = s.topic_id AND t.user_id = s.user_id
          WHERE s.user_id = ? AND s.status != 'cancelled'
          ORDER BY s.updated_at DESC
          LIMIT 100`,
    args: [userId],
  });

  const topicProgressCache = new Map<string, number>();
  const items: StudioSavedExerciseSummary[] = [];
  const searchLower = (filters?.search || "").trim().toLocaleLowerCase("tr");

  for (const r of res.rows) {
    const level = String(r.cefr_level || "A1") as StudioCefrLevel;
    if (filters?.cefrLevel && filters.cefrLevel !== "all" && level !== filters.cefrLevel) {
      continue;
    }
    const titleTr = String(r.title_tr || "");
    const topicTitleTr = String(r.topic_title_tr || titleTr);
    if (
      searchLower &&
      !titleTr.toLocaleLowerCase("tr").includes(searchLower) &&
      !topicTitleTr.toLocaleLowerCase("tr").includes(searchLower)
    ) {
      continue;
    }

    const topicId = String(r.topic_id);
    if (!topicProgressCache.has(topicId)) {
      const tp = await computeStudioTopicProgress(db, userId, topicId);
      topicProgressCache.set(topicId, tp?.masteryPercent ?? 0);
    }

    const questions = safeJsonParse<StoredStudioQuestion[]>(r.questions_json, []);
    const answers = safeJsonParse<Record<string, StudioAnswerFeedback>>(r.answers_json, {});
    const summary = safeJsonParse<StudioPerformanceSummary | null>(r.summary_json, null);
    const answerList = Object.values(answers);
    const gradedAnswers = answerList.filter((a) => a.evaluationStatus === "graded" && a.isCorrect !== null);
    const correctCount = gradedAnswers.filter((a) => a.isCorrect === true).length;
    const accuracyPercent =
      summary?.accuracyPercent ??
      (gradedAnswers.length > 0 ? Math.round((correctCount / gradedAnswers.length) * 100) : null);

    items.push({
      sessionId: String(r.id),
      topicId,
      titleTr,
      topicTitleTr,
      cefrLevel: level,
      mode: String(r.mode || "learning") as StudioMode,
      lengthPreset: String(r.length_preset || "standard") as StudioSessionLengthPreset,
      status: String(r.status || "ready") as StudioJobStatus,
      totalQuestions: questions.length,
      answeredCount: answerList.length,
      correctCount,
      accuracyPercent,
      topicMasteryPercent: topicProgressCache.get(topicId) ?? 0,
      hasMiniLesson: Boolean(r.mini_lesson_json && String(r.mini_lesson_json).length > 4),
      followUpKind: r.follow_up_kind ? (String(r.follow_up_kind) as StudioFollowUpKind) : null,
      createdAt: String(r.created_at || new Date().toISOString()),
      updatedAt: String(r.updated_at || new Date().toISOString()),
      completedAt: r.completed_at ? String(r.completed_at) : null,
    });
  }

  return items;
}

export async function createStudioJobRecord(
  db: Client,
  userId: number,
  config: StudioConfigInput,
  targetCount: number,
): Promise<string> {
  const jobId = `stj_${randomUUID().slice(0, 12)}`;
  await db.execute({
    sql: `INSERT INTO german_studio_jobs (
            id, user_id, status, stage_key, stage_message_tr, generated_count,
            validated_count, target_count, config_json
          ) VALUES (?, ?, 'analyzing', 'analyzing', 'Konu analiz ediliyor...', 0, 0, ?, ?)`,
    args: [jobId, userId, targetCount, JSON.stringify(config)],
  });
  return jobId;
}

export async function updateStudioJobRecord(
  db: Client,
  jobId: string,
  patch: Partial<{
    sessionId: string | null;
    status: StudioJobStatus;
    stageKey: string;
    stageMessageTr: string;
    generatedCount: number;
    validatedCount: number;
    targetCount: number;
    avgBatchMs: number | null;
    remainingBatches: number | null;
    aiMode: "ai" | "hybrid" | "deterministic_fallback";
    errorMessageTr: string | null;
    cancelled: boolean;
    finished: boolean;
  }>,
): Promise<void> {
  const sets: string[] = ["updated_at = CURRENT_TIMESTAMP"];
  const args: Array<string | number | null> = [];
  if (patch.sessionId !== undefined) {
    sets.push("session_id = ?");
    args.push(patch.sessionId);
  }
  if (patch.status !== undefined) {
    sets.push("status = ?");
    args.push(patch.status);
  }
  if (patch.stageKey !== undefined) {
    sets.push("stage_key = ?");
    args.push(patch.stageKey);
  }
  if (patch.stageMessageTr !== undefined) {
    sets.push("stage_message_tr = ?");
    args.push(patch.stageMessageTr);
  }
  if (patch.generatedCount !== undefined) {
    sets.push("generated_count = ?");
    args.push(patch.generatedCount);
  }
  if (patch.validatedCount !== undefined) {
    sets.push("validated_count = ?");
    args.push(patch.validatedCount);
  }
  if (patch.targetCount !== undefined) {
    sets.push("target_count = ?");
    args.push(patch.targetCount);
  }
  if (patch.avgBatchMs !== undefined) {
    sets.push("avg_batch_ms = ?");
    args.push(patch.avgBatchMs);
  }
  if (patch.remainingBatches !== undefined) {
    sets.push("remaining_batches = ?");
    args.push(patch.remainingBatches);
  }
  if (patch.aiMode !== undefined) {
    sets.push("ai_mode = ?");
    args.push(patch.aiMode);
  }
  if (patch.errorMessageTr !== undefined) {
    sets.push("error_message_tr = ?");
    args.push(patch.errorMessageTr);
  }
  if (patch.cancelled !== undefined) {
    sets.push("cancelled = ?");
    args.push(patch.cancelled ? 1 : 0);
  }
  if (patch.finished) {
    sets.push("finished_at = CURRENT_TIMESTAMP");
  }
  args.push(jobId);
  await db.execute({
    sql: `UPDATE german_studio_jobs SET ${sets.join(", ")} WHERE id = ?`,
    args,
  });
}

export async function saveStudioSessionRecord(
  db: Client,
  params: {
    sessionId: string;
    userId: number;
    topicId: string;
    titleTr: string;
    cefrLevel: StudioCefrLevel;
    mode: StudioMode;
    lengthPreset: StudioSessionLengthPreset;
    status: StudioJobStatus;
    targetCount: number;
    config: StudioConfigInput;
    topicPlan: StudioTopicPlan;
    vocab: StudioVocabItem[];
    miniLesson: StudioMiniLesson | null;
    questions: StoredStudioQuestion[];
    parentSessionId?: string | null;
    followUpKind?: StudioFollowUpKind | null;
  },
): Promise<void> {
  await db.execute({
    sql: `INSERT INTO german_studio_sessions (
            id, user_id, topic_id, title_tr, cefr_level, mode, length_preset, status,
            target_count, config_json, topic_plan_json, vocab_json, mini_lesson_json,
            questions_json, answers_json, parent_session_id, follow_up_kind, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '{}', ?, ?, CURRENT_TIMESTAMP)
          ON CONFLICT(id) DO UPDATE SET
            status = excluded.status,
            target_count = excluded.target_count,
            vocab_json = excluded.vocab_json,
            mini_lesson_json = excluded.mini_lesson_json,
            questions_json = excluded.questions_json,
            updated_at = CURRENT_TIMESTAMP`,
    args: [
      params.sessionId,
      params.userId,
      params.topicId,
      params.titleTr,
      params.cefrLevel,
      params.mode,
      params.lengthPreset,
      params.status,
      params.targetCount,
      JSON.stringify(params.config),
      JSON.stringify(params.topicPlan),
      JSON.stringify(params.vocab),
      params.miniLesson ? JSON.stringify(params.miniLesson) : null,
      JSON.stringify(params.questions),
      params.parentSessionId ?? null,
      params.followUpKind ?? null,
    ],
  });
}
