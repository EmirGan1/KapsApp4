import type { FilmMusicMood, FilmSfxId } from '../shared/newYearDrawShow';

/**
 * Bundled CC0 1.0 recordings by Kenney (documented in public/audio/new-year-draw/LICENSE.md).
 * All short-film musical beds and foley cues are original procedural Web Audio synthesis
 * with zero external requests and zero copyrighted broadcast audio.
 */
export const DRAW_SOUNDS = {
  countdown: '/audio/new-year-draw/countdown.mp3',
  seal: '/audio/new-year-draw/seal.mp3',
  complete: '/audio/new-year-draw/complete.mp3',
  reveal: '/audio/new-year-draw/reveal.mp3',
} as const;
export type DrawSound = keyof typeof DRAW_SOUNDS;

export type DrawCinematicFx =
  | FilmSfxId
  | 'intro_swell'
  | 'wink_glint'
  | 'camera_whoosh'
  | 'table_activate'
  | 'finale_celebration';

export interface DrawAudioFrame {
  ceremony: string | null;
  status: 'waiting' | 'drawing' | 'completed';
  countdown: number;
  placed: number;
  elapsedMs: number;
}

/** Consume timeline changes even while muted/hidden; never replay missed boxes. */
export class DrawAudioTimeline {
  private previous: DrawAudioFrame | null = null;
  advance(frame: DrawAudioFrame, audible: boolean): DrawSound[] {
    const before = this.previous;
    this.previous = { ...frame };
    if (!audible || !frame.ceremony || frame.status === 'waiting') return [];
    if (!before || before.ceremony !== frame.ceremony) {
      // Joining a completed ceremony must be silent. A live countdown may tick.
      return frame.status === 'drawing' && frame.countdown > 0 ? ['countdown'] : [];
    }
    if (frame.elapsedMs < before.elapsedMs || frame.elapsedMs - before.elapsedMs > 1500) return [];
    if (before.status === 'drawing' && frame.status === 'completed') return ['complete'];
    if (frame.status !== 'drawing') return [];
    if (frame.countdown > 0 && before.countdown !== frame.countdown) return ['countdown'];
    if (frame.placed > before.placed) return ['seal'];
    return [];
  }
}

/**
 * Determines the exact ambient score mood at any timestamp in the 220s film,
 * including intentional brief silences for comedic beats and the winning shot flight.
 */
export function getScoreMoodAt(
  status: 'waiting' | 'drawing' | 'completed',
  elapsedMs: number
): FilmMusicMood {
  if (status !== 'drawing') return 'silence';
  // 00:00–00:03.6 music starts to swell, then clicks silent on freeze (03.6–09.2)
  if (elapsedMs < 3_600) return 'curiosity';
  if (elapsedMs < 9_200) return 'silence';
  if (elapsedMs < 18_000) return 'curiosity';

  // 00:18–00:42 Mission — pause briefly on "SONRA YAPARIM." (28.3–31.8)
  if (elapsedMs >= 28_300 && elapsedMs < 31_800) return 'silence';
  if (elapsedMs < 42_000) return 'playful_tension';

  // 00:42–01:12 IB Archive — deadpan silence beat before "Bunu daha önce duydum." (55.8–57.2)
  if (elapsedMs >= 55_800 && elapsedMs < 57_200) return 'silence';
  if (elapsedMs < 72_000) return 'playful_tension';

  // 01:12–01:50 Pendulum
  if (elapsedMs < 110_000) return 'rhythmic_concentration';

  // 01:50–02:34 Derby Dream — beat of near-silence while winning shot travels (140.4–141.7)
  if (elapsedMs >= 140_400 && elapsedMs < 141_700) return 'silence';
  if (elapsedMs < 154_000) return 'stadium_energy';

  // 02:34–03:00 Return — brief comedic silence after "Maç kaç kaç?" (160.4–161.8)
  if (elapsedMs >= 160_400 && elapsedMs < 161_800) return 'silence';
  if (elapsedMs < 180_000) return 'warm_return';

  // 03:00–03:11 Anticipation & 3-2-1
  if (elapsedMs < 191_000) return 'anticipation_swell';

  // 03:11–03:29 Box Sequence
  if (elapsedMs < 209_000) return 'box_rise';

  // 03:29–03:40 Finale
  return 'warm_finale';
}

