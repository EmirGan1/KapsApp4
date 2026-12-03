import React, { useEffect, useState } from "react";
import { Clock, Flame } from "lucide-react";
import { getApiUrl, getAuthHeaders } from "../../utils/api";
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
  body: AssetLayer;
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

/**
 * Crisp anatomical 5-finger gripping & pushing hand with suit sleeve + white shirt cuff.
 * Side = "left" pushes left wall outward; side = "right" mirrors seamlessly to push right wall.
 */
function RealisticGrippingHandSvg({
  side,
  size = 76,
}: {
  side: "left" | "right";
  size?: number;
}) {
  const gradId = side === "left" ? "ugurSkinL" : "ugurSkinR";
  const palmShadowId = side === "left" ? "ugurPalmShL" : "ugurPalmShR";
  const flip = side === "right" ? "scale(-1, 1)" : undefined;

  return (
    <svg
      width={size}
      height={Math.round(size * 0.92)}
      viewBox="0 0 120 110"
      fill="none"
      style={{ transform: flip }}
      className="drop-shadow-[0_10px_18px_rgba(0,0,0,0.75)]"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id={gradId} x1="15%" y1="10%" x2="88%" y2="90%">
          <stop offset="0%" stopColor="#f5caa2" />
          <stop offset="48%" stopColor="#e3ab7e" />
          <stop offset="100%" stopColor="#bf7d52" />
        </linearGradient>
        <linearGradient id={palmShadowId} x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="#c78357" stopOpacity="0.45" />
          <stop offset="100%" stopColor="#7c3e1d" stopOpacity="0.6" />
        </linearGradient>
      </defs>

      {/* Tailored dark suit sleeve extending from Uğur's arm */}
      <path
        d="M84 96 L118 108 L120 62 L88 54 Z"
        fill="#0f172a"
        stroke="#334155"
        strokeWidth="1.8"
      />
      {/* Crisp white dress shirt cuff */}
      <path
        d="M74 91 L87 95 L91 56 L78 52 Z"
        fill="#f8fafc"
        stroke="#cbd5e1"
        strokeWidth="1.2"
      />

      {/* Wrist & muscular back of hand / palm bracing against the wall */}
      <path
        d="M42 40 C50 34 65 36 78 50 L75 88 C62 93 48 90 38 82 C31 76 30 50 42 40 Z"
        fill={`url(#${gradId})`}
        stroke="#7c3e1d"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />

      {/* Opposable thumb bracing firmly on top-inner edge */}
      <path
        d="M52 39 C46 25 36 16 26 17 C19 18 18 26 24 31 C31 37 39 42 45 47 Z"
        fill={`url(#${gradId})`}
        stroke="#7c3e1d"
        strokeWidth="1.8"
        strokeLinejoin="round"
      />
      {/* Thumbnail */}
      <ellipse cx="24.5" cy="22.5" rx="4.2" ry="2.8" transform="rotate(-14 24.5 22.5)" fill="#fde5d2" stroke="#b97b55" strokeWidth="0.9" />

      {/* 4 Articulated fingers pressing hard against the cracking glass wall */}
      {/* Index finger */}
      <path
        d="M42 43 L15 36 C9 35 7 43 13 46 L39 53 Z"
        fill={`url(#${gradId})`}
        stroke="#7c3e1d"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <ellipse cx="13.5" cy="40.5" rx="3.8" ry="2.4" transform="rotate(14 13.5 40.5)" fill="#fde5d2" stroke="#b97b55" strokeWidth="0.8" />
      <path d="M27 39.5 L25.5 48.5" stroke="#9a5b35" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />

      {/* Middle finger (longest) */}
      <path
        d="M40 53 L10 51 C4 51 3 60 10 62 L39 64 Z"
        fill={`url(#${gradId})`}
        stroke="#7c3e1d"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <ellipse cx="9.5" cy="56.5" rx="3.9" ry="2.5" fill="#fde5d2" stroke="#b97b55" strokeWidth="0.8" />
      <path d="M25 52.5 L24.5 62.5" stroke="#9a5b35" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />

      {/* Ring finger */}
      <path
        d="M41 64 L14 66 C8 67 8 76 14 77 L42 75 Z"
        fill={`url(#${gradId})`}
        stroke="#7c3e1d"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <ellipse cx="13.5" cy="71.5" rx="3.7" ry="2.3" transform="rotate(-8 13.5 71.5)" fill="#fde5d2" stroke="#b97b55" strokeWidth="0.8" />
      <path d="M27 65.5 L27.5 75.5" stroke="#9a5b35" strokeWidth="1.2" strokeLinecap="round" opacity="0.65" />

      {/* Pinky finger */}
      <path
        d="M44 75 L22 79 C17 80 17 88 23 89 L47 85 Z"
        fill={`url(#${gradId})`}
        stroke="#7c3e1d"
        strokeWidth="1.7"
        strokeLinejoin="round"
      />
      <ellipse cx="22.5" cy="84" rx="3.3" ry="2.1" transform="rotate(-12 22.5 84)" fill="#fde5d2" stroke="#b97b55" strokeWidth="0.8" />

      {/* Knuckle highlights & realistic hand depth */}
      <path
        d="M44 46 C49 56 49 70 46 82"
        stroke={`url(#${palmShadowId})`}
        strokeWidth="3.5"
        strokeLinecap="round"
      />
      <circle cx="44" cy="48" r="2.8" fill="#fce1c8" opacity="0.55" />
      <circle cx="42" cy="58" r="3" fill="#fce1c8" opacity="0.55" />
      <circle cx="43" cy="69" r="2.8" fill="#fce1c8" opacity="0.5" />
      <circle cx="46" cy="79" r="2.4" fill="#fce1c8" opacity="0.45" />
    </svg>
  );
}

