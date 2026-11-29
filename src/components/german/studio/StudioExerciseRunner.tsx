import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Clock,
  Flag,
  HelpCircle,
  Pause,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Volume2,
  XCircle,
} from "lucide-react";
import type {
  StudioAnswerFeedback,
  StudioExplainResponse,
  StudioQuestionPublic,
  StudioSessionDetail,
} from "../../../shared/germanStudio";
import { speakGermanWithStatus, stopGermanSpeech } from "../api";
import { studioApi } from "./studioApi";
import { StudioVisualCard } from "./StudioVisualCard";

const GERMAN_CHARS = ["ä", "ö", "ü", "ß", "Ä", "Ö", "Ü"];

const REPORT_REASONS = [
  { id: "unrelated_to_topic", label: "Bu soru seçtiğim konuyla alakalı değil." },
  { id: "wrong_answer", label: "Cevap anahtarı hatalı" },
  { id: "ambiguous", label: "Birden fazla doğru seçenek var" },
  { id: "my_answer_valid", label: "Benim cevabım da doğru sayılmalıydı" },
  { id: "cefr_mismatch", label: "Seviyeye uygun değil" },
  { id: "typo_grammar", label: "Yazım veya dil bilgisi hatası var" },
  { id: "other", label: "Diğer" },
];

interface Props {
  session: StudioSessionDetail;
  onSessionChange: (updated: StudioSessionDetail) => void;
  onPauseAndExit: (currentIndex: number) => Promise<void>;
  onCompleted: (completedSession: StudioSessionDetail) => void;
  onExtendAdaptive?: () => Promise<void>;
}

