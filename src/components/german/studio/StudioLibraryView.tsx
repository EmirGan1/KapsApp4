import React, { useMemo, useState } from "react";
import {
  ArrowLeft,
  Check,
  Edit3,
  Play,
  RefreshCw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import {
  STUDIO_CEFR_LEVELS,
  type StudioCefrLevel,
  type StudioSavedExerciseSummary,
} from "../../../shared/germanStudio";

interface Props {
  items: StudioSavedExerciseSummary[];
  onBack: () => void;
  onOpenSession: (sessionId: string) => void;
  onGenerateFresh: (sessionId: string) => Promise<void>;
  onRenameSession: (sessionId: string, titleTr: string) => Promise<void>;
  onDeleteSession: (sessionId: string) => Promise<void>;
}

const STATUS_LABELS: Record<string, string> = {
  ready: "Başlamaya Hazır",
  in_progress: "Devam Ediyor",
  paused: "Duraklatıldı",
  completed: "Tamamlandı",
  generating: "Hazırlanıyor",
};

export const StudioLibraryView: React.FC<Props> = ({
  items,
  onBack,
  onOpenSession,
  onGenerateFresh,
  onRenameSession,
  onDeleteSession,
}) => {
  const [search, setSearch] = useState("");
  const [levelFilter, setLevelFilter] = useState<StudioCefrLevel | "all">("all");
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("tr");
    return items.filter((item) => {
      if (levelFilter !== "all" && item.cefrLevel !== levelFilter) return false;
      if (q && !item.titleTr.toLocaleLowerCase("tr").includes(q) && !item.topicTitleTr.toLocaleLowerCase("tr").includes(q)) {
        return false;
      }
      return true;
    });
  }, [items, search, levelFilter]);

  const handleSaveRename = async (sessionId: string) => {
    if (editingTitle.trim().length < 2) return;
    setBusyId(sessionId);
    try {
      await onRenameSession(sessionId, editingTitle.trim());
      setEditingId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleDelete = async (sessionId: string) => {
    setBusyId(sessionId);
    try {
      await onDeleteSession(sessionId);
      setConfirmDeleteId(null);
    } finally {
      setBusyId(null);
    }
  };

  const handleFresh = async (sessionId: string) => {
    setBusyId(sessionId);
    try {
      await onGenerateFresh(sessionId);
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="mx-auto w-full max-w-4xl space-y-5 pb-16">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3.5 text-sm font-semibold text-[var(--kg-ink)]"
        >
          <ArrowLeft className="h-4 w-4" />
          AI Studio
        </button>
        <div className="text-sm font-bold text-[var(--kg-ink)]">
          Alıştırmalarım ({filtered.length})
        </div>
      </div>

      {/* Search & Level Filter */}
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 sm:flex-row sm:items-center">
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--kg-ink-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Konu veya başlık ara..."
            className="min-h-[44px] w-full rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] pl-9 pr-3 text-sm text-[var(--kg-ink)] outline-none focus:border-[var(--kg-blue)]"
          />
        </div>

        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setLevelFilter("all")}
            className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-bold transition ${
              levelFilter === "all"
                ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] text-[var(--kg-blue-ink)]"
                : "border-[var(--kg-border)] bg-[var(--kg-surface-soft)] text-[var(--kg-ink-muted)]"
            }`}
          >
            Tümü
          </button>
          {STUDIO_CEFR_LEVELS.map((lvl) => (
            <button
              key={lvl}
              type="button"
              onClick={() => setLevelFilter(lvl)}
              className={`min-h-[38px] rounded-lg border px-2.5 text-xs font-bold transition ${
                levelFilter === lvl
                  ? "border-[var(--kg-blue)] bg-[var(--kg-blue-soft)] text-[var(--kg-blue-ink)]"
                  : "border-[var(--kg-border)] bg-[var(--kg-surface-soft)] text-[var(--kg-ink-muted)]"
              }`}
            >
              {lvl}
            </button>
          ))}
        </div>
      </div>

      {/* Saved List */}
      {filtered.length === 0 ? (
        <div className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-8 text-center">
          <p className="text-sm font-semibold text-[var(--kg-ink)]">Kayıtlı alıştırma bulunamadı.</p>
          <p className="mt-1 text-xs text-[var(--kg-ink-muted)]">
            Yeni bir kişisel alıştırma oluşturduğunda burada otomatik olarak saklanır.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((item) => {
            const isEditing = editingId === item.sessionId;
            const isConfirmDelete = confirmDeleteId === item.sessionId;
            const isBusy = busyId === item.sessionId;
            return (
              <div
                key={item.sessionId}
                className="rounded-2xl border border-[var(--kg-border)] bg-[var(--kg-surface)] p-4 shadow-sm"
              >
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0 flex-1">
                    {isEditing ? (
                      <div className="flex items-center gap-2">
                        <input
                          type="text"
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          className="min-h-[40px] flex-1 rounded-lg border border-[var(--kg-blue)] bg-[var(--kg-surface-soft)] px-3 text-sm font-semibold text-[var(--kg-ink)] outline-none"
                        />
                        <button
                          type="button"
                          disabled={isBusy}
                          onClick={() => void handleSaveRename(item.sessionId)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-[var(--kg-green)] text-white"
                        >
                          <Check className="h-4 w-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-[var(--kg-border)] text-[var(--kg-ink-muted)]"
                        >
                          <X className="h-4 w-4" />
                        </button>
                      </div>
                    ) : (
                      <h3 className="truncate text-base font-bold text-[var(--kg-ink)]">{item.titleTr}</h3>
                    )}

                    <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-[var(--kg-ink-muted)]">
                      <span className="font-bold text-[var(--kg-blue-ink)]">{item.cefrLevel}</span>
                      <span>·</span>
                      <span>{item.mode === "exam" ? "Sınav Modu" : "Öğrenme Modu"}</span>
                      <span>·</span>
                      <span>{STATUS_LABELS[item.status] || item.status}</span>
                      <span>·</span>
                      <span className="tabular-nums">
                        {item.answeredCount}/{item.totalQuestions} soru
                      </span>
                      {item.accuracyPercent !== null && (
                        <>
                          <span>·</span>
                          <span className="tabular-nums font-semibold text-[var(--kg-ink)]">
                            Doğruluk %{item.accuracyPercent}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span className="tabular-nums font-semibold text-[var(--kg-green-ink)]">
                        Konu Ustalığı %{item.topicMasteryPercent}
                      </span>
                    </div>
                  </div>

                  {/* Actions */}
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onOpenSession(item.sessionId)}
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl bg-[var(--kg-blue)] px-3.5 text-xs font-bold text-white transition hover:bg-[var(--kg-blue-dark)]"
                    >
                      <Play className="h-3.5 w-3.5" />
                      {item.status === "completed" ? "Sonuçları Gör" : "Devam Et"}
                    </button>

                    <button
                      type="button"
                      disabled={isBusy}
                      onClick={() => void handleFresh(item.sessionId)}
                      title="Aynı konuda yeni sorularla taze alıştırma oluştur"
                      className="inline-flex min-h-[42px] items-center gap-1.5 rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] px-3 text-xs font-semibold text-[var(--kg-ink)] hover:border-[var(--kg-blue)]"
                    >
                      <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? "animate-spin" : ""}`} />
                      Yeni Sürüm
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(item.sessionId);
                        setEditingTitle(item.titleTr);
                      }}
                      aria-label="Yeniden adlandır"
                      className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] text-[var(--kg-ink-muted)] hover:text-[var(--kg-ink)]"
                    >
                      <Edit3 className="h-4 w-4" />
                    </button>

                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(isConfirmDelete ? null : item.sessionId)}
                      aria-label="Alıştırmayı sil"
                      className="inline-flex h-[42px] w-[42px] items-center justify-center rounded-xl border border-[var(--kg-border)] bg-[var(--kg-surface-soft)] text-[var(--kg-red-ink)] hover:border-[var(--kg-red)]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                </div>

                {isConfirmDelete && (
                  <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--kg-red)]/50 bg-[var(--kg-red-soft)]/50 px-3.5 py-2.5 text-xs">
                    <span className="font-semibold text-[var(--kg-red-ink)]">
                      Bu alıştırmayı silmek istiyor musun? Global kelime ustalığın korunur.
                    </span>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(null)}
                        className="min-h-[34px] rounded-lg border border-[var(--kg-border)] bg-[var(--kg-surface)] px-3 font-semibold text-[var(--kg-ink)]"
                      >
                        Vazgeç
                      </button>
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleDelete(item.sessionId)}
                        className="min-h-[34px] rounded-lg bg-[var(--kg-red)] px-3 font-bold text-white"
                      >
                        Sil
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
