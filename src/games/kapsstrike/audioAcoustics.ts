import type { Vec3, WeaponId } from "./types";

export interface WeaponAcousticProfile {
  /** Base sample slot in the enhanced guns sprite buffer */
  slot: "rifle" | "carbine" | "smg" | "pistol" | "sniper" | "shotgun" | "lmg" | "railgun" | "knife";
  /** Output level multiplier */
  gain: number;
  /** Nominal playback rate */
  rate: number;
  /** Random pitch spread (+/- fraction) for organic full-auto spray */
  pitchJitter: number;
  /** Wet tactical room/courtyard reverb send (0..1) */
  reverbSend: number;
  /** Soft-clip punch drive (0..1) */
  drive: number;
  /** Low-shelf chest-punch boost (dB) */
  lowPunchDb: number;
  /** Presence/crack shelf boost at ~3.2 kHz (dB) */
  crackBoostDb: number;
  /** Maximum audible range in meters */
  maxDistance: number;
}

export const WEAPON_AUDIO_PROFILES: Record<WeaponId, WeaponAcousticProfile> = {
  // AK-47 inspired heavy 7.62mm bark: big low-mid punch, sharp supersonic crack, metallic bolt snap
  rifle: {
    slot: "rifle",
    gain: 0.94,
    rate: 0.96,
    pitchJitter: 0.022,
    reverbSend: 0.34,
    drive: 0.42,
    lowPunchDb: 4.5,
    crackBoostDb: 3.5,
    maxDistance: 85,
  },
  // M4A4 inspired crisp 5.56mm tactical rifle: tighter, snappier, focused upper-mid bark
  carbine: {
    slot: "carbine",
    gain: 0.9,
    rate: 1.03,
    pitchJitter: 0.024,
    reverbSend: 0.3,
    drive: 0.35,
    lowPunchDb: 2.5,
    crackBoostDb: 4.2,
    maxDistance: 80,
  },
  // MP9 / P90 inspired high-ROF compact SMG: tight punchy pop + lively bolt chatter
  smg: {
    slot: "smg",
    gain: 0.78,
    rate: 1.06,
    pitchJitter: 0.032,
    reverbSend: 0.22,
    drive: 0.28,
    lowPunchDb: 1.5,
    crackBoostDb: 3.0,
    maxDistance: 65,
  },
  // Desert Eagle / heavy tactical sidearm: crisp metallic slide bark + snappy crack
  pistol: {
    slot: "pistol",
    gain: 0.88,
    rate: 0.98,
    pitchJitter: 0.025,
    reverbSend: 0.28,
    drive: 0.38,
    lowPunchDb: 3.0,
    crackBoostDb: 4.5,
    maxDistance: 72,
  },
  // AWP inspired thunderous magnum boom: huge sub-punch, deafening crack, canyon tail + bolt cycle
  sniper: {
    slot: "sniper",
    gain: 1.08,
    rate: 0.92,
    pitchJitter: 0.014,
    reverbSend: 0.56,
    drive: 0.58,
    lowPunchDb: 7.0,
    crackBoostDb: 4.0,
    maxDistance: 120,
  },
  // 12-gauge combat shotgun: massive wide-spectrum blast + pump rack
  shotgun: {
    slot: "shotgun",
    gain: 1.04,
    rate: 0.96,
    pitchJitter: 0.018,
    reverbSend: 0.44,
    drive: 0.52,
    lowPunchDb: 6.5,
    crackBoostDb: 2.8,
    maxDistance: 92,
  },
  // M249 / Negev heavy belt-fed LMG: deep booming 7.62 sustained roar + heavy feed clatter
  lmg: {
    slot: "lmg",
    gain: 0.98,
    rate: 0.95,
    pitchJitter: 0.026,
    reverbSend: 0.38,
    drive: 0.48,
    lowPunchDb: 5.5,
    crackBoostDb: 3.2,
    maxDistance: 95,
  },
  // Hypersonic electromagnetic railgun: colossal shockwave crack + deep sub-bass discharge
  railgun: {
    slot: "railgun",
    gain: 1.08,
    rate: 0.96,
    pitchJitter: 0.012,
    reverbSend: 0.54,
    drive: 0.62,
    lowPunchDb: 6.0,
    crackBoostDb: 5.5,
    maxDistance: 130,
  },
  // Cold steel tactical slash
  knife: {
    slot: "knife",
    gain: 0.88,
    rate: 1.0,
    pitchJitter: 0.04,
    reverbSend: 0.14,
    drive: 0.1,
    lowPunchDb: 0,
    crackBoostDb: 2.5,
    maxDistance: 24,
  },
};

