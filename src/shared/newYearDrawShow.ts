export type IntroSkitType =
  | "mic_check"
  | "fake_countdown"
  | "power_flicker"
  | "soap_opera_zoom"
  | "fake_99_freeze"
  | "fairness_scan"
  | "drumroll_tease";

export type MidDrawEventType =
  | "freeze_whack"
  | "turbo_rush"
  | "suspense_heartbeat"
  | "snowstorm_party"
  | "ugur_photobomb"
  | "final_three_drama";

export interface ShowSkitSegment {
  id: string;
  type: IntroSkitType;
  startMs: number;
  endMs: number;
  headline: string;
  subline: string;
  /** Random variant (0 or 1) for visual & comedic variety */
  variant: number;
  /** Exact impact timestamp (ms) for skits where Uğur taps/slaps the console/screen */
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
  /** Randomized comedy intro duration before the real 3-2-1 countdown */
  introDurationMs: number;
  /** Start timestamp of the REAL 3-2-1 countdown (ms from startedAtMs) */
  countdownStartMs: number;
  /** Real countdown duration (3000ms) */
  countdownMs: number;
  /** Exact seal timestamp (ms from startedAtMs) for each box 0..N-1 */
  boxSealTimesMs: number[];
  /** Shuffled randomized opening comedy skits */
  introSkits: ShowSkitSegment[];
  /** Mid-draw comedy disruptions (always includes freeze_whack when N >= 3) */
  midEvents: MidDrawEventSegment[];
  /** Total duration until status='completed' (strictly <= 235_000 ms for official) */
  totalDurationMs: number;
}

/** Max allowed official ceremony length: strictly under 4 minutes (240s) */
export const MAX_OFFICIAL_DRAW_DURATION_MS = 235_000;

interface IntroSkitTemplate {
  type: IntroSkitType;
  minMs: number;
  maxMs: number;
  headlines: readonly [string, string];
  sublines: readonly [string, string];
  hasImpact?: boolean;
  impactRatio?: number;
}

const INTRO_SKIT_POOL: readonly IntroSkitTemplate[] = [
  {
    type: "mic_check",
    minMs: 9800,
    maxMs: 11800,
    headlines: ["STÜDYO SES & KAMERA KONTROLÜ", "CANLI YAYIN ISINMA TURU"],
    sublines: [
      "Ses 1-2-3... Tahta arka sıradan net görünüyor mu?",
      "Kameralar hazır, ışıklar açık, Uğur sahnede kontrolü alıyor...",
    ],
  },
  {
    type: "fake_countdown",
    minMs: 10800,
    maxMs: 12800,
    headlines: ["SAHTE BAŞLANGIÇ ŞAKASI!", "GERİ SAYIM SANDINIZ DEĞİL Mİ?"],
    sublines: [
      "3... 2... 1... ŞAKA ŞAKA! Daha kimse heyecanlanmadı!",
      "Tam başlıyorduk ama Uğur biraz daha gerilim istedi...",
    ],
  },
  {
    type: "power_flicker",
    minMs: 10500,
    maxMs: 12500,
    headlines: ["STÜDYO ELEKTRİKLERİ GİTTİ!", "ACİL DURUM JENERATÖRÜ!"],
    sublines: [
      "Trafo attı sandınız değil mi? Uğur bir dokundu, geri geldi!",
      "Işıklar kesildi! Yedek jeneratör ve altın spotlar devreye alınıyor...",
    ],
    hasImpact: true,
    impactRatio: 0.62,
  },
  {
    type: "soap_opera_zoom",
    minMs: 10000,
    maxMs: 12000,
    headlines: ["DRAMATİK STÜDYO BAKIŞI", "BÜYÜK GECE BAŞLAMAK ÜZERE"],
    sublines: [
      "Kim kime çıkacak acaba... Bazıları şimdiden terlemeye başladı!",
      "Gözler ekranda, nefesler tutuldu... Uğur her şeyi görüyor.",
    ],
  },
  {
    type: "fake_99_freeze",
    minMs: 11200,
    maxMs: 13200,
    headlines: ["KURA MOTORU %99'DA TAKILDI!", "KLASİK %99 DONMASI!"],
    sublines: [
      "Yükleniyor %99... Uğur yandan bir tane vurunca düzelecek!",
      "Son %1 gelmiyor! Teknik servis yerine Uğur devreye girdi...",
    ],
    hasImpact: true,
    impactRatio: 0.66,
  },
  {
    type: "fairness_scan",
    minMs: 9600,
    maxMs: 11600,
    headlines: ["ADİL KURA MOTORU TARAMASI", "KRİPTOGRAFİK EŞLEŞTİRME TESTİ"],
    sublines: [
      "Tüm katılımcılar eşit olasılıkta tarandı · Torpil oranı: %0,00!",
      "Şans çarkı karıştırılıyor... Herkesin herkese çıkma ihtimali tamamen eşit!",
    ],
  },
  {
    type: "drumroll_tease",
    minMs: 10200,
    maxMs: 12200,
    headlines: ["BİTMEYEN DAVUL GERİLİMİ!", "BAŞLIYOR... YOKSA BAŞLAMIYOR MU?"],
    sublines: [
      "Eli gidiyor... geri çekiyor... Seyirciyi biraz daha bekletelim!",
      "Şimdi başlıyor! Hayır şimdi! Tamam, az kaldı sabredin...",
    ],
  },
];

