import { StrikeSampleBank, type ExtendedSampleId, type SampleId } from "./audioSamples";
import {
  WEAPON_AUDIO_PROFILES,
  buildTacticalImpulseResponse,
  computeFlashbangAcoustics,
  computeSpatialAudio,
  createCachedNoiseBuffers,
  createSaturationCurve,
  type CachedNoiseBuffers,
} from "./audioAcoustics";
import type { GrenadeKind } from "./grenades";
import type { StepSurface } from "./footsteps";
import { WEAPONS } from "./config";
import { WeaponId, Vec3 } from "./types";

export type AudioKind =
  | WeaponId
  | "hit"
  | "headshot"
  | "reload"
  | "damage"
  | "death"
  | "bombTick"
  | "bombPlant"
  | "bombExplode"
  | "grenadeFrag"
  | "grenadeFlash"
  | "grenadeSmoke"
  | "grenadeThrow"
  | "grenadeBounce"
  | "bombDefuseStart"
  | "bombDefuseTick"
  | "bombDefused"
  | "footstep";

/**
 * High-impact tactical FPS audio engine with:
 * - Studio-enhanced recorded firearm & foley sprites (0 oscillators on recorded weapons/foley)
 * - Parallel outdoor/courtyard convolution reverb & soft-clip punch bus
 * - Authentic CS:GO flashbang audio: high-SPL bang + ear-occlusion low-pass muffle bus + dual-detuned tinnitus ringing
 * - Zero-allocation pre-cached noise/debris buffers & bounded voice management
 */
export class StrikeAudio {
  private ctx: AudioContext | null = null;
  private voices = new Set<{ stop: () => void }>();
  private masterGain: GainNode | null = null;
  private worldBus: GainNode | null = null;
  private muffleFilter: BiquadFilterNode | null = null;
  private muffleGain: GainNode | null = null;
  private reverbInput: GainNode | null = null;
  private reverbNode: ConvolverNode | null = null;
  private weaponPunchShaper: WaveShaperNode | null = null;
  private weaponPunchBus: GainNode | null = null;
  private noiseBuffers: CachedNoiseBuffers | null = null;
  private activeTinnitusStop: (() => void) | null = null;
  private samples = new StrikeSampleBank();
  private reloadVoices = new Set<{ stop: () => void }>();
  private _volume = 0.45;
  private stepIndex = 0;
  private announcements = new Set<SpeechSynthesisUtterance>();

  // Current listener pose for 360 spatial calculation
  private listenerPos: Vec3 = { x: 0, y: 1.62, z: 0 };
  private listenerYaw = 0; // Radians, 0 = forward along +Z

  get volume() {
    return this._volume;
  }