export interface FlashbangAcousticParams {
  /** Normalized ear-stun severity in [0, 1] */
  severity: number;
  /** Peak tinnitus ringing gain (0 when unblinded) */
  tinnitusGain: number;
  /** Primary & detuned secondary CS:GO tinnitus frequencies (Hz) */
  tinnitusFreqHz: number;
  tinnitusDetuneHz: number;
  /** Duration of steady ringing plateau before exponential decay (seconds) */
  tinnitusHoldSec: number;
  /** Total ringing duration including smooth decay tail (seconds) */
  tinnitusTotalSec: number;
  /** World audio low-pass muffle cutoff frequency on impact (Hz) */
  muffleCutoffHz: number;
  /** World audio ducking gain on impact (0..1) */
  worldDuckGain: number;
  /** Time before hearing begins opening back up (seconds) */
  muffleHoldSec: number;
  /** Total hearing recovery duration back to 20 kHz / 1.0 gain (seconds) */
  muffleRecoverSec: number;
}

/**
 * Clean tactical flashbang ear-stun acoustic curve.
 * Maps actual blind duration (0..2s) & detonation distance into:
 * - Subtle, clean high-frequency ear ring (~2650 Hz, no harsh beating/warble)
 * - Smooth world audio low-pass muffle (~520 Hz) + moderate ducking
 * - Crisp hearing recovery synchronized with the shorter visual white-out fade
 */
export function computeFlashbangAcoustics(
  blindDurationSec: number,
  distanceMeters = 4,
): FlashbangAcousticParams {
  const safeBlind = Number.isFinite(blindDurationSec) ? Math.max(0, blindDurationSec) : 0;
  const safeDist = Number.isFinite(distanceMeters) ? Math.max(0, distanceMeters) : 12;

  if (safeBlind <= 0.05) {
    // Turned away or out of LOS: no ringing, keep hearing open.
    // Very close flash behind player still gives a brief sub-second ear pressure thump.
    const nearThump = safeDist < 4.5 ? (1 - safeDist / 4.5) * 0.22 : 0;
    return {
      severity: nearThump,
      tinnitusGain: 0,
      tinnitusFreqHz: 2650,
      tinnitusDetuneHz: 2650,
      tinnitusHoldSec: 0,
      tinnitusTotalSec: 0,
      muffleCutoffHz: nearThump > 0 ? Math.round(20000 - nearThump * 13000) : 20000,
      worldDuckGain: 1 - nearThump * 0.22,
      muffleHoldSec: 0,
      muffleRecoverSec: nearThump > 0 ? 0.38 : 0,
    };
  }

  // Direct flash peaks around ~1.85s; normalize severity smoothly in [0.18, 1.0]
  const severity = Math.min(1, Math.max(0.18, safeBlind / 1.65));
  const tinnitusGain = Number((0.035 + severity * 0.085).toFixed(4)); // subtle, clean ear ring (0.05..0.12)
  const tinnitusHoldSec = Math.max(0.08, Math.min(0.55, safeBlind * 0.28));
  const tinnitusTotalSec = Math.max(0.55, Math.min(2.25, safeBlind * 0.95 + 0.25));

  // Muffle cutoff drops smoothly to ~520 Hz on a full direct flash and recovers quickly
  const muffleCutoffHz = Math.round(520 + (1 - severity) * 2400);
  const worldDuckGain = Number((0.35 + (1 - severity) * 0.42).toFixed(3));
  const muffleHoldSec = Math.max(0.06, Math.min(0.45, safeBlind * 0.24));
  const muffleRecoverSec = Math.max(0.5, Math.min(2.1, safeBlind * 0.9 + 0.2));

  return {
    severity,
    tinnitusGain,
    tinnitusFreqHz: 2650,
    tinnitusDetuneHz: 2650,
    tinnitusHoldSec,
    tinnitusTotalSec,
    muffleCutoffHz,
    worldDuckGain,
    muffleHoldSec,
    muffleRecoverSec,
  };
}