/**
 * Decode bundled CC0 recordings once and synthesize cohesive short-film score beds
 * and foley cues on a single Web Audio AudioContext.
 */
export class NewYearDrawAudio {
  private context: AudioContext | null = null;
  private buffers = new Map<DrawSound, AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  private voices = new Set<AudioScheduledSourceNode>();
  private epoch = 0;

  // Lightweight procedural musical score scheduler (mood-driven, zero external fetches)
  private activeMood: FilmMusicMood = 'silence';
  private scoreTimer: ReturnType<typeof setInterval> | null = null;
  private scoreStep = 0;
  private scoreVolume = 0.5;

  private getNoiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.noiseBuffer && this.noiseBuffer.sampleRate === ctx.sampleRate) {
      return this.noiseBuffer;
    }
    const len = Math.floor(ctx.sampleRate * 2.5);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
    return buf;
  }

  async enable(): Promise<boolean> {
    const epoch = this.epoch;
    try {
      const Context =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return false;
      const context = (this.context ??= new Context());
      // Resume synchronously from user gesture before any fetch.
      const resumed = context.resume();
      await Promise.all([
        resumed,
        ...Object.entries(DRAW_SOUNDS).map(async ([cue, url]) => {
          if (this.buffers.has(cue as DrawSound)) return;
          const response = await fetch(url, { cache: 'force-cache' });
          if (!response.ok) throw new Error('Audio unavailable');
          const buffer = await context.decodeAudioData(await response.arrayBuffer());
          if (epoch === this.epoch) this.buffers.set(cue as DrawSound, buffer);
        }),
      ]);
      return epoch === this.epoch && context.state === 'running';
    } catch {
      return false;
    }
  }

  private registerNode(node: AudioScheduledSourceNode, cleanupNodes: AudioNode[]) {
    this.voices.add(node);
    node.onended = () => {
      this.voices.delete(node);
      for (const n of cleanupNodes) {
        try {
          n.disconnect();
        } catch {
          /* already disconnected */
        }
      }
    };
  }

  private triggerScoreStep() {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || this.activeMood === 'silence' || this.scoreVolume <= 0) {
      return;
    }
    const now = ctx.currentTime;
    const v = Math.max(0, Math.min(1, this.scoreVolume)) * 0.42;
    const step = this.scoreStep++;

    const playTone = (
      freq: number,
      dur: number,
      amp: number,
      type: OscillatorType = 'triangle',
      cutoff = 1600,
      attack = 0.03
    ) => {
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, now);
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(cutoff, now);
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, amp * v), now + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
      osc.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      this.registerNode(osc, [osc, filter, gain]);
      osc.start(now);
      osc.stop(now + dur + 0.04);
    };

    switch (this.activeMood) {
      case 'curiosity': {
        // Delicate celesta-like D major curiosity pattern
        const notes = [587.33, 739.99, 880.0, 659.25, 587.33, 440.0, 493.88, 659.25];
        playTone(notes[step % notes.length], 0.52, 0.14, 'sine', 2400, 0.015);
        if (step % 4 === 0) playTone(146.83, 1.35, 0.11, 'triangle', 520, 0.08);
        break;
      }
      case 'playful_tension': {
        // Light pizzicato school-broadcast caper pulse
        const pluck = [293.66, 349.23, 440.0, 392.0, 329.63, 392.0, 523.25, 440.0];
        playTone(pluck[step % pluck.length], 0.24, 0.16, 'triangle', 1450, 0.008);
        if (step % 2 === 0) {
          const bass = step % 4 === 0 ? 146.83 : 110.0;
          playTone(bass, 0.36, 0.14, 'sine', 420, 0.015);
        }
        break;
      }
      case 'rhythmic_concentration': {
        // Measured physics-lab brass tick & harmonic glass pad
        const tickFreq = step % 2 === 0 ? 660 : 523.25;
        playTone(tickFreq, 0.14, 0.1, 'sine', 1800, 0.005);
        if (step % 4 === 0) {
          playTone(220.0, 1.8, 0.12, 'triangle', 620, 0.16);
          playTone(329.63, 1.8, 0.08, 'sine', 900, 0.18);
        }
        break;
      }
      case 'stadium_energy': {
        // Heroic rhythmic stadium pulse + distant night crowd air
        const chords = [
          [146.83, 220.0, 293.66],
          [110.0, 220.0, 329.63],
          [123.47, 246.94, 369.99],
          [98.0, 196.0, 293.66],
        ];
        if (step % 4 === 0) {
          const chord = chords[Math.floor(step / 4) % chords.length];
          chord.forEach((f, idx) =>
            playTone(f, 1.75, idx === 0 ? 0.14 : 0.08, idx === 0 ? 'sawtooth' : 'triangle', 820, 0.12)
          );
        }
        playTone(step % 2 === 0 ? 110 : 146.83, 0.16, 0.11, 'sine', 340, 0.01);
        break;
      }
      case 'warm_return': {
        // Gentle warm homecoming chord progression (D - Bm7 - Gmaj7 - A)
        const prog = [
          [293.66, 369.99, 440.0],
          [246.94, 369.99, 440.0],
          [196.0, 293.66, 369.99],
          [220.0, 329.63, 440.0],
        ];
        if (step % 4 === 0) {
          const c = prog[Math.floor(step / 4) % prog.length];
          c.forEach((f) => playTone(f, 2.0, 0.095, 'sine', 1200, 0.22));
        }
        break;
      }
      case 'anticipation_swell': {
        // Restrained rising warm studio tension
        const base = 146.83 + Math.min(8, step) * 3.5;
        if (step % 2 === 0) {
          playTone(base, 0.95, 0.12, 'triangle', 680, 0.12);
          playTone(base * 2, 0.85, 0.075, 'sine', 1100, 0.14);
        }
        break;
      }
      case 'box_rise': {
        // Crisp uplifting arpeggio rising during the 18s box sealing
        const scale = [293.66, 369.99, 440.0, 587.33, 659.25, 739.99, 880.0, 1174.66];
        playTone(scale[step % scale.length], 0.28, 0.13, 'triangle', 2200, 0.01);
        if (step % 4 === 0) playTone(146.83, 1.2, 0.11, 'sine', 520, 0.05);
        break;
      }
      case 'warm_finale': {
        // Resolved, luminous D major 9 finale pad
        if (step % 4 === 0) {
          [146.83, 293.66, 369.99, 440.0, 659.25].forEach((f, idx) =>
            playTone(f, 2.4, idx === 0 ? 0.11 : 0.075, 'sine', 1400, 0.28)
          );
        }
        break;
      }
      default:
        break;
    }
  }

  setMusicMood(mood: FilmMusicMood, volume: number) {
    this.scoreVolume = Math.max(0, Math.min(1, volume));
    if (mood === this.activeMood && (mood === 'silence' || this.scoreTimer !== null)) {
      return;
    }
    this.activeMood = mood;
    if (this.scoreTimer) {
      clearInterval(this.scoreTimer);
      this.scoreTimer = null;
    }
    if (mood === 'silence' || !this.context || this.context.state !== 'running') {
      return;
    }
    const intervalMs =
      mood === 'playful_tension' || mood === 'box_rise'
        ? 380
        : mood === 'rhythmic_concentration'
        ? 520
        : mood === 'stadium_energy'
        ? 440
        : 540;
    this.triggerScoreStep();
    this.scoreTimer = setInterval(() => this.triggerScoreStep(), intervalMs);
  }

  play(cue: DrawSound, volume: number): boolean {
    const context = this.context;
    const buffer = this.buffers.get(cue);
    if (!context || context.state !== 'running' || !buffer || volume <= 0) return false;
    try {
      if (this.voices.size >= 14) this.voices.values().next().value?.stop();
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      const levels: Record<DrawSound, number> = {
        countdown: 0.65,
        seal: 0.34,
        complete: 0.68,
        reveal: 0.7,
      };
      gain.gain.value = Math.max(0, Math.min(1, volume)) * levels[cue];
      source.connect(gain);
      gain.connect(context.destination);
      this.registerNode(source, [source, gain]);
      source.start();
      return true;
    } catch {
      return false;
    }
  }

  /** Synthesize original short-film foley & cinematic cues cleanly on the shared AudioContext. */
  playFx(fx: DrawCinematicFx, volume: number): boolean {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || volume <= 0) return false;
    const v = Math.max(0, Math.min(1, volume));
    const now = ctx.currentTime;

    const connectToOut = (node: AudioNode, pan = 0) => {
      if (pan !== 0 && typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.setValueAtTime(Math.max(-1, Math.min(1, pan)), now);
        node.connect(panner);
        panner.connect(ctx.destination);
        return panner;
      }
      node.connect(ctx.destination);
      return null;
    };

    try {
      if (fx === 'ui_click_freeze') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(1180, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.045);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.18 * v, now + 0.005);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.06);
        osc.connect(gain);
        gain.connect(ctx.destination);
        this.registerNode(osc, [osc, gain]);
        osc.start(now);
        osc.stop(now + 0.07);
        return true;
      }

      if (fx === 'knock_left' || fx === 'knock_right') {
        const pan = fx === 'knock_left' ? -0.65 : 0.65;
        [0, 0.16].forEach((offset, idx) => {
          const start = now + offset;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(idx === 0 ? 185 : 210, start);
          osc.frequency.exponentialRampToValueAtTime(72, start + 0.07);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.28 * v, start + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.095);
          osc.connect(gain);
          const p = connectToOut(gain, pan);
          this.registerNode(osc, p ? [osc, gain, p] : [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.11);
        });
        return true;
      }

      if (fx === 'curtain_open' || fx === 'paper_walkway' || fx === 'camera_whoosh') {
        const noise = ctx.createBufferSource();
        noise.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.6;
        bp.frequency.setValueAtTime(280, now);
        bp.frequency.exponentialRampToValueAtTime(1150, now + 0.45);
        bp.frequency.exponentialRampToValueAtTime(340, now + 1.05);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.18 * v, now + 0.22);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
        noise.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);
        this.registerNode(noise, [noise, bp, gain]);
        noise.start(now);
        noise.stop(now + 1.15);
        return true;
      }

      if (fx === 'printer_chatter' || fx === 'printer_final_line') {
        const bursts = fx === 'printer_final_line' ? 4 : 12;
        const noiseBuf = this.getNoiseBuffer(ctx);
        for (let i = 0; i < bursts; i++) {
          const start = now + i * 0.065;
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.value = 4.5;
          bp.frequency.setValueAtTime(2200 + (i % 3) * 320, start);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, start);
          g.gain.exponentialRampToValueAtTime(0.12 * v, start + 0.005);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.045);
          src.connect(bp);
          bp.connect(g);
          g.connect(ctx.destination);
          this.registerNode(src, [src, bp, g]);
          src.start(start);
          src.stop(start + 0.055);
        }
        return true;
      }

      if (fx === 'rings_chime' || fx === 'symbols_lock_in' || fx === 'table_activate') {
        const notes = fx === 'rings_chime' ? [440, 554.37, 659.25] : [392.0, 493.88, 587.33, 783.99];
        notes.forEach((freq, idx) => {
          const start = now + idx * 0.11;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.14 * v, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.72);
          osc.connect(gain);
          gain.connect(ctx.destination);
          this.registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.75);
        });
        return true;
      }

      if (fx === 'desk_extend' || fx === 'mechanism_turn') {
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(fx === 'desk_extend' ? 125 : 92, now);
        osc.frequency.linearRampToValueAtTime(fx === 'desk_extend' ? 168 : 118, now + 0.36);
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(420, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.13 * v, now + 0.06);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        this.registerNode(osc, [osc, filter, gain]);
        osc.start(now);
        osc.stop(now + 0.45);
        return true;
      }

      if (fx === 'paper_slide' || fx === 'paper_storm_whoosh' || fx === 'collar_snap') {
        const dur = fx === 'paper_storm_whoosh' ? 0.85 : 0.16;
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);
        const hp = ctx.createBiquadFilter();
        hp.type = 'bandpass';
        hp.Q.value = 1.4;
        hp.frequency.setValueAtTime(1800, now);
        hp.frequency.exponentialRampToValueAtTime(950, now + dur);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.16 * v, now + 0.025);
        g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
        src.connect(hp);
        hp.connect(g);
        g.connect(ctx.destination);
        this.registerNode(src, [src, hp, g]);
        src.start(now);
        src.stop(now + dur + 0.03);
        return true;
      }

      if (fx === 'folder_align_click' || fx === 'ornament_matchcut') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(fx === 'ornament_matchcut' ? 1760 : 880, now);
        osc.frequency.exponentialRampToValueAtTime(fx === 'ornament_matchcut' ? 1318.5 : 587.33, now + 0.12);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.16 * v, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        osc.connect(gain);
        gain.connect(ctx.destination);
        this.registerNode(osc, [osc, gain]);
        osc.start(now);
        osc.stop(now + 0.26);
        return true;
      }

      if (fx === 'stamp_thud') {
        const sub = ctx.createOscillator();
        const g = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(165, now);
        sub.frequency.exponentialRampToValueAtTime(42, now + 0.16);
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.36 * v, now + 0.008);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.2);
        sub.connect(g);
        g.connect(ctx.destination);
        this.registerNode(sub, [sub, g]);
        sub.start(now);
        sub.stop(now + 0.22);
        return true;
      }

      if (
        fx === 'symbol_gold_chime' ||
        fx === 'crystal_catch' ||
        fx === 'fairy_lights_bloom' ||
        fx === 'wink_glint' ||
        fx === 'finale_celebration'
      ) {
        const notes =
          fx === 'crystal_catch'
            ? [1046.5, 1318.51, 1567.98, 2093.0]
            : fx === 'fairy_lights_bloom'
            ? [587.33, 739.99, 880.0, 1174.66, 1479.98]
            : [659.25, 880.0, 1174.66];
        notes.forEach((freq, idx) => {
          const start = now + idx * 0.07;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.11 * v, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
          osc.connect(gain);
          gain.connect(ctx.destination);
          this.registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.68);
        });
        return true;
      }

      if (fx === 'pendulum_whoosh') {
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2.4;
        bp.frequency.setValueAtTime(160, now);
        bp.frequency.exponentialRampToValueAtTime(480, now + 0.35);
        bp.frequency.exponentialRampToValueAtTime(140, now + 0.78);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.2 * v, now + 0.34);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.82);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        this.registerNode(src, [src, bp, g]);
        src.start(now);
        src.stop(now + 0.86);
        return true;
      }

      if (fx === 'stopwatch_beep') {
        // Comical crisp unhelpful digital stopwatch beep!
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(2420, now);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(3400, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.12 * v, now + 0.006);
        gain.gain.setValueAtTime(0.11 * v, now + 0.085);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.11);
        osc.connect(lp);
        lp.connect(gain);
        gain.connect(ctx.destination);
        this.registerNode(osc, [osc, lp, gain]);
        osc.start(now);
        osc.stop(now + 0.12);
        return true;
      }

      if (fx === 'floodlight_sweep' || fx === 'stadium_lights_wave') {
        const count = fx === 'stadium_lights_wave' ? 4 : 2;
        for (let i = 0; i < count; i++) {
          const start = now + i * 0.18;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(180 + i * 75, start);
          osc.frequency.exponentialRampToValueAtTime(420 + i * 110, start + 0.25);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.14 * v, start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.52);
          osc.connect(gain);
          gain.connect(ctx.destination);
          this.registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.55);
        }
        return true;
      }

      if (fx === 'earpiece_crackle') {
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 3.2;
        bp.frequency.setValueAtTime(2600, now);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.14 * v, now + 0.01);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.14);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        this.registerNode(src, [src, bp, g]);
        src.start(now);
        src.stop(now + 0.16);
        return true;
      }

      if (fx === 'ball_kick_soft' || fx === 'ball_kick_power') {
        const power = fx === 'ball_kick_power' ? 1.25 : 0.75;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(190 * power, now);
        osc.frequency.exponentialRampToValueAtTime(42, now + 0.14);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.28 * v * power, now + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        osc.connect(gain);
        gain.connect(ctx.destination);
        this.registerNode(osc, [osc, gain]);
        osc.start(now);
        osc.stop(now + 0.2);
        return true;
      }

      if (fx === 'net_swish') {
        const src = ctx.createBufferSource();
        src.buffer = this.getNoiseBuffer(ctx);
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.5;
        bp.frequency.setValueAtTime(3100, now);
        bp.frequency.exponentialRampToValueAtTime(1050, now + 0.25);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.28 * v, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        this.registerNode(src, [src, bp, g]);
        src.start(now);
        src.stop(now + 0.3);
        return true;
      }

      if (
        fx === 'crowd_equalizer_roar' ||
        fx === 'crowd_winner_roar' ||
        fx === 'crowd_chant_morph'
      ) {
        const dur = fx === 'crowd_winner_roar' ? 2.4 : 1.85;
        const noiseBuf = this.getNoiseBuffer(ctx);
        [680, 1420].forEach((hz, idx) => {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          src.loop = true;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.value = idx === 0 ? 1.2 : 1.8;
          bp.frequency.setValueAtTime(hz * 0.8, now);
          bp.frequency.exponentialRampToValueAtTime(hz * 1.32, now + 0.4);
          bp.frequency.linearRampToValueAtTime(hz * 0.95, now + dur);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, now);
          g.gain.exponentialRampToValueAtTime((idx === 0 ? 0.26 : 0.16) * v, now + 0.18);
          g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
          src.connect(bp);
          bp.connect(g);
          g.connect(ctx.destination);
          this.registerNode(src, [src, bp, g]);
          src.start(now);
          src.stop(now + dur + 0.05);
        });
        return true;
      }

      if (fx === 'countdown_beat') {
        // Deliberate resonant warm cinema countdown bell (one per 3, 2, 1)
        [440, 880].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime((idx === 0 ? 0.2 : 0.09) * v, now + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
          osc.connect(gain);
          gain.connect(ctx.destination);
          this.registerNode(osc, [osc, gain]);
          osc.start(now);
          osc.stop(now + 0.62);
        });
        return true;
      }

      if (fx === 'finale_chord' || fx === 'intro_swell') {
        const chord = [293.66, 369.99, 440.0, 587.33, 739.99];
        chord.forEach((freq, idx) => {
          const start = now + idx * 0.04;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.1 * v, start + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.85);
          osc.connect(gain);
          gain.connect(ctx.destination);
          this.registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 1.9);
        });
        return true;
      }

      return false;
    } catch {
      return false;
    }
  }

  stop() {
    this.activeMood = 'silence';
    if (this.scoreTimer) {
      clearInterval(this.scoreTimer);
      this.scoreTimer = null;
    }
    for (const voice of this.voices) {
      try {
        voice.stop();
      } catch {
        /* Already finished. */
      }
    }
    this.voices.clear();
  }

  dispose() {
    this.epoch++;
    this.stop();
    this.buffers.clear();
    if (this.context) void this.context.close().catch(() => {});
    this.context = null;
  }
}
