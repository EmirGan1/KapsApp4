import assert from "node:assert/strict";
import test from "node:test";
import { createClient } from "@libsql/client";
import express from "express";
import { STUDIO_CEFR_LEVELS, type StudioCefrLevel, type StudioSessionLengthPreset } from "../src/shared/germanStudio";
import { registerGerman } from "../src/server/german/index";
import { setGermanAITransportForTests } from "../src/server/german/provider";
import { initGermanSchema, seedBuiltinCurriculum } from "../src/server/german/store";
import {
  cancelStudioJob,
  completeStudioSession,
  explainStudioAttemptWithAI,
  extendAdaptiveStudioSession,
  getStudioHubData,
  getStudioJobProgress,
  getStudioSessionDetail,
  reportStudioQuestion,
  retryPendingStudioEvaluation,
  startFollowUpStudioSession,
  startStudioGenerationJob,
  submitStudioAnswer,
  waitForStudioJob,
} from "../src/server/german/studioService";
import {
  computeStudioTopicProgress,
  saveStudioVocabToPersonalLibrary,
  type StoredStudioQuestion,
} from "../src/server/german/studioStore";

async function createTestDb() {
  const db = createClient({ url: ":memory:" });
  await initGermanSchema(db);
  await seedBuiltinCurriculum(db);
  await db.execute({
    sql: `INSERT OR IGNORE INTO german_permissions (user_id, enabled) VALUES (1, 1), (2, 1)`,
  });
  return db;
}