export interface SpatialAudioResult {
  distance: number;
  pan: number;
  gain: number;
  lowpassHz: number;
  audible: boolean;
}

/**
 * Pure 360-degree spatial calculation: stereo pan, inverse-distance rolloff,
 * and realistic atmospheric high-frequency air absorption.
 */
export function computeSpatialAudio(
  sourcePos: Vec3 | undefined,
  listenerPos: Vec3,
  listenerYaw: number,
  maxDistance = 80,
  blastRange?: number,
): SpatialAudioResult {
  if (!sourcePos) {
    return { distance: 0, pan: 0, gain: 1, lowpassHz: 20000, audible: true };
  }
  const dx = sourcePos.x - listenerPos.x;
  const dy = sourcePos.y - listenerPos.y;
  const dz = sourcePos.z - listenerPos.z;
  const distance = Math.hypot(dx, dy, dz);
  if (!Number.isFinite(distance)) {
    return { distance: 0, pan: 0, gain: 0, lowpassHz: 1000, audible: false };
  }

  // Project onto the listener's horizontal axes. Overhead sources stay centred.
  const sin = Math.sin(listenerYaw), cos = Math.cos(listenerYaw);
  const scale = Math.max(.25, distance);
  const pan = Math.max(-1, Math.min(1, (dx * cos - dz * sin) / scale));
  const rear = Math.max(0, -(dx * sin + dz * cos) / scale);

  const refDist = 2.6;
  const effectiveMax = blastRange ?? maxDistance;
  if (distance >= effectiveMax) {
    return { distance, pan, gain: 0, lowpassHz: 900, audible: false };
  }

  const clampedDist = Math.max(refDist, Math.min(effectiveMax, distance));
  const gain = blastRange
    ? Math.max(0, 1 - distance / blastRange) * Math.pow(9 / Math.max(9, distance), 0.52)
    : Math.pow(refDist / clampedDist, 0.88) * Math.max(0, 1 - (distance / effectiveMax) * 0.25);

  // Air absorption: crisp close-up highs (19 kHz) rolling off smoothly to distant muffled thumps (~1.1 kHz)
  const distRatio = Math.min(1, distance / effectiveMax);
  const lowpassHz = Math.round(Math.max(950, 19500 * (1 - .48 * rear) * Math.pow(1 - distRatio, 1.35) + 950));

  return {
    distance,
    pan,
    gain: Math.max(0, Math.min(1, gain)),
    lowpassHz,
    audible: gain >= 0.008,
  };
}

/** Deterministic PRNG for repeatable, artifact-free procedural audio texture synthesis */
function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return (s / 4294967296) * 2 - 1;
  };
}

/** Soft saturator for realistic firearm peak punch without harsh digital clipping */
function softClip(x: number, drive = 1.6): number {
  return Math.tanh(x * drive) / Math.tanh(drive);
}

/** Extended offsets appended into the enhanced guns sprite buffer for dedicated LMG & Railgun audio */
export const EXTENDED_GUN_SLOTS = {
  lmg: { offset: 5.55, duration: 0.92 },
  railgun: { offset: 6.6, duration: 1.25 },
} as const;

