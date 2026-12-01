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
  | 'finale_celebration'
  | 'record_scratch'
  | 'power_down'
  | 'power_up'
  | 'dramatic_hit'
  | 'freeze_glitch'
  | 'table_smack'
  | 'ice_shatter'
  | 'turbo_whoosh'
  | 'heartbeat_pulse'
  | 'party_horn'
  | 'fake_tick';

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

      if (fx === 'record_scratch') {
        // Comical vinyl scratch for fake countdown prank
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(760, now);
        osc.frequency.exponentialRampToValueAtTime(140, now + 0.14);
        osc.frequency.exponentialRampToValueAtTime(980, now + 0.24);
        osc.frequency.exponentialRampToValueAtTime(110, now + 0.38);
        filter.type = 'bandpass';
        filter.Q.value = 3.2;
        filter.frequency.setValueAtTime(1200, now);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.22 * v, now + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.4);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        registerNode(osc, [osc, filter, gain]);
        osc.start(now);
        osc.stop(now + 0.42);
        return true;
      }

      if (fx === 'power_down') {
        // Studio blackout descending turbine whine
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sawtooth';
        osc.frequency.setValueAtTime(420, now);
        osc.frequency.exponentialRampToValueAtTime(48, now + 0.72);
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(1400, now);
        filter.frequency.exponentialRampToValueAtTime(160, now + 0.72);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.18 * v, now + 0.05);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.76);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        registerNode(osc, [osc, filter, gain]);
        osc.start(now);
        osc.stop(now + 0.78);
        return true;
      }

      if (fx === 'power_up') {
        // Generator surge back online
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(75, now);
        osc.frequency.exponentialRampToValueAtTime(523.25, now + 0.48);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.18 * v, now + 0.34);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.62);
        osc.connect(gain);
        gain.connect(ctx.destination);
        registerNode(osc, [osc, gain]);
        osc.start(now);
        osc.stop(now + 0.65);
        return true;
      }

      if (fx === 'dramatic_hit') {
        // Soap-opera / broadcast dramatic dun-dun impact
        [82.41, 164.81, 246.94].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx === 0 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(freq, now);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.94, now + 0.55);
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(920, now);
          filter.frequency.exponentialRampToValueAtTime(220, now + 0.55);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime((idx === 0 ? 0.16 : 0.09) * v, now + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.58);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, filter, gain]);
          osc.start(now);
          osc.stop(now + 0.6);
        });
        return true;
      }

      if (fx === 'freeze_glitch') {
        // Stuttering icy digital freeze buzz
        [0, 0.11, 0.22].forEach((off, idx) => {
          const start = now + off;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'square';
          osc.frequency.setValueAtTime(idx % 2 === 0 ? 310 : 215, start);
          osc.frequency.setValueAtTime(165, start + 0.045);
          const filter = ctx.createBiquadFilter();
          filter.type = 'bandpass';
          filter.frequency.setValueAtTime(880, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.11 * v, start + 0.01);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.095);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, filter, gain]);
          osc.start(start);
          osc.stop(start + 0.1);
        });
        return true;
      }

      if (fx === 'table_smack') {
        // Punchy hand-slap thud + rattling spring buzz when Uğur whacks the frozen table!
        const thud = ctx.createOscillator();
        const thudGain = ctx.createGain();
        thud.type = 'sine';
        thud.frequency.setValueAtTime(195, now);
        thud.frequency.exponentialRampToValueAtTime(38, now + 0.19);
        thudGain.gain.setValueAtTime(0.0001, now);
        thudGain.gain.exponentialRampToValueAtTime(0.36 * v, now + 0.008);
        thudGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.24);
        thud.connect(thudGain);
        thudGain.connect(ctx.destination);
        registerNode(thud, [thud, thudGain]);
        thud.start(now);
        thud.stop(now + 0.26);

        // High percussive slap transient
        const slap = ctx.createOscillator();
        const slapFilter = ctx.createBiquadFilter();
        const slapGain = ctx.createGain();
        slap.type = 'sawtooth';
        slap.frequency.setValueAtTime(620, now);
        slap.frequency.exponentialRampToValueAtTime(140, now + 0.075);
        slapFilter.type = 'bandpass';
        slapFilter.frequency.setValueAtTime(1450, now);
        slapGain.gain.setValueAtTime(0.0001, now);
        slapGain.gain.exponentialRampToValueAtTime(0.24 * v, now + 0.005);
        slapGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
        slap.connect(slapFilter);
        slapFilter.connect(slapGain);
        slapGain.connect(ctx.destination);
        registerNode(slap, [slap, slapFilter, slapGain]);
        slap.start(now);
        slap.stop(now + 0.11);
        return true;
      }

      if (fx === 'ice_shatter') {
        // Crystalline unfreeze chime burst when the table resumes!
        [1046.5, 1318.51, 1567.98, 2093.0, 2637.02].forEach((freq, idx) => {
          const start = now + idx * 0.032;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.11 * v, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.45);
        });
        return true;
      }

      if (fx === 'turbo_whoosh') {
        [330, 440, 587.33, 880].forEach((freq, idx) => {
          const start = now + idx * 0.045;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq, start);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.25, start + 0.18);
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1800, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.08 * v, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.2);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, filter, gain]);
          osc.start(start);
          osc.stop(start + 0.22);
        });
        return true;
      }

      if (fx === 'heartbeat_pulse') {
        // Lub-dub suspense pulse
        [0, 0.22].forEach((off, idx) => {
          const start = now + off;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(idx === 0 ? 74 : 62, start);
          osc.frequency.exponentialRampToValueAtTime(34, start + 0.16);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime((idx === 0 ? 0.26 : 0.19) * v, start + 0.02);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.19);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.21);
        });
        return true;
      }

      if (fx === 'party_horn') {
        [523.25, 659.25, 783.99].forEach((freq) => {
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sawtooth';
          osc.frequency.setValueAtTime(freq * 0.96, now);
          osc.frequency.exponentialRampToValueAtTime(freq * 1.03, now + 0.14);
          const filter = ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(2200, now);
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime(0.075 * v, now + 0.03);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.44);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, filter, gain]);
          osc.start(now);
          osc.stop(now + 0.46);
        });
        return true;
      }

      if (fx === 'fake_tick') {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(740, now);
        osc.frequency.exponentialRampToValueAtTime(420, now + 0.08);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.11 * v, now + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.12);
        osc.connect(gain);
        gain.connect(ctx.destination);
        registerNode(osc, [osc, gain]);
        osc.start(now);
        osc.stop(now + 0.14);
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
