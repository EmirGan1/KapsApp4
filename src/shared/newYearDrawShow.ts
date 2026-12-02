export type IntroSkitType =
  | "kapsapp_shatter_sleep"
  | "derby_dream"
  | "dream_wakeup";

export type MidDrawEventType =
  | "freeze_whack"
  | "turbo_rush"
  | "final_three_drama";

/** Exact scheduled ceremony date & time: 3 Aralık 2026 · 10:46:00 Türkiye Saati (UTC+3) */
export const DRAW_SCHEDULED_TARGET_ISO = "2026-12-03T10:46:00+03:00" as const;
export const DRAW_SCHEDULED_TARGET_MS = Date.parse(DRAW_SCHEDULED_TARGET_ISO);
/** 1 minute before scheduled time (10:45:00 -> 10:46:00): Uğur creeps out from under the countdown */
export const DRAW_PRE_CREEP_WINDOW_MS = 60_000;

export interface DrawCountdownParts {
  totalMs: number;
  days: number;
  hours: number;
  minutes: number;
  seconds: number;
  isReached: boolean;
  /** True during the final 60 seconds (10:45:00 .. 10:46:00) */
  inFinalMinute: boolean;
  /** 0..1 climb-out progress during the final 60 seconds */
  creepProgress: number;
}

export function getDrawCountdownParts(
  nowMs: number,
  targetMs: number = DRAW_SCHEDULED_TARGET_MS,
  creepWindowMs: number = DRAW_PRE_CREEP_WINDOW_MS
): DrawCountdownParts {
  const safeWindow = Math.max(1000, creepWindowMs);
  const totalMs = Math.max(0, targetMs - nowMs);
  const totalSec = Math.ceil(totalMs / 1000);
  const days = Math.floor(totalSec / 86_400);
  const hours = Math.floor((totalSec % 86_400) / 3_600);
  const minutes = Math.floor((totalSec % 3_600) / 60);
  const seconds = totalSec % 60;
  const isReached = totalMs <= 0;
  const inFinalMinute = totalMs > 0 && totalMs <= safeWindow;
  const creepProgress = isReached
    ? 1
    : inFinalMinute
    ? Math.max(0, Math.min(1, 1 - totalMs / safeWindow))
    : 0;
  return {
    totalMs,
    days,
    hours,
    minutes,
    seconds,
    isReached,
    inFinalMinute,
    creepProgress,
  };
}

export interface ShowSkitSegment {
  id: string;
  type: IntroSkitType;
  startMs: number;
  endMs: number;
  headline: string;
  subline: string;
  variant: number;
  /** Key climax timestamp (ms) — e.g. shatter impact, goal strike, or wake-up bubble pop */
  impactMs?: number;
}

export interface MidDrawEventSegment {
  id: string;
  type: MidDrawEventType;
  startMs: number;
  endMs: number;
  /** 0-based index of the box associated with this event */
  targetBoxIndex: number;
  /** Exact timestamp(s) in ms where Uğur's hand strikes the table */
  impactTimesMs?: number[];
  doubleWhack?: boolean;
  headline: string;
  subline: string;
}

export interface NewYearDrawShowPlan {
  version: 1;
  seed: number;
  mode: "official" | "demo";
  /** Duration of the crafted opening sequence (Shatter + Sleep + Extended Derby Dream + Wake-Up) */
  introDurationMs: number;
  /** Start timestamp of the REAL 3-2-1 countdown (ms from startedAtMs) */
  countdownStartMs: number;
  /** Real countdown duration (3000ms) */
  countdownMs: number;
  /** Exact seal timestamp (ms from startedAtMs) for each box 0..N-1 */
  boxSealTimesMs: number[];
  /** Crafted, deterministic opening story acts */
  introSkits: ShowSkitSegment[];
  /** Crafted, cohesive mid-draw highlights (Freeze & Whack -> Turbo Surge -> Final 3 Drama) */
  midEvents: MidDrawEventSegment[];
  /** Total duration until status='completed' (strictly <= 235_000 ms for official) */
  totalDurationMs: number;
}

/** Max allowed official ceremony length: strictly under 4 minutes (240s) */
export const MAX_OFFICIAL_DRAW_DURATION_MS = 235_000;

type RandomIntFn = (minInclusive: number, maxExclusive: number) => number;

const defaultRandInt: RandomIntFn = (min: number, max: number) =>
  min + Math.floor(Math.random() * Math.max(1, max - min));

