import React, { useState } from "react";
import {
  ArrowLeft,
  ArrowUpRight,
  Award,
  BookmarkCheck,
  BookmarkPlus,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Layers,
  RefreshCw,
  RotateCcw,
  Sparkles,
  Target,
  Volume2,
  XCircle,
} from "lucide-react";
import type {
  StudioFollowUpKind,
  StudioSessionDetail,
} from "../../../shared/germanStudio";
import { speakGerman } from "../api";

interface Props {
  session: StudioSessionDetail;
  onBackToHub: () => void;
  onFollowUp: (kind: StudioFollowUpKind) => Promise<void>;
  onSaveVocabToPersonal: (vocabId: string) => Promise<void>;
  savedVocabIds: Set<string>;
  savingVocabId: string | null;
  followUpBusy: StudioFollowUpKind | null;
}

const FOLLOW_UP_ACTIONS: Array<{
  kind: StudioFollowUpKind;
  labelTr: string;
  descTr: string;
  primary?: boolean;
}> = [
  {
    kind: "mistakes",
    labelTr: "Hatalarıma Özel Alıştırma Oluştur",
    descTr: "Zorlandığın kelimeler ve hata türleri için yepyeni sorular",
    primary: true,
  },
  {
    kind: "fresh",
    labelTr: "Aynı Konuda Yeni Sorular Oluştur",
    descTr: "Önceki soruları tekrar etmeden taze bir alıştırma seti",
  },
  {
    kind: "harder",
    labelTr: "Daha Zorunu Dene",
    descTr: "Bir üst CEFR seviyesi veya daha derin gramer yapısı",
  },
  {
    kind: "vocab_review",
    labelTr: "Kelimeleri Tekrar Et",
    descTr: "Artikel, eşleştirme, yazım ve dinleme odaklı kısa tekrar",
  },
  {
    kind: "sentence_practice",
    labelTr: "Cümle Kurma Pratiği Yap",
    descTr: "Seviyene uygun cümle sıralama, çeviri ve diyalog",
  },
  {
    kind: "expand_topic",
    labelTr: "Konuyu Genişlet",
    descTr: "İlgili ileri alt konular ve yeni günlük senaryolar",
  },
];