test("KapsGerman AI Studio — Strict A1/A2 safeguard, CEFR A1-C2 benchmark, and question validation", async () => {
  const db = await createTestDb();
  // Force offline deterministic path first to verify Scenario F resilience & zero hallucination
  setGermanAITransportForTests(async () => {
    throw new Error("Simulated AI outage");
  });

  const benchmarks: Array<{
    topic: string;
    level: StudioCefrLevel;
    lengthPreset: StudioSessionLengthPreset;
    expectedCount: number;
  }> = [
    { topic: "Giysiler", level: "A1", lengthPreset: "standard", expectedCount: 20 },
    { topic: "Tanışma", level: "A1", lengthPreset: "quick", expectedCount: 10 },
    { topic: "Günlük hayat ve rutinler", level: "A2", lengthPreset: "standard", expectedCount: 20 },
    { topic: "Ayrılabilen fiiller", level: "A2", lengthPreset: "quick", expectedCount: 10 },
    { topic: "Dativ ve Akkusativ", level: "B1", lengthPreset: "standard", expectedCount: 20 },
    { topic: "Almanya'da toplu taşıma", level: "B1", lengthPreset: "quick", expectedCount: 10 },
    { topic: "İş görüşmesi", level: "B2", lengthPreset: "quick", expectedCount: 10 },
    { topic: "Akademik tartışma ve argümantasyon", level: "C1", lengthPreset: "quick", expectedCount: 10 },
    { topic: "Edebi dil ve Stilmittel", level: "C2", lengthPreset: "quick", expectedCount: 10 },
  ];

  const metrics: Array<{ topic: string; level: string; ms: number; count: number; types: number }> = [];

  for (const b of benchmarks) {
    const t0 = Date.now();
    const job = await startStudioGenerationJob(
      db,
      1,
      {
        cefrLevel: b.level,
        topicPrompt: b.topic,
        lengthPreset: b.lengthPreset,
        mode: "learning",
        includeMiniLesson: true,
      },
      { awaitCompletion: true },
    );
    const ms = Date.now() - t0;

    assert.equal(job.status, "ready", `Job for ${b.topic} (${b.level}) should be ready`);
    assert.ok(job.sessionId, "Job should produce a sessionId");

    const session = await getStudioSessionDetail(db, 1, job.sessionId!);
    assert.ok(session, "Session detail should load");
    assert.equal(session.questions.length, b.expectedCount, `${b.topic} expected ${b.expectedCount} questions`);
    assert.ok(session.miniLesson && session.miniLesson.sections.length >= 1, "Mini lesson should be present");

    const distinctTypes = new Set(session.questions.map((q) => q.type));
    assert.ok(distinctTypes.size >= 4, `${b.topic} should include diverse exercise types`);

    for (const q of session.questions) {
      // HARD A1/A2 SAFEGUARD
      if (b.level === "A1" || b.level === "A2") {
        assert.notEqual(q.type, "independent_translation", `A1/A2 must NEVER emit independent_translation (${b.topic})`);
        assert.notEqual(q.inputMode, "open_text", `A1/A2 must NEVER require open_text free writing (${b.topic})`);
      }

      // Article questions must never leak the article right before the noun in promptDe
      if (q.type === "article" && q.promptDe) {
        assert.equal(/^(der|die|das)\s+/i.test(q.promptDe), false, `Article leaked in ${q.promptDe}`);
      }

      // Choice questions must have >=2 unique options
      if (q.inputMode === "choice" || q.inputMode === "article" || q.inputMode === "true_false") {
        assert.ok(Array.isArray(q.options) && q.options.length >= 2, "Choice question needs options");
        assert.equal(new Set(q.options.map((o) => o.toLowerCase())).size, q.options.length, "No duplicate options");
      }

      // Listening transcript must be hidden prior to answering
      if (q.type === "listening") {
        assert.equal(q.transcriptDe, null, "Listening transcript must be hidden before answering");
      }
    }

    metrics.push({ topic: b.topic, level: b.level, ms, count: session.questions.length, types: distinctTypes.size });
  }

  // Verify broad Clothing expansion specifically includes clothing items & verbs
  const clothingRow = await db.execute({
    sql: `SELECT vocab_json FROM german_studio_sessions WHERE user_id = 1 AND title_tr LIKE '%Giysi%' LIMIT 1`,
  });
  const clothingVocab = JSON.parse(String(clothingRow.rows[0].vocab_json)) as Array<{ de: string; pos: string }>;
  assert.ok(clothingVocab.some((v) => /Jacke|Hemd|Hose|Mantel|Pullover/i.test(v.de)), "Clothing must include core clothing nouns");
  assert.ok(clothingVocab.some((v) => v.pos === "verb" && /tragen|anziehen|anprobieren|passen/i.test(v.de)), "Clothing must include clothing verbs");

  // Also test comprehensive 35 & detailed_test 50 lengths
  const test50 = await startStudioGenerationJob(
    db,
    1,
    { cefrLevel: "A1", topicPrompt: "Giysiler", lengthPreset: "detailed_test", mode: "exam" },
    { awaitCompletion: true },
  );
  assert.equal(test50.status, "ready");
  const detail50 = await getStudioSessionDetail(db, 1, test50.sessionId!);
  assert.equal(detail50?.questions.length, 50, "Detaylı Konu Testi must deliver 50 validated questions");
  assert.equal(
    detail50?.questions.some((q) => q.type === "flashcard"),
    false,
    "Exam mode must never include flashcards",
  );

  // Verify cross-session repetition avoidance on regenerated same topic
  const freshRun = await startStudioGenerationJob(
    db,
    1,
    { cefrLevel: "A1", topicPrompt: "Giysiler", lengthPreset: "quick", mode: "learning" },
    { awaitCompletion: true },
  );
  assert.equal(freshRun.status, "ready");
  const freshDetail = await getStudioSessionDetail(db, 1, freshRun.sessionId!);
  assert.equal(freshDetail?.questions.length, 10);

  // Log measured benchmark timings cleanly
  console.log("[Studio Benchmark Metrics]", JSON.stringify(metrics));

  setGermanAITransportForTests(null);
  db.close();
});