  set volume(value: number) {
    this._volume = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setValueAtTime(this._volume > 0 ? 1 : 0, this.ctx.currentTime);
    }
    if (this._volume === 0) {
      this.cancelReload();
      this.clearFlashEffect();
    }
  }

  cancelReload() {
    for (const voice of this.reloadVoices) voice.stop();
    this.reloadVoices.clear();
  }

  reload(weapon: WeaponId, duration = WEAPONS[weapon].reload) {
    this.cancelReload();
    if (weapon === "knife" || !this.ctx || this.ctx.state !== "running" || this.volume <= 0) return;
    const parts = [
      ["reload-out", 0.02],
      ["reload-in", 0.58],
      ["reload-bolt", 0.86],
    ] as const;
    if (!parts.every(([id]) => this.samples.get(id))) {
      this.play("reload");
      return;
    }
    for (const [id, fraction] of parts) {
      this.sample(
        id,
        undefined,
        0.72,
        1,
        this.ctx.currentTime + Math.max(0, Math.min(Math.max(0.3, duration) * fraction, duration - 0.3)),
        true,
        0.1,
      );
    }
  }

  footstep(material: StepSurface = "concrete", loudness = 0.65, position?: Vec3) {
    const id = `step-${material}-${this.stepIndex++ % 4}` as SampleId;
    if (this.voices.size >= 24) return;
    if (!this.sample(id, position, 0.3 * loudness, 0.96 + Math.random() * 0.08, undefined, false, 0.06)) {
      this.play("footstep", 0, position);
    }
  }

  private sample(
    id: ExtendedSampleId,
    position?: Vec3,
    level = 1,
    rate = 1,
    when?: number,
    reload = false,
    reverbSend = 0,
    maxDistance = 80,
    punchy = false,
  ) {
    const ctx = this.ctx;
    const clip = this.samples.get(id);
    if (!ctx || ctx.state !== "running" || this.volume <= 0 || this.voices.size >= 32 || !clip) return false;
    const spatial = this.create3DNode(position, undefined, maxDistance, punchy, reverbSend);
    if (!spatial.audible) {
      spatial.cleanup();
      return true;
    }
    const source = ctx.createBufferSource();
    const gain = ctx.createGain();
    source.buffer = clip.buffer;
    source.playbackRate.value = rate;
    gain.gain.value = this.volume * level;
    source.connect(gain);
    gain.connect(spatial.input);

    let ended = false;
    const entry = {
      stop: () => {
        try {
          source.stop();
        } catch {}
        finish();
      },
    };
    const finish = () => {
      if (ended) return;
      ended = true;
      this.voices.delete(entry);
      this.reloadVoices.delete(entry);
      try {
        source.disconnect();
        gain.disconnect();
      } catch {}
      spatial.cleanup();
    };
    source.onended = finish;
    this.voices.add(entry);
    if (reload) this.reloadVoices.add(entry);
    source.start(when ?? ctx.currentTime, clip.offset, clip.duration);
    return true;
  }

  updateListener(pos: Vec3, yaw: number) {
    this.listenerPos.x = pos.x;
    this.listenerPos.y = pos.y;
    this.listenerPos.z = pos.z;
    this.listenerYaw = yaw;
  }

  announce(message: string) {
    if (!this.ctx || this.volume <= 0 || typeof speechSynthesis === "undefined") return;
    try {
      const speech = new SpeechSynthesisUtterance(message);
      speech.lang = "tr-TR";
      speech.volume = Math.min(1, this.volume * 1.2);
      speech.rate = 1.05;
      speech.onend = speech.onerror = () => this.announcements.delete(speech);
      this.announcements.add(speech);
      speechSynthesis.speak(speech);
    } catch {}
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        this.ctx = new AudioCtx();

        // Master output chain: [worldBus -> muffleFilter -> muffleGain] + [post-muffle tinnitus] -> masterGain -> limiter -> destination
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.setValueAtTime(this.volume > 0 ? 1 : 0, this.ctx.currentTime);

        const limiter = this.ctx.createDynamicsCompressor();
        limiter.threshold.value = -5;
        limiter.knee.value = 10;
        limiter.ratio.value = 8;
        limiter.attack.value = 0.002;
        limiter.release.value = 0.11;

        this.masterGain.connect(limiter);
        limiter.connect(this.ctx.destination);

        // World bus with CS:GO flashbang ear-occlusion lowpass filter & volume ducking
        this.worldBus = this.ctx.createGain();
        this.muffleFilter = this.ctx.createBiquadFilter();
        this.muffleFilter.type = "lowpass";
        this.muffleFilter.frequency.setValueAtTime(20000, this.ctx.currentTime);
        this.muffleFilter.Q.value = 0.7;

        this.muffleGain = this.ctx.createGain();
        this.muffleGain.gain.setValueAtTime(1, this.ctx.currentTime);

        this.worldBus.connect(this.muffleFilter);
        this.muffleFilter.connect(this.muffleGain);
        this.muffleGain.connect(this.masterGain);

        // Shared soft-clipper bus for punchy realistic firearm attack
        this.weaponPunchBus = this.ctx.createGain();
        this.weaponPunchShaper = this.ctx.createWaveShaper();
        this.weaponPunchShaper.curve = createSaturationCurve(18);
        this.weaponPunchShaper.oversample = "2x";
        const punchOut = this.ctx.createGain();
        punchOut.gain.value = 0.92;
        this.weaponPunchBus.connect(this.weaponPunchShaper);
        this.weaponPunchShaper.connect(punchOut);
        punchOut.connect(this.worldBus);

        // Parallel tactical courtyard convolution reverb (routes into worldBus so flashbangs muffle reverb too!)
        try {
          if (typeof this.ctx.createConvolver === "function") {
            this.reverbInput = this.ctx.createGain();
            this.reverbNode = this.ctx.createConvolver();
            this.reverbNode.buffer = buildTacticalImpulseResponse(this.ctx);
            const reverbReturn = this.ctx.createGain();
            reverbReturn.gain.value = 0.42;
            this.reverbInput.connect(this.reverbNode);
            this.reverbNode.connect(reverbReturn);
            reverbReturn.connect(this.worldBus);
          }
        } catch {}

        // Pre-allocate cached noise & debris buffers once (zero runtime allocation)
        this.noiseBuffers = createCachedNoiseBuffers(this.ctx);
      }
      void this.samples.load(this.ctx);
      if (this.ctx.state === "suspended") {
        void this.ctx.resume().catch(() => {});
      }
    } catch {}
  }

  /**
   * Builds an authentic 360 spatial audio bus routed into the worldBus (so CS:GO flashbang muffling affects all world SFX).
   */
  private create3DNode(
    sourcePos?: Vec3,
    blastRange?: number,
    maxDistance = 80,
    punchy = false,
    reverbSend = 0,
  ): {
    input: AudioNode;
    distGain: number;
    distance: number;
    audible: boolean;
    cleanup: () => void;
  } {
    const ctx = this.ctx!;
    const bus = ctx.createGain();
    const targetBus = (punchy && this.weaponPunchBus) || this.worldBus || this.masterGain || ctx.destination;

    const spatial = computeSpatialAudio(sourcePos, this.listenerPos, this.listenerYaw, maxDistance, blastRange);

    if (!sourcePos) {
      bus.connect(targetBus);
      let wetGain: GainNode | null = null;
      if (reverbSend > 0 && this.reverbInput) {
        wetGain = ctx.createGain();
        wetGain.gain.value = reverbSend;
        bus.connect(wetGain);
        wetGain.connect(this.reverbInput);
      }
      return {
        input: bus,
        distGain: 1,
        distance: 0,
        audible: true,
        cleanup: () => {
          try {
            bus.disconnect();
            wetGain?.disconnect();
          } catch {}
        },
      };
    }

    if (!spatial.audible) {
      return {
        input: bus,
        distGain: 0,
        distance: spatial.distance,
        audible: false,
        cleanup: () => {
          try {
            bus.disconnect();
          } catch {}
        },
      };
    }

    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.setValueAtTime(spatial.lowpassHz, ctx.currentTime);

    let panner: StereoPannerNode | GainNode;
    if (typeof ctx.createStereoPanner === "function") {
      const sp = ctx.createStereoPanner();
      sp.pan.setValueAtTime(spatial.pan, ctx.currentTime);
      panner = sp;
    } else {
      panner = ctx.createGain();
    }

    const localGain = ctx.createGain();
    localGain.gain.setValueAtTime(spatial.gain, ctx.currentTime);

    bus.connect(filter);
    filter.connect(panner);
    panner.connect(localGain);
    localGain.connect(targetBus);

    // Distant sounds have naturally higher outdoor reverberation ratio
    let wetGain: GainNode | null = null;
    if (reverbSend > 0 && this.reverbInput) {
      wetGain = ctx.createGain();
      const distReverbBoost = Math.min(0.85, reverbSend * (1 + (spatial.distance / Math.max(10, maxDistance)) * 0.9));
      wetGain.gain.value = distReverbBoost;
      localGain.connect(wetGain);
      wetGain.connect(this.reverbInput);
    }

    return {
      input: bus,
      distGain: spatial.gain,
      distance: spatial.distance,
      audible: true,
      cleanup: () => {
        try {
          bus.disconnect();
          filter.disconnect();
          panner.disconnect();
          localGain.disconnect();
          wetGain?.disconnect();
        } catch {}
      },
    };
  }

  /** Trigger authentic CS:GO flashbang ear-ringing tinnitus & muffled hearing synchronized to blind duration */
  triggerFlashblind(blindDurationSec: number, distanceMeters = 4) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || this.volume <= 0) return;
    const params = computeFlashbangAcoustics(blindDurationSec, distanceMeters);
    const now = ctx.currentTime;

    // 1. World Audio Hearing Occlusion (CS:GO "ears blown out" low-pass muffle + ducking)
    if (this.muffleFilter && this.muffleGain && params.muffleRecoverSec > 0) {
      try {
        this.muffleFilter.frequency.cancelScheduledValues(now);
        this.muffleFilter.frequency.setValueAtTime(Math.max(220, this.muffleFilter.frequency.value), now);
        this.muffleFilter.frequency.exponentialRampToValueAtTime(Math.max(240, params.muffleCutoffHz), now + 0.025);
        this.muffleFilter.frequency.setValueAtTime(Math.max(240, params.muffleCutoffHz), now + params.muffleHoldSec);
        this.muffleFilter.frequency.exponentialRampToValueAtTime(20000, now + params.muffleRecoverSec);

        this.muffleGain.gain.cancelScheduledValues(now);
        this.muffleGain.gain.setValueAtTime(Math.max(0.1, this.muffleGain.gain.value), now);
        this.muffleGain.gain.linearRampToValueAtTime(params.worldDuckGain, now + 0.02);
        this.muffleGain.gain.setValueAtTime(params.worldDuckGain, now + params.muffleHoldSec);
        this.muffleGain.gain.linearRampToValueAtTime(1, now + params.muffleRecoverSec);
      } catch {}
    }

    if (params.tinnitusGain <= 0 || params.tinnitusTotalSec <= 0) return;

    // Replace any active tinnitus smoothly when re-flashed (just like CS:GO double-flash)
    this.stopActiveTinnitus();

    const dest = this.masterGain || ctx.destination;
    const ringGain = ctx.createGain();
    const peak = this.volume * params.tinnitusGain;

    // Iconic CS:GO dual-detuned high-pitched tinnitus (~2785 Hz + 2796 Hz subtle organic beat + faint 5570 Hz air partial)
    const osc1 = ctx.createOscillator();
    const osc2 = ctx.createOscillator();
    const oscHarm = ctx.createOscillator();
    const harmGain = ctx.createGain();

    osc1.type = "sine";
    osc2.type = "sine";
    oscHarm.type = "sine";

    osc1.frequency.setValueAtTime(params.tinnitusFreqHz, now);
    osc2.frequency.setValueAtTime(params.tinnitusDetuneHz, now);
    oscHarm.frequency.setValueAtTime(params.tinnitusFreqHz * 2, now);
    // Subtle downward pitch relaxation as ears recover (~1.2% drop)
    osc1.frequency.linearRampToValueAtTime(params.tinnitusFreqHz * 0.988, now + params.tinnitusTotalSec);
    osc2.frequency.linearRampToValueAtTime(params.tinnitusDetuneHz * 0.988, now + params.tinnitusTotalSec);

    harmGain.gain.value = 0.09;

    const g1 = ctx.createGain();
    const g2 = ctx.createGain();
    g1.gain.value = 0.62;
    g2.gain.value = 0.38;

    ringGain.gain.setValueAtTime(0.0001, now);
    ringGain.gain.linearRampToValueAtTime(peak, now + 0.022);
    ringGain.gain.setValueAtTime(peak * 0.94, now + params.tinnitusHoldSec);
    ringGain.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak * 0.16), now + params.tinnitusTotalSec * 0.78);
    ringGain.gain.exponentialRampToValueAtTime(0.0001, now + params.tinnitusTotalSec);

    osc1.connect(g1);
    osc2.connect(g2);
    oscHarm.connect(harmGain);
    g1.connect(ringGain);
    g2.connect(ringGain);
    harmGain.connect(ringGain);
    ringGain.connect(dest);

    let stopped = false;
    const cleanup = () => {
      if (stopped) return;
      stopped = true;
      if (this.activeTinnitusStop === stopFn) this.activeTinnitusStop = null;
      this.voices.delete(voiceEntry);
      try {
        osc1.disconnect();
        osc2.disconnect();
        oscHarm.disconnect();
        g1.disconnect();
        g2.disconnect();
        harmGain.disconnect();
        ringGain.disconnect();
      } catch {}
    };
    const stopFn = () => {
      if (stopped) return;
      try {
        const t = ctx.currentTime;
        ringGain.gain.cancelScheduledValues(t);
        ringGain.gain.setValueAtTime(Math.max(0.0001, ringGain.gain.value), t);
        ringGain.gain.exponentialRampToValueAtTime(0.0001, t + 0.04);
        osc1.stop(t + 0.05);
        osc2.stop(t + 0.05);
        oscHarm.stop(t + 0.05);
      } catch {
        cleanup();
      }
    };
    const voiceEntry = { stop: stopFn };
    this.voices.add(voiceEntry);
    this.activeTinnitusStop = stopFn;

    osc1.onended = cleanup;
    osc1.start(now);
    osc2.start(now);
    oscHarm.start(now);
    osc1.stop(now + params.tinnitusTotalSec + 0.03);
    osc2.stop(now + params.tinnitusTotalSec + 0.03);
    oscHarm.stop(now + params.tinnitusTotalSec + 0.03);
  }

  private stopActiveTinnitus() {
    if (this.activeTinnitusStop) {
      const stop = this.activeTinnitusStop;
      this.activeTinnitusStop = null;
      stop();
    }
  }

  /** Immediately clear flashbang ringing & hearing muffle (e.g. on death/respawn/mute) */
  clearFlashEffect() {
    this.stopActiveTinnitus();
    if (this.ctx && this.muffleFilter && this.muffleGain) {
      const now = this.ctx.currentTime;
      try {
        this.muffleFilter.frequency.cancelScheduledValues(now);
        this.muffleFilter.frequency.setValueAtTime(20000, now);
        this.muffleGain.gain.cancelScheduledValues(now);
        this.muffleGain.gain.setValueAtTime(1, now);
      } catch {}
    }
  }

  grenadeThrow(kind: GrenadeKind, position?: Vec3) {
    this.play("grenadeThrow", kind === "flash" ? 1 : kind === "frag" ? 0.5 : 0, position);
  }

  grenadeBounce(kind: GrenadeKind, position?: Vec3, intensity = 0.7) {
    this.play("grenadeBounce", Math.max(0.15, Math.min(1, intensity)) + (kind === "flash" ? 0.2 : 0), position);
  }

  grenade(kind: GrenadeKind, position: Vec3, flashBlindSec = 0) {
    const sounds = { frag: "grenadeFrag", flash: "grenadeFlash", smoke: "grenadeSmoke" } as const;
    if (kind === "flash" && flashBlindSec > 0) {
      const dist = Math.hypot(
        position.x - this.listenerPos.x,
        position.y - this.listenerPos.y,
        position.z - this.listenerPos.z,
      );
      this.play("grenadeFlash", Math.min(1, flashBlindSec / 3.2), position);
      this.triggerFlashblind(flashBlindSec, dist);
      return;
    }
    this.play(sounds[kind], 0, position);
  }

  play(kind: AudioKind, urgency = 0, sourcePos?: Vec3) {
    const ctx = this.ctx;
    if (!ctx || ctx.state !== "running" || this.volume === 0 || this.voices.size >= 32) return;

    // Studio-enhanced recorded weapon playback (1 BufferSourceNode, 0 Oscillators!)
    if (kind in WEAPON_AUDIO_PROFILES) {
      const profile = WEAPON_AUDIO_PROFILES[kind as WeaponId];
      const jitter = 1 + (Math.random() * 2 - 1) * profile.pitchJitter;
      const slot: ExtendedSampleId =
        profile.slot === "lmg" && !this.samples.get("lmg")
          ? "rifle"
          : profile.slot === "railgun" && !this.samples.get("railgun")
            ? "sniper"
            : profile.slot;
      if (
        this.sample(
          slot,
          sourcePos,
          profile.gain,
          profile.rate * jitter,
          undefined,
          false,
          profile.reverbSend,
          profile.maxDistance,
          kind !== "knife",
        )
      ) {
        return;
      }
    }

    const t0 = ctx.currentTime;
    const blastRange =
      kind === "bombExplode"
        ? 85
        : kind === "grenadeFrag"
          ? 62
          : kind === "grenadeFlash"
            ? 52
            : kind === "grenadeSmoke"
              ? 36
              : kind === "grenadeBounce"
                ? 26
                : undefined;
    const reverbAmount =
      kind === "bombExplode"
        ? 0.72
        : kind === "grenadeFrag"
          ? 0.58
          : kind === "grenadeFlash"
            ? 0.48
            : kind === "grenadeSmoke"
              ? 0.25
              : 0.12;
    const { input, audible, cleanup } = this.create3DNode(sourcePos, blastRange, 80, false, reverbAmount);
    if (!audible) {
      cleanup();
      return;
    }

    const voiceEntry = { stop: () => cleanup() };
    this.voices.add(voiceEntry);
    const finish = (duration: number) => {
      setTimeout(() => {
        this.voices.delete(voiceEntry);
        cleanup();
      }, (duration + 0.12) * 1000);
    };

    // =========================================================================
    // 1. GRENADE PIN PULL / THROW FOLEY
    // =========================================================================
    if (kind === "grenadeThrow") {
      const vol = this.volume * 0.45;
      // Metallic ring pull click + safety spoon ping
      this.playMetallicPing(input, t0, 4800, 6200, 0.045, vol * 0.65);
      this.playCachedNoise(input, "white", t0 + 0.025, 0.075, 5200, 1400, vol * 0.42, "bandpass");
      this.playMetallicPing(input, t0 + 0.085, 3100, 2100, 0.038, vol * 0.55);
      finish(0.22);
      return;
    }

    // =========================================================================
    // 2. GRENADE METALLIC CANISTER BOUNCE CLINK (CS:GO concrete bounce)
    // =========================================================================
    if (kind === "grenadeBounce") {
      const vol = this.volume * Math.min(0.42, 0.18 + urgency * 0.22);
      const isFlash = urgency > 1.05;
      const baseHz = isFlash ? 2950 : 2150;
      this.playMetallicPing(input, t0, baseHz + Math.random() * 240, baseHz * 0.92, 0.07, vol);
      this.playMetallicPing(input, t0 + 0.004, baseHz * 1.58, baseHz * 1.44, 0.055, vol * 0.55);
      this.playCachedNoise(input, "pink", t0, 0.035, 3400, 700, vol * 0.45, "bandpass");
      finish(0.14);
      return;
    }

    // =========================================================================
    // 3. RELOAD AUDIO (Fallback tactical mechanical foley)
    // =========================================================================
    if (kind === "reload") {
      const vol = this.volume * 0.46;
      this.playMechanicalClick(input, t0, 1950, 440, 0.04, vol * 0.95);
      this.playCachedNoise(input, "white", t0 + 0.03, 0.05, 4200, 1200, vol * 0.4, "bandpass");
      this.playMechanicalClick(input, t0 + 0.42, 720, 190, 0.08, vol * 0.78);
      this.playMechanicalClick(input, t0 + 0.48, 2400, 920, 0.05, vol * 1.05);
      this.playMechanicalClick(input, t0 + 0.82, 1500, 360, 0.05, vol * 0.9);
      this.playMechanicalClick(input, t0 + 0.91, 3100, 680, 0.07, vol * 1.15);
      finish(1.1);
      return;
    }

    // =========================================================================
    // 4. CS:GO AUTHENTIC C4 BEEP (Sharp resonant piezo double-harmonic)
    // =========================================================================
    if (kind === "bombTick") {
      const pitch = 3420 + Math.min(1, Math.max(0, urgency)) * 280;
      const vol = this.volume * 0.34;
      const osc = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gain = ctx.createGain();
      const g2 = ctx.createGain();
      osc.type = "sine";
      osc2.type = "triangle";
      osc.frequency.setValueAtTime(pitch, t0);
      osc2.frequency.setValueAtTime(pitch * 1.003, t0);
      g2.gain.value = 0.22;
      gain.gain.setValueAtTime(0.0001, t0);
      gain.gain.linearRampToValueAtTime(vol, t0 + 0.003);
      gain.gain.setValueAtTime(vol * 0.92, t0 + 0.058);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.078);
      osc.connect(gain);
      osc2.connect(g2);
      g2.connect(gain);
      gain.connect(input);
      osc.start(t0);
      osc2.start(t0);
      osc.stop(t0 + 0.085);
      osc2.stop(t0 + 0.085);
      finish(0.11);
      return;
    }

    // =========================================================================
    // 5. BOMB PLANT AUDIO (C4 7355608 Keypad + Arming Beep)
    // =========================================================================
    if (kind === "bombPlant") {
      const notes = [1840, 2120, 2480, 3180, 3520];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const pt = t0 + idx * 0.06;
        osc.type = "triangle";
        osc.frequency.setValueAtTime(freq, pt);
        gain.gain.setValueAtTime(this.volume * 0.24, pt);
        gain.gain.exponentialRampToValueAtTime(0.0001, pt + 0.052);
        osc.connect(gain);
        gain.connect(input);
        osc.start(pt);
        osc.stop(pt + 0.058);
      });
      this.playMechanicalClick(input, t0 + 0.34, 920, 180, 0.1, this.volume * 0.42);
      finish(0.5);
      return;
    }

    // =========================================================================
    // 6. BOMB DEFUSE AUDIO (Kit Latch + Wire Snip + Confirm Chime)
    // =========================================================================
    if (kind === "bombDefuseStart") {
      this.playMetallicPing(input, t0, 3600, 1450, 0.045, this.volume * 0.5);
      this.playMechanicalClick(input, t0 + 0.055, 1180, 360, 0.075, this.volume * 0.38);
      finish(0.2);
      return;
    }

    if (kind === "bombDefuseTick") {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(1650 + Math.random() * 260, t0);
      gain.gain.setValueAtTime(this.volume * 0.13, t0);
      gain.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.042);
      osc.connect(gain);
      gain.connect(input);
      osc.start(t0);
      osc.stop(t0 + 0.048);
      finish(0.06);
      return;
    }

    if (kind === "bombDefused") {
      this.playMetallicPing(input, t0, 2900, 1100, 0.06, this.volume * 0.52);
      [980, 1480].forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const pt = t0 + 0.075 + idx * 0.1;
        osc.type = "sine";
        osc.frequency.setValueAtTime(freq, pt);
        gain.gain.setValueAtTime(this.volume * 0.3, pt);
        gain.gain.exponentialRampToValueAtTime(0.0001, pt + 0.24);
        osc.connect(gain);
        gain.connect(input);
        osc.start(pt);
        osc.stop(pt + 0.27);
      });
      finish(0.5);
      return;
    }

    // =========================================================================
    // 7. REALISTIC GRENADE DETONATIONS (HE FRAG / CS:GO FLASHBANG / SMOKE)
    // =========================================================================
    if (kind === "grenadeFrag") {
      const vol = this.volume;
      // Layer 1: Violent supersonic detonation crack (0-55ms)
      this.playCachedNoise(input, "white", t0, 0.075, 11500, 1600, vol * 1.15, "lowpass");
      // Layer 2: Chest-rattling sub-bass pressure wave (145 Hz -> 26 Hz)
      this.playSubPunch(input, t0, 145, 26, 0.52, vol * 0.95, "sine");
      this.playSubPunch(input, t0, 260, 44, 0.28, vol * 0.52, "triangle");
      // Layer 3: Rolling explosive mid/low blast roar
      this.playCachedNoise(input, "pink", t0 + 0.018, 0.95, 2200, 110, vol * 1.05, "lowpass");
      // Layer 4: Flying shrapnel metallic ping + cascading concrete/gravel debris scatter
      this.playMetallicPing(input, t0 + 0.01, 3400, 980, 0.09, vol * 0.32);
      this.playCachedNoise(input, "debris", t0 + 0.11, 1.15, 5800, 900, vol * 0.62, "bandpass");
      finish(1.38);
      return;
    }

    if (kind === "grenadeFlash") {
      const vol = this.volume;
      // Authentic CS:GO Flashbang Detonation:
      // 1. Razor-sharp high-SPL concussive magnesium/flash crack (explosive 0-65ms snap)
      this.playCachedNoise(input, "white", t0, 0.068, 16500, 2600, vol * 1.28, "lowpass");
      // 2. Signature hollow metallic canister burst ring (CS:GO crisp bright "PAANG!")
      this.playMetallicPing(input, t0, 3950, 1520, 0.11, vol * 0.56);
      this.playMetallicPing(input, t0 + 0.005, 6200, 2900, 0.075, vol * 0.38);
      // 3. Tight concussive air-pressure slap (fast punchy thump, NOT muddy HE rumble)
      this.playSubPunch(input, t0, 225, 58, 0.14, vol * 0.72, "sine");
      // 4. Short crisp outdoor courtyard crack tail
      this.playCachedNoise(input, "pink", t0 + 0.025, 0.34, 4600, 680, vol * 0.52, "lowpass");
      finish(0.48);
      return;
    }

    if (kind === "grenadeSmoke") {
      const vol = this.volume;
      // 1. Fuse cap pop + metallic valve opening click
      this.playSubPunch(input, t0, 240, 82, 0.09, vol * 0.45, "sine");
      this.playMetallicPing(input, t0, 2800, 1400, 0.06, vol * 0.34);
      // 2. High-pressure gas burst opening
      this.playCachedNoise(input, "white", t0 + 0.02, 0.36, 7200, 1900, vol * 0.65, "bandpass");
      // 3. Dense billowing smoke vent hiss tail (smooth attack + sustained exhale)
      this.playSmokeHiss(input, t0 + 0.08, 1.75, vol * 0.44);
      finish(1.95);
      return;
    }

    // =========================================================================
    // 8. C4 BOMB EXPLOSION (Colossal Multi-Stage Seismic Blast + Debris)
    // =========================================================================
    if (kind === "bombExplode") {
      const vol = this.volume;
      // Instant blinding shock crack
      this.playCachedNoise(input, "white", t0, 0.14, 13000, 1400, vol * 1.2, "lowpass");
      // Colossal earthquake sub-bass pressure drop
      this.playSubPunch(input, t0, 165, 20, 2.25, vol * 0.92, "sine");
      this.playSubPunch(input, t0, 380, 34, 0.85, vol * 0.52, "triangle");
      // Massive broadband fireball roar
      this.playCachedNoise(input, "pink", t0 + 0.03, 2.45, 3200, 85, vol * 0.95, "lowpass");
      // Heavy structural concrete & metal debris fallout
      this.playCachedNoise(input, "debris", t0 + 0.22, 1.38, 4800, 650, vol * 0.68, "bandpass");
      finish(2.65);
      return;
    }

    // =========================================================================
    // 9. CS:GO AUTHENTIC HEADSHOT HELMET "DINK!" & BODY HIT THUD
    // =========================================================================
    if (kind === "headshot") {
      const vol = this.volume;
      // Authentic CS:GO helmet dink: crisp dual-resonant metallic ping + sharp armor crack!
      this.playMetallicPing(input, t0, 2420, 2280, 0.13, vol * 0.42);
      this.playMetallicPing(input, t0 + 0.002, 3860, 3620, 0.095, vol * 0.32);
      this.playCachedNoise(input, "white", t0, 0.038, 7800, 1900, vol * 0.46, "bandpass");
      this.playSubPunch(input, t0, 290, 95, 0.06, vol * 0.28, "triangle");
      finish(0.2);
      return;
    }

    if (kind === "hit") {
      const vol = this.volume;
      // Crisp tactical kevlar/body impact thud + sharp tick
      this.playSubPunch(input, t0, 220, 68, 0.065, vol * 0.32, "sine");
      this.playCachedNoise(input, "pink", t0, 0.042, 3400, 620, vol * 0.34, "lowpass");
      finish(0.11);
      return;
    }

    if (kind === "damage") {
      const vol = this.volume;
      this.playSubPunch(input, t0, 155, 42, 0.16, vol * 0.36, "sawtooth");
      this.playCachedNoise(input, "pink", t0, 0.09, 1800, 280, vol * 0.34, "lowpass");
      finish(0.22);
      return;
    }

    if (kind === "footstep") {
      this.playCachedNoise(input, "pink", t0, 0.065, 950, 180, this.volume * 0.16, "lowpass");
      finish(0.1);
      return;
    }

    if (kind === "death") {
      const vol = this.volume;
      this.playSubPunch(input, t0, 125, 28, 0.34, vol * 0.36, "triangle");
      this.playCachedNoise(input, "pink", t0, 0.24, 1400, 190, vol * 0.28, "lowpass");
      finish(0.4);
      return;
    }

    // =========================================================================
    // 10. FALLBACK PROCEDURAL GUNSHOT (while MP3 sprite is loading)
    // =========================================================================
    this.synthesizeGunshot(input, kind as WeaponId, t0);
    finish(0.65);
  }

  private synthesizeGunshot(dest: AudioNode, weapon: WeaponId, t0: number) {
    const specs: Record<
      WeaponId,
      { crackHz: number; thump0: number; thump1: number; dur: number; bodyHz: number; amp: number }
    > = {
      rifle: { crackHz: 7200, thump0: 175, thump1: 48, dur: 0.34, bodyHz: 3400, amp: 0.65 },
      carbine: { crackHz: 8400, thump0: 205, thump1: 58, dur: 0.29, bodyHz: 4100, amp: 0.6 },
      smg: { crackHz: 6800, thump0: 245, thump1: 76, dur: 0.22, bodyHz: 3200, amp: 0.5 },
      sniper: { crackHz: 10200, thump0: 140, thump1: 28, dur: 0.62, bodyHz: 4800, amp: 0.92 },
      railgun: { crackHz: 12000, thump0: 110, thump1: 24, dur: 0.68, bodyHz: 6200, amp: 0.95 },
      shotgun: { crackHz: 5400, thump0: 126, thump1: 36, dur: 0.48, bodyHz: 2600, amp: 0.85 },
      lmg: { crackHz: 6900, thump0: 158, thump1: 44, dur: 0.38, bodyHz: 3300, amp: 0.72 },
      pistol: { crackHz: 8200, thump0: 235, thump1: 72, dur: 0.21, bodyHz: 3900, amp: 0.52 },
      knife: { crackHz: 3200, thump0: 380, thump1: 160, dur: 0.14, bodyHz: 2200, amp: 0.35 },
    };
    const spec = specs[weapon] || specs.rifle;
    const vol = this.volume * spec.amp;

    if (weapon === "knife") {
      this.playCachedNoise(dest, "white", t0, 0.13, 3800, 620, vol * 0.65, "bandpass");
      this.playMetallicPing(dest, t0 + 0.015, 4200, 2600, 0.06, vol * 0.25);
      return;
    }

    this.playSubPunch(dest, t0, spec.thump0, spec.thump1, spec.dur * 0.55, vol * 0.88, "sine");
    this.playCachedNoise(dest, "white", t0, 0.032, spec.crackHz, 1200, vol * 1.0, "lowpass");
    this.playCachedNoise(dest, "pink", t0 + 0.01, spec.dur, spec.bodyHz, 140, vol * 0.82, "lowpass");
    this.playMetallicPing(dest, t0 + 0.032, 2800, 1200, 0.035, vol * 0.25);
  }

  private playSubPunch(
    dest: AudioNode,
    time: number,
    startFreq: number,
    endFreq: number,
    dur: number,
    gainLevel: number,
    wave: OscillatorType = "sine",
  ) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = wave;
      osc.frequency.setValueAtTime(Math.max(20, startFreq), time);
      osc.frequency.exponentialRampToValueAtTime(Math.max(18, endFreq), time + dur);
      gain.gain.setValueAtTime(Math.max(0.0001, gainLevel), time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    } catch {}
  }

  private playMetallicPing(
    dest: AudioNode,
    time: number,
    startFreq: number,
    endFreq: number,
    dur: number,
    gainLevel: number,
  ) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(Math.max(120, endFreq), time + dur);
      filter.type = "bandpass";
      filter.frequency.setValueAtTime(startFreq * 0.95, time);
      filter.Q.value = 3.2;
      gain.gain.setValueAtTime(Math.max(0.0001, gainLevel), time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.02);
    } catch {}
  }

  private playMechanicalClick(
    dest: AudioNode,
    time: number,
    startFreq: number,
    endFreq: number,
    dur: number,
    gainLevel: number,
  ) {
    const ctx = this.ctx;
    if (!ctx) return;
    try {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(startFreq, time);
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), time + dur);
      gain.gain.setValueAtTime(Math.max(0.0001, gainLevel), time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + dur);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(time);
      osc.stop(time + dur + 0.015);
    } catch {}
  }

  private playCachedNoise(
    dest: AudioNode,
    kind: keyof CachedNoiseBuffers,
    time: number,
    duration: number,
    cutoffHigh: number,
    cutoffLow: number,
    gainLevel: number,
    filterType: BiquadFilterType = "lowpass",
  ) {
    const ctx = this.ctx;
    const buf = this.noiseBuffers?.[kind];
    if (!ctx || !buf) return;
    try {
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const maxOffset = Math.max(0, buf.duration - duration - 0.05);
      const offset = kind === "debris" ? 0 : Math.random() * maxOffset;

      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      filter.frequency.setValueAtTime(Math.max(80, cutoffHigh), time);
      filter.frequency.exponentialRampToValueAtTime(Math.max(60, cutoffLow), time + duration);
      if (filterType === "bandpass") filter.Q.value = 1.4;

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(Math.max(0.0001, gainLevel), time);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(dest);

      noise.start(time, offset, Math.min(duration + 0.02, buf.duration - offset));
    } catch {}
  }

  private playSmokeHiss(dest: AudioNode, time: number, duration: number, gainLevel: number) {
    const ctx = this.ctx;
    const buf = this.noiseBuffers?.white;
    if (!ctx || !buf) return;
    try {
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const filter = ctx.createBiquadFilter();
      filter.type = "bandpass";
      filter.Q.value = 1.2;
      filter.frequency.setValueAtTime(3400, time);
      filter.frequency.exponentialRampToValueAtTime(1150, time + duration);

      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, time);
      gain.gain.linearRampToValueAtTime(Math.max(0.0001, gainLevel), time + 0.14);
      gain.gain.setValueAtTime(Math.max(0.0001, gainLevel * 0.72), time + duration * 0.55);
      gain.gain.exponentialRampToValueAtTime(0.0001, time + duration);

      noise.connect(filter);
      filter.connect(gain);
      gain.connect(dest);
      noise.start(time, 0, Math.min(duration + 0.05, buf.duration));
    } catch {}
  }

  dispose() {
    this.cancelReload();
    this.clearFlashEffect();
    this.samples.dispose();
    for (const speech of this.announcements) speech.volume = 0;
    this.announcements.clear();
    for (const v of this.voices) {
      try {
        v.stop();
      } catch {}
    }
    this.voices.clear();
    this.noiseBuffers = null;
    this.reverbNode = null;
    this.reverbInput = null;
    this.weaponPunchShaper = null;
    this.weaponPunchBus = null;
    this.muffleFilter = null;
    this.muffleGain = null;
    this.worldBus = null;
    this.masterGain = null;
    void this.ctx?.close().catch(() => {});
    this.ctx = null;
  }
}