/**
 * Pure PCM weapon enhancer: upgrades raw firearm audio arrays in-place with
 * realistic multi-layered military acoustics:
 * - Supersonic muzzle crack transient (0-18ms)
 * - Low-end chamber pressure chest thump (sub-bass sweep)
 * - Crisp mechanical bolt/slide snap + weapon-specific action foley
 *   (AWP bolt-action cycle, shotgun pump rack, subtle brass casing clink)
 * - Short outdoor slapback reflection tail
 * Preserves exact AUDIO_SAMPLES offsets & total length > 5s so existing sprite timings never drift.
 */
export function synthesizeEnhancedGunsPcm(
  sourceData: Float32Array,
  sampleRate: number,
  offsets: {
    rifle: { offset: number; duration: number };
    carbine: { offset: number; duration: number };
    pistol: { offset: number; duration: number };
    smg: { offset: number; duration: number };
    sniper: { offset: number; duration: number };
    shotgun: { offset: number; duration: number };
  },
): Float32Array {
  const minTotalSec = EXTENDED_GUN_SLOTS.railgun.offset + EXTENDED_GUN_SLOTS.railgun.duration + 0.2;
  const totalSamples = Math.max(sourceData.length, Math.ceil(minTotalSec * sampleRate));
  const out = new Float32Array(totalSamples);
  out.set(sourceData.subarray(0, Math.min(sourceData.length, totalSamples)));

  const rand = makeRng(0x5a7f1337);

  const layerSlot = (
    offsetSec: number,
    durSec: number,
    cfg: {
      srcCopyOffsetSec?: number;
      coreGain: number;
      thumpHz0: number;
      thumpHz1: number;
      thumpDecay: number;
      thumpGain: number;
      crackGain: number;
      crackDecay: number;
      bodyNoiseGain: number;
      bodyDecay: number;
      bodyLpAlpha: number;
      mechAtSec: number;
      mechHz: number;
      mechGain: number;
      tailGain: number;
      tailDecay: number;
      drive: number;
      boltRackAtSec?: number;
      pumpRackAtSec?: number;
      railCharge?: boolean;
      shellClinkAtSec?: number;
    },
  ) => {
    const start = Math.floor(offsetSec * sampleRate);
    const len = Math.min(Math.floor(durSec * sampleRate), totalSamples - start);
    if (len <= 0) return;

    const srcStart =
      cfg.srcCopyOffsetSec !== undefined ? Math.floor(cfg.srcCopyOffsetSec * sampleRate) : start;

    let lp = 0;
    let tailLp = 0;
    let phase = 0;
    let mechPhase = 0;
    let railPhase = 0;

    // Precompute simple short reflection delay (~28ms & ~61ms outdoor courtyard bounce)
    const d1 = Math.floor(0.028 * sampleRate);
    const d2 = Math.floor(0.061 * sampleRate);
    const dry = new Float32Array(len);

    for (let i = 0; i < len; i++) {
      const t = i / sampleRate;
      const white = rand();

      // 1. Original recorded sample core (blended cleanly for natural acoustic body)
      const orig = srcStart + i < sourceData.length ? sourceData[srcStart + i] : 0;

      // 2. Chamber pressure chest-thump (pitch-sweeping low sine)
      const thumpEnv = Math.exp(-t / cfg.thumpDecay);
      const thumpHz = cfg.thumpHz1 + (cfg.thumpHz0 - cfg.thumpHz1) * Math.exp(-t / (cfg.thumpDecay * 0.45));
      phase += (Math.PI * 2 * thumpHz) / sampleRate;
      const thump = Math.sin(phase) * thumpEnv * cfg.thumpGain;

      // 3. Supersonic muzzle crack (ultra-fast crisp broadband transient)
      const crackEnv = Math.exp(-t / cfg.crackDecay);
      const crack = white * crackEnv * cfg.crackGain;

      // 4. Gunpowder gas expansion body (one-pole filtered noise with organic punch)
      lp = lp + cfg.bodyLpAlpha * (white - lp);
      const bodyEnv = Math.exp(-t / cfg.bodyDecay) * (1 - Math.exp(-t / 0.002));
      const body = lp * bodyEnv * cfg.bodyNoiseGain;

      // 5. Mechanical receiver/bolt action metallic transient
      let mech = 0;
      const mt = t - cfg.mechAtSec;
      if (mt >= 0 && mt < 0.045) {
        mechPhase += (Math.PI * 2 * cfg.mechHz) / sampleRate;
        const mEnv = Math.exp(-mt / 0.011);
        mech = (Math.sin(mechPhase) * 0.65 + white * 0.35) * mEnv * cfg.mechGain;
      }

      // 6. Optional AWP bolt-action cycle ("clack-shk-clack")
      let extra = 0;
      if (cfg.boltRackAtSec !== undefined) {
        const bt = t - cfg.boltRackAtSec;
        if (bt >= 0 && bt < 0.34) {
          const lift = bt < 0.06 ? Math.exp(-bt / 0.015) * (Math.sin(bt * 11500) * 0.5 + white * 0.5) * 0.19 : 0;
          const pull =
            bt >= 0.08 && bt < 0.17
              ? Math.exp(-(bt - 0.08) / 0.025) * (Math.sin((bt - 0.08) * 7400) * 0.4 + white * 0.6) * 0.16
              : 0;
          const push =
            bt >= 0.2 && bt < 0.32
              ? Math.exp(-(bt - 0.2) / 0.018) * (Math.sin((bt - 0.2) * 13800) * 0.55 + white * 0.45) * 0.22
              : 0;
          extra += lift + pull + push;
        }
      }

      // 7. Optional Shotgun pump-action rack ("chk-chk")
      if (cfg.pumpRackAtSec !== undefined) {
        const pt = t - cfg.pumpRackAtSec;
        if (pt >= 0 && pt < 0.28) {
          const back =
            pt < 0.09 ? Math.exp(-pt / 0.022) * (Math.sin(pt * 6200) * 0.35 + white * 0.65) * 0.22 : 0;
          const fwd =
            pt >= 0.13 && pt < 0.25
              ? Math.exp(-(pt - 0.13) / 0.02) * (Math.sin((pt - 0.13) * 8600) * 0.45 + white * 0.55) * 0.25
              : 0;
          extra += back + fwd;
        }
      }

      // 8. Optional Railgun hypersonic electromagnetic discharge
      if (cfg.railCharge) {
        const rEnv = Math.exp(-t / 0.24);
        const rHz = 280 + 1850 * Math.exp(-t / 0.055);
        railPhase += (Math.PI * 2 * rHz) / sampleRate;
        extra += (Math.sin(railPhase) * 0.32 + Math.sin(railPhase * 2.01) * 0.14) * rEnv;
      }

      // 9. Subtle realistic spent brass shell casing clink on concrete
      if (cfg.shellClinkAtSec !== undefined) {
        const st = t - cfg.shellClinkAtSec;
        if (st >= 0 && st < 0.08) {
          const ping1 = Math.sin(st * Math.PI * 2 * 6450) * Math.exp(-st / 0.012);
          const ping2 = Math.sin(st * Math.PI * 2 * 9820) * Math.exp(-st / 0.009);
          extra += (ping1 * 0.6 + ping2 * 0.4) * 0.065;
        }
      }

      // 10. Outdoor acoustic roar tail
      tailLp = tailLp + 0.06 * (white - tailLp);
      const tailEnv = Math.exp(-t / cfg.tailDecay) * (1 - Math.exp(-t / 0.022));
      const tail = tailLp * tailEnv * cfg.tailGain;

      dry[i] = orig * cfg.coreGain + thump + crack + body + mech + extra + tail;
    }

    // Add tight early outdoor courtyard reflections + smooth fade-out edge guard
    const fadeSamples = Math.min(Math.floor(0.025 * sampleRate), Math.floor(len * 0.15));
    for (let i = 0; i < len; i++) {
      let sample = dry[i];
      if (i >= d1) sample += dry[i - d1] * 0.21;
      if (i >= d2) sample += dry[i - d2] * 0.13;
      sample = softClip(sample, cfg.drive);
      if (i > len - fadeSamples) {
        const rem = (len - i) / Math.max(1, fadeSamples);
        sample *= rem;
      }
      out[start + i] = Math.max(-0.98, Math.min(0.98, sample));
    }
  };

  // AK-47 style rifle: heavy 7.62 punch + crisp crack + bolt snap + shell clink
  layerSlot(offsets.rifle.offset, offsets.rifle.duration, {
    coreGain: 0.72,
    thumpHz0: 175,
    thumpHz1: 52,
    thumpDecay: 0.078,
    thumpGain: 0.56,
    crackGain: 0.74,
    crackDecay: 0.016,
    bodyNoiseGain: 0.52,
    bodyDecay: 0.125,
    bodyLpAlpha: 0.34,
    mechAtSec: 0.036,
    mechHz: 2450,
    mechGain: 0.24,
    tailGain: 0.34,
    tailDecay: 0.26,
    drive: 1.75,
    shellClinkAtSec: 0.38,
  });

  // M4A4 style carbine: tighter, sharper 5.56 punch + rapid crisp bolt
  layerSlot(offsets.carbine.offset, offsets.carbine.duration, {
    coreGain: 0.7,
    thumpHz0: 205,
    thumpHz1: 64,
    thumpDecay: 0.062,
    thumpGain: 0.44,
    crackGain: 0.78,
    crackDecay: 0.013,
    bodyNoiseGain: 0.48,
    bodyDecay: 0.1,
    bodyLpAlpha: 0.42,
    mechAtSec: 0.032,
    mechHz: 3100,
    mechGain: 0.26,
    tailGain: 0.28,
    tailDecay: 0.22,
    drive: 1.65,
    shellClinkAtSec: 0.36,
  });

  // Tactical pistol (Deagle/USP hybrid): metallic crack + punchy slide snap
  layerSlot(offsets.pistol.offset, offsets.pistol.duration, {
    coreGain: 0.68,
    thumpHz0: 230,
    thumpHz1: 72,
    thumpDecay: 0.055,
    thumpGain: 0.46,
    crackGain: 0.82,
    crackDecay: 0.012,
    bodyNoiseGain: 0.42,
    bodyDecay: 0.088,
    bodyLpAlpha: 0.46,
    mechAtSec: 0.028,
    mechHz: 3650,
    mechGain: 0.3,
    tailGain: 0.26,
    tailDecay: 0.19,
    drive: 1.7,
    shellClinkAtSec: 0.33,
  });

  // High-ROF SMG: tight snappy punch + light crisp chatter
  layerSlot(offsets.smg.offset, offsets.smg.duration, {
    coreGain: 0.66,
    thumpHz0: 255,
    thumpHz1: 84,
    thumpDecay: 0.044,
    thumpGain: 0.38,
    crackGain: 0.68,
    crackDecay: 0.01,
    bodyNoiseGain: 0.38,
    bodyDecay: 0.07,
    bodyLpAlpha: 0.48,
    mechAtSec: 0.024,
    mechHz: 3900,
    mechGain: 0.24,
    tailGain: 0.2,
    tailDecay: 0.15,
    drive: 1.5,
  });

  // AWP Magnum Sniper: massive sub-bass boom + supersonic crack + canyon echo + bolt rack!
  layerSlot(offsets.sniper.offset, offsets.sniper.duration, {
    coreGain: 0.78,
    thumpHz0: 145,
    thumpHz1: 30,
    thumpDecay: 0.145,
    thumpGain: 0.82,
    crackGain: 0.96,
    crackDecay: 0.022,
    bodyNoiseGain: 0.74,
    bodyDecay: 0.21,
    bodyLpAlpha: 0.28,
    mechAtSec: 0.045,
    mechHz: 1900,
    mechGain: 0.22,
    tailGain: 0.56,
    tailDecay: 0.42,
    drive: 2.05,
    boltRackAtSec: 0.54,
  });

  // 12-Gauge Combat Shotgun: wide booming blast + iconic pump rack ("chk-chk")!
  layerSlot(offsets.shotgun.offset, offsets.shotgun.duration, {
    coreGain: 0.76,
    thumpHz0: 132,
    thumpHz1: 36,
    thumpDecay: 0.135,
    thumpGain: 0.78,
    crackGain: 0.82,
    crackDecay: 0.025,
    bodyNoiseGain: 0.82,
    bodyDecay: 0.185,
    bodyLpAlpha: 0.24,
    mechAtSec: 0.042,
    mechHz: 1650,
    mechGain: 0.22,
    tailGain: 0.46,
    tailDecay: 0.33,
    drive: 1.95,
    pumpRackAtSec: 0.46,
  });

  // Dedicated LMG slot (heavy belt-fed 7.62 thunder + metallic link rattle)
  layerSlot(EXTENDED_GUN_SLOTS.lmg.offset, EXTENDED_GUN_SLOTS.lmg.duration, {
    srcCopyOffsetSec: offsets.rifle.offset,
    coreGain: 0.68,
    thumpHz0: 155,
    thumpHz1: 44,
    thumpDecay: 0.095,
    thumpGain: 0.68,
    crackGain: 0.76,
    crackDecay: 0.018,
    bodyNoiseGain: 0.64,
    bodyDecay: 0.145,
    bodyLpAlpha: 0.3,
    mechAtSec: 0.03,
    mechHz: 2950,
    mechGain: 0.34,
    tailGain: 0.4,
    tailDecay: 0.28,
    drive: 1.9,
    shellClinkAtSec: 0.35,
  });

  // Dedicated Railgun slot (hypersonic shockwave + electromagnetic discharge + huge canyon boom)
  layerSlot(EXTENDED_GUN_SLOTS.railgun.offset, EXTENDED_GUN_SLOTS.railgun.duration, {
    srcCopyOffsetSec: offsets.sniper.offset,
    coreGain: 0.6,
    thumpHz0: 118,
    thumpHz1: 24,
    thumpDecay: 0.17,
    thumpGain: 0.86,
    crackGain: 1.0,
    crackDecay: 0.024,
    bodyNoiseGain: 0.68,
    bodyDecay: 0.23,
    bodyLpAlpha: 0.36,
    mechAtSec: 0.04,
    mechHz: 4200,
    mechGain: 0.28,
    tailGain: 0.54,
    tailDecay: 0.46,
    drive: 2.15,
    railCharge: true,
  });

  return out;
}