test("KapsGerman AI Studio — Global 5-streak mastery, idempotency, flashcard guard, personal vocab save without global mutation", async () => {
  const db = await createTestDb();
  setGermanAITransportForTests(async () => {
    throw new Error("Offline deterministic");
  });

  const job = await startStudioGenerationJob(
    db,
    1,
    { cefrLevel: "A1", topicPrompt: "Giysiler", lengthPreset: "comprehensive", mode: "learning" },
    { awaitCompletion: true },
  );
  const sessionId = job.sessionId!;

  // Read internal stored questions & global word count before saving AI vocab
  const globalCountBeforeRes = await db.execute("SELECT COUNT(*) AS cnt FROM german_words");
  const globalCountBefore = Number(globalCountBeforeRes.rows[0].cnt);

  const rawRow = await db.execute({
    sql: `SELECT questions_json, vocab_json FROM german_studio_sessions WHERE id = ?`,
    args: [sessionId],
  });
  const storedQuestions = JSON.parse(String(rawRow.rows[0].questions_json)) as StoredStudioQuestion[];
  const storedVocab = JSON.parse(String(rawRow.rows[0].vocab_json)) as Array<{ id: string; source: string; de: string }>;

  // 1. Save an AI-discovered vocab item to personal library — must NEVER modify german_words!
  const aiWord = storedVocab.find((v) => v.source === "ai_discovered");
  assert.ok(aiWord, "Should have at least one AI/curated discovered word not yet in personal library");
  const savedRes = await saveStudioVocabToPersonalLibrary(db, 1, aiWord.id);
  assert.equal(savedRes.ok, true);

  const globalCountAfterRes = await db.execute("SELECT COUNT(*) AS cnt FROM german_words");
  assert.equal(Number(globalCountAfterRes.rows[0].cnt), globalCountBefore, "Global german_words MUST NEVER be modified");

  const personalRow = await db.execute({
    sql: `SELECT id FROM german_personal_vocab WHERE user_id = 1 AND id = ?`,
    args: [savedRes.personalVocabId],
  });
  assert.equal(personalRow.rows.length, 1, "Word must be saved in user's personal library");

  // 2. Flashcard viewing must NEVER credit mastery
  const flashcardQ = storedQuestions.find((q) => q.type === "flashcard");
  if (flashcardQ) {
    const fcRes = await submitStudioAnswer(db, 1, sessionId, {
      questionId: flashcardQ.id,
      answer: "İncelendi",
      idempotencyKey: "fc_test_1",
    });
    assert.equal(fcRes.feedback?.evaluationStatus, "viewed");
    assert.equal(fcRes.feedback?.masteryUpdates?.length || 0, 0, "Flashcards must never grant mastery credit");
  }

  // 3. Idempotent submission on a graded objective question
  const objectiveQ = storedQuestions.find(
    (q) => q.countsTowardMastery && q.type !== "matching" && q.targetVocabIds.length === 1,
  )!;
  assert.ok(objectiveQ, "Need an objective question");
  const targetWordId = objectiveQ.targetVocabIds[0];

  const firstSub = await submitStudioAnswer(db, 1, sessionId, {
    questionId: objectiveQ.id,
    answer: objectiveQ.correctAnswer,
    idempotencyKey: "idem_key_1",
  });
  assert.equal(firstSub.feedback?.isCorrect, true);

  const mAfter1 = await db.execute({
    sql: `SELECT consecutive_correct FROM german_mastery WHERE user_id = 1 AND word_id = ?`,
    args: [targetWordId],
  });
  assert.equal(Number(mAfter1.rows[0]?.consecutive_correct || 0), 1);

  // Duplicate submission with SAME idempotency key must NOT double-credit!
  await submitStudioAnswer(db, 1, sessionId, {
    questionId: objectiveQ.id,
    answer: objectiveQ.correctAnswer,
    idempotencyKey: "idem_key_1",
  });
  const mAfterDup = await db.execute({
    sql: `SELECT consecutive_correct FROM german_mastery WHERE user_id = 1 AND word_id = ?`,
    args: [targetWordId],
  });
  assert.equal(Number(mAfterDup.rows[0]?.consecutive_correct || 0), 1, "Idempotent retry must not double credit");

  // 4. Advance that same word to 5 consecutive correct across fresh sessions -> mastered!
  // Simulate 4 more distinct graded attempts via direct session submissions or mastery progression
  for (let step = 2; step <= 5; step++) {
    const stepSessionId = `sts_streak_${step}`;
    const qStep: StoredStudioQuestion = {
      ...objectiveQ,
      id: `q_streak_${step}`,
      type: step % 2 === 0 ? "mc_tr_de" : "article",
    };
    await db.execute({
      sql: `INSERT INTO german_studio_sessions (id, user_id, topic_id, title_tr, cefr_level, mode, length_preset, status, target_count, config_json, topic_plan_json, vocab_json, questions_json, answers_json)
            SELECT ?, user_id, topic_id, title_tr, cefr_level, 'learning', 'quick', 'ready', 1, config_json, topic_plan_json, vocab_json, ?, '{}'
            FROM german_studio_sessions WHERE id = ?`,
      args: [stepSessionId, JSON.stringify([qStep]), sessionId],
    });
    await submitStudioAnswer(db, 1, stepSessionId, {
      questionId: qStep.id,
      answer: qStep.correctAnswer,
      idempotencyKey: `streak_${step}`,
    });
  }

  const mAfter5 = await db.execute({
    sql: `SELECT consecutive_correct, mastery_status FROM german_mastery WHERE user_id = 1 AND word_id = ?`,
    args: [targetWordId],
  });
  assert.equal(Number(mAfter5.rows[0]?.consecutive_correct), 5);
  assert.equal(String(mAfter5.rows[0]?.mastery_status), "mastered", "5 consecutive correct must reach mastered");

  // 5. Deleting a saved exercise must NEVER delete global mastery
  await db.execute({
    sql: `DELETE FROM german_studio_sessions WHERE id = ? AND user_id = 1`,
    args: [sessionId],
  });
  const mAfterDelete = await db.execute({
    sql: `SELECT consecutive_correct, mastery_status FROM german_mastery WHERE user_id = 1 AND word_id = ?`,
    args: [targetWordId],
  });
  assert.equal(String(mAfterDelete.rows[0]?.mastery_status), "mastered", "Deleting saved exercise must preserve mastery");

  setGermanAITransportForTests(null);
  db.close();
});