/**
 * Generates ONE crafted, cohesive, deterministic Master Ceremony Sequence.
 * Pure visual choreography & box timing — NEVER touches or leaks any pairing data!
 *
 * Story Arc (~105s official for 24 participants, ~80s demo — comfortably under 4 minutes!):
 * 1. Act 1 (kapsapp_shatter_sleep, ~12.5s):
 *    - Final countdown table creaks & cracks as Uğur pries it open with both hands from underneath
 *    - SMASH! Uğur shatters the countdown table and entire KapsApp home screen into 3D glass shards
 *    - Uğur's HUGE real head emerges -> yawns -> closes his eyes & falls asleep (Z, Zzz, ZzZ!)
 *    - Slow luminous pure-white dream fade washes across every connected user's screen
 * 2. Act 2 (derby_dream, ~39s):
 *    - Fades in from white onto a floodlit night derby as Uğur walks out in his Beşiktaş #10 jersey
 *    - Beşiktaş concedes first (BJK 0 - 1 GS · 86')!
 *    - Uğur equalizes (BJK 1 - 1 GS · 89') with huge over-the-top praise banners & wild celebration!
 *    - Uğur scores a 90+4' thunderbolt winner (BJK 2 - 1 GS) -> Beşiktaş wins -> maximum praise & fireworks!
 *    - Dream ripples into clouds ("Uğur hocam uyan!")
 * 3. Act 3 (dream_wakeup, ~4.6s):
 *    - Stadium shrinks into comic thought-bubbles back to Uğur's real head & POPS to reveal the real draw studio!
 *    - Uğur wakes up startled & sheepishly launches the real draw!
 * 4. Act 4 (real_countdown 3s + Cohesive Box Sealing):
 *    - Brisk sealing + halfway Freeze & Uğur Table Whack -> Turbo Surge -> Final 3 Drama -> Grand Finale!
 */
