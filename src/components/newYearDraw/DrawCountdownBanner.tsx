import React, { useEffect, useState } from "react";
import { Clock, Flame } from "lucide-react";
import rawAssets from "../../assets/ugurDrawAssets.json";
import {
  DRAW_PRE_CREEP_WINDOW_MS,
  DRAW_SCHEDULED_TARGET_MS,
  getDrawCountdownParts,
} from "../../shared/newYearDraw";

interface AssetLayer {
  src: string;
  box: number[];
}
interface AssetSequence {
  frames: string[];
  box: number[];
}
const A = rawAssets as unknown as {
  head: AssetLayer;
  mouth: AssetSequence;
  eye: AssetSequence;
};

export interface DrawCountdownBannerProps {
  /** Clock offset (serverNow - clientNow) in ms */
  clockOffsetMs?: number;
  /** Layout variant: compact inside Ana Sayfa card, or prominent hero banner on Çekiliş Sayfası */
  variant?: "home" | "stage";
  /** Optional override for target timestamp */
  targetMs?: number;
  /** Optional creep-out window duration in ms (60s for official, ~10s for Emirgan global test) */
  creepWindowMs?: number;
  /** True while Emirgan's global countdown test rehearsal is running */
  isTestMode?: boolean;
}

function pad2(n: number): string {
  return String(Math.max(0, Math.floor(n))).padStart(2, "0");
}