/** Build enhanced Web AudioBuffer wrapping the upgraded guns PCM */
export function enhanceGunsAudioBuffer(
  ctx: AudioContext,
  decoded: AudioBuffer,
  offsets: {
    rifle: { offset: number; duration: number };
    carbine: { offset: number; duration: number };
    pistol: { offset: number; duration: number };
    smg: { offset: number; duration: number };
    sniper: { offset: number; duration: number };
    shotgun: { offset: number; duration: number };
  },
): AudioBuffer {
  const sr = decoded.sampleRate || 44100;
  const src = decoded.getChannelData(0);
  const enhanced = synthesizeEnhancedGunsPcm(src, sr, offsets);
  const buffer = ctx.createBuffer(1, enhanced.length, sr);
  buffer.getChannelData(0).set(enhanced);
  return buffer;
}

/**
 * Procedural stereo tactical outdoor/courtyard convolution impulse response (~0.62s).
 * Gives every gunshot and grenade realistic early wall reflections and open-air tail
 * with zero external audio fetches.
 */
export function buildTacticalImpulseResponse(ctx: AudioContext): AudioBuffer {
  const sr = ctx.sampleRate || 44100;
  const duration = 0.64;
  const len = Math.floor(sr * duration);
  const buffer = ctx.createBuffer(2, len, sr);
  const randL = makeRng(0x19a4c2d1);
  const randR = makeRng(0x88f13b97);

  // Early courtyard reflection taps (seconds, amplitude)
  const taps: readonly [number, number, number][] = [
    [0.019, 0.55, 0.42],
    [0.033, 0.36, 0.48],
    [0.051, 0.41, 0.29],
    [0.078, 0.26, 0.33],
    [0.112, 0.19, 0.22],
    [0.165, 0.13, 0.15],
  ];

  const chL = buffer.getChannelData(0);
  const chR = buffer.getChannelData(1);

  for (const [tapSec, ampL, ampR] of taps) {
    const idx = Math.floor(tapSec * sr);
    if (idx < len) {
      chL[idx] += ampL;
      chR[idx] += ampR;
    }
  }

  let lpL = 0;
  let lpR = 0;
  for (let i = 0; i < len; i++) {
    const t = i / sr;
    const env = Math.exp(-t / 0.16) * (1 - Math.exp(-t / 0.008));
    // Progressively darken high frequencies over the tail like real stone/concrete walls
    const alpha = Math.max(0.05, 0.42 - t * 0.5);
    lpL += alpha * (randL() - lpL);
    lpR += alpha * (randR() - lpR);
    chL[i] += lpL * env * 0.28;
    chR[i] += lpR * env * 0.28;
  }

  return buffer;
}