type RandomIntFn = (minInclusive: number, maxExclusive: number) => number;

function shuffleWithRng<T>(items: readonly T[], randInt: RandomIntFn): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = randInt(0, i + 1);
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Generates a server-authoritative, truly randomized entertainment show plan.
 * Pure visual choreography & box timing — NEVER touches or leaks any pairing data!
 *
 * Official 24-person target:
 * - ~50-62s randomized Uğur opening skits (unpredictable start!)
 * - 3s real final countdown + golden activation strike
 * - Guaranteed mid-draw Freeze & Uğur Whack (single or double slap!)
 * - 2-3 additional randomized mid-draw comedy events + Final 3 Drama
 * - Total duration: ~175-225s (~3-3.7 min), strictly capped <= 235s (< 4 min!)
 */
const defaultRandInt: RandomIntFn = (min: number, max: number) =>
  min + Math.floor(Math.random() * Math.max(1, max - min));

export function generateNewYearDrawShowPlan(
  participantCount: number,
  mode: "official" | "demo",
  randInt: RandomIntFn = defaultRandInt
): NewYearDrawShowPlan {
  const count = Math.max(2, Math.floor(participantCount));
  const seed = randInt(100_000, 999_999);
  const isOfficial = mode === "official";
  const isSmall = count <= 6;

  // 1. Build randomized opening skits (~52-62s for full official, ~22-28s for demo, ~14-18s for tiny rosters)
  const shuffledPool = shuffleWithRng(INTRO_SKIT_POOL, randInt);
  const skitCount = isSmall
    ? isOfficial
      ? 2
      : 2
    : isOfficial
    ? 5
    : 2;
  const chosenTemplates = shuffledPool.slice(0, Math.min(skitCount, shuffledPool.length));

  const introSkits: ShowSkitSegment[] = [];
  let cursorMs = isOfficial && !isSmall ? 1800 : 900; // Brief studio lights-up beat

  for (let i = 0; i < chosenTemplates.length; i++) {
    const tpl = chosenTemplates[i];
    const scale = isSmall ? 0.68 : isOfficial ? 1.0 : 0.85;
    const rawDur = randInt(tpl.minMs, tpl.maxMs + 1);
    const dur = Math.round(rawDur * scale);
    const variant = randInt(0, 2);
    const startMs = cursorMs;
    const endMs = startMs + dur;
    const seg: ShowSkitSegment = {
      id: `intro_${i}_${tpl.type}`,
      type: tpl.type,
      startMs,
      endMs,
      headline: tpl.headlines[variant],
      subline: tpl.sublines[variant],
      variant,
    };
    if (tpl.hasImpact && tpl.impactRatio) {
      seg.impactMs = Math.round(startMs + dur * tpl.impactRatio);
    }
    introSkits.push(seg);
    cursorMs = endMs + (isOfficial && !isSmall ? 550 : 300);
  }

  // Clamp official full intro around ~50-64s
  const introDurationMs = cursorMs;
  const countdownStartMs = introDurationMs;
  const countdownMs = 3000;

  // 2. Plan box sealing times & mid-draw comedy events
  const midEvents: MidDrawEventSegment[] = [];
  const boxSealTimesMs: number[] = [];

  // Choose guaranteed mid-draw Freeze & Whack box index (right around halfway!)
  const hasFreezeWhack = count >= 3;
  const freezeMinIdx = Math.max(1, Math.floor(count * 0.42));
  const freezeMaxIdx = Math.max(freezeMinIdx + 1, Math.min(count - 1, Math.floor(count * 0.58) + 1));
  const freezeBoxIdx = hasFreezeWhack ? randInt(freezeMinIdx, freezeMaxIdx) : -1;

  // Pick additional random mid-draw gags for medium/full rosters
  const extraGagPool = shuffleWithRng<MidDrawEventType>(
    ["turbo_rush", "suspense_heartbeat", "snowstorm_party", "ugur_photobomb"],
    randInt
  );

  // First-half random gag (for rosters >= 10)
  let firstHalfGagIdx = -1;
  let firstHalfGagType: MidDrawEventType | null = null;
  if (count >= 10) {
    firstHalfGagType = extraGagPool[0];
    const maxFirst = Math.max(3, freezeBoxIdx - 3);
    firstHalfGagIdx = randInt(2, Math.max(3, maxFirst));
  }

  // Second-half random gag (for rosters >= 14 in official mode, or >= 12 in demo)
  let secondHalfGagIdx = -1;
  let secondHalfGagType: MidDrawEventType | null = null;
  if (count >= 14) {
    secondHalfGagType = extraGagPool[1];
    const minSecond = Math.min(count - 4, freezeBoxIdx + 3);
    const maxSecond = Math.max(minSecond + 1, count - 3);
    if (minSecond < count - 3) {
      secondHalfGagIdx = randInt(minSecond, maxSecond);
    }
  }

  // Final-3 dramatic finale buildup (for rosters >= 8)
  const finalThreeStartIdx = count >= 8 ? count - 3 : -1;

  // Compute raw step durations for each box 0..count-1
  const turboRange = new Set<number>();
  if (firstHalfGagType === "turbo_rush" && firstHalfGagIdx >= 0) {
    for (let k = 0; k < 4; k++) {
      if (firstHalfGagIdx + k < freezeBoxIdx) turboRange.add(firstHalfGagIdx + k);
    }
  }
  if (secondHalfGagType === "turbo_rush" && secondHalfGagIdx >= 0) {
    for (let k = 0; k < 4; k++) {
      if (secondHalfGagIdx + k < count - 3) turboRange.add(secondHalfGagIdx + k);
    }
  }

  let boxCursor = countdownStartMs + countdownMs;

  for (let i = 0; i < count; i++) {
    if (i === 0) {
      // Box #1 seals right as Uğur's hand strikes the table at countdown end!
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Determine gap BEFORE sealing box `i`
    if (i === freezeBoxIdx) {
      // GUARANTEED MID-DRAW FREEZE + UĞUR REACHES OVER AND WHACKS THE TABLE!
      const doubleWhack = isSmall ? false : randInt(0, 2) === 1;
      const freezeDuration = isOfficial
        ? doubleWhack
          ? randInt(14800, 16800)
          : randInt(11800, 13600)
        : doubleWhack
        ? 11200
        : 9200;

      const evStart = boxCursor + 450;
      const evEnd = boxCursor + freezeDuration;
      const impactTimesMs = doubleWhack
        ? [
            Math.round(evStart + (evEnd - evStart) * 0.56),
            Math.round(evStart + (evEnd - evStart) * 0.84),
          ]
        : [Math.round(evStart + (evEnd - evStart) * 0.76)];

      midEvents.push({
        id: `mid_freeze_whack_${i}`,
        type: "freeze_whack",
        startMs: evStart,
        endMs: evEnd,
        targetBoxIndex: i,
        impactTimesMs,
        doubleWhack,
        headline: doubleWhack
          ? "EYVAH! ÇEKİLİŞ DONDU — ÇİFTE MÜDAHALE!"
          : "EYVAH! ÇEKİLİŞ YARIDA DONDU!",
        subline: doubleWhack
          ? "İlk vuruş yetmedi! Uğur daha sert vuruyor..."
          : "Tablo takıldı! Uğur uzanıp kutuya vurarak sistemi kurtarıyor...",
      });

      boxCursor = evEnd + 220;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Check first/second half special gag triggers at box `i`
    const triggerGag = (gagType: MidDrawEventType, idx: number, tag: string) => {
      if (gagType === "suspense_heartbeat") {
        const dur = isOfficial ? randInt(6800, 8200) : 4200;
        midEvents.push({
          id: `mid_${tag}_suspense_${idx}`,
          type: "suspense_heartbeat",
          startMs: boxCursor + 200,
          endMs: boxCursor + dur,
          targetBoxIndex: idx,
          headline: "KALP ATIŞLARI HIZLANDI...",
          subline: "Işıklar kısıldı, sıradaki gizli kutu ağır çekimde mühürleniyor!",
        });
        boxCursor += dur;
        return true;
      }
      if (gagType === "snowstorm_party") {
        const dur = isOfficial ? randInt(7200, 8600) : 4600;
        midEvents.push({
          id: `mid_${tag}_party_${idx}`,
          type: "snowstorm_party",
          startMs: boxCursor + 150,
          endMs: boxCursor + dur,
          targetBoxIndex: idx,
          headline: "STÜDYO COŞTU! KAR FIRTINASI!",
          subline: "Konfetiler havada, spotlar çılgına döndü — kura tüm hızıyla sürüyor!",
        });
        boxCursor += isOfficial ? randInt(3200, 3900) : 1600;
        return true;
      }
      if (gagType === "ugur_photobomb") {
        const dur = isOfficial ? randInt(5800, 7200) : 4000;
        midEvents.push({
          id: `mid_${tag}_photobomb_${idx}`,
          type: "ugur_photobomb",
          startMs: boxCursor + 150,
          endMs: boxCursor + dur,
          targetBoxIndex: idx,
          headline: "UĞUR KAMERAYA GÖZ KIRPTI!",
          subline: "Sizi izliyorum... Merak etmeyin, herkesin eşi çok iyi olacak!",
        });
        boxCursor += isOfficial ? randInt(3100, 3800) : 1550;
        return true;
      }
      if (gagType === "turbo_rush") {
        midEvents.push({
          id: `mid_${tag}_turbo_${idx}`,
          type: "turbo_rush",
          startMs: boxCursor + 100,
          endMs: boxCursor + (isOfficial ? 4200 : 2800),
          targetBoxIndex: idx,
          headline: "UĞUR TURBOYA TAKTI!",
          subline: "Arka arkaya hızlı mühürleme başlıyor — gözlerinizi ayırmayın!",
        });
        boxCursor += isOfficial ? 820 : 540;
        return true;
      }
      return false;
    };

    if (i === firstHalfGagIdx && firstHalfGagType) {
      triggerGag(firstHalfGagType, i, "h1");
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (i === secondHalfGagIdx && secondHalfGagType) {
      triggerGag(secondHalfGagType, i, "h2");
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Turbo rush subsequent rapid boxes
    if (turboRange.has(i)) {
      boxCursor += isOfficial ? randInt(680, 920) : randInt(440, 620);
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Final 3 dramatic buildup
    if (finalThreeStartIdx >= 0 && i === finalThreeStartIdx) {
      const fStep = isOfficial ? randInt(4600, 5400) : 2200;
      const totalFinalSpan = fStep * 3 + 1200;
      midEvents.push({
        id: `mid_final_three_${i}`,
        type: "final_three_drama",
        startMs: boxCursor + 150,
        endMs: boxCursor + totalFinalSpan,
        targetBoxIndex: i,
        headline: "SON 3 KUTU! BÜYÜK FİNAL!",
        subline: "Nefesler tutuldu... Yılbaşı 2026 eşleşmeleri tamamlanıyor!",
      });
      boxCursor += fStep;
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    if (finalThreeStartIdx >= 0 && i > finalThreeStartIdx) {
      boxCursor += isOfficial ? randInt(4200, 5200) : randInt(1900, 2400);
      boxSealTimesMs.push(boxCursor);
      continue;
    }

    // Regular dramatic box interval
    const stepMs = isOfficial
      ? isSmall
        ? randInt(1800, 2400)
        : randInt(3200, 4400)
      : isSmall
      ? randInt(900, 1200)
      : randInt(1150, 1650);
    boxCursor += stepMs;
    boxSealTimesMs.push(boxCursor);
  }

  const completionBufferMs = isOfficial ? 2400 : 1400;
  let totalDurationMs = boxCursor + completionBufferMs;

  // Safety cap: official draw NEVER exceeds MAX_OFFICIAL_DRAW_DURATION_MS (235s < 4 min!)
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

/**
 * Computes how many boxes have sealed by `elapsedMs`.
 * Supports both randomized `showPlan.boxSealTimesMs` and legacy linear timing.
 */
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
  return Math.min(participantCount, Math.floor(afterCountdown / Math.max(1, timing.stepIntervalMs)) + 1);
}

/**
 * Returns real countdown seconds left (3, 2, 1) during the actual final countdown window,
 * or 0 outside that window.
 */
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
    return { stage: "waiting", introSkit: null, midEvent: null, isFrozen: false, headline: null, subline: null };
  }
  if (status === "completed") {
    return { stage: "completed", introSkit: null, midEvent: null, isFrozen: false, headline: null, subline: null };
  }
  if (!showPlan) {
    return { stage: "drawing", introSkit: null, midEvent: null, isFrozen: false, headline: null, subline: null };
  }

  if (elapsedMs < showPlan.countdownStartMs) {
    const activeIntro =
      showPlan.introSkits.find((s) => elapsedMs >= s.startMs && elapsedMs < s.endMs) ?? null;
    return {
      stage: "intro_skit",
      introSkit: activeIntro,
      midEvent: null,
      isFrozen: false,
      headline: activeIntro?.headline ?? "CANLI YAYIN BAŞLIYOR",
      subline: activeIntro?.subline ?? "Uğur stüdyoda son hazırlıkları yapıyor...",
    };
  }

  if (elapsedMs < showPlan.countdownStartMs + showPlan.countdownMs) {
    return {
      stage: "real_countdown",
      introSkit: null,
      midEvent: null,
      isFrozen: false,
      headline: "GERÇEK GERİ SAYIM BAŞLADI!",
      subline: "Bu sefer şaka değil — yılbaşı eşleşmeleri mühürleniyor!",
    };
  }

  const activeMid =
    showPlan.midEvents.find((ev) => elapsedMs >= ev.startMs && elapsedMs < ev.endMs) ?? null;
  const lastImpact = activeMid?.impactTimesMs?.length
    ? activeMid.impactTimesMs[activeMid.impactTimesMs.length - 1]
    : null;
  const isFrozen =
    activeMid?.type === "freeze_whack" && (lastImpact === null || elapsedMs < lastImpact + 180);

  return {
    stage: "drawing",
    introSkit: null,
    midEvent: activeMid,
    isFrozen,
    headline: activeMid?.headline ?? null,
    subline: activeMid?.subline ?? null,
  };
}