export const StudioExerciseRunner: React.FC<Props> = ({
  session,
  onSessionChange,
  onPauseAndExit,
  onCompleted,
  onExtendAdaptive,
}) => {
  const [currentIndex, setCurrentIndex] = useState<number>(() =>
    Math.min(Math.max(0, session.currentIndex), Math.max(0, session.questions.length - 1)),
  );
  const [selectedChoice, setSelectedChoice] = useState<string>("");
  const [textInput, setTextInput] = useState<string>("");
  const [placedTileIndices, setPlacedTileIndices] = useState<number[]>([]);
  const [matchingSelectedLeft, setMatchingSelectedLeft] = useState<string | null>(null);
  const [matchingPairs, setMatchingPairs] = useState<Record<string, string>>({});
  const [flashcardFlipped, setFlashcardFlipped] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [completing, setCompleting] = useState(false);
  const [extending, setExtending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Audio playback state for listening & pronunciation
  const [audioBusy, setAudioBusy] = useState(false);
  const [audioFailed, setAudioFailed] = useState(false);
  const [playCount, setPlayCount] = useState(0);

  // Explain with AI state
  const [explaining, setExplaining] = useState(false);
  const [explanation, setExplanation] = useState<StudioExplainResponse | null>(null);

  // Report & single-question replacement state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("unrelated_to_topic");
  const [reportComment, setReportComment] = useState("");
  const [reportSending, setReportSending] = useState(false);
  const [reportMessage, setReportMessage] = useState<string | null>(null);
  const [canReplaceReported, setCanReplaceReported] = useState(false);
  const [replacing, setReplacing] = useState(false);

  // Pending evaluation retry state
  const [retryingEval, setRetryingEval] = useState(false);

  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);

  const question: StudioQuestionPublic | undefined = session.questions[currentIndex];
  const isExam = session.mode === "exam";
  const feedback: StudioAnswerFeedback | null = question?.feedback ?? null;
  const isAnswered = Boolean(question?.answered);

  // Reset per-question interaction state when switching questions
  useEffect(() => {
    stopGermanSpeech();
    setSelectedChoice("");
    setTextInput("");
    setPlacedTileIndices([]);
    setMatchingSelectedLeft(null);
    setMatchingPairs({});
    setFlashcardFlipped(false);
    setErrorMsg(null);
    setExplanation(null);
    setReportOpen(false);
    setReportReason("unrelated_to_topic");
    setReportComment("");
    setReportMessage(null);
    setCanReplaceReported(false);
    setAudioFailed(false);
    setPlayCount(0);
  }, [question?.id]);

  // Keep currentIndex valid if questions grow dynamically
  useEffect(() => {
    if (currentIndex >= session.questions.length && session.questions.length > 0) {
      setCurrentIndex(session.questions.length - 1);
    }
  }, [session.questions.length, currentIndex]);

  const progressPercent = useMemo(() => {
    if (session.questions.length === 0) return 0;
    return Math.round((session.answeredCount / session.questions.length) * 100);
  }, [session.answeredCount, session.questions.length]);

  const handlePlayAudio = async (text: string, rate: "normal" | "slow" = "normal") => {
    if (!text) return;
    setAudioBusy(true);
    setAudioFailed(false);
    try {
      const res = await speakGermanWithStatus(text, rate === "slow" ? 0.8 : 1.0);
      setPlayCount((c) => c + 1);
      if (!res.ok) setAudioFailed(true);
    } catch {
      setAudioFailed(true);
    } finally {
      setAudioBusy(false);
    }
  };

  const insertGermanChar = (ch: string) => {
    setTextInput((prev) => `${prev}${ch}`);
    inputRef.current?.focus();
  };

  const handleMatchingLeftClick = (leftId: string) => {
    if (isAnswered) return;
    setMatchingSelectedLeft((prev) => (prev === leftId ? null : leftId));
  };

  const handleMatchingRightClick = (rightText: string) => {
    if (isAnswered || !matchingSelectedLeft) return;
    setMatchingPairs((prev) => {
      const next = { ...prev };
      // Ensure 1-to-1 pairing: remove rightText if already assigned to another leftId
      for (const k of Object.keys(next)) {
        if (next[k] === rightText) delete next[k];
      }
      next[matchingSelectedLeft] = rightText;
      return next;
    });
    setMatchingSelectedLeft(null);
  };

  const buildCurrentAnswerPayload = (): { answer: string; matching?: Record<string, string> } | null => {
    if (!question) return null;
    switch (question.inputMode) {
      case "flip":
        return { answer: "İncelendi" };
      case "choice":
      case "visual_choice":
      case "true_false":
      case "article":
        if (!selectedChoice) return null;
        return { answer: selectedChoice };
      case "word_tiles": {
        if (!question.wordBank || placedTileIndices.length === 0) return null;
        const built = placedTileIndices.map((idx) => question.wordBank![idx]).join(" ");
        return { answer: built };
      }
      case "matching": {
        const leftCount = question.matchingLeft?.length || 0;
        if (Object.keys(matchingPairs).length < leftCount) return null;
        return { answer: JSON.stringify(matchingPairs), matching: matchingPairs };
      }
      case "short_text":
      case "open_text": {
        if (!textInput.trim()) return null;
        return { answer: textInput.trim() };
      }
      default:
        return null;
    }
  };

  const canSubmit = !isAnswered && !submitting && buildCurrentAnswerPayload() !== null;

  const handleSubmit = async () => {
    if (!question || submitting || isAnswered) return;
    const payload = buildCurrentAnswerPayload();
    if (!payload) return;

    setSubmitting(true);
    setErrorMsg(null);
    try {
      const res = await studioApi.submitAnswer(session.sessionId, {
        questionId: question.id,
        answer: payload.answer,
        matching: payload.matching,
        idempotencyKey: `ui_${session.sessionId}_${question.id}`,
        nextIndex: currentIndex,
      });

      const updatedQuestions = session.questions.map((q) => {
        if (q.id !== question.id) return q;
        return {
          ...q,
          answered: true,
          feedback: res.examModeHidden ? null : res.feedback,
          transcriptDe:
            !res.examModeHidden && res.feedback?.transcriptDe ? res.feedback.transcriptDe : q.transcriptDe,
        };
      });

      if (res.adaptiveQuestionAdded) {
        updatedQuestions.push(res.adaptiveQuestionAdded);
      }

      const nextSession: StudioSessionDetail = {
        ...session,
        status: "in_progress",
        answeredCount: res.answeredCount,
        totalQuestions: res.totalQuestions,
        questions: updatedQuestions,
      };
      onSessionChange(nextSession);

      // In Exam Mode or Flashcards, advance cleanly to the next unanswered question
      if ((isExam || question.type === "flashcard") && currentIndex + 1 < updatedQuestions.length) {
        setCurrentIndex(currentIndex + 1);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Yanıt gönderilemedi. Lütfen tekrar dene.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleNext = () => {
    if (currentIndex + 1 < session.questions.length) {
      setCurrentIndex(currentIndex + 1);
    }
  };

  const handleComplete = async () => {
    setCompleting(true);
    setErrorMsg(null);
    try {
      const done = await studioApi.completeSession(session.sessionId);
      onCompleted(done);
    } catch (err: any) {
      setErrorMsg(err?.message || "Alıştırma tamamlanamadı.");
    } finally {
      setCompleting(false);
    }
  };

  const handleExplain = async () => {
    if (!question || explaining) return;
    setExplaining(true);
    try {
      const exp = await studioApi.explainQuestion(session.sessionId, question.id);
      setExplanation(exp);
    } catch (err: any) {
      setErrorMsg(err?.message || "Açıklama yüklenemedi.");
    } finally {
      setExplaining(false);
    }
  };

  const handleReport = async () => {
    if (!question || reportSending) return;
    setReportSending(true);
    setErrorMsg(null);
    try {
      const res = await studioApi.reportQuestion(session.sessionId, {
        questionId: question.id,
        reason: reportReason,
        comment: reportComment,
      });
      setReportMessage(res.messageTr);
      setCanReplaceReported(Boolean(res.canReplace));
      setReportOpen(false);
      onSessionChange({
        ...session,
        questions: session.questions.map((q) =>
          q.id === question.id
            ? {
                ...q,
                reported: true,
                excludedFromScoring: res.excludedFromScoring ? true : q.excludedFromScoring,
              }
            : q,
        ),
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Bildirim gönderilemedi.");
    } finally {
      setReportSending(false);
    }
  };

  const handleReplaceQuestion = async () => {
    if (!question || replacing) return;
    setReplacing(true);
    setErrorMsg(null);
    try {
      const res = await studioApi.replaceQuestion(session.sessionId, question.id);
      onSessionChange(res.session);
      setReportMessage(null);
      setCanReplaceReported(false);
      // In Exam Mode, replacement is appended at the end so scoring history remains transparent
      const replacementIdx = res.session.questions.findIndex(
        (q) => q.id === res.replacementQuestion.id,
      );
      if (replacementIdx >= 0) {
        setCurrentIndex(replacementIdx);
      }
    } catch (err: any) {
      setErrorMsg(err?.message || "Soru değiştirilemedi. Lütfen tekrar dene.");
    } finally {
      setReplacing(false);
    }
  };

  const handleRetryPending = async () => {
    if (!question || retryingEval) return;
    setRetryingEval(true);
    try {
      const res = await studioApi.retryPendingEvaluation(session.sessionId, question.id);
      onSessionChange({
        ...session,
        questions: session.questions.map((q) =>
          q.id === question.id ? { ...q, feedback: res.feedback } : q,
        ),
      });
    } catch (err: any) {
      setErrorMsg(err?.message || "Yeniden değerlendirme yapılamadı.");
    } finally {
      setRetryingEval(false);
    }
  };

  const handleExtend = async () => {
    if (!onExtendAdaptive || extending) return;
    setExtending(true);
    try {
      await onExtendAdaptive();
    } finally {
      setExtending(false);
    }
  };

  if (!question) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-6 text-center">
        <p className="text-sm text-[var(--kg-ink-muted)]">Sorular hazırlanıyor...</p>
      </div>
    );
  }

  const allAnswered = session.answeredCount >= session.questions.length && !session.generationInProgress;
  const isLastQuestion = currentIndex === session.questions.length - 1;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 pb-24">
      {/* Top Progress Bar & Session Controls */}
      <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-[var(--kg-ink-muted)]">
              <span className="font-bold text-[var(--kg-blue-ink)]">{session.cefrLevel}</span>
              <span>·</span>
              <span>{isExam ? "Sınav Modu" : "Öğrenme Modu"}</span>
              <span>·</span>
              <span className="truncate">{question.subtopicTitleTr}</span>
            </div>
            <h2 className="mt-0.5 truncate text-base font-bold text-[var(--kg-ink)]">{session.titleTr}</h2>
          </div>

          <button
            type="button"
            onClick={() => void onPauseAndExit(currentIndex)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3 text-xs font-semibold text-[var(--kg-ink)] transition hover:border-[var(--kg-border-strong)]"
          >
            <Pause className="h-3.5 w-3.5" />
            Duraklat & Kaydet
          </button>
        </div>

        {/* Real progress indicator */}
        <div className="mt-3 flex items-center gap-3">
          <div className="h-2 flex-1 overflow-hidden rounded-full bg-[var(--kg-surface-soft)]">
            <div
              className="h-full rounded-full bg-[var(--kg-blue)] transition-all duration-300"
              style={{ width: `${progressPercent}%` }}
            />
          </div>
          <span className="tabular-nums text-xs font-bold text-[var(--kg-ink)]">
            Soru {currentIndex + 1} / {session.questions.length}
            {session.generationInProgress ? ` (hazırlanıyor: ${session.targetCount})` : ""}
          </span>
        </div>

        {isExam && (
          <p className="mt-2 text-xs text-[var(--kg-ink-muted)]">
            Sınav modunda anlık ipucu ve doğru cevaplar gizlidir; tüm sonuçlar sınavı bitirdiğinde gösterilir.
          </p>
        )}
      </div>

      {/* Adaptive Reinforcement Notice */}
      {question.isAdaptiveReinforcement && (
        <div className="flex items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-gold-soft)]/60 px-4 py-2.5 text-xs font-semibold text-[var(--kg-gold-ink)]">
          <Sparkles className="h-4 w-4 shrink-0" />
          <span>{question.reinforcementReasonTr || "Zorlandığın noktayı pekiştirmek için eklenen uyarlanabilir soru"}</span>
        </div>
      )}

      {/* Question Card */}
      <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-semibold text-[var(--kg-ink-muted)]">
          <span>{question.typeLabelTr}</span>
          <div className="flex items-center gap-2.5">
            <span>
              {question.type === "flashcard"
                ? "Hazırlık kartı (ustalık puanı vermez)"
                : question.type === "matching"
                  ? `1 eşleştirme sorusu · ${question.assessedVocabCount} kelime değerlendirilir`
                  : "Ustalık takibine dahil"}
            </span>
            <button
              type="button"
              disabled={Boolean(question.reported)}
              onClick={() => setReportOpen((o) => !o)}
              title="Bu soruyu bildir"
              className="inline-flex min-h-[30px] items-center gap-1 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-2 text-[11px] font-semibold text-[var(--kg-ink-muted)] transition hover:text-[var(--kg-ink)] disabled:opacity-50"
            >
              <Flag className="h-3 w-3" />
              <span className="hidden sm:inline">{question.reported ? "Bildirildi" : "Soruyu Bildir"}</span>
            </button>
          </div>
        </div>

        {question.excludedFromScoring && (
          <div className="mt-3 rounded-xl border border-[var(--kg-gold)] bg-[var(--kg-gold-soft)]/50 px-3.5 py-2 text-xs font-semibold text-[var(--kg-gold-ink)]">
            Bu soru konu dışı olarak işaretlendi ve puanlamadan çıkarıldı.
          </div>
        )}

        {/* Context / Scenario */}
        {question.contextTr && (
          <div className="mt-3 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3.5 py-2.5 text-xs leading-relaxed text-[var(--kg-ink-muted)]">
            {question.contextTr}
          </div>
        )}

        {/* Reading Passage */}
        {question.passageDe && (
          <div className="mt-4 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] p-4">
            <div className="mb-1.5 flex items-center justify-between">
              <span className="text-xs font-bold uppercase tracking-wide text-[var(--kg-ink-muted)]">
                Okuma Metni
              </span>
              <button
                type="button"
                onClick={() => void handlePlayAudio(question.passageDe!, "normal")}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-2.5 text-xs font-semibold text-[var(--kg-ink)]"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Dinle
              </button>
            </div>
            <p className="text-sm leading-relaxed text-[var(--kg-ink)] sm:text-base">{question.passageDe}</p>
          </div>
        )}

        {/* Dialogue Lines */}
        {question.dialogueLines && question.dialogueLines.length > 0 && (
          <div className="mt-4 space-y-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] p-4">
            {question.dialogueLines.map((line, idx) => (
              <div key={idx} className="flex items-start gap-2.5 text-sm">
                <span className="min-w-[64px] shrink-0 font-bold text-[var(--kg-blue-ink)]">
                  {line.speaker}:
                </span>
                <span
                  className={
                    line.isBlank
                      ? "rounded-md border border-dashed border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]/40 px-2.5 py-0.5 font-semibold text-[var(--kg-blue-ink)]"
                      : "text-[var(--kg-ink)]"
                  }
                >
                  {line.textDe}
                </span>
              </div>
            ))}
          </div>
        )}

        {/* Main Prompt */}
        <h3 className="mt-4 whitespace-pre-line text-base font-bold leading-snug text-[var(--kg-ink)] sm:text-lg">
          {question.promptTr}
        </h3>

        {/* Verified Deterministic Visual Card */}
        {question.visual && (
          <div className="mt-4 flex justify-center">
            <StudioVisualCard visual={question.visual} size="lg" />
          </div>
        )}

        {/* German Target Prompt */}
        {question.promptDe && question.type !== "flashcard" && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 py-3">
            <div>
              <div className="text-lg font-extrabold text-[var(--kg-ink)]">{question.promptDe}</div>
              {question.pronunciation?.turkishApprox && question.type !== "article" && (
                <div className="mt-0.5 text-xs text-[var(--kg-ink-muted)]">
                  Okunuş: {question.pronunciation.turkishApprox}
                </div>
              )}
            </div>
            {question.audioText && (
              <button
                type="button"
                disabled={audioBusy}
                onClick={() => void handlePlayAudio(question.audioText!, "normal")}
                aria-label="Telaffuzu dinle"
                className="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)] transition hover:border-[var(--kg-blue)] hover:text-[var(--kg-blue)]"
              >
                <Volume2 className="h-5 w-5" />
              </button>
            )}
          </div>
        )}

        {/* Listening Audio Player */}
        {question.type === "listening" && question.audioText && (
          <div className="mt-4 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] p-4">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={audioBusy}
                onClick={() => void handlePlayAudio(question.audioText!, "normal")}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[var(--kg-blue)] px-4 text-sm font-bold text-white transition hover:bg-[var(--kg-blue-dark)] disabled:opacity-60"
              >
                <Volume2 className="h-4 w-4" />
                {playCount > 0 ? "Tekrar Dinle" : "Sesi Dinle"}
              </button>
              <button
                type="button"
                disabled={audioBusy}
                onClick={() => void handlePlayAudio(question.audioText!, "slow")}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-4 text-sm font-semibold text-[var(--kg-ink)] transition hover:border-[var(--kg-blue)]"
              >
                Yavaş Dinle (0.8x)
              </button>
              {playCount > 0 && (
                <span className="text-xs text-[var(--kg-ink-muted)]">{playCount} kez dinlendi</span>
              )}
            </div>
            {audioFailed && (
              <div className="mt-3 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] p-3 text-xs text-[var(--kg-ink-muted)]">
                Ses oynatılamadı (tarayıcı veya bağlantı kısıtı). Alternatif okuma metni:{" "}
                <strong className="text-[var(--kg-ink)]">{question.audioText}</strong>
              </div>
            )}
            {question.transcriptDe && (
              <div className="mt-3 border-t border-[var(--kg-border)] pt-2.5 text-sm">
                <span className="font-semibold text-[var(--kg-ink-muted)]">Transkript: </span>
                <span className="font-semibold text-[var(--kg-ink)]">{question.transcriptDe}</span>
              </div>
            )}
          </div>
        )}

        {/* INTERACTION AREA BY INPUT MODE */}
        <div className="mt-5">
          {/* 1. Flashcard */}
          {question.inputMode === "flip" && question.flashcardBack && (
            <div className="space-y-4">
              <div
                onClick={() => setFlashcardFlipped((f) => !f)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    setFlashcardFlipped((f) => !f);
                  }
                }}
                className="cursor-pointer rounded-2xl border-2 border-[var(--kg-border)] bg-[var(--kg-surface-soft)] p-6 text-center transition hover:border-[var(--kg-blue)]"
              >
                <div className="text-xs font-semibold uppercase tracking-wide text-[var(--kg-ink-muted)]">
                  {flashcardFlipped ? "Arka Yüz (Anlam & Örnek)" : "Ön Yüz (Çevirmek için dokun)"}
                </div>
                <div className="mt-3 text-2xl font-extrabold text-[var(--kg-ink)]">
                  {question.flashcardBack.de}
                </div>
                {flashcardFlipped ? (
                  <div className="mt-4 space-y-2 border-t border-[var(--kg-border)] pt-4">
                    <div className="text-lg font-bold text-[var(--kg-blue-ink)]">
                      {question.flashcardBack.tr}
                    </div>
                    {question.flashcardBack.plural && (
                      <div className="text-xs text-[var(--kg-ink-muted)]">
                        Çoğul: {question.flashcardBack.plural}
                      </div>
                    )}
                    <div className="text-sm font-medium text-[var(--kg-ink)]">
                      {question.flashcardBack.exampleDe}
                    </div>
                    <div className="text-xs text-[var(--kg-ink-muted)]">
                      {question.flashcardBack.exampleTr}
                    </div>
                  </div>
                ) : (
                  <div className="mt-3 text-sm text-[var(--kg-ink-muted)]">Anlamı görmek için karta dokun</div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handlePlayAudio(question.flashcardBack!.de, "normal")}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-4 text-sm font-semibold text-[var(--kg-ink)]"
                >
                  <Volume2 className="h-4 w-4" />
                  Telaffuzu Dinle
                </button>
                <button
                  type="button"
                  onClick={() => setFlashcardFlipped((f) => !f)}
                  className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-4 text-sm font-semibold text-[var(--kg-ink)]"
                >
                  <RotateCcw className="h-4 w-4" />
                  Kartı Çevir
                </button>
              </div>
            </div>
          )}

          {/* 2. Choice / True-False / Article */}
          {(question.inputMode === "choice" ||
            question.inputMode === "true_false" ||
            question.inputMode === "article") &&
            question.options && (
              <div
                className={
                  question.inputMode === "article"
                    ? "grid grid-cols-3 gap-3"
                    : question.inputMode === "true_false"
                      ? "grid grid-cols-2 gap-3"
                      : "grid grid-cols-1 gap-2.5"
                }
              >
                {question.options.map((opt) => {
                  const isSelected = selectedChoice === opt;
                  const isCorrectOpt = feedback && feedback.correctAnswer.toLowerCase() === opt.toLowerCase();
                  const isWrongSelected =
                    feedback &&
                    feedback.isCorrect === false &&
                    feedback.userAnswer.toLowerCase() === opt.toLowerCase();

                  let stateCls =
                    "border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)] hover:border-[var(--kg-blue)]";
                  if (feedback) {
                    if (isCorrectOpt) {
                      stateCls = "border-[var(--kg-green)] bg-[var(--kg-green-soft)] text-[var(--kg-green-ink)]";
                    } else if (isWrongSelected) {
                      stateCls = "border-[var(--kg-red)] bg-[var(--kg-red-soft)] text-[var(--kg-red-ink)]";
                    }
                  } else if (isSelected) {
                    stateCls = "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] text-[var(--kg-blue-ink)]";
                  }

                  return (
                    <button
                      key={opt}
                      type="button"
                      disabled={isAnswered}
                      onClick={() => setSelectedChoice(opt)}
                      className={`min-h-[48px] rounded-xl border-2 px-4 py-3 text-left text-sm font-semibold transition sm:text-base ${
                        question.inputMode === "article" || question.inputMode === "true_false" ? "text-center" : ""
                      } ${stateCls}`}
                    >
                      {opt}
                    </button>
                  );
                })}
              </div>
            )}

          {/* 2b. Visual Choice (Word -> Image) */}
          {question.inputMode === "visual_choice" && question.visualOptions && (
            <div className="grid grid-cols-2 gap-3">
              {question.visualOptions.map((opt) => {
                const isSelected = selectedChoice === opt.value;
                const isCorrectOpt =
                  feedback && feedback.correctAnswer.toLowerCase() === opt.value.toLowerCase();
                const isWrongSelected =
                  feedback &&
                  feedback.isCorrect === false &&
                  feedback.userAnswer.toLowerCase() === opt.value.toLowerCase();

                let stateCls =
                  "border-[var(--kg-border)] bg-[var(--kg-surface-soft)] hover:border-[var(--kg-blue)]";
                if (feedback) {
                  if (isCorrectOpt) {
                    stateCls = "border-[var(--kg-green)] bg-[var(--kg-green-soft)]";
                  } else if (isWrongSelected) {
                    stateCls = "border-[var(--kg-red)] bg-[var(--kg-red-soft)]";
                  }
                } else if (isSelected) {
                  stateCls = "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]";
                }

                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={isAnswered}
                    onClick={() => setSelectedChoice(opt.value)}
                    aria-label={opt.visual.accessibleDescTr}
                    className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 p-3 transition ${stateCls}`}
                  >
                    <StudioVisualCard visual={opt.visual} size="md" />
                    {feedback && (
                      <span className="text-xs font-bold text-[var(--kg-ink)]">{opt.value}</span>
                    )}
                  </button>
                );
              })}
            </div>
          )}

          {/* 3. Touch-Friendly Word Tiles (Sentence Ordering & Guided Translation) */}
          {question.inputMode === "word_tiles" && question.wordBank && (
            <div className="space-y-4">
              <div className="min-h-[68px] rounded-xl border-2 border-dashed border-[var(--kg-border-strong)] bg-[var(--kg-surface-soft)] p-3">
                {placedTileIndices.length === 0 ? (
                  <p className="py-2 text-center text-sm text-[var(--kg-ink-muted)]">
                    Aşağıdaki kelimelere sırayla dokunarak cümleyi oluştur
                  </p>
                ) : (
                  <div className="flex flex-wrap gap-2">
                    {placedTileIndices.map((bankIdx, pos) => (
                      <button
                        key={`${bankIdx}_${pos}`}
                        type="button"
                        disabled={isAnswered}
                        onClick={() =>
                          setPlacedTileIndices((prev) => prev.filter((_, p) => p !== pos))
                        }
                        title="Kaldırmak için dokun"
                        className="min-h-[40px] rounded-lg border border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] px-3 py-1.5 text-sm font-bold text-[var(--kg-blue-ink)] transition hover:opacity-80"
                      >
                        {question.wordBank![bankIdx]}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap gap-2">
                {question.wordBank.map((word, idx) => {
                  const used = placedTileIndices.includes(idx);
                  return (
                    <button
                      key={`${word}_${idx}`}
                      type="button"
                      disabled={isAnswered || used}
                      onClick={() => setPlacedTileIndices((prev) => [...prev, idx])}
                      className={`min-h-[44px] rounded-xl border px-3.5 py-2 text-sm font-semibold transition ${
                        used
                          ? "border-transparent bg-[var(--kg-surface-soft)] text-[var(--kg-ink-muted)] opacity-40"
                          : "border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)] hover:border-[var(--kg-blue)]"
                      }`}
                    >
                      {word}
                    </button>
                  );
                })}
              </div>

              {!isAnswered && placedTileIndices.length > 0 && (
                <button
                  type="button"
                  onClick={() => setPlacedTileIndices([])}
                  className="inline-flex min-h-[38px] items-center gap-1.5 text-xs font-semibold text-[var(--kg-ink-muted)] hover:text-[var(--kg-ink)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Sıralamayı Temizle
                </button>
              )}
            </div>
          )}

          {/* 4. Interactive Matching */}
          {question.inputMode === "matching" && question.matchingLeft && question.matchingRight && (
            <div className="space-y-3">
              <p className="text-xs text-[var(--kg-ink-muted)]">
                Soldan bir Almanca ifade seç, ardından sağdan Türkçe karşılığına dokun.
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-2">
                  {question.matchingLeft.map((item) => {
                    const pairedText = matchingPairs[item.id];
                    const selected = matchingSelectedLeft === item.id;
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={isAnswered}
                        onClick={() => handleMatchingLeftClick(item.id)}
                        className={`flex min-h-[48px] w-full items-center justify-between gap-2 rounded-xl border-2 px-3.5 py-2.5 text-left text-sm font-bold transition ${
                          selected
                            ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] text-[var(--kg-blue-ink)]"
                            : pairedText
                              ? "border-[var(--kg-green)] bg-[var(--kg-green-soft)]/50 text-[var(--kg-ink)]"
                              : "border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)]"
                        }`}
                      >
                        <span>{item.text}</span>
                        {pairedText && (
                          <span className="max-w-[46%] truncate text-xs font-semibold text-[var(--kg-green-ink)]">
                            → {pairedText}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="space-y-2">
                  {question.matchingRight.map((item) => {
                    const isUsed = Object.values(matchingPairs).includes(item.text);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        disabled={isAnswered || !matchingSelectedLeft}
                        onClick={() => handleMatchingRightClick(item.text)}
                        className={`min-h-[48px] w-full rounded-xl border-2 px-3.5 py-2.5 text-left text-sm font-semibold transition ${
                          isUsed
                            ? "border-[var(--kg-green)]/50 bg-[var(--kg-surface-soft)] text-[var(--kg-ink-muted)]"
                            : matchingSelectedLeft
                              ? "border-[var(--kg-blue)]/60 bg-[var(--kg-surface)] text-[var(--kg-ink)] hover:border-[var(--kg-blue)]"
                              : "border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)] opacity-85"
                        }`}
                      >
                        {item.text}
                      </button>
                    );
                  })}
                </div>
              </div>

              {!isAnswered && Object.keys(matchingPairs).length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setMatchingPairs({});
                    setMatchingSelectedLeft(null);
                  }}
                  className="inline-flex min-h-[36px] items-center gap-1.5 text-xs font-semibold text-[var(--kg-ink-muted)] hover:text-[var(--kg-ink)]"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Eşleştirmeleri Sıfırla
                </button>
              )}
            </div>
          )}

          {/* 5. Spelling / Short Text / B1+ Open Text with Mobile German Char Bar */}
          {(question.inputMode === "short_text" || question.inputMode === "open_text") && (
            <div className="space-y-3">
              {question.inputMode === "open_text" ? (
                <textarea
                  ref={(el) => {
                    inputRef.current = el;
                  }}
                  rows={3}
                  disabled={isAnswered}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  placeholder="Almanca cümleni buraya yaz..."
                  className="w-full rounded-xl border-2 border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 py-3 text-base text-[var(--kg-ink)] outline-none transition focus:border-[var(--kg-blue)]"
                />
              ) : (
                <input
                  ref={(el) => {
                    inputRef.current = el;
                  }}
                  type="text"
                  disabled={isAnswered}
                  value={textInput}
                  onChange={(e) => setTextInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && canSubmit) {
                      e.preventDefault();
                      void handleSubmit();
                    }
                  }}
                  placeholder="Almanca cevabını yaz..."
                  autoCapitalize="off"
                  autoCorrect="off"
                  className="min-h-[48px] w-full rounded-xl border-2 border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 py-2.5 text-base text-[var(--kg-ink)] outline-none transition focus:border-[var(--kg-blue)]"
                />
              )}

              {/* Mobile-friendly German umlaut & ß bar */}
              {!isAnswered && (
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="mr-1 text-xs font-semibold text-[var(--kg-ink-muted)]">Almanca karakterler:</span>
                  {GERMAN_CHARS.map((ch) => (
                    <button
                      key={ch}
                      type="button"
                      onClick={() => insertGermanChar(ch)}
                      className="inline-flex h-10 min-w-[40px] items-center justify-center rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] text-sm font-bold text-[var(--kg-ink)] transition hover:border-[var(--kg-blue)] hover:text-[var(--kg-blue)]"
                    >
                      {ch}
                    </button>
                  ))}
                </div>
              )}

              {!isExam && question.hintTr && !isAnswered && (
                <p className="text-xs text-[var(--kg-ink-muted)]">{question.hintTr}</p>
              )}
            </div>
          )}
        </div>

        {/* Error banner */}
        {errorMsg && (
          <div className="mt-4 flex items-center gap-2 rounded-xl border border-[var(--kg-red)] bg-[var(--kg-red-soft)] px-3.5 py-2.5 text-xs font-semibold text-[var(--kg-red-ink)]">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Learning Mode Immediate Feedback Panel */}
        {!isExam && feedback && (
          <div
            className={`mt-5 rounded-2xl border-2 p-4 ${
              feedback.evaluationStatus === "pending_review"
                ? "border-[var(--kg-gold)] bg-[var(--kg-gold-soft)]/50"
                : feedback.evaluationStatus === "viewed"
                  ? "border-[var(--kg-border)] bg-[var(--kg-surface-soft)]"
                  : feedback.isCorrect
                    ? "border-[var(--kg-green)] bg-[var(--kg-green-soft)]/60"
                    : "border-[var(--kg-red)] bg-[var(--kg-red-soft)]/60"
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-bold">
                {feedback.evaluationStatus === "pending_review" ? (
                  <>
                    <Clock className="h-5 w-5 text-[var(--kg-gold)]" />
                    <span className="text-[var(--kg-gold-ink)]">Değerlendirme Bekliyor (Puanın Etkilenmedi)</span>
                  </>
                ) : feedback.evaluationStatus === "viewed" ? (
                  <span className="text-[var(--kg-ink)]">Kart İncelendi</span>
                ) : feedback.isCorrect ? (
                  <>
                    <CheckCircle2 className="h-5 w-5 text-[var(--kg-green)]" />
                    <span className="text-[var(--kg-green-ink)]">Doğru!</span>
                  </>
                ) : (
                  <>
                    <XCircle className="h-5 w-5 text-[var(--kg-red)]" />
                    <span className="text-[var(--kg-red-ink)]">Yanlış</span>
                  </>
                )}
              </div>

              {feedback.evaluationStatus === "pending_review" && (
                <button
                  type="button"
                  disabled={retryingEval}
                  onClick={() => void handleRetryPending()}
                  className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3 text-xs font-semibold text-[var(--kg-ink)]"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${retryingEval ? "animate-spin" : ""}`} />
                  Yeniden Değerlendir
                </button>
              )}
            </div>

            {feedback.isCorrect === false && (
              <div className="mt-2 text-sm text-[var(--kg-ink)]">
                <span className="text-[var(--kg-ink-muted)]">Doğru cevap: </span>
                <strong>{feedback.correctAnswer}</strong>
              </div>
            )}

            <p className="mt-2 text-sm leading-relaxed text-[var(--kg-ink)]">{feedback.explanationTr}</p>

            {feedback.grammarRuleTr && (
              <p className="mt-1.5 text-xs font-medium text-[var(--kg-ink-muted)]">
                Kural: {feedback.grammarRuleTr}
              </p>
            )}

            {feedback.exampleDe && (
              <div className="mt-2.5 flex items-center justify-between gap-2 rounded-xl bg-[var(--kg-surface)]/80 px-3 py-2 text-xs">
                <div>
                  <div className="font-semibold text-[var(--kg-ink)]">{feedback.exampleDe}</div>
                  {feedback.exampleTr && <div className="text-[var(--kg-ink-muted)]">{feedback.exampleTr}</div>}
                </div>
                <button
                  type="button"
                  onClick={() => void handlePlayAudio(feedback.exampleDe!, "normal")}
                  className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)]"
                >
                  <Volume2 className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {/* Matching pair-by-pair details */}
            {feedback.matchingDetails && feedback.matchingDetails.length > 0 && (
              <div className="mt-3 space-y-1.5 border-t border-[var(--kg-border)] pt-2.5 text-xs">
                {feedback.matchingDetails.map((d, idx) => (
                  <div key={idx} className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--kg-ink)]">{d.left}</span>
                    <span className={d.isCorrect ? "font-semibold text-[var(--kg-green-ink)]" : "font-semibold text-[var(--kg-red-ink)]"}>
                      {d.isCorrect ? `✓ ${d.expectedRight}` : `✗ ${d.userRight} (Doğrusu: ${d.expectedRight})`}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {/* Global Mastery Streak Updates (5-consecutive-correct rule) */}
            {feedback.masteryUpdates && feedback.masteryUpdates.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-2 border-t border-[var(--kg-border)] pt-2.5 text-xs">
                {feedback.masteryUpdates.map((mu) => (
                  <span
                    key={mu.vocabId}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-2.5 py-1 font-semibold text-[var(--kg-ink)]"
                  >
                    <span>{mu.de}</span>
                    <span className="tabular-nums text-[var(--kg-blue-ink)]">
                      {Math.min(5, mu.consecutiveCorrect)}/5
                    </span>
                    {mu.newlyMastered && <span className="text-[var(--kg-green-ink)]">· Öğrenildi!</span>}
                  </span>
                ))}
              </div>
            )}

            {/* Secondary Feedback Actions: AI Explain + Report Question */}
            <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-[var(--kg-border)] pt-3">
              {feedback.evaluationStatus !== "viewed" && (
                <button
                  type="button"
                  disabled={explaining}
                  onClick={() => void handleExplain()}
                  className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3.5 text-xs font-bold text-[var(--kg-blue-ink)] transition hover:border-[var(--kg-blue)]"
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  {explaining ? "Açıklanıyor..." : "AI ile Hatamı Açıkla"}
                </button>
              )}

              <button
                type="button"
                disabled={Boolean(question.reported)}
                onClick={() => setReportOpen((o) => !o)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3.5 text-xs font-semibold text-[var(--kg-ink-muted)] transition hover:text-[var(--kg-ink)] disabled:opacity-60"
              >
                <Flag className="h-3.5 w-3.5" />
                {question.reported ? "Hata Bildirildi" : "Bu Soruda Hata Var"}
              </button>
            </div>

            {/* AI Mistake Explanation Panel */}
            {explanation && (
              <div className="mt-3 space-y-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-3.5 text-xs">
                <div className="flex items-center gap-1.5 font-bold text-[var(--kg-ink)]">
                  <HelpCircle className="h-4 w-4 text-[var(--kg-blue)]" />
                  <span>{explanation.headlineTr}</span>
                </div>
                <p className="leading-relaxed text-[var(--kg-ink)]">{explanation.whyWrongOrRightTr}</p>
                <p className="text-[var(--kg-ink-muted)]">
                  <strong>Kural:</strong> {explanation.ruleTr}
                </p>
                <p className="text-[var(--kg-ink-muted)]">
                  <strong>İpucu:</strong> {explanation.memoryTipTr}
                </p>
                {explanation.possibleQuestionIssue && (
                  <p className="font-semibold text-[var(--kg-gold-ink)]">
                    Not: Bu soruda teknik bir belirsizlik olabilir; istersen "Bu Soruda Hata Var" ile bildirebilirsin.
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Report Question Drawer (available before & after answering and in Exam Mode) */}
        {reportOpen && (
          <div className="mt-4 space-y-2.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] p-3.5 text-xs">
            <div className="font-bold text-[var(--kg-ink)]">Soru Hatasını Bildir</div>
            <select
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              className="min-h-[40px] w-full rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3 text-xs text-[var(--kg-ink)]"
            >
              {REPORT_REASONS.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
            <textarea
              rows={2}
              value={reportComment}
              onChange={(e) => setReportComment(e.target.value)}
              placeholder="İsteğe bağlı kısa açıklama..."
              className="w-full rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] p-2.5 text-xs text-[var(--kg-ink)]"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReportOpen(false)}
                className="min-h-[36px] rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3 font-semibold text-[var(--kg-ink-muted)]"
              >
                Vazgeç
              </button>
              <button
                type="button"
                disabled={reportSending}
                onClick={() => void handleReport()}
                className="min-h-[36px] rounded-lg bg-[var(--kg-blue)] px-3.5 font-bold text-white"
              >
                {reportSending ? "Gönderiliyor..." : "Bildirimi Gönder"}
              </button>
            </div>
          </div>
        )}

        {reportMessage && (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--kg-green)]/50 bg-[var(--kg-green-soft)]/50 px-3.5 py-2.5 text-xs font-semibold text-[var(--kg-green-ink)]">
            <span>{reportMessage}</span>
            {canReplaceReported && !question.replacedByQuestionId && (
              <button
                type="button"
                disabled={replacing}
                onClick={() => void handleReplaceQuestion()}
                className="inline-flex min-h-[34px] items-center gap-1.5 rounded-lg bg-[var(--kg-blue)] px-3 text-xs font-bold text-white transition hover:bg-[var(--kg-blue-dark)] disabled:opacity-50"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${replacing ? "animate-spin" : ""}`} />
                {replacing ? "Değiştiriliyor..." : "Yeni Alakalı Soru ile Değiştir"}
              </button>
            )}
          </div>
        )}

        {/* Exam Mode Answered Confirmation */}
        {isExam && isAnswered && (
          <div className="mt-4 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 py-2.5 text-xs font-semibold text-[var(--kg-ink-muted)]">
            Yanıtın kaydedildi. Tüm değerlendirme sınavı bitirdiğinde gösterilecek.
          </div>
        )}
      </div>

      {/* Bottom Sticky Action & Navigation Bar */}
      <div className="sticky bottom-3 z-10 flex flex-wrap items-center justify-between gap-2.5 rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)]/95 p-3 shadow-md backdrop-blur">
        <button
          type="button"
          disabled={currentIndex === 0}
          onClick={() => setCurrentIndex((i) => Math.max(0, i - 1))}
          className="inline-flex min-h-[44px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3.5 text-sm font-semibold text-[var(--kg-ink)] disabled:opacity-40"
        >
          <ArrowLeft className="h-4 w-4" />
          Önceki
        </button>

        <div className="flex flex-1 justify-end gap-2">
          {!isAnswered ? (
            <button
              type="button"
              disabled={!canSubmit}
              onClick={() => void handleSubmit()}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--kg-blue)] px-5 text-sm font-bold text-white transition hover:bg-[var(--kg-blue-dark)] disabled:opacity-45 sm:flex-none"
            >
              {submitting
                ? "Kontrol ediliyor..."
                : question.type === "flashcard"
                  ? "Kartı İnceledim"
                  : isExam
                    ? "Yanıtı Kaydet"
                    : "Kontrol Et"}
            </button>
          ) : !isLastQuestion ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex min-h-[46px] flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--kg-blue)] px-5 text-sm font-bold text-white transition hover:bg-[var(--kg-blue-dark)] sm:flex-none"
            >
              Sonraki Soru
              <ArrowRight className="h-4 w-4" />
            </button>
          ) : (
            <div className="flex flex-wrap justify-end gap-2">
              {session.canExtendAdaptive && onExtendAdaptive && (
                <button
                  type="button"
                  disabled={extending}
                  onClick={() => void handleExtend()}
                  className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl border border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] px-4 text-sm font-bold text-[var(--kg-blue-ink)]"
                >
                  <Sparkles className="h-4 w-4" />
                  {extending ? "Ekleniyor..." : "+8 Uyarlanabilir Soru"}
                </button>
              )}
              <button
                type="button"
                disabled={completing}
                onClick={() => void handleComplete()}
                className="inline-flex min-h-[46px] items-center gap-2 rounded-xl bg-[var(--kg-green)] px-5 text-sm font-bold text-white transition hover:bg-[var(--kg-green-dark)] disabled:opacity-50"
              >
                {completing
                  ? "Analiz ediliyor..."
                  : isExam
                    ? "Sınavı Bitir ve Sonuçları Gör"
                    : "Alıştırmayı Tamamla"}
              </button>
            </div>
          )}

          {allAnswered && !isLastQuestion && (
            <button
              type="button"
              disabled={completing}
              onClick={() => void handleComplete()}
              className="inline-flex min-h-[46px] items-center gap-1.5 rounded-xl bg-[var(--kg-green)] px-4 text-sm font-bold text-white"
            >
              {completing ? "Bitiriliyor..." : "Bitir"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
