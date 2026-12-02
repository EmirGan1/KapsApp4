import React, { useState } from "react";
import {
  FastForward,
  FileText,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import {
  FILM_MASTER_CUE_SHEET,
  FILM_SCENES,
  FILM_TOTAL_DURATION_MS,
  formatTimecodeMs,
  getFilmSceneAt,
} from "../../shared/newYearDraw";

export interface DevTimelineScrubberProps {
  elapsedMs: number;
  totalDurationMs: number;
  paused: boolean;
  speed: 1 | 2 | 4;
  onSeekMs: (targetMs: number) => void;
  onTogglePause: () => void;
  onChangeSpeed: (speed: 1 | 2 | 4) => void;
  onSimulateReconnectAt: (targetMs: number, labelTr: string) => void;
}

/**
 * Strictly development / Emirgan demo-only timeline scrubber & cue-sheet inspector.
 * Never rendered during an official live ceremony or for non-manager accounts.
 */
export default function DevTimelineScrubber({
  elapsedMs,
  totalDurationMs = FILM_TOTAL_DURATION_MS,
  paused,
  speed,
  onSeekMs,
  onTogglePause,
  onChangeSpeed,
  onSimulateReconnectAt,
}: DevTimelineScrubberProps) {
  const [showCueSheet, setShowCueSheet] = useState(false);
  const clampedMs = Math.max(0, Math.min(totalDurationMs, elapsedMs));
  const currentScene = getFilmSceneAt(clampedMs);

  return (
    <section
      aria-label="Demo Zaman Çizelgesi Denetleyici"
      data-testid="dev-timeline-scrubber"
      className="rounded-2xl border border-amber-300/35 bg-[#0a1020]/95 p-3.5 text-slate-100 shadow-xl backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onTogglePause}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-amber-300 px-3 py-1.5 text-xs font-extrabold text-[#070b15] hover:bg-amber-200 cursor-pointer"
          >
            {paused ? <Play size={14} className="fill-current" /> : <Pause size={14} />}
            <span>{paused ? "Devam Et" : "Duraklat"}</span>
          </button>

          <button
            type="button"
            onClick={() => onSeekMs(0)}
            className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10 cursor-pointer"
          >
            <RotateCcw size={13} />
            <span>Başa Sar</span>
          </button>

          <div className="inline-flex items-center overflow-hidden rounded-lg border border-white/15 bg-white/5">
            {([1, 2, 4] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => onChangeSpeed(s)}
                className={`min-h-[36px] px-2.5 text-xs font-mono font-bold transition-colors cursor-pointer ${
                  speed === s
                    ? "bg-amber-300/25 text-amber-200"
                    : "text-slate-300 hover:bg-white/10"
                }`}
              >
                {s}x
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-mono font-bold text-amber-300 tabular-nums">
            {formatTimecodeMs(clampedMs)} / {formatTimecodeMs(totalDurationMs)}
          </span>
          <span aria-hidden="true" className="text-slate-600">·</span>
          <span className="font-semibold text-slate-200">
            {currentScene.shortLabelTr} — {currentScene.titleTr}
          </span>
        </div>
      </div>

      {/* Interactive Range Scrubber */}
      <div className="mt-3">
        <input
          type="range"
          min={0}
          max={totalDurationMs}
          step={250}
          value={Math.round(clampedMs)}
          aria-label="Film zaman çizelgesi"
          onChange={(e) => onSeekMs(Number(e.target.value))}
          className="h-2 w-full cursor-pointer accent-amber-300"
        />
      </div>

      {/* Scene Quick-Jump Bar (All 10 Scenes) */}
      <div className="mt-2.5 flex flex-wrap gap-1.5">
        {FILM_SCENES.map((scene) => {
          const isActive = scene.id === currentScene.id;
          return (
            <button
              key={scene.id}
              type="button"
              onClick={() => onSeekMs(scene.startMs + 250)}
              className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
                isActive
                  ? "border-amber-300/75 bg-amber-300/20 text-amber-200"
                  : "border-white/10 bg-white/[0.04] text-slate-300 hover:border-amber-300/40 hover:text-white"
              }`}
            >
              {scene.shortLabelTr} ({formatTimecodeMs(scene.startMs)})
            </button>
          );
        })}
      </div>

      {/* Mid-show Reconnect Test Triggers + Cue Sheet Toggle */}
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-400">
            <RefreshCw size={12} />
            Yeniden Bağlanma Testi:
          </span>
          <button
            type="button"
            onClick={() => onSimulateReconnectAt(54_000, "Arşiv")}
            className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 cursor-pointer"
          >
            Arşiv (00:54)
          </button>
          <button
            type="button"
            onClick={() => onSimulateReconnectAt(128_000, "Stadyum")}
            className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 cursor-pointer"
          >
            Stadyum (02:08)
          </button>
          <button
            type="button"
            onClick={() => onSimulateReconnectAt(199_000, "Kutular")}
            className="rounded-md border border-sky-400/30 bg-sky-500/10 px-2 py-1 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/20 cursor-pointer"
          >
            Kutular (03:19)
          </button>
        </div>

        <button
          type="button"
          onClick={() => setShowCueSheet((prev) => !prev)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-amber-200 hover:bg-white/10 cursor-pointer"
        >
          <FileText size={13} />
          <span>Cue Sheet ({FILM_MASTER_CUE_SHEET.length})</span>
          {showCueSheet ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
        </button>
      </div>

      {showCueSheet && (
        <div className="mt-2.5 max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-[#050811] p-2.5 font-mono text-[11px]">
          <div className="mb-1.5 flex items-center justify-between text-[10px] uppercase tracking-wider text-slate-400">
            <span>Zaman · Kategori · Sahne · Detay (Gizli eşleşme içermez)</span>
            <span className="inline-flex items-center gap-1 text-amber-300">
              <FastForward size={11} /> Satıra tıkla → atla
            </span>
          </div>
          <div className="space-y-1">
            {FILM_MASTER_CUE_SHEET.map((row) => (
              <button
                key={row.cueId}
                type="button"
                onClick={() => onSeekMs(row.timeMs + 100)}
                className="flex w-full items-start gap-2 rounded px-1.5 py-1 text-left transition-colors hover:bg-white/10 cursor-pointer"
              >
                <span className="shrink-0 font-bold text-amber-300 tabular-nums">
                  {row.timecode}
                </span>
                <span
                  className={`shrink-0 uppercase ${
                    row.category === "scene"
                      ? "text-emerald-300"
                      : row.category === "dialogue"
                      ? "text-sky-300"
                      : "text-purple-300"
                  }`}
                >
                  [{row.category}]
                </span>
                <span className="text-slate-200">{row.detailTr}</span>
              </button>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
