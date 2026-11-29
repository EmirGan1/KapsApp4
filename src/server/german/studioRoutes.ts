import type { Router } from "express";
import type { Client } from "@libsql/client";
import { isStudioCefrLevel, type StudioCefrLevel, type StudioFollowUpKind } from "../../shared/germanStudio";
import {
  cancelStudioJob,
  completeStudioSession,
  explainStudioAttemptWithAI,
  extendAdaptiveStudioSession,
  getStudioHubData,
  getStudioJobProgress,
  getStudioSessionDetail,
  previewStudioTopic,
  replaceStudioQuestion,
  reportStudioQuestion,
  retryPendingStudioEvaluation,
  retryStudioJob,
  startFollowUpStudioSession,
  startStudioGenerationJob,
  submitStudioAnswer,
} from "./studioService";
import {
  computeStudioTopicProgress,
  listUserSavedExercises,
  saveStudioVocabToPersonalLibrary,
} from "./studioStore";

const VALID_FOLLOWUP_KINDS = new Set<StudioFollowUpKind>([
  "mistakes",
  "fresh",
  "harder",
  "vocab_review",
  "sentence_practice",
  "expand_topic",
]);

function getUserId(req: any, res: any): number {
  const uid = Number(res?.locals?.germanUser ?? req?.user?.id);
  if (!Number.isFinite(uid) || uid <= 0) {
    throw Object.assign(new Error("Oturum doğrulanamadı."), { status: 401 });
  }
  return uid;
}