export default function DrawCountdownBanner({
  clockOffsetMs = 0,
  variant = "stage",
  targetMs = DRAW_SCHEDULED_TARGET_MS,
  creepWindowMs = DRAW_PRE_CREEP_WINDOW_MS,
  isTestMode = false,
}: DrawCountdownBannerProps) {
  const [nowMs, setNowMs] = useState<number>(() => Date.now());
  const [schedule, setSchedule] = useState<{targetMs:number;paused:boolean;remainingMs:number;serverNowMs:number;canManage:boolean}|null>(null);
  const [scheduleOffset, setScheduleOffset] = useState(0);
  const [targetInput, setTargetInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [scheduleError, setScheduleError] = useState('');
  useEffect(() => {
    if (isTestMode) return;
    let alive = true;
    const refresh = async () => {
      try {
        const res = await fetch(getApiUrl('/api/new-year-draw/schedule'), {headers:getAuthHeaders()});
        if (!res.ok) return;
        const data = await res.json();
        if (alive) { setSchedule(data); setScheduleOffset(data.serverNowMs-Date.now()); }
      } catch { /* Existing countdown remains visible during reconnect. */ }
    };
    void refresh(); const timer = window.setInterval(refresh, 1000);
    return () => { alive=false; window.clearInterval(timer); };
  }, [isTestMode]);
  const updateSchedule = async (action:string, target?:number) => {
    setBusy(true); setScheduleError('');
    try {
      const res = await fetch(getApiUrl('/api/new-year-draw/schedule'), {method:'POST',headers:getAuthHeaders({'Content-Type':'application/json'}),body:JSON.stringify({action,targetMs:target})});
      const data = await res.json(); if (!res.ok) throw new Error(data.error || 'Sayaç değiştirilemedi.');
      setSchedule(data); setScheduleOffset(data.serverNowMs-Date.now());
    } catch (e:any) { setScheduleError(e.message); } finally { setBusy(false); }
  };


  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 60);
    return () => window.clearInterval(id);
  }, []);

  const scheduled = isTestMode ? null : schedule;
  const effectiveNow = scheduled ? nowMs + scheduleOffset : nowMs + clockOffsetMs;
  const effectiveTarget = scheduled ? (scheduled.paused ? effectiveNow + scheduled.remainingMs : scheduled.targetMs) : targetMs;
  const parts = getDrawCountdownParts(effectiveNow, effectiveTarget, creepWindowMs);
  const { days, hours, minutes, seconds, inFinalMinute, creepProgress, isReached } = parts;

  // Pulsing muscular wall-push heaves as Uğur climbs out & pries the countdown walls apart!
  const heavePulse = inFinalMinute ? Math.max(0, Math.sin(nowMs / 170)) * 0.16 : 0;
  const pushEffort = inFinalMinute ? Math.min(1, creepProgress + heavePulse * creepProgress) : 0;

  const isHome = variant === "home";
  const splitPx = inFinalMinute ? Math.round(pushEffort * (isHome ? 48 : 88)) : 0;
  const jitterX =
    inFinalMinute && creepProgress > 0.1
      ? Math.sin(nowMs / 36) * (0.35 + creepProgress * 0.9) * (isHome ? 3.2 : 5.5)
      : 0;
  const jitterY =
    inFinalMinute && creepProgress > 0.25
      ? Math.cos(nowMs / 44) * creepProgress * (isHome ? 1.8 : 3)
      : 0;

  // Uğur rises HUGE from behind the cracking countdown wall!
  const ugurFigScale = isHome ? 0.44 : 0.62; // 1024x1536 -> head ~123px home, ~174px stage!
  const ugurHeadRiseY = inFinalMinute ? Math.round((1 - Math.min(1, creepProgress * 1.12)) * (isHome ? 115 : 155)) : 190;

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

  return (
    <><div className="mb-2 text-center text-sm text-amber-100">
      {scheduled?.paused && <p role="status">Sayaç duraklatıldı — çekiliş bekletiliyor.</p>}
      {scheduled?.canManage && <div className="flex flex-wrap justify-center gap-2">
        <button type="button" disabled={busy} onClick={()=>updateSchedule(scheduled.paused?'resume':'pause')} className="rounded bg-amber-600 px-3 py-2">{scheduled.paused?'Sayacı Devam Ettir':'Sayacı Durdur'}</button>
        <button type="button" disabled={busy} onClick={()=>updateSchedule('set',Date.now()+scheduleOffset+5*60000)} className="rounded bg-slate-700 px-3 py-2">5 Dakika Sonraya Al</button>
        <input aria-label="Yeni çekiliş saati" type="datetime-local" value={targetInput} onChange={e=>setTargetInput(e.target.value)} className="rounded bg-slate-800 p-2 text-white"/>
        <button type="button" disabled={busy||!targetInput} onClick={()=>updateSchedule('set',new Date(targetInput).getTime())} className="rounded bg-slate-700 px-3 py-2">Saati Ayarla</button>
      </div>}
      {scheduleError && <p role="alert">{scheduleError}</p>}
    </div><div
      className={`relative overflow-hidden rounded-2xl border transition-all duration-300 ${
        inFinalMinute
          ? "border-amber-300/85 bg-gradient-to-b from-[#1a0d30]/95 via-[#0f1028]/95 to-[#060916]/98 shadow-[0_0_60px_-8px_rgba(251,191,36,0.62)]"
          : "border-amber-300/30 bg-[#050d22]/85"
      } ${isHome ? "px-4 py-3.5" : "px-5 py-4 sm:px-6 sm:py-5"}`}
      style={{
        transform:
          Math.abs(jitterX) > 0.1 || Math.abs(jitterY) > 0.1
            ? `translate3d(${jitterX.toFixed(2)}px, ${jitterY.toFixed(2)}px, 0)`
            : undefined,
      }}
    >
      {/* Dramatic breach backlight bursting from behind the cracking wall */}
      {inFinalMinute && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 z-0"
          style={{
            background: `radial-gradient(54% 92% at 50% 62%, rgba(250, 204, 21, ${(
              0.16 +
              creepProgress * 0.34
            ).toFixed(2)}) 0%, rgba(139, 92, 246, ${(0.12 + creepProgress * 0.2).toFixed(
              2
            )}) 44%, transparent 78%)`,
          }}
        />
      )}

      {/* Escalating multi-branch glass fracture cracks across the entire panel */}
      {inFinalMinute && (
        <svg
          aria-hidden="true"
          viewBox="0 0 600 220"
          preserveAspectRatio="none"
          className="pointer-events-none absolute inset-0 z-30 h-full w-full"
          style={{ opacity: Math.min(1, 0.35 + creepProgress * 0.85) }}
        >
          {/* Main vertical breach fracture */}
          <path
            d="M300 220 L288 164 L315 112 L292 56 L307 0"
            stroke="rgba(255,248,215,0.92)"
            strokeWidth={1.8 + creepProgress * 2.6}
            fill="none"
          />
          {/* Left wall radial stress cracks from Uğur's left hand */}
          <path
            d="M274 134 L212 108 L145 128 L76 86"
            stroke="rgba(255,255,255,0.78)"
            strokeWidth={1.3 + creepProgress * 1.8}
            fill="none"
          />
          <path
            d="M254 148 L192 164 L118 192"
            stroke="rgba(250,204,21,0.72)"
            strokeWidth={1.1 + creepProgress * 1.4}
            fill="none"
          />
          {/* Right wall radial stress cracks from Uğur's right hand */}
          <path
            d="M326 134 L392 102 L464 126 L536 78"
            stroke="rgba(255,255,255,0.78)"
            strokeWidth={1.3 + creepProgress * 1.8}
            fill="none"
          />
          <path
            d="M344 150 L414 166 L496 196"
            stroke="rgba(250,204,21,0.72)"
            strokeWidth={1.1 + creepProgress * 1.4}
            fill="none"
          />
          {creepProgress > 0.35 && (
            <>
              <path
                d="M292 56 L236 28 L178 46"
                stroke="rgba(253,224,71,0.85)"
                strokeWidth="1.8"
                fill="none"
              />
              <path
                d="M304 64 L366 30 L432 48"
                stroke="rgba(253,224,71,0.85)"
                strokeWidth="1.8"
                fill="none"
              />
            </>
          )}
        </svg>
      )}

      {/* Top label row */}
      <div className="relative z-40 flex flex-wrap items-center justify-between gap-2">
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
                : "CANLI DENEME · UĞUR DUVARLARI İTİP KIRIYOR!"
              : isReached
              ? "KURA ZAMANI GELDİ!"
              : inFinalMinute
              ? "SON 1 DAKİKA · UĞUR DUVARLARI İTİP ÇIKIYOR!"
              : "BÜYÜK ÇEKİLİŞE GERİ SAYIM"}
          </span>
        </div>

        <span className="font-mono text-[11px] font-bold text-slate-300/85 tabular-nums">
          {isTestMode ? "HERKESE CANLI DENEME (BİTİNCE ESKİ HALİNE DÖNER)" : (scheduled?.paused ? "EMİRGAN TARAFINDAN DURAKLATILDI" : new Date(effectiveTarget).toLocaleString("tr-TR", {timeZone:"Europe/Istanbul"}) + " (TR)")}
        </span>
      </div>

      {/* Main Stage Area: HUGE Real Uğur emerging behind & pushing the cracking left/right countdown walls apart! */}
      <div
        className={`relative z-10 mt-3 flex items-center justify-center transition-all duration-300 ${
          inFinalMinute ? (isHome ? "min-h-[156px] pt-2 pb-10" : "min-h-[215px] pt-4 pb-14") : "gap-2 sm:gap-3"
        }`}
      >
        {/* BACK LAYER: HUGE Real Photographic Uğur (suit torso + untouched WebP head) emerging right inside the breach! */}
        {inFinalMinute && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-x-0 bottom-[-14px] z-10 flex items-end justify-center overflow-hidden"
            style={{ height: isHome ? "172px" : "238px" }}
          >
            <div
              className="relative shrink-0"
              style={{
                width: `${Math.round(460 * ugurFigScale)}px`,
                height: `${Math.round(520 * ugurFigScale)}px`,
                transform: `translate3d(0, ${ugurHeadRiseY}px, 0) scale(${(
                  0.92 +
                  pushEffort * 0.14
                ).toFixed(3)})`,
                transformOrigin: "50% 100%",
              }}
            >
              {/* Real photographic suit torso & collar */}
              <img
                src={A.body.src}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none drop-shadow-[0_12px_28px_rgba(0,0,0,0.9)]"
                style={{
                  left: `${(A.body.box[0] - 282) * ugurFigScale}px`,
                  top: `${A.body.box[1] * ugurFigScale}px`,
                  width: `${A.body.box[2] * ugurFigScale}px`,
                  height: `${A.body.box[3] * ugurFigScale}px`,
                }}
              />
              {/* Exact unmodified WebP head */}
              <img
                src={A.head.src}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none drop-shadow-[0_10px_22px_rgba(0,0,0,0.85)]"
                style={{
                  left: `${(A.head.box[0] - 282) * ugurFigScale}px`,
                  top: `${A.head.box[1] * ugurFigScale}px`,
                  width: `${A.head.box[2] * ugurFigScale}px`,
                  height: `${A.head.box[3] * ugurFigScale}px`,
                }}
              />
              {/* Focused eyes & determined mouth */}
              <img
                src={A.eye.frames[0]}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{
                  left: `${(A.eye.box[0] - 282) * ugurFigScale}px`,
                  top: `${A.eye.box[1] * ugurFigScale}px`,
                  width: `${A.eye.box[2] * ugurFigScale}px`,
                  height: `${A.eye.box[3] * ugurFigScale}px`,
                }}
              />
              <img
                src={A.mouth.frames[0]}
                alt=""
                draggable={false}
                className="pointer-events-none absolute max-w-none"
                style={{
                  left: `${(A.mouth.box[0] - 282) * ugurFigScale}px`,
                  top: `${A.mouth.box[1] * ugurFigScale}px`,
                  width: `${A.mouth.box[2] * ugurFigScale}px`,
                  height: `${A.mouth.box[3] * ugurFigScale}px`,
                }}
              />
            </div>
          </div>
        )}

        {/* FOREGROUND LAYER: Left Half of Countdown Wall + Real Left 5-Finger Hand pushing it outward! */}
        <div
          className="relative z-20 flex items-center gap-1.5 sm:gap-2.5 transition-transform duration-100"
          style={{
            transform: splitPx
              ? `translate3d(-${splitPx}px, -${Math.round(pushEffort * 8)}px, 0) rotate(-${(
                  pushEffort * 6.5
                ).toFixed(1)}deg)`
              : undefined,
          }}
        >
          {leftBlocks.map((b, idx) => (
            <React.Fragment key={b.label}>
              <div
                className={`flex flex-col items-center justify-center rounded-xl border border-amber-300/35 bg-[#081533]/94 shadow-xl backdrop-blur-sm ${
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

          {/* REAL 5-finger gripping left hand grabbing the inner edge of the left countdown wall */}
          {inFinalMinute && (
            <div
              className="pointer-events-none absolute -right-7 top-1/2 z-30 -translate-y-1/2"
              style={{
                opacity: Math.min(1, creepProgress * 2.4),
                transform: `translate3d(${Math.round((1 - pushEffort) * 14)}px, 0, 0) rotate(${(
                  -10 -
                  pushEffort * 10
                ).toFixed(1)}deg)`,
              }}
            >
              <RealisticGrippingHandSvg side="left" size={isHome ? 64 : 84} />
            </div>
          )}
        </div>

        {/* Center Separator (snaps apart as Uğur forces the breach open!) */}
        <span
          className="relative z-20 mx-1 font-mono text-lg sm:text-2xl font-black text-amber-300/65 transition-opacity duration-200"
          style={{ opacity: inFinalMinute ? Math.max(0, 1 - creepProgress * 2.5) : 1 }}
        >
          :
        </span>

        {/* FOREGROUND LAYER: Right Half of Countdown Wall + Real Right 5-Finger Hand pushing it outward! */}
        <div
          className="relative z-20 flex items-center gap-1.5 sm:gap-2.5 transition-transform duration-100"
          style={{
            transform: splitPx
              ? `translate3d(${splitPx}px, -${Math.round(pushEffort * 8)}px, 0) rotate(${(
                  pushEffort * 6.5
                ).toFixed(1)}deg)`
              : undefined,
          }}
        >
          {/* REAL 5-finger gripping right hand grabbing the inner edge of the right countdown wall */}
          {inFinalMinute && (
            <div
              className="pointer-events-none absolute -left-7 top-1/2 z-30 -translate-y-1/2"
              style={{
                opacity: Math.min(1, creepProgress * 2.4),
                transform: `translate3d(-${Math.round((1 - pushEffort) * 14)}px, 0, 0) rotate(${(
                  10 +
                  pushEffort * 10
                ).toFixed(1)}deg)`,
              }}
            >
              <RealisticGrippingHandSvg side="right" size={isHome ? 64 : 84} />
            </div>
          )}

          {rightBlocks.map((b, idx) => (
            <React.Fragment key={b.label}>
              <div
                className={`flex flex-col items-center justify-center rounded-xl border border-amber-300/35 bg-[#081533]/94 shadow-xl backdrop-blur-sm ${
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
    </div></>
  );
}
