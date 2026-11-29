import { getApiUrl, getAuthHeaders } from "../../../utils/api";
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
  StudioTopicPreviewResponse,
  StudioTopicProgressSummary,
} from "../../../shared/germanStudio";

async function studioFetch<T = any>(
  path: string,
  options?: {
    method?: "GET" | "POST" | "PATCH" | "DELETE";
    body?: unknown;
    timeoutMs?: number;
    signal?: AbortSignal;
  },
): Promise<T> {
  const method = options?.method ?? (options?.body !== undefined ? "POST" : "GET");
  const timeoutSignal = AbortSignal.timeout(options?.timeoutMs ?? 45000);
  const signal = options?.signal
    ? AbortSignal.any([options.signal, timeoutSignal])
    : timeoutSignal;

  const hasBody = options?.body !== undefined;
  const headers = getAuthHeaders(hasBody ? { "Content-Type": "application/json" } : undefined);

  let response: Response;
  try {
    response = await fetch(getApiUrl(`/api/kaps-german${path}`), {
      method,
      headers,
      body: hasBody ? JSON.stringify(options!.body) : undefined,
      cache: "no-store",
      signal,
    });
  } catch (err: any) {
    if (err?.name === "AbortError") throw err;
    if (err?.name === "TimeoutError") {
      throw new Error("İstek zaman aşımına uğradı. Alıştırma arka planda devam ediyorsa birazdan Alıştırmalarım bölümünde görünecektir.");
    }
    throw new Error("Sunucuya bağlanılamadı. Lütfen internet bağlantını kontrol edip tekrar dene.");
  }

  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(
      payload?.error ??
        (response.status === 403
          ? "Kaps German modülüne erişim iznin bulunmuyor."
          : "İşlem tamamlanamadı. Lütfen tekrar dene."),
    );
  }

  return response.json();
}

export const studioApi = {
  getHub: () => studioFetch<StudioHubResponse>("/studio/hub"),

  getLibrary: (params?: { search?: string; level?: StudioCefrLevel | "all" }) => {
    const qs = new URLSearchParams();
    if (params?.search) qs.set("search", params.search);
    if (params?.level && params.level !== "all") qs.set("level", params.level);
    const suffix = qs.toString() ? `?${qs.toString()}` : "";
    return studioFetch<{ items: StudioSavedExerciseSummary[] }>(`/studio/library${suffix}`);
  },

  previewTopic: (config: Partial<StudioConfigInput>) =>
    studioFetch<StudioTopicPreviewResponse>("/studio/preview", {
      method: "POST",
      body: config,
    }),

  startJob: (config: StudioConfigInput) =>
    studioFetch<StudioJobProgress>("/studio/jobs", {
      method: "POST",
      body: config,
    }),

  getJob: (jobId: string) =>
    studioFetch<StudioJobProgress>(`/studio/jobs/${encodeURIComponent(jobId)}`),

  cancelJob: (jobId: string) =>
    studioFetch<StudioJobProgress>(`/studio/jobs/${encodeURIComponent(jobId)}/cancel`, {
      method: "POST",
      body: {},
    }),

  retryJob: (jobId: string) =>
    studioFetch<StudioJobProgress>(`/studio/jobs/${encodeURIComponent(jobId)}/retry`, {
      method: "POST",
      body: {},
    }),

  getSession: (sessionId: string) =>
    studioFetch<StudioSessionDetail>(`/studio/sessions/${encodeURIComponent(sessionId)}`),

  markMiniLessonComplete: (sessionId: string) =>
    studioFetch<{ ok: boolean }>(`/studio/sessions/${encodeURIComponent(sessionId)}/mini-lesson-complete`, {
      method: "POST",
      body: {},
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
    studioFetch<{
      ok: boolean;
      questionId: string;
      examModeHidden: boolean;
      feedback: StudioAnswerFeedback | null;
      adaptiveQuestionAdded?: StudioQuestionPublic | null;
      answeredCount: number;
      totalQuestions: number;
    }>(`/studio/sessions/${encodeURIComponent(sessionId)}/answer`, {
      method: "POST",
      body: payload,
    }),

  retryPendingEvaluation: (sessionId: string, questionId: string) =>
    studioFetch<{ ok: boolean; feedback: StudioAnswerFeedback }>(
      `/studio/sessions/${encodeURIComponent(sessionId)}/retry-evaluation`,
      {
        method: "POST",
        body: { questionId },
      },
    ),

  pauseSession: (sessionId: string, currentIndex?: number) =>
    studioFetch<{ ok: boolean }>(`/studio/sessions/${encodeURIComponent(sessionId)}/pause`, {
      method: "POST",
      body: { currentIndex },
    }),

  completeSession: (sessionId: string) =>
    studioFetch<StudioSessionDetail>(`/studio/sessions/${encodeURIComponent(sessionId)}/complete`, {
      method: "POST",
      body: {},
    }),

  extendAdaptiveSession: (sessionId: string) =>
    studioFetch<StudioSessionDetail>(`/studio/sessions/${encodeURIComponent(sessionId)}/extend`, {
      method: "POST",
      body: {},
    }),

  startFollowUp: (sessionId: string, kind: StudioFollowUpKind) =>
    studioFetch<StudioJobProgress>(`/studio/sessions/${encodeURIComponent(sessionId)}/followup`, {
      method: "POST",
      body: { kind },
    }),

  explainQuestion: (sessionId: string, questionId: string) =>
    studioFetch<StudioExplainResponse>(`/studio/sessions/${encodeURIComponent(sessionId)}/explain`, {
      method: "POST",
      body: { questionId },
    }),

  reportQuestion: (sessionId: string, payload: { questionId: string; reason: string; comment?: string }) =>
    studioFetch<{
      ok: boolean;
      reportId: string;
      messageTr: string;
      confirmedUnrelated?: boolean;
      excludedFromScoring?: boolean;
      canReplace?: boolean;
    }>(`/studio/sessions/${encodeURIComponent(sessionId)}/report`, {
      method: "POST",
      body: payload,
    }),

  replaceQuestion: (sessionId: string, questionId: string) =>
    studioFetch<{
      ok: boolean;
      replacedQuestionId: string;
      replacementQuestion: StudioQuestionPublic;
      session: StudioSessionDetail;
    }>(`/studio/sessions/${encodeURIComponent(sessionId)}/replace-question`, {
      method: "POST",
      body: { questionId },
    }),

  renameSession: (sessionId: string, titleTr: string) =>
    studioFetch<{ ok: boolean; titleTr: string }>(`/studio/sessions/${encodeURIComponent(sessionId)}`, {
      method: "PATCH",
      body: { titleTr },
    }),

  deleteSession: (sessionId: string) =>
    studioFetch<{ ok: boolean }>(`/studio/sessions/${encodeURIComponent(sessionId)}`, {
      method: "DELETE",
    }),

  saveVocabToPersonal: (vocabId: string) =>
    studioFetch<{ ok: boolean; personalVocabId: string; alreadySaved: boolean; de: string; tr: string }>(
      `/studio/vocab/${encodeURIComponent(vocabId)}/save-personal`,
      {
        method: "POST",
        body: {},
      },
    ),

  getTopicProgress: (topicId: string) =>
    studioFetch<StudioTopicProgressSummary>(`/studio/topics/${encodeURIComponent(topicId)}/progress`),
};