export default function DrawCountdownBanner({
  clockOffsetMs = 0,
  variant = "stage",
  targetMs = DRAW_SCHEDULED_TARGET_MS,
  creepWindowMs = DRAW_PRE_CREEP_WINDOW_MS,
  isTestMode = false,
}: DrawCountdownBannerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, []);

  const parts = getDrawCountdownParts(nowMs + clockOffsetMs, targetMs, creepWindowMs);
  const { days, hours, minutes, seconds, inFinalMinute, creepProgress, isReached } = parts;

  // During the final 60s (10:45:00 -> 10:46:00), Uğur climbs out from underneath & pries the countdown apart!
  const splitPx = inFinalMinute ? Math.round(creepProgress * (variant === "home" ? 18 : 34)) : 0;
  const jitterX =
    inFinalMinute && creepProgress > 0.15
      ? Math.sin(nowMs / 48) * creepProgress * (variant === "home" ? 2.5 : 4.2)
      : 0;
  const headRisePx = inFinalMinute ? Math.round((1 - creepProgress) * 62) : 80;
  const headScale = variant === "home" ? 0.56 : 0.78;

  const blocks =
    days > 0
      ? [
          { label: "GÜN", value: pad2(days) },
          { label: "SAAT", value: pad2(hours) },
          { label: "DAKİKA", value: pad2(minutes) },
          { label: "SANİYE", value: pad2(seconds) },
        ]
      : [
          { label: "SAAT", value: pad2(hours) },
          { label: "DAKİKA", value: pad2(minutes) },
          { label: "SANİYE", value: pad2(seconds) },
        ];

  const midIdx = Math.ceil(blocks.length / 2);
  const leftBlocks = blocks.slice(0, midIdx);
  const rightBlocks = blocks.slice(midIdx);

  const isHome = variant === "home";

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border transition-all duration-300 ${
        inFinalMinute
          ? "border-amber-300/80 bg-gradient-to-b from-[#170c2b]/95 via-[#0d1026]/95 to-[#060916]/95 shadow-[0_0_45px_-10px_rgba(251,191,36,0.55)]"
          : "border-amber-300/30 bg-[#050d22]/85"
      } ${isHome ? "px-4 py-3.5" : "px-5 py-4 sm:px-6 sm:py-5"}`}
      style={{
        transform: Math.abs(jitterX) > 0.1 ? `translate3d(${jitterX.toFixed(2)}px, 0, 0)` : undefined,
      }}
    >
      {/* Escalating glass cracks overlay during the final 60 seconds */}
      {inFinalMinute && (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 180"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-20 h-full w-full"
          style={{ opacity: Math.min(1, 0.25 + creepProgress * 0.85) }}
        >
          <path
            d="M300 180 L286 128 L314 86 L292 38 L306 0"
            stroke="rgba(255,244,200,0.85)"
            strokeWidth={1.2 + creepProgress * 2}
            fill="none"
          />
          <path
            d="M286 128 L224 102 L162 118 L102 82"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth={1 + creepProgress * 1.4}
            fill="none"
          />
          <path
            d="M314 86 L388 68 L452 94 L528 52"
            stroke="rgba(255,255,255,0.65)"
            strokeWidth={1 + creepProgress * 1.4}
            fill="none"
          />
          {creepProgress > 0.45 && (
            <>
              <path
                d="M292 38 L244 18 L195 36"
                stroke="rgba(250,204,21,0.75)"
                strokeWidth="1.5"
                fill="none"
              />
              <path
                d="M300 180 L348 136 L418 148"
                stroke="rgba(250,204,21,0.75)"
                strokeWidth="1.5"
                fill="none"
              />
            </>
          )}
        </svg>
      )}

      {/* Top label row */}
      <div className="relative z-10 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[11px] font-extrabold uppercase tracking-[0.18em] text-amber-300">
          {inFinalMinute ? (
            <Flame size={14} className="shrink-0 animate-pulse text-amber-300" />
          ) : (
            <Clock size={14} className="shrink-0 text-amber-300" />
          )}
          <span>
            {isTestMode
              ? isReached
                ? "DENEME SAYAÇ BİTTİ · ANİMASYON BAŞLIYOR!"
                : "CANLI DENEME · UĞUR TABLONUN ALTINDAN ÇIKIYOR!"
              : isReached
              ? "3 ARALIK 10:46 · KURA ZAMANI GELDİ!"
              : inFinalMinute
              ? "SON 1 DAKİKA · UĞUR TABLONUN ALTINDAN ÇIKIYOR!"
              : "BÜYÜK ÇEKİLİŞE GERİ SAYIM · 3 ARALIK 10:46"}
          </span>
        </div>

        <span className="font-mono text-[11px] font-bold text-slate-300/85 tabular-nums">
          {isTestMode ? "HERKESE CANLI DENEME (BİTİNCE ESKİ HALİNE DÖNER)" : "3 Aralık 2026 · 10:46 (TR)"}
        </span>
      </div>

      {/* Countdown Digits Grid — physically splits apart left & right as Uğur pries it open in final 60s! */}
      <div
        className={`relative z-10 mt-3 flex items-center justify-center gap-2 sm:gap-3 ${
          inFinalMinute ? "pb-6 pt-2" : ""
        }`}
      >
        {/* Left Half of Countdown */}
        <div
          className="flex items-center gap-1.5 sm:gap-2.5 transition-transform duration-150"
          style={{
            transform: splitPx
              ? `translate3d(-${splitPx}px, -${Math.round(creepProgress * 6)}px, 0) rotate(-${(
                  creepProgress * 4.5
                ).toFixed(1)}deg)`
              : undefined,
          }}
        >
          {leftBlocks.map((b, idx) => (
            <React.Fragment key={b.label}>
              <div
                className={`flex flex-col items-center justify-center rounded-xl border border-amber-300/30 bg-[#081533]/90 shadow-inner ${
                  isHome ? "min-w-[54px] px-2.5 py-2" : "min-w-[68px] sm:min-w-[82px] px-3 py-2.5"
                }`}
              >
                <span
                  className={`font-mono font-black tracking-tight text-white tabular-nums leading-none ${
                    isHome ? "text-xl sm:text-2xl" : "text-2xl sm:text-4xl"
                  }`}
                >
                  {b.value}
                </span>
                <span className="mt-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300/85">
                  {b.label}
                </span>
              </div>
              {idx < leftBlocks.length - 1 && (
                <span className="font-mono text-lg sm:text-2xl font-black text-amber-300/65">:</span>
              )}
            </React.Fragment>
          ))}
        </div>

        {/* Center Separator (breaks open during final 60s!) */}
        <span
          className="font-mono text-lg sm:text-2xl font-black text-amber-300/65 transition-opacity duration-200"
          style={{ opacity: inFinalMinute ? Math.max(0, 1 - creepProgress * 2) : 1 }}
        >
          :
        </span>

        {/* Right Half of Countdown */}
        <div
          className="flex items-center gap-1.5 sm:gap-2.5 transition-transform duration-150"
          style={{
            transform: splitPx
              ? `translate3d(${splitPx}px, -${Math.round(creepProgress * 6)}px, 0) rotate(${(
                  creepProgress * 4.5
                ).toFixed(1)}deg)`
              : undefined,
          }}
        >
          {rightBlocks.map((b, idx) => (
            <React.Fragment key={b.label}>
              <div
                className={`flex flex-col items-center justify-center rounded-xl border border-amber-300/30 bg-[#081533]/90 shadow-inner ${
                  isHome ? "min-w-[54px] px-2.5 py-2" : "min-w-[68px] sm:min-w-[82px] px-3 py-2.5"
                }`}
              >
                <span
                  className={`font-mono font-black tracking-tight tabular-nums leading-none ${
                    b.label === "SANİYE" ? "text-amber-300" : "text-white"
                  } ${isHome ? "text-xl sm:text-2xl" : "text-2xl sm:text-4xl"}`}
                >
                  {b.value}
                </span>
                <span className="mt-1 text-[9px] sm:text-[10px] font-bold uppercase tracking-[0.16em] text-amber-300/85">
                  {b.label}
                </span>
              </div>
              {idx < rightBlocks.length - 1 && (
                <span className="font-mono text-lg sm:text-2xl font-black text-amber-300/65">:</span>
              )}
            </React.Fragment>
          ))}
        </div>
      </div>

      {/* FINAL 60 SECONDS: Uğur slowly climbs out from underneath with BOTH hands prying the countdown apart! */}
      {inFinalMinute && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex items-end justify-center overflow-hidden"
          style={{ height: isHome ? "92px" : "126px" }}
        >
          <div
            className="relative flex items-end justify-center transition-transform duration-150"
            style={{
              transform: `translate3d(0, ${headRisePx}px, 0)`,
            }}
          >
            {/* Left Hand gripping & pushing left side open */}
            <div
              className="mr-3 mb-5 h-7 w-9 rounded-t-2xl rounded-b-lg border-2 border-amber-900/40 bg-[#eab68a] shadow-lg"
              style={{
                transform: `translate3d(-${Math.round(creepProgress * 22)}px, -${Math.round(
                  creepProgress * 18
                )}px, 0) rotate(-18deg)`,
              }}
            />

            {/* Uğur's EXACT real WebP head peeking up from underneath! */}
            <div
              className="relative shrink-0"
              style={{
                width: `${Math.round(130 * headScale)}px`,
                height: `${Math.round(145 * headScale)}px`,
              }}
            >
              <img
                src={A.head.src}
                alt=""
                draggable={false}
                className="absolute inset-0 h-full w-full object-contain drop-shadow-[0_6px_18px_rgba(0,0,0,0.85)]"
              />
            </div>

            {/* Right Hand gripping & pushing right side open */}
            <div
              className="ml-3 mb-5 h-7 w-9 rounded-t-2xl rounded-b-lg border-2 border-amber-900/40 bg-[#eab68a] shadow-lg"
              style={{
                transform: `translate3d(${Math.round(creepProgress * 22)}px, -${Math.round(
                  creepProgress * 18
                )}px, 0) rotate(18deg)`,
              }}
            />
          </div>
        </div>
      )}
    </div>
  );
}