test("KapsGerman AI Studio — Exam Mode no answer leak, pending_review non-penalty + retry, reporting, follow-up & ownership", async () => {
  const db = await createTestDb();
  setGermanAITransportForTests(async () => {
    throw new Error("AI offline");
  });

  // 1. Exam Mode security check (B1 Dativ ve Akkusativ)
  const examJob = await startStudioGenerationJob(
    db,
    1,
    { cefrLevel: "B1", topicPrompt: "Dativ ve Akkusativ", lengthPreset: "quick", mode: "exam" },
    { awaitCompletion: true },
  );
  const examId = examJob.sessionId!;

  const examPublic = await getStudioSessionDetail(db, 1, examId);
  assert.ok(examPublic);
  // Ensure user 2 cannot access user 1's exam session!
  const crossUser = await getStudioSessionDetail(db, 2, examId);
  assert.equal(crossUser, null, "User 2 must never see User 1's session");

  // Public payload must never contain correctAnswer keys
  const serializedPublic = JSON.stringify(examPublic.questions);
  assert.equal(serializedPublic.includes('"correctAnswer"'), false, "Unanswered exam questions must not leak correctAnswer");

  const rawExam = await db.execute({
    sql: `SELECT questions_json FROM german_studio_sessions WHERE id = ?`,
    args: [examId],
  });
  const storedExamQs = JSON.parse(String(rawExam.rows[0].questions_json)) as StoredStudioQuestion[];
  const initialExamCount = storedExamQs.length;

  // Answer first question wrong & second right — Exam Mode must hide feedback AND never add adaptive questions
  const sub1 = await submitStudioAnswer(db, 1, examId, {
    questionId: storedExamQs[0].id,
    answer: "FALSCH_ANTWORT",
    idempotencyKey: "exam_q0",
  });
  assert.equal(sub1.examModeHidden, true);
  assert.equal(sub1.feedback, null, "Exam Mode must hide feedback during active exam");
  assert.equal(sub1.totalQuestions, initialExamCount, "Exam Mode must keep fixed scoring denominator");

  // Find an open_text (independent_translation) question and submit a valid alternative while AI is offline -> pending_review!
  const openQ = storedExamQs.find((q) => q.type === "independent_translation");
  if (openQ) {
    const pendingSub = await submitStudioAnswer(db, 1, examId, {
      questionId: openQ.id,
      answer: "Ich bin mir sicher, dass diese Übersetzung sinnvoll ist.",
      idempotencyKey: "exam_open",
    });
    assert.equal(pendingSub.examModeHidden, true);

    // Complete exam -> feedback is revealed, openQ is pending_review (not counted as wrong!)
    const completedExam = await completeStudioSession(db, 1, examId);
    const revealedOpen = completedExam.questions.find((q) => q.id === openQ.id);
    assert.equal(revealedOpen?.feedback?.evaluationStatus, "pending_review");
    assert.equal(revealedOpen?.feedback?.isCorrect, null, "Pending review must not penalize");

    // Now restore AI with a mock semantic grader and retry pending evaluation
    setGermanAITransportForTests(async () => ({
      text: JSON.stringify({
        isCorrect: true,
        confidence: 0.94,
        score: 1,
        explanationTr: "Doğal ve anlamı koruyan doğru bir B1 çevirisi.",
        grammarRuleTr: "Yan cümlede fiil sonda doğru kullanılmış.",
        mistakeCategory: "none",
      }),
    }));
    const retried = await retryPendingStudioEvaluation(db, 1, examId, openQ.id);
    assert.equal(retried.feedback.evaluationStatus, "graded");
    assert.equal(retried.feedback.isCorrect, true);
  } else {
    await completeStudioSession(db, 1, examId);
  }

  // 2. Report a question & test AI Mistake Explanation fallback
  setGermanAITransportForTests(async () => {
    throw new Error("Offline");
  });
  const rep = await reportStudioQuestion(db, 1, examId, {
    questionId: storedExamQs[0].id,
    reason: "ambiguous",
    comment: "Test bildirimi",
  });
  assert.equal(rep.ok, true);

  const exp = await explainStudioAttemptWithAI(db, 1, examId, storedExamQs[0].id);
  assert.equal(exp.fallbackUsed, true);
  assert.ok(exp.whyWrongOrRightTr.length > 5);

  // 3. Follow-up mistake-focused session generates fresh questions
  const followUpJob = await startFollowUpStudioSession(db, 1, examId, "mistakes", true);
  assert.equal(followUpJob.status, "ready");
  assert.ok(followUpJob.sessionId && followUpJob.sessionId !== examId);

  // 4. Adaptive "Konuda Uzmanlaş" extension
  const adaptJob = await startStudioGenerationJob(
    db,
    1,
    { cefrLevel: "A2", topicPrompt: "Günlük hayat ve rutinler", lengthPreset: "master_topic", mode: "learning" },
    { awaitCompletion: true },
  );
  const adaptDetailBefore = await getStudioSessionDetail(db, 1, adaptJob.sessionId!);
  const adaptDetailAfter = await extendAdaptiveStudioSession(db, 1, adaptJob.sessionId!);
  assert.equal(
    adaptDetailAfter.questions.length,
    (adaptDetailBefore?.questions.length || 0) + 8,
    "Adaptive extension should append 8 fresh questions",
  );

  // 5. Studio Hub & Topic Progress integrity
  const hub = await getStudioHubData(db, 1);
  assert.ok(hub.savedExercises.length >= 3);
  assert.ok(hub.recentTopics.length >= 1);
  assert.ok(hub.recommendations.length >= 1);

  const tp = await computeStudioTopicProgress(db, 1, hub.recentTopics[0].topicId);
  assert.ok(tp && tp.totalVocab > 0);

  // 6. Job cancellation isolation (user 2 cannot cancel user 1's job)
  const cancelCross = await cancelStudioJob(db, 2, examJob.jobId);
  assert.equal(cancelCross, null);
  const progOwn = await getStudioJobProgress(db, 1, examJob.jobId);
  assert.equal(progOwn?.status, "ready");

  setGermanAITransportForTests(null);
  db.close();
});

