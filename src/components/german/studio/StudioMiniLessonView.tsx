import React, { useState } from "react";
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  BookmarkCheck,
  BookmarkPlus,
  BookOpen,
  ChevronDown,
  ChevronUp,
  Lightbulb,
  Volume2,
} from "lucide-react";
import type { StudioMiniLesson } from "../../../shared/germanStudio";
import { speakGerman } from "../api";

interface Props {
  miniLesson: StudioMiniLesson;
  onBack: () => void;
  onStartExercise: () => void;
  onSaveVocabToPersonal: (vocabId: string) => Promise<void>;
  savedVocabIds: Set<string>;
  savingVocabId: string | null;
}

export const StudioMiniLessonView: React.FC<Props> = ({
  miniLesson,
  onBack,
  onStartExercise,
  onSaveVocabToPersonal,
  savedVocabIds,
  savingVocabId,
}) => {
  const [openSections, setOpenSections] = useState<Record<string, boolean>>(() => {
    const initial: Record<string, boolean> = {};
    miniLesson.sections.forEach((s, idx) => {
      initial[s.subtopicId] = idx === 0;
    });
    return initial;
  });

  const toggleSection = (id: string) => {
    setOpenSections((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="mx-auto w-full max-w-3xl space-y-5 pb-20">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3.5 text-sm font-semibold text-[var(--kg-ink)] transition hover:border-[var(--kg-border-strong)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Geri Dön
        </button>
        <div className="text-xs font-semibold text-[var(--kg-ink-muted)]">
          {miniLesson.cefrLevel} · Tahmini {miniLesson.estimatedReadMinutes} dk okuma · Hazırlık (ustalık puanı vermez)
        </div>
      </div>

      {/* Overview Card */}
      <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-5 shadow-sm">
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--kg-blue-soft)] text-[var(--kg-blue-ink)]">
            <BookOpen className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-lg font-bold text-[var(--kg-ink)] sm:text-xl">{miniLesson.titleTr}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[var(--kg-ink-muted)]">{miniLesson.overviewTr}</p>
          </div>
        </div>
      </div>

      {/* Collapsible Subtopic Sections */}
      <div className="space-y-3">
        {miniLesson.sections.map((sec, idx) => {
          const isOpen = Boolean(openSections[sec.subtopicId]);
          return (
            <div
              key={sec.subtopicId}
              className="overflow-hidden rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] shadow-sm"
            >
              <button
                type="button"
                onClick={() => toggleSection(sec.subtopicId)}
                className="flex min-h-[56px] w-full items-center justify-between gap-3 px-5 py-3.5 text-left transition hover:bg-[var(--kg-surface-soft)]"
              >
                <div className="min-w-0">
                  <div className="text-xs font-semibold uppercase tracking-wide text-[var(--kg-blue-ink)]">
                    Bölüm {idx + 1} · {sec.titleDe}
                  </div>
                  <div className="mt-0.5 text-base font-bold text-[var(--kg-ink)]">{sec.titleTr}</div>
                </div>
                {isOpen ? (
                  <ChevronUp className="h-5 w-5 shrink-0 text-[var(--kg-ink-muted)]" />
                ) : (
                  <ChevronDown className="h-5 w-5 shrink-0 text-[var(--kg-ink-muted)]" />
                )}
              </button>

              {isOpen && (
                <div className="space-y-5 border-t border-[var(--kg-border)] px-5 py-4">
                  <p className="text-sm leading-relaxed text-[var(--kg-ink-muted)]">{sec.introTr}</p>

                  {/* Essential Vocabulary */}
                  {sec.keyVocab.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--kg-ink-muted)]">
                        Temel Kelimeler
                      </h4>
                      <div className="divide-y divide-[var(--kg-border)] rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)]">
                        {sec.keyVocab.map((item) => {
                          const isSaved = item.savedToPersonal || savedVocabIds.has(item.vocabId);
                          const isSaving = savingVocabId === item.vocabId;
                          return (
                            <div
                              key={item.vocabId}
                              className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex flex-wrap items-baseline gap-2">
                                  <span className="font-bold text-[var(--kg-ink)]">{item.de}</span>
                                  <span className="text-sm text-[var(--kg-ink-muted)]">— {item.tr}</span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap gap-x-3 text-xs text-[var(--kg-ink-muted)]">
                                  {item.plural && <span>Çoğul: {item.plural}</span>}
                                  {item.pronunciation?.turkishApprox && (
                                    <span>Okunuş: {item.pronunciation.turkishApprox}</span>
                                  )}
                                  {item.usageNoteTr && <span>{item.usageNoteTr}</span>}
                                </div>
                              </div>

                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => void speakGerman(item.de)}
                                  aria-label={`${item.de} telaffuzunu dinle`}
                                  className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)] transition hover:border-[var(--kg-blue)] hover:text-[var(--kg-blue)]"
                                >
                                  <Volume2 className="h-4 w-4" />
                                </button>
                                {item.source === "ai_discovered" && (
                                  <button
                                    type="button"
                                    disabled={isSaved || isSaving}
                                    onClick={() => void onSaveVocabToPersonal(item.vocabId)}
                                    className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-2.5 text-xs font-semibold text-[var(--kg-ink)] transition hover:border-[var(--kg-green)] disabled:opacity-70"
                                  >
                                    {isSaved ? (
                                      <>
                                        <BookmarkCheck className="h-3.5 w-3.5 text-[var(--kg-green)]" />
                                        Kişiselde
                                      </>
                                    ) : (
                                      <>
                                        <BookmarkPlus className="h-3.5 w-3.5 text-[var(--kg-blue)]" />
                                        {isSaving ? "Kaydediliyor..." : "Kişisele Ekle"}
                                      </>
                                    )}
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* Key Phrases */}
                  {sec.keyPhrases.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--kg-ink-muted)]">
                        Önemli Kalıplar ve Örnekler
                      </h4>
                      <div className="space-y-2">
                        {sec.keyPhrases.map((p, pIdx) => (
                          <div
                            key={pIdx}
                            className="flex items-start justify-between gap-3 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3.5 py-2.5"
                          >
                            <div className="min-w-0">
                              <div className="font-semibold text-[var(--kg-ink)]">{p.de}</div>
                              <div className="text-sm text-[var(--kg-ink-muted)]">{p.tr}</div>
                            </div>
                            <button
                              type="button"
                              onClick={() => void speakGerman(p.de)}
                              aria-label="Cümleyi dinle"
                              className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] text-[var(--kg-ink)] hover:text-[var(--kg-blue)]"
                            >
                              <Volume2 className="h-4 w-4" />
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Grammar Notes */}
                  {sec.grammarNotesTr.length > 0 && (
                    <div className="space-y-1.5">
                      <h4 className="text-xs font-bold uppercase tracking-wide text-[var(--kg-ink-muted)]">
                        Gramer Notları
                      </h4>
                      <ul className="space-y-1.5 pl-4 text-sm text-[var(--kg-ink)] list-disc">
                        {sec.grammarNotesTr.map((g, gIdx) => (
                          <li key={gIdx}>{g}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {/* Common Mistakes */}
                  {sec.commonMistakesTr.length > 0 && (
                    <div className="space-y-2">
                      <h4 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-[var(--kg-gold-ink)]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        Sık Yapılan Hatalar
                      </h4>
                      <div className="space-y-2">
                        {sec.commonMistakesTr.map((m, mIdx) => (
                          <div
                            key={mIdx}
                            className="rounded-xl border border-[var(--kg-border)] bg-[var(--kg-gold-soft)]/50 px-3.5 py-2.5 text-sm"
                          >
                            <div className="flex flex-wrap gap-x-3 gap-y-1">
                              <span className="font-semibold text-[var(--kg-red-ink)] line-through">{m.wrong}</span>
                              <span className="font-bold text-[var(--kg-green-ink)]">→ {m.right}</span>
                            </div>
                            {m.reasonTr && (
                              <p className="mt-1 text-xs text-[var(--kg-ink-muted)]">{m.reasonTr}</p>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Quick Tips */}
      {miniLesson.quickTipsTr.length > 0 && (
        <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 shadow-sm">
          <div className="flex items-center gap-2 text-sm font-bold text-[var(--kg-ink)]">
            <Lightbulb className="h-4 w-4 text-[var(--kg-gold)]" />
            Başlamadan Önce Kısa İpuçları
          </div>
          <ul className="mt-2 space-y-1.5 pl-5 text-sm text-[var(--kg-ink-muted)] list-disc">
            {miniLesson.quickTipsTr.map((tip, i) => (
              <li key={i}>{tip}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Primary Action */}
      <div className="sticky bottom-3 z-10 flex justify-end pt-2">
        <button
          type="button"
          onClick={onStartExercise}
          className="inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-[var(--kg-blue)] px-6 text-base font-bold text-white shadow-md transition hover:bg-[var(--kg-blue-dark)] sm:w-auto"
        >
          Alıştırmaya Başla
          <ArrowRight className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
};