export function generateNewYearDrawShowPlan(
  participantCount: number,
  mode: "official" | "demo",
  randInt: RandomIntFn = defaultRandInt
): NewYearDrawShowPlan {
  const count = Math.max(2, Math.floor(participantCount));
  const seed = randInt(100_000, 999_999);
  const isOfficial = mode === "official";
  const isSmall = count <= 6;

  // --- ACT 1: KAPSAPP SHATTER -> BIG-HEAD SLEEP (Zzz) -> SLOW WHITE DREAM FADE ---
  const shatterSleepDurMs = isSmall ? 8_800 : isOfficial ? 12_800 : 11_200;
  // --- ACT 2: EXTENDED BEŞİKTAŞ 2-1 COMEBACK DERBY DREAM ---
  const dreamDurMs = isSmall ? 24_000 : isOfficial ? 39_000 : 32_000;
  // --- ACT 3: THOUGHT-BUBBLE POP & STARTLED STUDIO WAKE-UP ---
  const wakeupDurMs = isSmall ? 3_500 : isOfficial ? 4_600 : 4_000;

  const shatterSleep: ShowSkitSegment = {
    id: "act_1_kapsapp_shatter_sleep",
    type: "kapsapp_shatter_sleep",
    startMs: 0,
    endMs: shatterSleepDurMs,
    headline: "KAPSAPP EKRANI KIRILDI! UĞUR SAHNEYE DALDI!",
    subline: "Uğur tabloyu parçalayıp çıktı... ama bir dakika, uyuyakaldı! Zzz...",
    variant: 0,
    // Exact smash moment (u = 0.27)
    impactMs: Math.round(shatterSleepDurMs * 0.27),
  };

  const derbyDream: ShowSkitSegment = {
    id: "act_2_derby_dream",
    type: "derby_dream",
    startMs: shatterSleep.endMs,
    endMs: shatterSleep.endMs + dreamDurMs,
    headline: "UĞUR'UN EFSANE DERBİ RÜYASI · BEŞİKTAŞ - GALATASARAY",
    subline: "Uğur siyah-beyaz formayla sahaya çıkıyor — destansı geri dönüş başlıyor!",
    variant: 0,
    // Exact 2nd winning goal moment (u = 0.69)
    impactMs: Math.round(shatterSleep.endMs + dreamDurMs * 0.69),
  };

  const dreamWakeup: ShowSkitSegment = {
    id: "act_3_dream_wakeup",
    type: "dream_wakeup",
    startMs: derbyDream.endMs,
    endMs: derbyDream.endMs + wakeupDurMs,
    headline: "MEĞER RÜYAYMIŞ! UĞUR UYANDI, ÇEKİLİŞE GEÇİYORUZ!",
    subline: "2 gol atıp derbiyi kazanıyordum... Pardon arkadaşlar, hemen başlıyoruz!",
    variant: 0,
    // Exact thought-bubble pop moment (u = 0.38)
    impactMs: Math.round(derbyDream.endMs + wakeupDurMs * 0.38),
  };

  const introSkits: ShowSkitSegment[] = [shatterSleep, derbyDream, dreamWakeup];
  const introDurationMs = dreamWakeup.endMs;
  const countdownStartMs = introDurationMs;
  const countdownMs = 3000;

  // --- ACT 4: COHESIVE, BRISK BOX SEALING + SIGNATURE MID-DRAW ARC ---
  const midEvents: MidDrawEventSegment[] = [];
  const boxSealTimesMs: number[] = [];

  const freezeBoxIdx = count >= 4 ? Math.floor(count * 0.5) : count === 3 ? 1 : -1;
  const turboStartIdx = count >= 10 && freezeBoxIdx >= 0 ? freezeBoxIdx + 1 : -1;
  const turboEndIdx =
    turboStartIdx >= 0 ? Math.min(count - 4, turboStartIdx + 3) : -1;
  const finalThreeStartIdx = count >= 8 ? count - 3 : -1;

  let boxCursor = countdownStartMs + countdownMs;

  for (let i = 0; i < count; i++) {
    if (i === 0) {
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (i === freezeBoxIdx) {
      const freezeDuration = isOfficial ? 5_800 : 4_600;
      const evStart = boxCursor + 200;
      const evEnd = boxCursor + freezeDuration;
      const impactTime = Math.round(evStart + (evEnd - evStart) * 0.72);

      midEvents.push({
        id: `mid_freeze_whack_${i}`,
        type: "freeze_whack",
        startMs: evStart,
        endMs: evEnd,
        targetBoxIndex: i,
        impactTimesMs: [impactTime],
        doubleWhack: false,
        headline: "EYVAH! ÇEKİLİŞ YARIDA DONDU!",
        subline: "Tablo buz tuttu! Uğur uzanıp kutuya vurarak devam ettiriyor...",
      });

      boxCursor = evEnd + 160;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (turboStartIdx >= 0 && turboEndIdx >= turboStartIdx && i === turboStartIdx) {
      const turboStep = isOfficial ? 360 : 280;
      const turboBoxCount = turboEndIdx - turboStartIdx + 1;
      midEvents.push({
        id: `mid_turbo_rush_${i}`,
        type: "turbo_rush",
        startMs: boxCursor + 60,
        endMs: boxCursor + turboBoxCount * turboStep + 450,
        targetBoxIndex: i,
        headline: "VURUŞ İŞE YARADI · TURBO MODU!",
        subline: "Makine tam gaz açıldı — gizli kutular seri halde mühürleniyor!",
      });
      boxCursor += turboStep;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (turboStartIdx >= 0 && i > turboStartIdx && i <= turboEndIdx) {
      boxCursor += isOfficial ? 360 : 280;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (finalThreeStartIdx >= 0 && i === finalThreeStartIdx) {
      const fStep = isOfficial ? 1_600 : 1_050;
      midEvents.push({
        id: `mid_final_three_${i}`,
        type: "final_three_drama",
        startMs: boxCursor + 80,
        endMs: boxCursor + fStep * 3 + 650,
        targetBoxIndex: i,
        headline: "SON 3 KUTU · BÜYÜK FİNAL!",
        subline: "Nefesler tutuldu... Yılbaşı 2026 eşleşmeleri tamamlanıyor!",
      });
      boxCursor += fStep;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (finalThreeStartIdx >= 0 && i > finalThreeStartIdx) {
      boxCursor += isOfficial ? 1_600 : 1_050;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    const stepMs = isOfficial ? (isSmall ? 1_000 : 1_050) : isSmall ? 620 : 680;
    boxCursor += stepMs;
    boxSealTimesMs.push(boxCursor);
  }

  const completionBufferMs = isOfficial ? 1_500 : 1_000;
  let totalDurationMs = boxCursor + completionBufferMs;

  // Hard safety ceiling: official ceremony NEVER exceeds MAX_OFFICIAL_DRAW_DURATION_MS (235s < 4 min)
  if (totalDurationMs > MAX_OFFICIAL_DRAW_DURATION_MS) {
    const startOfBoxes = countdownStartMs + countdownMs;
    const currentBoxSpan = Math.max(1, totalDurationMs - startOfBoxes);
    const allowedBoxSpan = Math.max(10_000, MAX_OFFICIAL_DRAW_DURATION_MS - startOfBoxes);
    const ratio = allowedBoxSpan / currentBoxSpan;
    const rescale = (ms: number) =>
      ms <= startOfBoxes ? ms : Math.round(startOfBoxes + (ms - startOfBoxes) * ratio);

    for (let i = 0; i < boxSealTimesMs.length; i++) {
      boxSealTimesMs[i] = rescale(boxSealTimesMs[i]);
    }
    for (const ev of midEvents) {
      ev.startMs = rescale(ev.startMs);
      ev.endMs = rescale(ev.endMs);
      if (ev.impactTimesMs) {
        ev.impactTimesMs = ev.impactTimesMs.map(rescale);
      }
    }
    totalDurationMs = Math.min(MAX_OFFICIAL_DRAW_DURATION_MS, rescale(totalDurationMs));
  }

  return {
    version: 1,
    seed,
    mode,
    introDurationMs,
    countdownStartMs,
    countdownMs,
    boxSealTimesMs,
    introSkits,
    midEvents,
    totalDurationMs,
  };
}

export function getRevealedBoxCountAt(
  elapsedMs: number,
  status: "waiting" | "drawing" | "completed",
  participantCount: number,
  timing: { countdownMs: number; stepIntervalMs: number },
  showPlan?: NewYearDrawShowPlan | null
): number {
  if (status === "waiting") return 0;
  if (status === "completed") return participantCount;

  if (showPlan && Array.isArray(showPlan.boxSealTimesMs) && showPlan.boxSealTimesMs.length > 0) {
    let sealed = 0;
    const times = showPlan.boxSealTimesMs;
    for (let i = 0; i < times.length && i < participantCount; i++) {
      if (elapsedMs >= times[i]) sealed++;
      else break;
    }
    return sealed;
  }

  if (elapsedMs < timing.countdownMs) return 0;
  const afterCountdown = elapsedMs - timing.countdownMs;
  return Math.min(
    participantCount,
    Math.floor(afterCountdown / Math.max(1, timing.stepIntervalMs)) + 1
  );
}

export function getRealCountdownSecondsLeft(
  elapsedMs: number,
  status: "waiting" | "drawing" | "completed",
  timing: { countdownMs: number },
  showPlan?: NewYearDrawShowPlan | null
): number {
  if (status !== "drawing") return 0;
  const cdStart = showPlan ? showPlan.countdownStartMs : 0;
  const cdDur = showPlan ? showPlan.countdownMs : timing.countdownMs;
  if (elapsedMs < cdStart || elapsedMs >= cdStart + cdDur) return 0;
  return Math.max(1, Math.ceil((cdStart + cdDur - elapsedMs) / 1000));
}

export interface ActiveShowMoment {
  stage: "waiting" | "intro_skit" | "real_countdown" | "drawing" | "completed";
  introSkit: ShowSkitSegment | null;
  midEvent: MidDrawEventSegment | null;
  isFrozen: boolean;
  headline: string | null;
  subline: string | null;
}

export function getActiveShowMoment(
  status: "waiting" | "drawing" | "completed",
  elapsedMs: number,
  showPlan?: NewYearDrawShowPlan | null
): ActiveShowMoment {
  if (status === "waiting") {
    return {
      stage: "waiting",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: null,
      subline: null,
    };
  }
  if (status === "completed") {
    return {
      stage: "completed",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: null,
      subline: null,
    };
  }
  if (!showPlan) {
    return {
      stage: "drawing",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: null,
      subline: null,
    };
  }

  if (elapsedMs < showPlan.countdownStartMs) {
    const activeIntro =
      showPlan.introSkits.find((s) => elapsedMs >= s.startMs && elapsedMs < s.endMs) ??
      showPlan.introSkits[showPlan.introSkits.length - 1] ??
      null;
    return {
      stage: "intro_skit",
      introSkit: activeIntro,
      midEvent: null,
      isFrozen: false,
      headline: activeIntro?.headline ?? "CANLI YAYIN BAŞLIYOR",
      subline: activeIntro?.subline ?? "Uğur sahneye geliyor...",
    };
  }

  if (elapsedMs < showPlan.countdownStartMs + showPlan.countdownMs) {
    return {
      stage: "real_countdown",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: "GERİ SAYIM BAŞLADI!",
      subline: "Uğur sahnede — yılbaşı eşleşmeleri mühürleniyor!",
    };
  }

  const activeMid =
    showPlan.midEvents.find((ev) => elapsedMs >= ev.startMs && elapsedMs < ev.endMs) ?? null;
  const lastImpact = activeMid?.impactTimesMs?.length
    ? activeMid.impactTimesMs[activeMid.impactTimesMs.length - 1]
    : null;
  const isFrozen =
    activeMid?.type === "freeze_whack" && (lastImpact === null || elapsedMs < lastImpact + 160);

  return {
    stage: "drawing",
    introSkit: null,
    midEvent: activeMid,
    isFrozen,
    headline: activeMid?.headline ?? null,
    subline: activeMid?.subline ?? null,
  };
}