/** Pre-generated reusable noise buffers (created once at unlock() — zero per-event GC) */
export interface CachedNoiseBuffers {
  white: AudioBuffer;
  pink: AudioBuffer;
  debris: AudioBuffer;
}

export function createCachedNoiseBuffers(ctx: AudioContext): CachedNoiseBuffers {
  const sr = ctx.sampleRate || 44100;
  const len = Math.floor(sr * 2.5);

  const whiteBuf = ctx.createBuffer(1, len, sr);
  const pinkBuf = ctx.createBuffer(1, len, sr);
  const debrisBuf = ctx.createBuffer(1, Math.floor(sr * 1.4), sr);

  const wData = whiteBuf.getChannelData(0);
  const pData = pinkBuf.getChannelData(0);
  const dData = debrisBuf.getChannelData(0);

  const rand = makeRng(0x42c0ffee);
  let b0 = 0;
  let b1 = 0;
  let b2 = 0;

  for (let i = 0; i < len; i++) {
    const w = rand();
    wData[i] = w;
    b0 = 0.997 * b0 + w * 0.029;
    b1 = 0.985 * b1 + w * 0.032;
    b2 = 0.95 * b2 + w * 0.048;
    pData[i] = Math.max(-1, Math.min(1, (b0 + b1 + b2 + w * 0.18) * 1.9));
  }

  // Sparse crisp gravel/shrapnel impact crackles for HE & C4 explosions
  const dRand = makeRng(0x9e3779b9);
  for (let i = 0; i < dData.length; i++) {
    const t = i / sr;
    const density = Math.exp(-t / 0.55) * 0.018;
    const hit = (dRand() + 1) * 0.5 < density ? dRand() * (0.55 + Math.exp(-t / 0.35) * 0.45) : 0;
    dData[i] = hit;
  }
  // Give each gravel impulse a 1.5ms resonant tail
  for (let i = 1; i < dData.length; i++) {
    dData[i] = Math.max(-1, Math.min(1, dData[i] + dData[i - 1] * 0.68));
  }

  return { white: whiteBuf, pink: pinkBuf, debris: debrisBuf };
}

/** Pre-computed warm soft-clip transfer curve for WaveShaperNode */
export function createSaturationCurve(amount = 24): Float32Array<ArrayBuffer> {
  const samples = 256;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = ((3 + amount) * x * 20 * (Math.PI / 180)) / (Math.PI + amount * Math.abs(x));
  }
  return curve;
}