export function registerGermanStudioRoutes(router: Router, db: Client): void {
  // Hub overview (active job, continuable sessions, library, recent topics, weak areas, recommendations)
  router.get("/studio/hub", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const hub = await getStudioHubData(db, userId);
      res.json(hub);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "AI Studio verileri yüklenemedi." });
    }
  });

  // Saved exercise library with search & CEFR filter
  router.get("/studio/library", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const search = typeof req.query.search === "string" ? req.query.search : "";
      const rawLevel = typeof req.query.level === "string" ? req.query.level : "all";
      const cefrLevel: StudioCefrLevel | "all" =
        rawLevel !== "all" && isStudioCefrLevel(rawLevel) ? rawLevel : "all";
      const items = await listUserSavedExercises(db, userId, { search, cefrLevel });
      res.json({ items });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Alıştırmalar yüklenemedi." });
    }
  });

  // Lightweight Topic Focus Preview before committing to full generation
  router.post("/studio/preview", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const preview = await previewStudioTopic(db, userId, req.body || {});
      res.json(preview);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Konu önizlemesi hazırlanamadı." });
    }
  });

  // Start a new AI Studio generation job
  router.post("/studio/jobs", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const progress = await startStudioGenerationJob(db, userId, req.body || {});
      res.status(202).json(progress);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Alıştırma başlatılamadı." });
    }
  });

  // Poll generation job progress
  router.get("/studio/jobs/:jobId", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const progress = await getStudioJobProgress(db, userId, String(req.params.jobId));
      if (!progress) return res.status(404).json({ error: "Oluşturma görevi bulunamadı." });
      res.json(progress);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Görev durumu alınamadı." });
    }
  });

  // Cancel active generation job safely
  router.post("/studio/jobs/:jobId/cancel", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const progress = await cancelStudioJob(db, userId, String(req.params.jobId));
      if (!progress) return res.status(404).json({ error: "İptal edilecek görev bulunamadı." });
      res.json(progress);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Görev iptal edilemedi." });
    }
  });

  // Retry failed/cancelled generation job
  router.post("/studio/jobs/:jobId/retry", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const progress = await retryStudioJob(db, userId, String(req.params.jobId));
      res.status(202).json(progress);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Tekrar deneme başlatılamadı." });
    }
  });

  // Load sanitized session detail (NEVER leaks answers in Exam Mode or before answering)
  router.get("/studio/sessions/:sessionId", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const detail = await getStudioSessionDetail(db, userId, String(req.params.sessionId));
      if (!detail) return res.status(404).json({ error: "Alıştırma oturumu bulunamadı." });
      res.json(detail);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Oturum yüklenemedi." });
    }
  });

  // Mark mini lesson completed (never grants mastery)
  router.post("/studio/sessions/:sessionId/mini-lesson-complete", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      await db.execute({
        sql: `UPDATE german_studio_sessions
              SET mini_lesson_completed = 1, updated_at = CURRENT_TIMESTAMP
              WHERE id = ? AND user_id = ?`,
        args: [String(req.params.sessionId), userId],
      });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Mini ders durumu kaydedilemedi." });
    }
  });

  // Submit answer (authoritative grading + idempotent global mastery update)
  router.post("/studio/sessions/:sessionId/answer", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const body = req.body || {};
      if (typeof body.questionId !== "string" || !body.questionId.trim()) {
        return res.status(400).json({ error: "Geçersiz soru kimliği." });
      }
      const result = await submitStudioAnswer(db, userId, String(req.params.sessionId), {
        questionId: body.questionId,
        answer: typeof body.answer === "string" ? body.answer : "",
        matching: body.matching && typeof body.matching === "object" ? body.matching : undefined,
        idempotencyKey: typeof body.idempotencyKey === "string" ? body.idempotencyKey : undefined,
        nextIndex: typeof body.nextIndex === "number" ? body.nextIndex : undefined,
      });
      res.json(result);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Yanıt değerlendirilemedi." });
    }
  });

  // Retry pending_review semantic evaluation
  router.post("/studio/sessions/:sessionId/retry-evaluation", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const questionId = String(req.body?.questionId || "");
      if (!questionId) return res.status(400).json({ error: "Soru kimliği gerekli." });
      const result = await retryPendingStudioEvaluation(db, userId, String(req.params.sessionId), questionId);
      res.json(result);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Yeniden değerlendirme yapılamadı." });
    }
  });

  // Pause & save session position
  router.post("/studio/sessions/:sessionId/pause", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const currentIndex = typeof req.body?.currentIndex === "number" ? Math.max(0, Math.floor(req.body.currentIndex)) : undefined;
      if (currentIndex !== undefined) {
        await db.execute({
          sql: `UPDATE german_studio_sessions
                SET status = CASE WHEN status = 'completed' THEN 'completed' ELSE 'paused' END,
                    current_index = ?, updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND user_id = ?`,
          args: [currentIndex, String(req.params.sessionId), userId],
        });
      } else {
        await db.execute({
          sql: `UPDATE german_studio_sessions
                SET status = CASE WHEN status = 'completed' THEN 'completed' ELSE 'paused' END,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = ? AND user_id = ?`,
          args: [String(req.params.sessionId), userId],
        });
      }
      res.json({ ok: true });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Oturum duraklatılamadı." });
    }
  });

  // Complete session & generate deterministic + AI performance summary
  router.post("/studio/sessions/:sessionId/complete", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const detail = await completeStudioSession(db, userId, String(req.params.sessionId));
      res.json(detail);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Oturum tamamlanamadı." });
    }
  });

  // Extend adaptive "Konuda Uzmanlaş" session
  router.post("/studio/sessions/:sessionId/extend", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const detail = await extendAdaptiveStudioSession(db, userId, String(req.params.sessionId));
      res.json(detail);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Yeni sorular eklenemedi." });
    }
  });

  // Start follow-up exercise (mistakes | fresh | harder | vocab_review | sentence_practice | expand_topic)
  router.post("/studio/sessions/:sessionId/followup", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const kind = String(req.body?.kind || "") as StudioFollowUpKind;
      if (!VALID_FOLLOWUP_KINDS.has(kind)) {
        return res.status(400).json({ error: "Geçersiz devam alıştırması türü." });
      }
      const progress = await startFollowUpStudioSession(db, userId, String(req.params.sessionId), kind);
      res.status(202).json(progress);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Devam alıştırması oluşturulamadı." });
    }
  });

  // AI Mistake Explanation ("✨ AI ile Hatamı Açıkla")
  router.post("/studio/sessions/:sessionId/explain", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const questionId = String(req.body?.questionId || "");
      if (!questionId) return res.status(400).json({ error: "Soru kimliği gerekli." });
      const explanation = await explainStudioAttemptWithAI(db, userId, String(req.params.sessionId), questionId);
      res.json(explanation);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Açıklama hazırlanamadı." });
    }
  });

  // Report flawed or off-topic question ("Bu Soruda Hata Var" / "Bu soru seçtiğim konuyla alakalı değil")
  router.post("/studio/sessions/:sessionId/report", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const questionId = String(req.body?.questionId || "");
      const reason = String(req.body?.reason || "other");
      const comment = typeof req.body?.comment === "string" ? req.body.comment : "";
      if (!questionId) return res.status(400).json({ error: "Soru kimliği gerekli." });
      const result = await reportStudioQuestion(db, userId, String(req.params.sessionId), {
        questionId,
        reason,
        comment,
      });
      res.json(result);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Soru bildirimi kaydedilemedi." });
    }
  });

  // Lightweight single-question replacement for reported unrelated/flawed questions
  router.post("/studio/sessions/:sessionId/replace-question", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const questionId = String(req.body?.questionId || "");
      if (!questionId) return res.status(400).json({ error: "Soru kimliği gerekli." });
      const result = await replaceStudioQuestion(db, userId, String(req.params.sessionId), questionId);
      res.json(result);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Soru değiştirilemedi." });
    }
  });

  // Rename saved exercise
  router.patch("/studio/sessions/:sessionId", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const titleTr = String(req.body?.titleTr || "").trim().slice(0, 100);
      if (titleTr.length < 2) return res.status(400).json({ error: "Başlık en az 2 karakter olmalıdır." });
      const upd = await db.execute({
        sql: `UPDATE german_studio_sessions SET title_tr = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND user_id = ?`,
        args: [titleTr, String(req.params.sessionId), userId],
      });
      if (upd.rowsAffected === 0) return res.status(404).json({ error: "Alıştırma bulunamadı." });
      res.json({ ok: true, titleTr });
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Alıştırma yeniden adlandırılamadı." });
    }
  });

  // Delete saved exercise (NEVER deletes global vocabulary mastery!)
  router.delete("/studio/sessions/:sessionId", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const sid = String(req.params.sessionId);
      const del = await db.execute({
        sql: `DELETE FROM german_studio_sessions WHERE id = ? AND user_id = ?`,
        args: [sid, userId],
      });
      if (del.rowsAffected === 0) return res.status(404).json({ error: "Silinecek alıştırma bulunamadı." });
      res.json({ ok: true });
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Alıştırma silinemedi." });
    }
  });

  // Save an AI-discovered vocabulary item to the user's personal library (never touches global german_words)
  router.post("/studio/vocab/:vocabId/save-personal", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const result = await saveStudioVocabToPersonalLibrary(db, userId, String(req.params.vocabId));
      res.json(result);
    } catch (err: any) {
      res.status(err?.status || 400).json({ error: err?.message || "Kelime kişisel kütüphaneye kaydedilemedi." });
    }
  });

  // Topic progress detail
  router.get("/studio/topics/:topicId/progress", async (req: any, res) => {
    try {
      const userId = getUserId(req, res);
      const progress = await computeStudioTopicProgress(db, userId, String(req.params.topicId));
      if (!progress) return res.status(404).json({ error: "Konu bulunamadı." });
      res.json(progress);
    } catch (err: any) {
      res.status(err?.status || 500).json({ error: err?.message || "Konu ilerlemesi alınamadı." });
    }
  });
}
