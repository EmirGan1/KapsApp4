import { germanRequest } from "../api";
import type {
  StudioAnswerFeedback,
  StudioCefrLevel,
  StudioConfigInput,
  StudioExplainResponse,
  StudioFollowUpKind,
  StudioHubResponse,
  StudioJobProgress,
  StudioQuestionPublic,
  StudioSavedExerciseSummary,
  StudioSessionDetail,
  StudioTopicProgressSummary,
} from "../../../shared/germanStudio";

export const studioApi = {
  getHub: () => germanRequest<StudioHubResponse>("/studio/hub"),

  getLibrary: (params?: { search?: string; level?: StudioCefrLevel | "all" }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.level && params.level !== "all") qs.set("level", params.level);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return germanRequest<{ items: StudioSavedExerciseSummary[] }>(`/studio/library${suffix}`);
  },

  startJob: (config: StudioConfigInput) =>
    germanRequest<StudioJobProgress>("/studio/jobs", {
      method: "POST",
      body: JSON.stringify(config),
    }),

  getJob: (jobId: string) =>
    germanRequest<StudioJobProgress>(`/studio/jobs/${encodeURIComponent(jobId)}`),

  cancelJob: (jobId: string) =>
    germanRequest<StudioJobProgress>(`/studio/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: "POST",
    }),

  retryJob: (jobId: string) =>
    germanRequest<StudioJobProgress>(`/studio/jobs/${encodeURIComponent(jobId)}/retry`, {
      method: "POST",
    }),

  getSession: (sessionId: string) =>
    germanRequest<StudioSessionDetail>(`/studio/sessions/${encodeURIComponent(sessionId)}`),

  markMiniLessonComplete: (sessionId: string) =>
    germanRequest<{ ok: boolean }>(`/studio/sessions/${encodeURIComponent(sessionId)}/mini-lesson-complete`, {
      method: "POST",
    }),

  submitAnswer: (
    sessionId: string,
    payload: {
      questionId: string;
      answer: string;
      matching?: Record<string, string>;
      idempotencyKey?: string;
      nextIndex?: number;
    },
  ) =>
    germanRequest<{
      ok: boolean;
      questionId: string;
      examModeHidden: boolean;
      feedback: StudioAnswerFeedback | null;
      adaptiveQuestionAdded?: StudioQuestionPublic | null;
      answeredCount: number;
      totalQuestions: number;
    }>(`/studio/sessions/${encodeURIComponent(sessionId)}/answer`, {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  retryPendingEvaluation: (sessionId: string, questionId: string) =>
    germanRequest<{ ok: boolean; feedback: StudioAnswerFeedback }>(
      `/studio/sessions/${encodeURIComponent(sessionId)}/retry-evaluation`,
      {
        method: "POST",
        body: JSON.stringify({ questionId }),
      },
    ),

  pauseSession: (sessionId: string, currentIndex?: number) =>
    germanRequest<{ ok: boolean }>(`/studio/sessions/${encodeURIComponent(sessionId)}/pause`, {
      method: "POST",
      body: JSON.stringify({ currentIndex }),
    }),

  completeSession: (sessionId: string) =>
    germanRequest<StudioSessionDetail>(`/studio/sessions/${encodeURIComponent(sessionId)}/complete`, {
      method: "POST",
    }),

  extendAdaptiveSession: (sessionId: string) =>
    germanRequest<StudioSessionDetail>(`/studio/sessions/${encodeURIComponent(sessionId)}/extend`, {
      method: "POST",
    }),

  startFollowUp: (sessionId: string, kind: StudioFollowUpKind) =>
    germanRequest<StudioJobProgress>(`/studio/sessions/${encodeURIComponent(sessionId)}/followup`, {
      method: "POST",
      body: JSON.stringify({ kind }),
    }),

  explainQuestion: (sessionId: string, questionId: string) =>
    germanRequest<StudioExplainResponse>(`/studio/sessions/${encodeURIComponent(sessionId)}/explain`, {
      method: "POST",
      body: JSON.stringify({ questionId }),
    }),

  reportQuestion: (sessionId: string, payload: { questionId: string; reason: string; comment?: string }) =>
    germanRequest<{ ok: boolean; reportId: string; messageTr: string }>(
      `/studio/sessions/${encodeURIComponent(sessionId)}/report`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      },
    ),

  renameSession: (sessionId: string, titleTr: string) =>
    germanRequest<{ ok: boolean; titleTr: string }>(`/studio/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: JSON.stringify({ titleTr }),
    }),

  deleteSession: (sessionId: string) =>
    germanRequest<{ ok: boolean }>(`/studio/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),

  saveVocabToPersonal: (vocabId: string) =>
    germanRequest<{ ok: boolean; personalVocabId: string; alreadySaved: boolean; de: string; tr: string }>(
      `/studio/vocab/${encodeURIComponent(vocabId)}/save-personal`,
      {
        method: "POST",
      },
    ),

  getTopicProgress: (topicId: string) =>
    germanRequest<StudioTopicProgressSummary>(`/studio/topics/${encodeURIComponent(topicId)}/progress`),
};