export const StudioResultsView: React.FC<Props> = ({
  session,
  onBackToHub,
  onFollowUp,
  onSaveVocabToPersonal,
  savedVocabIds,
  savingVocabId,
  followUpBusy,
}) => {
  const [showReview, setShowReview] = useState(session.mode === "exam");
  const [showVocab, setShowVocab] = useState(false);

  const summary = session.performanceSummary;
  const tp = session.topicProgress;

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-20">
      {/* Top Back Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={onBackToHub}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3.5 text-sm font-semibold text-[var(--kg-ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          AI Studio Ana Sayfa
        </button>
        <div className="text-xs font-semibold text-[var(--kg-ink-muted)]">
          {session.cefrLevel} · {session.mode === "exam" ? "Sınav Sonucu" : "Alıştırma Özeti"}
        </div>
      </div>

      {/* Hero Summary Card */}
      <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm sm:p-6">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 className="text-xl font-extrabold text-[var(--kg-ink)] sm:text-2xl">{session.titleTr}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--kg-ink-muted)]">
              {summary?.narrativeSummaryTr || "Oturum tamamlandı."}
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-3">
            <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 py-3 text-center">
              <div className="tabular-nums text-2xl font-extrabold text-[var(--kg-blue-ink)]">
                %{summary?.accuracyPercent ?? 0}
              </div>
              <div className="text-[11px] font-semibold text-[var(--kg-ink-muted)]">Oturum Doğruluğu</div>
            </div>
            <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-4 py-3 text-center">
              <div className="tabular-nums text-2xl font-extrabold text-[var(--kg-green-ink)]">
                %{tp.masteryPercent}
              </div>
              <div className="text-[11px] font-semibold text-[var(--kg-ink-muted)]">Konu Ustalığı</div>
            </div>
          </div>
        </div>

        {/* Clean Metrics Strip */}
        {summary && (
          <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--kg-border)] pt-4 sm:grid-cols-4">
            <div className="rounded-xl bg-[var(--kg-surface-soft)] p-3">
              <div className="tabular-nums text-lg font-extrabold text-[var(--kg-green-ink)]">
                {summary.correctCount} / {summary.gradedQuestions}
              </div>
              <div className="text-xs text-[var(--kg-ink-muted)]">Değerlendirilen Doğru</div>
            </div>
            <div className="rounded-xl bg-[var(--kg-surface-soft)] p-3">
              <div className="tabular-nums text-lg font-extrabold text-[var(--kg-ink)]">
                {summary.assessedVocabCorrect} / {summary.assessedVocabTotal}
              </div>
              <div className="text-xs text-[var(--kg-ink-muted)]">Ölçülen Kelime</div>
            </div>
            <div className="rounded-xl bg-[var(--kg-surface-soft)] p-3">
              <div className="tabular-nums text-lg font-extrabold text-[var(--kg-ink)]">
                {tp.masteredVocab} / {tp.totalVocab}
              </div>
              <div className="text-xs text-[var(--kg-ink-muted)]">Ustalaşılan (5/5)</div>
            </div>
            <div className="rounded-xl bg-[var(--kg-surface-soft)] p-3">
              <div className="tabular-nums text-lg font-extrabold text-[var(--kg-ink)]">
                {summary.pendingReviewCount > 0 ? summary.pendingReviewCount : summary.newlyMasteredWords.length}
              </div>
              <div className="text-xs text-[var(--kg-ink-muted)]">
                {summary.pendingReviewCount > 0 ? "İnceleme Bekleyen" : "Yeni Öğrenilen"}
              </div>
            </div>
          </div>
        )}

        {/* Newly Mastered Words */}
        {summary && summary.newlyMasteredWords.length > 0 && (
          <div className="mt-4 rounded-xl border border-[var(--kg-green)]/40 bg-[var(--kg-green-soft)]/50 p-3.5">
            <div className="flex items-center gap-2 text-xs font-bold text-[var(--kg-green-ink)]">
              <Award className="h-4 w-4" />
              Bu Oturumda 5/5 Ustalığa Ulaşan Kelimeler
            </div>
            <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm font-semibold text-[var(--kg-ink)]">
              {summary.newlyMasteredWords.map((w) => (
                <span key={w.vocabId}>
                  {w.de} <span className="font-normal text-[var(--kg-ink-muted)]">({w.tr})</span>
                </span>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Breakdown Grid: Subtopics & Mistake Categories */}
      {summary && (summary.subtopicBreakdown.length > 0 || summary.mistakeBreakdown.length > 0) && (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--kg-ink)]">
              <Layers className="h-4 w-4 text-[var(--kg-blue)]" />
              Alt Konu Başarısı
            </h3>
            <div className="mt-3 space-y-3">
              {summary.subtopicBreakdown.map((sub) => (
                <div key={sub.subtopicId}>
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-[var(--kg-ink)]">{sub.titleTr}</span>
                    <span className="tabular-nums text-[var(--kg-ink-muted)]">
                      {sub.correct}/{sub.total} (%{sub.accuracyPercent})
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-[var(--kg-surface-soft)]">
                    <div
                      className="h-full rounded-full bg-[var(--kg-blue)]"
                      style={{ width: `${sub.accuracyPercent}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm">
            <h3 className="flex items-center gap-2 text-sm font-bold text-[var(--kg-ink)]">
              <Target className="h-4 w-4 text-[var(--kg-gold)]" />
              Gelişim Alanları ve Öneriler
            </h3>
            {summary.mistakeBreakdown.length > 0 ? (
              <div className="mt-3 space-y-2">
                {summary.mistakeBreakdown.map((m) => (
                  <div
                    key={m.category}
                    className="flex items-center justify-between rounded-xl bg-[var(--kg-surface-soft)] px-3 py-2 text-xs font-semibold"
                  >
                    <span className="text-[var(--kg-ink)]">{m.labelTr}</span>
                    <span className="tabular-nums text-[var(--kg-red-ink)]">{m.count} hata</span>
                  </div>
                ))}
              </div>
            ) : (
              <p className="mt-3 text-xs text-[var(--kg-green-ink)] font-semibold">
                Bu oturumda tekrarlayan hata kategorisi tespit edilmedi!
              </p>
            )}
            {summary.recommendedNextStepsTr.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-[var(--kg-border)] pt-3 pl-4 text-xs text-[var(--kg-ink-muted)] list-disc">
                {summary.recommendedNextStepsTr.map((step, i) => (
                  <li key={i}>{step}</li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      {/* Next Step Follow-Up Actions */}
      <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm">
        <div className="flex items-center gap-2">
          <Sparkles className="h-4 w-4 text-[var(--kg-blue)]" />
          <h3 className="text-base font-bold text-[var(--kg-ink)]">Bir Sonraki Adımı Seç</h3>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {FOLLOW_UP_ACTIONS.map((action) => {
            const busy = followUpBusy === action.kind;
            return (
              <button
                key={action.kind}
                type="button"
                disabled={Boolean(followUpBusy)}
                onClick={() => void onFollowUp(action.kind)}
                className={`flex min-h-[76px] flex-col justify-between rounded-xl border p-3.5 text-left transition disabled:opacity-55 ${
                  action.primary
                    ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)]/60 hover:bg-[var(--kg-blue-soft)]"
                    : "border-[var(--kg-border)] bg-[var(--kg-surface-soft)] hover:border-[var(--kg-blue)]"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="text-sm font-bold text-[var(--kg-ink)]">{action.labelTr}</span>
                  {busy ? (
                    <RefreshCw className="h-4 w-4 shrink-0 animate-spin text-[var(--kg-blue)]" />
                  ) : (
                    <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--kg-ink-muted)]" />
                  )}
                </div>
                <span className="mt-1 text-xs text-[var(--kg-ink-muted)]">{action.descTr}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Collapsible Target Vocabulary & Save-to-Personal */}
      <div className="overflow-hidden rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] shadow-sm">
        <button
          type="button"
          onClick={() => setShowVocab((v) => !v)}
          className="flex min-h-[54px] w-full items-center justify-between px-5 py-3 text-left font-bold text-[var(--kg-ink)] hover:bg-[var(--kg-surface-soft)]"
        >
          <span className="text-sm">
            Hedef Kelimeler ({session.vocab.length}) · Kişisel Kütüphaneye Kaydet
          </span>
          {showVocab ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
        </button>

        {showVocab && (
          <div className="divide-y divide-[var(--kg-border)] border-t border-[var(--kg-border)]">
            {session.vocab.map((v) => {
              const isSaved = v.savedToPersonal || savedVocabIds.has(v.id);
              const isSaving = savingVocabId === v.id;
              return (
                <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 px-5 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <span className="font-bold text-[var(--kg-ink)]">{v.de}</span>
                      <span className="text-sm text-[var(--kg-ink-muted)]">— {v.tr}</span>
                      <span className="tabular-nums text-xs font-semibold text-[var(--kg-blue-ink)]">
                        {Math.min(5, v.consecutiveCorrect || 0)}/5
                      </span>
                    </div>
                    <div className="mt-0.5 text-xs text-[var(--kg-ink-muted)]">{v.exampleDe}</div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void speakGerman(v.de)}
                      aria-label={`${v.de} dinle`}
                      className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] text-[var(--kg-ink)]"
                    >
                      <Volume2 className="h-4 w-4" />
                    </button>
                    {v.source === "ai_discovered" && (
                      <button
                        type="button"
                        disabled={isSaved || isSaving}
                        onClick={() => void onSaveVocabToPersonal(v.id)}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3 text-xs font-semibold text-[var(--kg-ink)] disabled:opacity-65"
                      >
                        {isSaved ? (
                          <>
                            <BookmarkCheck className="h-3.5 w-3.5 text-[var(--kg-green)]" />
                            Kişiselde
                          </>
                        ) : (
                          <>
                            <BookmarkPlus className="h-3.5 w-3.5 text-[var(--kg-blue)]" />
                            {isSaving ? "Kaydediliyor..." : "Kişisel Kütüphaneye Ekle"}
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Collapsible Full Answer Review (Reveals Exam Answers Safely After Completion) */}
      <div className="overflow-hidden rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] shadow-sm">
        <button
          type="button"
          onClick={() => setShowReview((v) => !v)}
          className="flex min-h-[54px] w-full items-center justify-between px-5 py-3 text-left font-bold text-[var(--kg-ink)] hover:bg-[var(--kg-surface-soft)]"
        >
          <span className="text-sm">Tüm Yanıtları ve Açıklamaları İncele ({session.questions.length})</span>
          {showReview ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
        </button>

        {showReview && (
          <div className="divide-y divide-[var(--kg-border)] border-t border-[var(--kg-border)]">
            {session.questions.map((q, idx) => {
              const fb = q.feedback;
              return (
                <div key={q.id} className="space-y-1.5 px-5 py-3.5 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-semibold text-[var(--kg-ink)]">
                      {idx + 1}. {q.promptTr}
                    </div>
                    {fb?.evaluationStatus === "pending_review" ? (
                      <Clock className="h-4 w-4 shrink-0 text-[var(--kg-gold)]" />
                    ) : fb?.isCorrect === true ? (
                      <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--kg-green)]" />
                    ) : fb?.isCorrect === false ? (
                      <XCircle className="h-4 w-4 shrink-0 text-[var(--kg-red)]" />
                    ) : (
                      <RotateCcw className="h-4 w-4 shrink-0 text-[var(--kg-ink-muted)]" />
                    )}
                  </div>
                  {q.promptDe && <div className="text-xs font-semibold text-[var(--kg-ink-muted)]">{q.promptDe}</div>}
                  {fb && (
                    <div className="space-y-1 text-xs">
                      <div>
                        <span className="text-[var(--kg-ink-muted)]">Senin yanıtın: </span>
                        <span className="font-semibold text-[var(--kg-ink)]">{fb.userAnswer || "—"}</span>
                      </div>
                      <div>
                        <span className="text-[var(--kg-ink-muted)]">Doğru cevap: </span>
                        <span className="font-bold text-[var(--kg-green-ink)]">{fb.correctAnswer}</span>
                      </div>
                      <p className="text-[var(--kg-ink-muted)]">{fb.explanationTr}</p>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