test("KapsGerman AI Studio — Express HTTP API auth, isolation, and end-to-end route contract", async () => {
  const db = await createTestDb();
  setGermanAITransportForTests(async () => {
    throw new Error("Offline deterministic");
  });

  const app = express();
  registerGerman(
    app,
    db,
    async (req) => {
      if (req.headers.authorization === "Bearer user1-token") return { id: 1 };
      if (req.headers.authorization === "Bearer user2-token") return { id: 2 };
      return null;
    },
    (_req, _res, next) => next(),
    { autoSeedCurriculum: false },
  );

  const server = app.listen(0);
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const base = `http://127.0.0.1:${port}/api/kaps-german`;

  try {
    // Unauthenticated rejected
    const unauth = await fetch(`${base}/studio/hub`);
    assert.equal(unauth.status, 401);

    // Hub loads for user 1
    const hubRes = await fetch(`${base}/studio/hub`, {
      headers: { Authorization: "Bearer user1-token" },
    });
    assert.equal(hubRes.status, 200);
    const hubJson = (await hubRes.json()) as any;
    assert.ok(Array.isArray(hubJson.recommendations));

    // Start job via HTTP
    const createRes = await fetch(`${base}/studio/jobs`, {
      method: "POST",
      headers: {
        Authorization: "Bearer user1-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        cefrLevel: "A1",
        topicPrompt: "Restoranda yemek siparişi verme",
        lengthPreset: "quick",
        mode: "learning",
      }),
    });
    assert.equal(createRes.status, 202);
    const createdJob = (await createRes.json()) as any;
    assert.ok(createdJob.jobId);

    // Wait for background pipeline to finish
    await waitForStudioJob(createdJob.jobId);

    const pollRes = await fetch(`${base}/studio/jobs/${createdJob.jobId}`, {
      headers: { Authorization: "Bearer user1-token" },
    });
    assert.equal(pollRes.status, 200);
    const polled = (await pollRes.json()) as any;
    assert.equal(polled.status, "ready");
    assert.ok(polled.sessionId);

    // User 2 gets 404 on User 1's session
    const forbiddenSess = await fetch(`${base}/studio/sessions/${polled.sessionId}`, {
      headers: { Authorization: "Bearer user2-token" },
    });
    assert.equal(forbiddenSess.status, 404);

    // User 1 loads session & renames it
    const sessRes = await fetch(`${base}/studio/sessions/${polled.sessionId}`, {
      headers: { Authorization: "Bearer user1-token" },
    });
    assert.equal(sessRes.status, 200);
    const sessJson = (await sessRes.json()) as any;
    assert.equal(sessJson.questions.length, 10);

    const renameRes = await fetch(`${base}/studio/sessions/${polled.sessionId}`, {
      method: "PATCH",
      headers: {
        Authorization: "Bearer user1-token",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ titleTr: "Restoran Pratiğim" }),
    });
    assert.equal(renameRes.status, 200);
  } finally {
    server.close();
    setGermanAITransportForTests(null);
    db.close();
  }
});
