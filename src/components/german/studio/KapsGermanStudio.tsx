import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Clock,
  FolderOpen,
  Layers,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  X,
} from "lucide-react";
import {
  STUDIO_CEFR_LEVELS,
  STUDIO_CEFR_META,
  STUDIO_EXERCISE_META,
  STUDIO_EXERCISE_TYPES,
  STUDIO_LENGTH_PRESETS,
  isExerciseAllowedForLevel,
  type StudioCefrLevel,
  type StudioConfigInput,
  type StudioExerciseType,
  type StudioFocusArea,
  type StudioFollowUpKind,
  type StudioHubResponse,
  type StudioJobProgress,
  type StudioMode,
  type StudioSessionDetail,
  type StudioSessionLengthPreset,
  type StudioTopicPreviewResponse,
  type StudioTopicScope,
} from "../../../shared/germanStudio";
import { studioApi } from "./studioApi";
import { StudioExerciseRunner } from "./StudioExerciseRunner";
import { StudioLibraryView } from "./StudioLibraryView";
import { StudioMiniLessonView } from "./StudioMiniLessonView";
import { StudioResultsView } from "./StudioResultsView";

type StudioScreen =
  | "hub"
  | "creator"
  | "generating"
  | "pre_start"
  | "mini_lesson"
  | "runner"
  | "summary"
  | "library";

const QUICK_TOPIC_EXAMPLES = [
  "Renkler",
  "Giysiler",
  "Renkler ve Giysiler",
  "Hayvanlar",
  "Tanışma",
  "Restoranda yemek siparişi verme",
  "Almanya'da toplu taşıma",
  "Dativ ve Akkusativ",
  "Ayrılabilen fiiller",
  "Günlük hayat ve rutinler",
  "İş görüşmesi",
];

const FOCUS_AREA_OPTIONS: Array<{ id: StudioFocusArea; labelTr: string }> = [
  { id: "vocabulary", labelTr: "Kelime Bilgisi" },
  { id: "visual", labelTr: "Görsel Alıştırmalar" },
  { id: "articles", labelTr: "Artikeller (der/die/das)" },
  { id: "grammar", labelTr: "Dil Bilgisi" },
  { id: "sentence_building", labelTr: "Cümle Kurma" },
  { id: "dialogues", labelTr: "Diyalog & Senaryo" },
  { id: "listening", labelTr: "Dinleme" },
  { id: "reading", labelTr: "Okuma" },
  { id: "translation", labelTr: "Çeviri" },
  { id: "error_correction", labelTr: "Hata Düzeltme" },
];

const STAGE_STEPS = [
  { key: "analyzing", label: "Konu analizi" },
  { key: "vocabulary", label: "Kelime & yapı seçimi" },
  { key: "minilesson", label: "Kısa konu özeti" },
  { key: "generating", label: "Soru üretimi" },
  { key: "validating", label: "Kalite kontrolü" },
];

interface Props {
  onGlobalProgressChanged?: () => void;
  initialView?: "hub" | "creator";
}

function readUrlParam(name: string): string | null {
  try {
    return new URLSearchParams(window.location.search).get(name);
  } catch {
    return null;
  }
}

function syncStudioUrlParams(params: { sessionId?: string | null; jobId?: string | null }) {
  try {
    const url = new URL(window.location.href);
    url.searchParams.set("tab", "studio");
    if (params.sessionId) url.searchParams.set("studioSession", params.sessionId);
    else url.searchParams.delete("studioSession");
    if (params.jobId) url.searchParams.set("studioJob", params.jobId);
    else url.searchParams.delete("studioJob");
    window.history.replaceState({}, "", url.toString());
  } catch {
    // ignore URL errors in restricted environments
  }
}

