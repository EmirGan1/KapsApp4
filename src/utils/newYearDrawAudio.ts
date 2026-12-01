export const DRAW_SOUNDS = {
  countdown: '/audio/new-year-draw/countdown.mp3',
  seal: '/audio/new-year-draw/seal.mp3',
  complete: '/audio/new-year-draw/complete.mp3',
  reveal: '/audio/new-year-draw/reveal.mp3',
} as const;
export type DrawSound = keyof typeof DRAW_SOUNDS;

export type DrawCinematicFx =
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
    if (frame.elapsedMs - before.elapsedMs > 1500) return [];
    if (before.status === 'drawing' && frame.status === 'completed') return ['complete'];
    if (frame.status !== 'drawing') return [];
    if (frame.countdown > 0 && before.countdown !== frame.countdown) return ['countdown'];
    if (frame.placed > before.placed) return ['seal'];
    return [];
  }
}

/** Decode bundled recordings once and synthesize studio transition cues on the same AudioContext. */
export class NewYearDrawAudio {
  private context: AudioContext | null = null;
  private buffers = new Map<DrawSound, AudioBuffer>();
  private voices = new Set<AudioScheduledSourceNode>();
  private epoch = 0;

  async enable(): Promise<boolean> {
    const epoch = this.epoch;
    try {
      const Context =
        window.AudioContext ||
        (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Context) return false;
      const context = (this.context ??= new Context());
      // Resume synchronously from the explicit button gesture, before any fetch.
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

  play(cue: DrawSound, volume: number): boolean {
    const context = this.context;
    const buffer = this.buffers.get(cue);
    if (!context || context.state !== 'running' || !buffer || volume <= 0) return false;
    try {
      if (this.voices.size >= 8) this.voices.values().next().value?.stop();
      const source = context.createBufferSource();
      const gain = context.createGain();
      source.buffer = buffer;
      const levels: Record<DrawSound, number> = {
        countdown: 0.65,
        seal: 0.35,
        complete: 0.7,
        reveal: 0.7,
      };
      gain.gain.value = Math.max(0, Math.min(1, volume)) * levels[cue];
      source.connect(gain);
      gain.connect(context.destination);
      this.voices.add(source);
      source.onended = () => {
        this.voices.delete(source);
        source.disconnect();
        gain.disconnect();
      };
      source.start();
      return true;
    } catch {
      return false;
    }
  }

  /** Synthesizes broadcast transition & character-synced FX without affecting existing recordings. */
  playFx(fx: DrawCinematicFx, volume: number): boolean {
    const ctx = this.context;
    if (!ctx || ctx.state !== 'running' || volume <= 0) return false;
    const v = Math.max(0, Math.min(1, volume));
    const now = ctx.currentTime;
    try {
      const registerNode = (node: AudioScheduledSourceNode, cleanupNodes: AudioNode[]) => {
        this.voices.add(node);
        node.onended = () => {
          this.voices.delete(node);
          for (const n of cleanupNodes) {
            try {
              n.disconnect();
            } catch {
              /* Already disconnected. */
            }
          }
        };
      };

      if (fx === 'intro_swell') {
        const master = ctx.createGain();
        master.gain.setValueAtTime(0.0001, now);
        master.gain.exponentialRampToValueAtTime(0.14 * v, now + 0.42);
        master.gain.exponentialRampToValueAtTime(0.0001, now + 1.05);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(520, now);
        filter.frequency.exponentialRampToValueAtTime(1850, now + 0.55);
        filter.frequency.exponentialRampToValueAtTime(640, now + 1.05);
        filter.connect(master);
        master.connect(ctx.destination);
        [293.66, 440, 587.33].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          osc.type = idx === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, now);
          osc.connect(filter);
          registerNode(osc, idx === 0 ? [osc, filter, master] : [osc]);
          osc.start(now);
          osc.stop(now + 1.08);
        });
        return true;
      }

      if (fx === 'wink_glint') {
        const notes = [1567.98, 2093.0, 2637.02];
        notes.forEach((freq, idx) => {
          const start = now + idx * 0.045;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.11 * v, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.36);
        });
        return true;
      }

      if (fx === 'camera_whoosh') {
        const filter = ctx.createBiquadFilter();
        filter.type = 'bandpass';
        filter.Q.value = 1.8;
        filter.frequency.setValueAtTime(220, now);
        filter.frequency.exponentialRampToValueAtTime(920, now + 0.24);
        filter.frequency.exponentialRampToValueAtTime(280, now + 0.52);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.11 * v, now + 0.18);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.52);
        filter.connect(gain);
        gain.connect(ctx.destination);
        [146.83, 220.0].forEach((baseFreq, idx) => {
          const osc = ctx.createOscillator();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(baseFreq, now);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * 1.45, now + 0.26);
          osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.92, now + 0.52);
          osc.connect(filter);
          registerNode(osc, idx === 0 ? [osc, filter, gain] : [osc]);
          osc.start(now);
          osc.stop(now + 0.54);
        });
        return true;
      }

      if (fx === 'table_activate') {
        // Warm sub pulse + golden chord burst synced with Uğur's hand reaching the table
        const sub = ctx.createOscillator();
        const subGain = ctx.createGain();
        sub.type = 'sine';
        sub.frequency.setValueAtTime(125, now);
        sub.frequency.exponentialRampToValueAtTime(52, now + 0.32);
        subGain.gain.setValueAtTime(0.0001, now);
        subGain.gain.exponentialRampToValueAtTime(0.24 * v, now + 0.025);
        subGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.38);
        sub.connect(subGain);
        subGain.connect(ctx.destination);
        registerNode(sub, [sub, subGain]);
        sub.start(now);
        sub.stop(now + 0.4);

        [392.0, 493.88, 587.33, 783.99].forEach((freq, idx) => {
          const start = now + idx * 0.025;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx < 2 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.1 * v, start + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.58);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.62);
        });
        return true;
      }

      if (fx === 'finale_celebration') {
        const arp = [523.25, 659.25, 783.99, 1046.5, 1318.51];
        arp.forEach((freq, idx) => {
          const start = now + idx * 0.055;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.095 * v, start + 0.025);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.65);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.68);
        });
        return true;
      }
      return false;
    } catch {
      return false;
    }
  }

  stop() {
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