export const KapsGermanStudio: React.FC<Props> = ({
  onGlobalProgressChanged,
  initialView = "hub",
}) => {
  const [screen, setScreen] = useState<StudioScreen>(initialView);
  const [hub, setHub] = useState<StudioHubResponse | null>(null);
  const [hubLoading, setHubLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Creator form state
  const [cefrLevel, setCefrLevel] = useState<StudioCefrLevel>("A1");
  const [topicPrompt, setTopicPrompt] = useState("");
  const [topicScope, setTopicScope] = useState<StudioTopicScope>("related_subtopics");
  const [topicPreview, setTopicPreview] = useState<StudioTopicPreviewResponse | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [selectedSubtopicIds, setSelectedSubtopicIds] = useState<string[]>([]);
  const [lengthPreset, setLengthPreset] = useState<StudioSessionLengthPreset>("standard");
  const [mode, setMode] = useState<StudioMode>("learning");
  const [advancedOpen, setAdvancedOpen] = useState(false);
  const [focusAreas, setFocusAreas] = useState<StudioFocusArea[]>([]);
  const [includeMiniLesson, setIncludeMiniLesson] = useState(true);
  const [includeNewVocab, setIncludeNewVocab] = useState(true);
  const [includeStudiedVocab, setIncludeStudiedVocab] = useState(true);
  const [includePersonalNotes, setIncludePersonalNotes] = useState(true);
  const [excludedTypes, setExcludedTypes] = useState<StudioExerciseType[]>([]);
  const [creating, setCreating] = useState(false);

  // Active job & session state
  const [activeJob, setActiveJob] = useState<StudioJobProgress | null>(null);
  const [activeSession, setActiveSession] = useState<StudioSessionDetail | null>(null);
  const [savedVocabIds, setSavedVocabIds] = useState<Set<string>>(new Set());
  const [savingVocabId, setSavingVocabId] = useState<string | null>(null);
  const [followUpBusy, setFollowUpBusy] = useState<StudioFollowUpKind | null>(null);

  const pollTimerRef = useRef<number | null>(null);
  const levelInitializedRef = useRef(false);

  const clearPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearTimeout(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const loadHub = useCallback(async () => {
    setHubLoading(true);
    setErrorMsg(null);
    try {
      const data = await studioApi.getHub();
      setHub(data);
      if (!levelInitializedRef.current && data.defaultCefrLevel) {
        setCefrLevel(data.defaultCefrLevel);
        levelInitializedRef.current = true;
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "AI Studio verileri yüklenemedi.");
    } finally {
      setHubLoading(false);
    }
  }, []);

  const openSession = useCallback(async (sessionId: string, preferredScreen?: StudioScreen) => {
    setErrorMsg(null);
    try {
      const detail = await studioApi.getSession(sessionId);
      setActiveSession(detail);
      syncStudioUrlParams({ sessionId, jobId: null });

      if (preferredScreen) {
        setScreen(preferredScreen);
        return;
      }
      if (detail.status === "completed") {
        setScreen("summary");
      } else if (
        detail.answeredCount === 0 &&
        detail.miniLesson &&
        !detail.miniLessonCompleted &&
        detail.status === "ready"
      ) {
        setScreen("pre_start");
      } else {
        setScreen("runner");
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Alıştırma oturumu açılamadı.");
      setScreen("hub");
    }
  }, []);

  const pollJob = useCallback(
    async (jobId: string) => {
      clearPolling();
      try {
        const progress = await studioApi.getJob(jobId);
        setActiveJob(progress);

        if (progress.status === "ready" && progress.sessionId) {
          await openSession(progress.sessionId);
          void loadHub();
          return;
        }
        if (progress.status === "failed" || progress.status === "cancelled") {
          void loadHub();
          return;
        }

        pollTimerRef.current = window.setTimeout(() => {
          void pollJob(jobId);
        }, 900);
      } catch (err: any) {
        setErrorMsg(err?.message || "Oluşturma durumu güncellenemedi.");
      }
    },
    [loadHub, openSession],
  );

  // Initial load + URL session/job restoration across refreshes
  useEffect(() => {
    void loadHub();
    const urlSession = readUrlParam("studioSession");
    const urlJob = readUrlParam("studioJob");
    if (urlSession) {
      void openSession(urlSession);
    } else if (urlJob) {
      setScreen("generating");
      void pollJob(urlJob);
    }
    return () => clearPolling();
  }, [loadHub, openSession, pollJob]);

  // If runner opened early while background generation is still adding questions, poll session quietly
  useEffect(() => {
    if (screen !== "runner" || !activeSession?.generationInProgress) return;
    const t = window.setTimeout(async () => {
      try {
        const fresh = await studioApi.getSession(activeSession.sessionId);
        setActiveSession(fresh);
      } catch {
        // ignore transient poll errors
      }
    }, 1800);
    return () => window.clearTimeout(t);
  }, [screen, activeSession]);

  // Reset stale preview when core topic parameters change
  useEffect(() => {
    setTopicPreview(null);
    setSelectedSubtopicIds([]);
  }, [topicPrompt, cefrLevel, topicScope]);

  const handlePreviewTopic = async () => {
    const trimmed = topicPrompt.trim();
    if (trimmed.length < 2 || previewLoading) return;
    setPreviewLoading(true);
    setErrorMsg(null);
    try {
      const res = await studioApi.previewTopic({
        cefrLevel,
        topicPrompt: trimmed,
        topicScope,
        mode,
        focusAreas: focusAreas.length > 0 ? focusAreas : undefined,
        excludedTypes: excludedTypes.length > 0 ? excludedTypes : undefined,
      });
      setTopicPreview(res);
      setSelectedSubtopicIds(res.plan.subtopics.map((st) => st.id));
    } catch (err: any) {
      setErrorMsg(err?.message || "Konu önizlemesi alınamadı.");
    } finally {
      setPreviewLoading(false);
    }
  };

  const togglePreviewSubtopic = (id: string) => {
    setSelectedSubtopicIds((prev) => {
      if (prev.includes(id)) {
        // Keep at least one subtopic selected
        return prev.length > 1 ? prev.filter((x) => x !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleStartCreation = async (overrideConfig?: Partial<StudioConfigInput>) => {
    if (creating) return;
    const finalTopic = (overrideConfig?.topicPrompt ?? topicPrompt).trim();
    if (finalTopic.length < 2) {
      setErrorMsg("Lütfen çalışmak istediğin konuyu yaz (en az 2 karakter).");
      return;
    }

    setCreating(true);
    setErrorMsg(null);
    try {
      const hasCustomSubtopics =
        !overrideConfig?.topicPrompt &&
        topicPreview !== null &&
        selectedSubtopicIds.length > 0 &&
        selectedSubtopicIds.length < topicPreview.plan.subtopics.length;

      const payload: StudioConfigInput = {
        cefrLevel: overrideConfig?.cefrLevel ?? cefrLevel,
        topicPrompt: finalTopic,
        lengthPreset: overrideConfig?.lengthPreset ?? lengthPreset,
        mode: overrideConfig?.mode ?? mode,
        topicScope: overrideConfig?.topicScope ?? topicScope,
        selectedSubtopicIds: hasCustomSubtopics ? selectedSubtopicIds : undefined,
        focusAreas: focusAreas.length > 0 ? focusAreas : undefined,
        includeMiniLesson,
        includeNewVocab,
        includeStudiedVocab,
        includePersonalNotes,
        excludedTypes: excludedTypes.length > 0 ? excludedTypes : undefined,
      };
      const progress = await studioApi.startJob(payload);
      setActiveJob(progress);
      syncStudioUrlParams({ jobId: progress.jobId, sessionId: null });
      setScreen("generating");
      void pollJob(progress.jobId);
    } catch (err: any) {
      setErrorMsg(err?.message || "Alıştırma başlatılamadı.");
    } finally {
      setCreating(false);
    }
  };

  const handleCancelJob = async () => {
    if (!activeJob) return;
    clearPolling();
    try {
      const res = await studioApi.cancelJob(activeJob.jobId);
      setActiveJob(res);
      syncStudioUrlParams({ jobId: null, sessionId: null });
      void loadHub();
    } catch (err: any) {
      setErrorMsg(err?.message || "İptal edilemedi.");
    }
  };

  const handleRetryJob = async () => {
    if (!activeJob) return;
    setErrorMsg(null);
    try {
      const next = await studioApi.retryJob(activeJob.jobId);
      setActiveJob(next);
      syncStudioUrlParams({ jobId: next.jobId, sessionId: null });
      void pollJob(next.jobId);
    } catch (err: any) {
      setErrorMsg(err?.message || "Tekrar denenemedi.");
    }
  };

  const handleSaveVocabToPersonal = async (vocabId: string) => {
    setSavingVocabId(vocabId);
    try {
      await studioApi.saveVocabToPersonal(vocabId);
      setSavedVocabIds((prev) => new Set(prev).add(vocabId));
      onGlobalProgressChanged?.();
    } catch (err: any) {
      setErrorMsg(err?.message || "Kelime kişisel kütüphaneye kaydedilemedi.");
    } finally {
      setSavingVocabId(null);
    }
  };

  const handleFollowUp = async (kind: StudioFollowUpKind) => {
    if (!activeSession || followUpBusy) return;
    setFollowUpBusy(kind);
    setErrorMsg(null);
    try {
      const progress = await studioApi.startFollowUp(activeSession.sessionId, kind);
      setActiveJob(progress);
      syncStudioUrlParams({ jobId: progress.jobId, sessionId: null });
      setScreen("generating");
      void pollJob(progress.jobId);
    } catch (err: any) {
      setErrorMsg(err?.message || "Devam alıştırması başlatılamadı.");
    } finally {
      setFollowUpBusy(null);
    }
  };

  const handleGenerateFreshFromLibrary = async (sessionId: string) => {
    setErrorMsg(null);
    const progress = await studioApi.startFollowUp(sessionId, "fresh");
    setActiveJob(progress);
    syncStudioUrlParams({ jobId: progress.jobId, sessionId: null });
    setScreen("generating");
    void pollJob(progress.jobId);
  };

  const handlePauseAndExit = async (idx: number) => {
    if (activeSession) {
      try {
        await studioApi.pauseSession(activeSession.sessionId, idx);
      } catch {
        // ignore network hiccup on pause
      }
    }
    syncStudioUrlParams({ sessionId: null, jobId: null });
    setScreen("hub");
    void loadHub();
    onGlobalProgressChanged?.();
  };

  const handleExtendAdaptive = async () => {
    if (!activeSession) return;
    const extended = await studioApi.extendAdaptiveSession(activeSession.sessionId);
    setActiveSession(extended);
  };

  const toggleFocus = (area: StudioFocusArea) => {
    setFocusAreas((prev) => (prev.includes(area) ? prev.filter((a) => a !== area) : [...prev, area]));
  };

  const toggleExcludeType = (type: StudioExerciseType) => {
    setExcludedTypes((prev) => (prev.includes(type) ? prev.filter((t) => t !== type) : [...prev, type]));
  };

  // --- SUB-SCREENS ---

  if (screen === "library") {
    return (
      <StudioLibraryView
        items={hub?.savedExercises || []}
        onBack={() => {
          syncStudioUrlParams({ sessionId: null, jobId: null });
          setScreen("hub");
        }}
        onOpenSession={(sid) => void openSession(sid)}
        onGenerateFresh={handleGenerateFreshFromLibrary}
        onRenameSession={async (sid, titleTr) => {
          await studioApi.renameSession(sid, titleTr);
          await loadHub();
        }}
        onDeleteSession={async (sid) => {
          await studioApi.deleteSession(sid);
          await loadHub();
        }}
      />
    );
  }

  if (screen === "mini_lesson" && activeSession?.miniLesson) {
    return (
      <StudioMiniLessonView
        miniLesson={activeSession.miniLesson}
        onBack={() => setScreen("pre_start")}
        onStartExercise={async () => {
          try {
            await studioApi.markMiniLessonComplete(activeSession.sessionId);
          } catch {
            // non-blocking
          }
          setActiveSession({ ...activeSession, miniLessonCompleted: true });
          setScreen("runner");
        }}
        onSaveVocabToPersonal={handleSaveVocabToPersonal}
        savedVocabIds={savedVocabIds}
        savingVocabId={savingVocabId}
      />
    );
  }

  if (screen === "runner" && activeSession) {
    return (
      <StudioExerciseRunner
        session={activeSession}
        onSessionChange={(updated) => {
          setActiveSession(updated);
          onGlobalProgressChanged?.();
        }}
        onPauseAndExit={handlePauseAndExit}
        onCompleted={(done) => {
          setActiveSession(done);
          setScreen("summary");
          void loadHub();
          onGlobalProgressChanged?.();
        }}
        onExtendAdaptive={activeSession.canExtendAdaptive ? handleExtendAdaptive : undefined}
      />
    );
  }

  if (screen === "summary" && activeSession) {
    return (
      <StudioResultsView
        session={activeSession}
        onBackToHub={() => {
          syncStudioUrlParams({ sessionId: null, jobId: null });
          setScreen("hub");
          void loadHub();
        }}
        onFollowUp={handleFollowUp}
        onSaveVocabToPersonal={handleSaveVocabToPersonal}
        savedVocabIds={savedVocabIds}
        savingVocabId={savingVocabId}
        followUpBusy={followUpBusy}
      />
    );
  }

  if (screen === "pre_start" && activeSession) {
    return (
      <div className="mx-auto w-full max-w-2xl space-y-5 pb-16">
        <button
          type="button"
          onClick={() => {
            syncStudioUrlParams({ sessionId: null, jobId: null });
            setScreen("hub");
          }}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3.5 text-sm font-semibold text-[var(--kg-ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          AI Studio
        </button>

        <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-6 shadow-sm">
          <div className="text-xs font-bold uppercase tracking-wide text-[var(--kg-blue-ink)]">
            {activeSession.cefrLevel} · {activeSession.totalQuestions} Soru ·{" "}
            {activeSession.mode === "exam" ? "Sınav Modu" : "Öğrenme Modu"}
          </div>
          <h2 className="mt-1 text-2xl font-extrabold text-[var(--kg-ink)]">{activeSession.titleTr}</h2>
          <p className="mt-2 text-sm leading-relaxed text-[var(--kg-ink-muted)]">
            {activeSession.topicPlan.summaryTr}
          </p>

          {activeSession.topicPlan.combinedRelationshipTr && (
            <div className="mt-3 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-blue-soft)]/45 px-3.5 py-2.5 text-xs font-semibold text-[var(--kg-blue-ink)]">
              {activeSession.topicPlan.combinedRelationshipTr}
            </div>
          )}

          {activeSession.topicPlan.subtopics.length > 0 && (
            <div className="mt-4 space-y-1.5 border-t border-[var(--kg-border)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="text-xs font-bold uppercase tracking-wide text-[var(--kg-ink-muted)]">
                  Bu alıştırmada çalışacağın konular
                </div>
                {activeSession.topicPlan.visualSuitability?.suitable && (
                  <span className="rounded-md border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--kg-blue-ink)]">
                    Görsel sorular aktif
                  </span>
                )}
              </div>
              <ul className="space-y-1 text-sm text-[var(--kg-ink)]">
                {activeSession.topicPlan.subtopics.map((st) => (
                  <li key={st.id} className="flex items-baseline gap-2">
                    <span className="font-bold text-[var(--kg-blue)]">•</span>
                    <span>
                      <strong>{st.titleTr}</strong>{" "}
                      <span className="text-xs text-[var(--kg-ink-muted)]">({st.titleDe})</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            {activeSession.miniLesson && (
              <button
                type="button"
                onClick={() => setScreen("mini_lesson")}
                className="flex min-h-[64px] flex-col items-start justify-center rounded-xl border-2 border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]/60 px-4 py-3 text-left transition hover:bg-[var(--kg-blue-soft)]"
              >
                <span className="flex items-center gap-2 text-sm font-bold text-[var(--kg-blue-ink)]">
                  <BookOpen className="h-4 w-4" />
                  Önce Konuyu Öğren
                </span>
                <span className="mt-0.5 text-xs text-[var(--kg-ink-muted)]">
                  Kısa konu özeti, temel kelimeler ve sık hatalar ({activeSession.miniLesson.estimatedReadMinutes} dk)
                </span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setScreen("runner")}
              className="flex min-h-[64px] flex-col items-start justify-center rounded-xl bg-[var(--kg-blue)] px-4 py-3 text-left text-white transition hover:bg-[var(--kg-blue-dark)]"
            >
              <span className="flex items-center gap-2 text-sm font-bold">
                <Play className="h-4 w-4" />
                Doğrudan Alıştırmaya Başla
              </span>
              <span className="mt-0.5 text-xs text-white/85">
                {activeSession.totalQuestions} soru seni bekliyor
              </span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (screen === "generating" && activeJob) {
    const activeStageIdx = Math.max(
      0,
      STAGE_STEPS.findIndex((s) => s.key === activeJob.stageKey),
    );
    const ratio =
      activeJob.targetCount > 0 ? Math.min(100, Math.round((activeJob.validatedCount / activeJob.targetCount) * 100)) : 0;

    return (
      <div className="mx-auto w-full max-w-2xl space-y-5 pb-16">
        <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-6 shadow-sm">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              {activeJob.status === "failed" || activeJob.status === "cancelled" ? (
                <AlertCircle className="h-6 w-6 shrink-0 text-[var(--kg-red)]" />
              ) : (
                <Loader2 className="h-6 w-6 shrink-0 animate-spin text-[var(--kg-blue)]" />
              )}
              <div>
                <h2 className="text-lg font-extrabold text-[var(--kg-ink)]">
                  {activeJob.status === "failed"
                    ? "Oluşturma Tamamlanamadı"
                    : activeJob.status === "cancelled"
                      ? "Oluşturma İptal Edildi"
                      : "Kişisel Alıştırman Hazırlanıyor"}
                </h2>
                <p className="mt-0.5 text-sm text-[var(--kg-ink-muted)]">{activeJob.stageMessageTr}</p>
              </div>
            </div>
          </div>

          {/* Real Question Count Progress Bar */}
          {activeJob.status !== "failed" && activeJob.status !== "cancelled" && (
            <div className="mt-5 space-y-2">
              <div className="flex items-center justify-between text-xs font-bold">
                <span className="tabular-nums text-[var(--kg-ink)]">
                  {activeJob.validatedCount} / {activeJob.targetCount} soru hazırlandı
                </span>
                {activeJob.estimatedRemainingSeconds !== null && (
                  <span className="flex items-center gap-1 tabular-nums text-[var(--kg-ink-muted)]">
                    <Clock className="h-3.5 w-3.5" />
                    Tahmini ~{activeJob.estimatedRemainingSeconds} sn
                  </span>
                )}
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-[var(--kg-surface-soft)]">
                <div
                  className="h-full rounded-full bg-[var(--kg-blue)] transition-all duration-300"
                  style={{ width: `${Math.max(activeJob.validatedCount > 0 ? ratio : 8, 6)}%` }}
                />
              </div>

              {/* Honest Stage Checklist */}
              <div className="mt-4 grid grid-cols-1 gap-1.5 border-t border-[var(--kg-border)] pt-3.5 sm:grid-cols-2">
                {STAGE_STEPS.map((step, idx) => {
                  const done = idx < activeStageIdx || activeJob.status === "ready";
                  const current = idx === activeStageIdx && activeJob.status !== "ready";
                  return (
                    <div
                      key={step.key}
                      className={`flex items-center gap-2 text-xs font-semibold ${
                        done
                          ? "text-[var(--kg-green-ink)]"
                          : current
                            ? "text-[var(--kg-blue-ink)]"
                            : "text-[var(--kg-ink-muted)]"
                      }`}
                    >
                      <span className="inline-block h-2 w-2 rounded-full bg-current" />
                      <span>{step.label}</span>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {activeJob.errorMessageTr && (
            <p className="mt-4 rounded-xl border border-[var(--kg-red)]/50 bg-[var(--kg-red-soft)]/50 p-3 text-xs font-semibold text-[var(--kg-red-ink)]">
              {activeJob.errorMessageTr}
            </p>
          )}

          {/* Action buttons */}
          <div className="mt-6 flex flex-wrap items-center gap-2.5">
            {activeJob.canStartEarly && activeJob.sessionId && (
              <button
                type="button"
                onClick={() => void openSession(activeJob.sessionId!, "runner")}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--kg-green)] px-4 text-sm font-bold text-white"
              >
                <Play className="h-4 w-4" />
                Hazır Sorularla Hemen Başla ({activeJob.validatedCount})
              </button>
            )}

            {(activeJob.status === "failed" || activeJob.status === "cancelled") && (
              <button
                type="button"
                onClick={() => void handleRetryJob()}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--kg-blue)] px-4 text-sm font-bold text-white"
              >
                <RefreshCw className="h-4 w-4" />
                Tekrar Dene
              </button>
            )}

            {activeJob.status !== "failed" && activeJob.status !== "cancelled" && activeJob.status !== "ready" && (
              <>
                <button
                  type="button"
                  onClick={() => void handleCancelJob()}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 text-sm font-semibold text-[var(--kg-red-ink)]"
                >
                  <X className="h-4 w-4" />
                  İptal Et
                </button>
                <button
                  type="button"
                  onClick={() => {
                    clearPolling();
                    setScreen("hub");
                    void loadHub();
                  }}
                  className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-4 text-xs font-semibold text-[var(--kg-ink-muted)]"
                >
                  Arka Planda Hazırlanırken Geri Dön
                </button>
              </>
            )}

            {(activeJob.status === "failed" || activeJob.status === "cancelled") && (
              <button
                type="button"
                onClick={() => {
                  syncStudioUrlParams({ jobId: null, sessionId: null });
                  setScreen("creator");
                }}
                className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-4 text-sm font-semibold text-[var(--kg-ink)]"
              >
                Ayarlara Dön
              </button>
            )}
          </div>
        </div>
      </div>
    );
  }

  // --- CREATOR SCREEN ---
  if (screen === "creator") {
    const levelMeta = STUDIO_CEFR_META[cefrLevel];
    return (
      <div className="mx-auto w-full max-w-3xl space-y-5 pb-20">
        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setScreen("hub")}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3.5 text-sm font-semibold text-[var(--kg-ink)]"
          >
            <ArrowLeft className="h-4 w-4" />
            AI Studio
          </button>
          <span className="text-xs font-semibold text-[var(--kg-ink-muted)]">
            Kendi Alıştırmanı Oluştur
          </span>
        </div>

        <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm sm:p-6 space-y-6">
          <div>
            <h2 className="text-xl font-extrabold text-[var(--kg-ink)]">Kişisel Almanca Alıştırması Oluştur</h2>
            <p className="mt-1 text-sm text-[var(--kg-ink-muted)]">
              Seviyeni ve çalışmak istediğin konuyu seç; sana özel kelime, gramer ve gerçek yaşam soruları hazırlayalım.
            </p>
          </div>

          {errorMsg && (
            <div className="flex items-center gap-2 rounded-xl border border-[var(--kg-red)] bg-[var(--kg-red-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--kg-red-ink)]">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}

          {/* Step 1: CEFR Level */}
          <div className="space-y-2.5">
            <label className="block text-sm font-bold text-[var(--kg-ink)]">1. CEFR Seviyen</label>
            <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
              {STUDIO_CEFR_LEVELS.map((lvl) => {
                const selected = cefrLevel === lvl;
                return (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setCefrLevel(lvl)}
                    className={`min-h-[48px] rounded-xl border-2 px-2 py-2 text-center transition ${
                      selected
                        ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] text-[var(--kg-blue-ink)]"
                        : "border-[var(--kg-border)] bg-[var(--kg-surface-soft)] text-[var(--kg-ink)] hover:border-[var(--kg-border-strong)]"
                    }`}
                  >
                    <div className="text-base font-extrabold">{lvl}</div>
                    <div className="text-[11px] font-medium opacity-80">{STUDIO_CEFR_META[lvl].labelTr}</div>
                  </button>
                );
              })}
            </div>
            <p className="text-xs text-[var(--kg-ink-muted)]">
              <strong>{cefrLevel}:</strong> {levelMeta.subtitleTr}
              {!levelMeta.allowsOpenSentenceWriting &&
                " · Sıfırdan serbest cümle yazma yerine sıralama ve kelime bankası desteği kullanılır."}
            </p>
          </div>

          {/* Step 2: Natural-Language Topic Input */}
          <div className="space-y-2.5">
            <label htmlFor="studio-topic-input" className="block text-sm font-bold text-[var(--kg-ink)]">
              2. Ne Çalışmak İstiyorsun?
            </label>
            <textarea
              id="studio-topic-input"
              rows={2}
              value={topicPrompt}
              onChange={(e) => setTopicPrompt(e.target.value)}
              placeholder='Örn: "Giysiler", "Dativ ve Akkusativ", "Almanya&apos;da toplu taşıma", "Restoranda sipariş verme" veya zorlandığın bir kural...'
              className="w-full rounded-xl border-2 border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 py-3 text-sm text-[var(--kg-ink)] outline-none transition focus:border-[var(--kg-blue)] sm:text-base"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_TOPIC_EXAMPLES.map((ex) => (
                <button
                  key={ex}
                  type="button"
                  onClick={() => setTopicPrompt(ex)}
                  className="min-h-[34px] rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-2.5 text-xs font-semibold text-[var(--kg-ink-muted)] transition hover:border-[var(--kg-blue)] hover:text-[var(--kg-ink)]"
                >
                  {ex}
                </button>
              ))}
            </div>

            {/* Topic Scope Selector & Optional Focus Preview */}
            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="inline-flex rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] p-1">
                <button
                  type="button"
                  onClick={() => setTopicScope("related_subtopics")}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                    topicScope === "related_subtopics"
                      ? "bg-[var(--kg-surface)] text-[var(--kg-blue-ink)] shadow-sm"
                      : "text-[var(--kg-ink-muted)] hover:text-[var(--kg-ink)]"
                  }`}
                >
                  İlgili Alt Konular Dahil
                </button>
                <button
                  type="button"
                  onClick={() => setTopicScope("strict")}
                  className={`min-h-[34px] rounded-lg px-3 text-xs font-semibold transition ${
                    topicScope === "strict"
                      ? "bg-[var(--kg-surface)] text-[var(--kg-blue-ink)] shadow-sm"
                      : "text-[var(--kg-ink-muted)] hover:text-[var(--kg-ink)]"
                  }`}
                >
                  Sadece Bu Konu
                </button>
              </div>

              <button
                type="button"
                disabled={previewLoading || topicPrompt.trim().length < 2}
                onClick={() => void handlePreviewTopic()}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3 text-xs font-semibold text-[var(--kg-blue-ink)] transition hover:border-[var(--kg-blue)] disabled:opacity-45"
              >
                {previewLoading ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <Target className="h-3.5 w-3.5" />
                )}
                Konu Odağını Önizle
              </button>
            </div>

            {topicPreview && (
              <div className="rounded-xl border border-[var(--kg-blue)]/40 bg-[var(--kg-surface-soft)] p-4 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="text-xs font-bold uppercase tracking-wide text-[var(--kg-blue-ink)]">
                      Bu alıştırmada çalışacağın konular
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[var(--kg-ink)]">
                      {topicPreview.plan.titleTr}{" "}
                      <span className="font-normal text-[var(--kg-ink-muted)]">
                        ({topicPreview.plan.titleDe})
                      </span>
                    </div>
                  </div>
                  {topicPreview.visualEnabled && (
                    <span className="rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-2.5 py-1 text-[11px] font-semibold text-[var(--kg-blue-ink)]">
                      Görsel sorular aktif
                    </span>
                  )}
                </div>

                {topicPreview.plan.combinedRelationshipTr && (
                  <p className="text-xs font-medium text-[var(--kg-ink)]">
                    {topicPreview.plan.combinedRelationshipTr}
                  </p>
                )}

                {topicPreview.plan.subtopics.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-semibold text-[var(--kg-ink-muted)]">
                      Alt konular (istediğini açıp kapatabilirsin):
                    </div>
                    <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                      {topicPreview.plan.subtopics.map((st) => {
                        const checked = selectedSubtopicIds.includes(st.id);
                        return (
                          <label
                            key={st.id}
                            className={`flex min-h-[38px] cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition ${
                              checked
                                ? "border-[var(--kg-blue)]/60 bg-[var(--kg-surface)] text-[var(--kg-ink)]"
                                : "border-[var(--kg-border)] bg-transparent text-[var(--kg-ink-muted)] opacity-70"
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => togglePreviewSubtopic(st.id)}
                              className="h-3.5 w-3.5 accent-[var(--kg-blue)]"
                            />
                            <span className="truncate">{st.titleTr}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}

                {topicPreview.plannedExerciseTypes.length > 0 && (
                  <div className="text-[11px] text-[var(--kg-ink-muted)]">
                    <strong className="text-[var(--kg-ink)]">Soru türleri: </strong>
                    {topicPreview.plannedExerciseTypes.map((t) => t.labelTr).join(" · ")}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 3: Session Length */}
          <div className="space-y-2.5">
            <label className="block text-sm font-bold text-[var(--kg-ink)]">3. Alıştırma Uzunluğu</label>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {(Object.keys(STUDIO_LENGTH_PRESETS) as StudioSessionLengthPreset[]).map((key) => {
                const p = STUDIO_LENGTH_PRESETS[key];
                const selected = lengthPreset === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setLengthPreset(key)}
                    className={`flex min-h-[68px] flex-col justify-between rounded-xl border-2 p-3 text-left transition ${
                      selected
                        ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]/70"
                        : "border-[var(--kg-border)] bg-[var(--kg-surface-soft)] hover:border-[var(--kg-border-strong)]"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-sm font-bold text-[var(--kg-ink)]">{p.labelTr}</span>
                      <span className="tabular-nums text-xs font-bold text-[var(--kg-blue-ink)]">
                        {p.adaptiveExtended ? `${p.questionCount}+` : `${p.questionCount} soru`}
                      </span>
                    </div>
                    <div className="mt-1 text-xs text-[var(--kg-ink-muted)]">
                      {p.descriptionTr} · {p.estimatedMinutes}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Step 4: Study Mode */}
          <div className="space-y-2.5">
            <label className="block text-sm font-bold text-[var(--kg-ink)]">4. Çalışma Modu</label>
            <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => setMode("learning")}
                className={`flex min-h-[72px] flex-col justify-center rounded-xl border-2 p-3.5 text-left transition ${
                  mode === "learning"
                    ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]/70"
                    : "border-[var(--kg-border)] bg-[var(--kg-surface-soft)]"
                }`}
              >
                <div className="text-sm font-bold text-[var(--kg-ink)]">Öğrenme Modu (Önerilen)</div>
                <div className="mt-0.5 text-xs text-[var(--kg-ink-muted)]">
                  Anında açıklama, AI hata analizi, sesli telaffuz ve uyarlanabilir pekiştirme
                </div>
              </button>
              <button
                type="button"
                onClick={() => setMode("exam")}
                className={`flex min-h-[72px] flex-col justify-center rounded-xl border-2 p-3.5 text-left transition ${
                  mode === "exam"
                    ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]/70"
                    : "border-[var(--kg-border)] bg-[var(--kg-surface-soft)]"
                }`}
              >
                <div className="flex items-center gap-1.5 text-sm font-bold text-[var(--kg-ink)]">
                  <ShieldCheck className="h-4 w-4 text-[var(--kg-blue)]" />
                  Sınav Modu
                </div>
                <div className="mt-0.5 text-xs text-[var(--kg-ink-muted)]">
                  İpuçları ve cevaplar gizlidir; sabit soru seti sonunda tam karne ve analiz
                </div>
              </button>
            </div>
          </div>

          {/* Step 5: Collapsible Advanced Settings */}
          <div className="rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)]">
            <button
              type="button"
              onClick={() => setAdvancedOpen((o) => !o)}
              className="flex min-h-[48px] w-full items-center justify-between px-4 text-sm font-bold text-[var(--kg-ink)]"
            >
              <span className="flex items-center gap-2">
                <SlidersHorizontal className="h-4 w-4 text-[var(--kg-ink-muted)]" />
                Gelişmiş Ayarlar (İsteğe Bağlı)
              </span>
              {advancedOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
            </button>

            {advancedOpen && (
              <div className="space-y-4 border-t border-[var(--kg-border)] p-4">
                {/* Focus Areas */}
                <div>
                  <div className="text-xs font-bold text-[var(--kg-ink-muted)]">Odak Alanları</div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {FOCUS_AREA_OPTIONS.map((f) => {
                      const active = focusAreas.includes(f.id);
                      return (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => toggleFocus(f.id)}
                          className={`min-h-[36px] rounded-lg border px-2.5 text-xs font-semibold transition ${
                            active
                              ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] text-[var(--kg-blue-ink)]"
                              : "border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink-muted)]"
                          }`}
                        >
                          {f.labelTr}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Content Toggles */}
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {[
                    { checked: includeMiniLesson, set: setIncludeMiniLesson, label: "Alıştırma öncesi mini konu özeti hazırla" },
                    { checked: includeNewVocab, set: setIncludeNewVocab, label: "Konuya özel yeni kelimeler keşfet" },
                    { checked: includeStudiedVocab, set: setIncludeStudiedVocab, label: "Daha önce çalıştığım kelimeleri de dahil et" },
                    { checked: includePersonalNotes, set: setIncludePersonalNotes, label: "Kişisel kelime kütüphanemden yararlan" },
                  ].map((opt, idx) => (
                    <label
                      key={idx}
                      className="flex min-h-[40px] cursor-pointer items-center gap-2.5 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3 py-2 text-xs font-semibold text-[var(--kg-ink)]"
                    >
                      <input
                        type="checkbox"
                        checked={opt.checked}
                        onChange={(e) => opt.set(e.target.checked)}
                        className="h-4 w-4 accent-[var(--kg-blue)]"
                      />
                      <span>{opt.label}</span>
                    </label>
                  ))}
                </div>

                {/* Exclude Exercise Types */}
                <div>
                  <div className="text-xs font-bold text-[var(--kg-ink-muted)]">
                    İstemediğin Soru Türlerini Hariç Tut ({cefrLevel} için uygun olanlar)
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {STUDIO_EXERCISE_TYPES.filter((t) => isExerciseAllowedForLevel(t, cefrLevel, mode)).map((t) => {
                      const isExcluded = excludedTypes.includes(t);
                      return (
                        <button
                          key={t}
                          type="button"
                          onClick={() => toggleExcludeType(t)}
                          className={`min-h-[34px] rounded-lg border px-2.5 text-xs font-semibold transition ${
                            isExcluded
                              ? "border-[var(--kg-red)] bg-[var(--kg-red-soft)] text-[var(--kg-red-ink)] line-through"
                              : "border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)]"
                          }`}
                        >
                          {STUDIO_EXERCISE_META[t].shortLabelTr}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Submit */}
          <div className="flex justify-end pt-2">
            <button
              type="button"
              disabled={creating || topicPrompt.trim().length < 2}
              onClick={() => void handleStartCreation()}
              className="inline-flex min-h-[50px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--kg-blue)] px-6 text-base font-bold text-white shadow-md transition hover:bg-[var(--kg-blue-dark)] disabled:opacity-50 sm:w-auto"
            >
              <Sparkles className="h-5 w-5" />
              {creating ? "Başlatılıyor..." : "Alıştırmamı Oluştur"}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // --- HUB SCREEN (DEFAULT) ---
  return (
    <div className="mx-auto w-full max-w-4xl space-y-6 pb-20">
      {/* Studio Header Card */}
      <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-[var(--kg-blue-ink)]">
              <Sparkles className="h-4 w-4" />
              KapsGerman AI Studio
            </div>
            <h1 className="mt-1 text-2xl font-extrabold text-[var(--kg-ink)]">
              Kendi Alıştırmanı Oluştur
            </h1>
            <p className="mt-1 text-sm text-[var(--kg-ink-muted)]">
              İstediğin konuda, A1&apos;den C2&apos;ye seviyene uygun kişisel alıştırmalar ve konu testleri oluştur.
            </p>
          </div>
          <div className="flex flex-wrap gap-2.5">
            <button
              type="button"
              onClick={() => {
                setErrorMsg(null);
                setScreen("creator");
              }}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl bg-[var(--kg-blue)] px-5 text-sm font-bold text-white shadow-sm transition hover:bg-[var(--kg-blue-dark)]"
            >
              <Plus className="h-4 w-4" />
              Yeni Alıştırma Oluştur
            </button>
            <button
              type="button"
              onClick={() => setScreen("library")}
              className="inline-flex min-h-[48px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 text-sm font-semibold text-[var(--kg-ink)] transition hover:border-[var(--kg-blue)]"
            >
              <FolderOpen className="h-4 w-4" />
              Alıştırmalarım ({hub?.savedExercises.length ?? 0})
            </button>
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--kg-red)] bg-[var(--kg-red-soft)] px-4 py-3 text-xs font-semibold text-[var(--kg-red-ink)]">
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Active Background Generation Banner */}
      {hub?.activeJob && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border-2 border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]/50 p-4">
          <div className="flex items-center gap-3">
            <Loader2 className="h-5 w-5 animate-spin text-[var(--kg-blue)]" />
            <div>
              <div className="text-sm font-bold text-[var(--kg-ink)]">{hub.activeJob.stageMessageTr}</div>
              <div className="text-xs tabular-nums text-[var(--kg-ink-muted)]">
                {hub.activeJob.validatedCount} / {hub.activeJob.targetCount} soru hazırlandı
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setActiveJob(hub.activeJob);
              setScreen("generating");
              void pollJob(hub.activeJob!.jobId);
            }}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--kg-blue)] px-4 text-xs font-bold text-white"
          >
            İlerlemeyi Gör
            <ArrowRight className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {hubLoading && !hub ? (
        <div className="flex items-center justify-center py-12 text-sm text-[var(--kg-ink-muted)]">
          <Loader2 className="mr-2 h-4 w-4 animate-spin" />
          AI Studio yükleniyor...
        </div>
      ) : hub ? (
        <>
          {/* Continuable Exercises */}
          {hub.continuableSessions.length > 0 && (
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-base font-bold text-[var(--kg-ink)]">Önceki Alıştırmalara Devam Et</h2>
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {hub.continuableSessions.slice(0, 4).map((s) => (
                  <button
                    key={s.sessionId}
                    type="button"
                    onClick={() => void openSession(s.sessionId)}
                    className="flex flex-col justify-between rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 text-left shadow-sm transition hover:border-[var(--kg-blue)]"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-[var(--kg-blue-ink)]">
                          {s.cefrLevel} · {s.mode === "exam" ? "Sınav" : "Öğrenme"}
                        </div>
                        <div className="mt-0.5 truncate text-sm font-bold text-[var(--kg-ink)]">
                          {s.titleTr}
                        </div>
                      </div>
                      <Play className="h-4 w-4 shrink-0 text-[var(--kg-blue)]" />
                    </div>
                    <div className="mt-3 flex items-center justify-between text-xs text-[var(--kg-ink-muted)]">
                      <span className="tabular-nums">
                        {s.answeredCount} / {s.totalQuestions} soru
                      </span>
                      <span className="tabular-nums font-semibold text-[var(--kg-green-ink)]">
                        Konu Ustalığı %{s.topicMasteryPercent}
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}

          {/* Weak Areas */}
          {hub.weakAreas.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-[var(--kg-ink)]">
                <Target className="h-4 w-4 text-[var(--kg-gold)]" />
                Geliştirilmesi Gereken Alanlar
              </h2>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {hub.weakAreas.map((wa, idx) => (
                  <div
                    key={idx}
                    className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 shadow-sm"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-[var(--kg-gold-ink)]">{wa.cefrLevel}</div>
                      <div className="truncate text-sm font-bold text-[var(--kg-ink)]">{wa.titleTr}</div>
                      <div className="mt-0.5 text-xs text-[var(--kg-ink-muted)]">{wa.reasonTr}</div>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        void handleStartCreation({
                          cefrLevel: wa.cefrLevel,
                          topicPrompt: wa.topicPrompt,
                          lengthPreset: "quick",
                          mode: "learning",
                        })
                      }
                      className="inline-flex min-h-[40px] shrink-0 items-center rounded-xl bg-[var(--kg-blue-soft)] px-3 text-xs font-bold text-[var(--kg-blue-ink)] hover:bg-[var(--kg-blue)] hover:text-white"
                    >
                      Tekrar Oluştur
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Recommended Topics */}
          <section className="space-y-3">
            <h2 className="text-base font-bold text-[var(--kg-ink)]">Önerilen Konular</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {hub.recommendations.map((rec) => (
                <div
                  key={rec.id}
                  className="flex flex-col justify-between rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 shadow-sm"
                >
                  <div>
                    <div className="text-xs font-bold text-[var(--kg-blue-ink)]">
                      {rec.cefrLevel} · {STUDIO_LENGTH_PRESETS[rec.suggestedLength].labelTr}
                    </div>
                    <div className="mt-0.5 text-sm font-bold text-[var(--kg-ink)]">{rec.titleTr}</div>
                    <p className="mt-1 text-xs leading-relaxed text-[var(--kg-ink-muted)]">{rec.reasonTr}</p>
                  </div>
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void handleStartCreation({
                          cefrLevel: rec.cefrLevel,
                          topicPrompt: rec.topicPrompt,
                          lengthPreset: rec.suggestedLength,
                          mode: rec.suggestedMode,
                        })
                      }
                      className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[var(--kg-blue)] px-3.5 text-xs font-bold text-white transition hover:bg-[var(--kg-blue-dark)]"
                    >
                      <Sparkles className="h-3.5 w-3.5" />
                      Hemen Oluştur
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCefrLevel(rec.cefrLevel);
                        setTopicPrompt(rec.topicPrompt);
                        setLengthPreset(rec.suggestedLength);
                        setMode(rec.suggestedMode);
                        setScreen("creator");
                      }}
                      className="inline-flex min-h-[40px] items-center rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3 text-xs font-semibold text-[var(--kg-ink)]"
                    >
                      Özelleştir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Recently Studied Topics with Real Mastery Progress */}
          {hub.recentTopics.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-bold text-[var(--kg-ink)]">
                <Layers className="h-4 w-4 text-[var(--kg-blue)]" />
                Son Çalışılan Konular ve Ustalık
              </h2>
              <div className="space-y-2.5">
                {hub.recentTopics.slice(0, 6).map((tp) => (
                  <div
                    key={tp.topicId}
                    className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 shadow-sm"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="text-xs font-bold text-[var(--kg-blue-ink)]">{tp.cefrLevel}</span>
                        <h3 className="text-sm font-bold text-[var(--kg-ink)]">{tp.titleTr}</h3>
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <span className="tabular-nums font-bold text-[var(--kg-green-ink)]">
                          Ustalık %{tp.masteryPercent} ({tp.masteredVocab}/{tp.totalVocab})
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCefrLevel(tp.cefrLevel);
                            setTopicPrompt(tp.titleTr);
                            setScreen("creator");
                          }}
                          className="min-h-[36px] rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3 font-semibold text-[var(--kg-ink)] hover:border-[var(--kg-blue)]"
                        >
                          Yeni Alıştırma
                        </button>
                      </div>
                    </div>
                    <div className="mt-2.5 h-2 overflow-hidden rounded-full bg-[var(--kg-surface-soft)]">
                      <div
                        className="h-full rounded-full bg-[var(--kg-green)]"
                        style={{ width: `${tp.masteryPercent}%` }}
                      />
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-4 text-[11px] text-[var(--kg-ink-muted)]">
                      <span>Tamamlanan oturum: {tp.sessionsCompleted}</span>
                      {tp.averageAccuracy !== null && <span>Ortalama doğruluk: %{tp.averageAccuracy}</span>}
                      <span>Öğreniliyor: {tp.learningVocab + tp.almostMasteredVocab}</span>
                    </div>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      ) : null}
    </div>
  );
};
