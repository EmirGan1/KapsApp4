export const DRAW_SOUNDS = {
  countdown: '/audio/new-year-draw/countdown.mp3',
  seal: '/audio/new-year-draw/seal.mp3',
  complete: '/audio/new-year-draw/complete.mp3',
  reveal: '/audio/new-year-draw/reveal.mp3',
} as const;
export type DrawSound = keyof typeof DRAW_SOUNDS;
const recording = (file: string, level: number, rate = 1, maxDuration = 60) => ({
  url: `/audio/new-year-draw/${file}.mp3`, level, rate, maxDuration,
});
export const DRAW_RECORDINGS = {
  stadium_ambience: recording('stadium', .32),
  crowd_goal_roar: recording('goal', .72),
  crowd_away_goal: recording('goal', .40, 1, 3.2),
  referee_whistle: recording('whistle', .40),
  screen_creak: recording('creak', .42),
  kapsapp_shatter: recording('glass', .62),
  ice_shatter: recording('glass', .32, 1.18),
  yawn_sigh: recording('yawn', .60),
  sleep_snore: recording('snore', .45),
  table_smack: recording('table', .64),
  table_activate: recording('table', .42, .88),
  dramatic_hit: recording('table', .42, .8),
  ball_kick: recording('table', .45, 1.4, .32),
  net_swish: recording('whoosh', .22, 1.4, .35),
  camera_whoosh: recording('whoosh', .36),
  turbo_whoosh: recording('whoosh', .42, 1.15),
  dream_enter: recording('whoosh', .32, .65),
  dream_ripple: recording('whoosh', .26, .7),
  record_scratch: recording('creak', .28, 1.6, .45),
  firework_burst: recording('firework', .65),
  alarm_wake: recording('countdown', .44, 1.25),
  wink_glint: recording('reveal', .20, 1.4, .55),
  party_horn: recording('complete', .30, 1.1),
  finale_celebration: recording('complete', .40),
} as const;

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
  | 'fake_tick'
  | 'referee_whistle'
  | 'ball_kick'
  | 'crowd_away_goal'
  | 'crowd_goal_roar'
  | 'dream_ripple'
  | 'alarm_wake'
  | 'screen_creak'
  | 'kapsapp_shatter'
  | 'yawn_sigh'
  | 'sleep_snore'
  | 'dream_enter'
  | 'stadium_ambience'
  | 'crowd_groan'
  | 'net_swish'
  | 'firework_burst';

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
  private buffers = new Map<string, AudioBuffer>();
  private noiseBuffer: AudioBuffer | null = null;
  private voices = new Set<AudioScheduledSourceNode>();
  private epoch = 0;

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
      // Optional cinematic recordings must never prevent core audio or the draw.
      const decoded = new Map<string, Promise<AudioBuffer>>();
      await Promise.allSettled(Object.entries(DRAW_RECORDINGS).map(async ([cue, asset]) => {
        if (this.buffers.has(cue)) return;
        let pending = decoded.get(asset.url);
        if (!pending) {
          pending = (async () => {
            const response = await fetch(asset.url, { cache: 'force-cache' });
            if (!response.ok) throw new Error('Optional recording unavailable');
            return context.decodeAudioData(await response.arrayBuffer());
          })();
          decoded.set(asset.url, pending);
        }
        const buffer = await pending;
        if (epoch === this.epoch) this.buffers.set(cue, buffer);
      }));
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
    const v = Math.max(0, Math.min(1, volume)) * (fx === 'firework_burst' ? 0.25 : fx === 'net_swish' ? 0.5 : 1);
    const now = ctx.currentTime;
    const recording = DRAW_RECORDINGS[fx as keyof typeof DRAW_RECORDINGS];
    const recordedBuffer = this.buffers.get(fx);
    if (recording && recordedBuffer) {
      try {
        const source = ctx.createBufferSource(), gain = ctx.createGain();
        source.buffer = recordedBuffer;
        source.playbackRate.value = recording.rate;
        const duration = Math.min(recording.maxDuration, recordedBuffer.duration / recording.rate);
        gain.gain.setValueAtTime(0, now);
        gain.gain.linearRampToValueAtTime(v * recording.level, now + 0.06);
        gain.gain.setValueAtTime(v * recording.level, now + Math.max(.07, duration - Math.min(.6, duration / 3)));
        gain.gain.linearRampToValueAtTime(0, now + duration);
        source.connect(gain); gain.connect(ctx.destination);
        this.voices.add(source);
        source.onended = () => { this.voices.delete(source); source.disconnect(); gain.disconnect(); };
        source.start(now); source.stop(now + duration);
        return true;
      } catch { return false; }
    }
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

      if (fx === 'referee_whistle') {
        // Trilled stadium referee whistle using FM vibrato (pure OscillatorNode)
        const osc = ctx.createOscillator();
        const lfo = ctx.createOscillator();
        const lfoGain = ctx.createGain();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(2820, now);
        osc.frequency.linearRampToValueAtTime(2980, now + 0.12);
        osc.frequency.linearRampToValueAtTime(2760, now + 0.44);
        lfo.type = 'sine';
        lfo.frequency.setValueAtTime(34, now);
        lfoGain.gain.setValueAtTime(140, now);
        lfo.connect(lfoGain);
        lfoGain.connect(osc.frequency);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.13 * v, now + 0.025);
        gain.gain.setValueAtTime(0.12 * v, now + 0.34);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.48);
        osc.connect(gain);
        gain.connect(ctx.destination);
        registerNode(osc, [osc, lfo, lfoGain, gain]);
        registerNode(lfo, []);
        osc.start(now);
        lfo.start(now);
        osc.stop(now + 0.5);
        lfo.stop(now + 0.5);
        return true;
      }

      if (fx === 'ball_kick') {
        // Punchy leather football thump + rising rocket shot whoosh
        const thump = ctx.createOscillator();
        const thumpGain = ctx.createGain();
        thump.type = 'sine';
        thump.frequency.setValueAtTime(210, now);
        thump.frequency.exponentialRampToValueAtTime(44, now + 0.14);
        thumpGain.gain.setValueAtTime(0.0001, now);
        thumpGain.gain.exponentialRampToValueAtTime(0.32 * v, now + 0.008);
        thumpGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.18);
        thump.connect(thumpGain);
        thumpGain.connect(ctx.destination);
        registerNode(thump, [thump, thumpGain]);
        thump.start(now);
        thump.stop(now + 0.2);

        const whoosh = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const wGain = ctx.createGain();
        whoosh.type = 'sawtooth';
        whoosh.frequency.setValueAtTime(260, now + 0.02);
        whoosh.frequency.exponentialRampToValueAtTime(640, now + 0.28);
        filter.type = 'bandpass';
        filter.Q.value = 2.2;
        filter.frequency.setValueAtTime(700, now + 0.02);
        filter.frequency.exponentialRampToValueAtTime(2100, now + 0.28);
        wGain.gain.setValueAtTime(0.0001, now + 0.02);
        wGain.gain.exponentialRampToValueAtTime(0.09 * v, now + 0.1);
        wGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.34);
        whoosh.connect(filter);
        filter.connect(wGain);
        wGain.connect(ctx.destination);
        registerNode(whoosh, [whoosh, filter, wGain]);
        whoosh.start(now + 0.02);
        whoosh.stop(now + 0.36);
        return true;
      }

      if (fx === 'crowd_goal_roar') {
        // REALISTIC STADIUM GOAL ERUPTION: surging filtered crowd cheer roar + airhorn + triumphant brass chord!
        const noiseBuf = this.getNoiseBuffer(ctx);
        // Layer 1: Massive cheering crowd swell (dual resonant bandpass noise)
        [720, 1480].forEach((centerHz, idx) => {
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          src.loop = true;
          const bp = ctx.createBiquadFilter();
          bp.type = 'bandpass';
          bp.Q.value = idx === 0 ? 1.1 : 1.7;
          bp.frequency.setValueAtTime(centerHz * 0.75, now);
          bp.frequency.exponentialRampToValueAtTime(centerHz * 1.35, now + 0.45);
          bp.frequency.linearRampToValueAtTime(centerHz * 1.05, now + 2.3);
          const gain = ctx.createGain();
          gain.gain.setValueAtTime(0.0001, now);
          gain.gain.exponentialRampToValueAtTime((idx === 0 ? 0.34 : 0.22) * v, now + 0.16);
          gain.gain.setValueAtTime((idx === 0 ? 0.28 : 0.18) * v, now + 1.45);
          gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);
          src.connect(bp);
          bp.connect(gain);
          gain.connect(ctx.destination);
          registerNode(src, [src, bp, gain]);
          src.start(now);
          src.stop(now + 2.5);
        });

        // Layer 2: Stadium goal horn + victorious brass fanfare
        const hornNotes = [261.63, 329.63, 392.0, 523.25];
        hornNotes.forEach((freq, idx) => {
          const start = now + 0.05 + idx * 0.04;
          const osc = ctx.createOscillator();
          const filter = ctx.createBiquadFilter();
          const gain = ctx.createGain();
          osc.type = idx < 2 ? 'sawtooth' : 'triangle';
          osc.frequency.setValueAtTime(freq * 0.985, start);
          osc.frequency.linearRampToValueAtTime(freq, start + 0.12);
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(1100, start);
          filter.frequency.exponentialRampToValueAtTime(2800, start + 0.35);
          filter.frequency.exponentialRampToValueAtTime(1150, start + 1.55);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime((idx === 0 ? 0.12 : 0.085) * v, start + 0.08);
          gain.gain.setValueAtTime((idx === 0 ? 0.1 : 0.075) * v, start + 0.95);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.65);
          osc.connect(filter);
          filter.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, filter, gain]);
          osc.start(start);
          osc.stop(start + 1.68);
        });
        return true;
      }

      if (fx === 'screen_creak') {
        // Realistic glass/frame tension creak + micro-crack snaps as Uğur pries open the countdown
        const creak = ctx.createOscillator();
        const creakFilter = ctx.createBiquadFilter();
        const creakGain = ctx.createGain();
        creak.type = 'sawtooth';
        creak.frequency.setValueAtTime(78, now);
        creak.frequency.exponentialRampToValueAtTime(142, now + 0.32);
        creak.frequency.exponentialRampToValueAtTime(64, now + 0.72);
        creakFilter.type = 'bandpass';
        creakFilter.Q.value = 4.2;
        creakFilter.frequency.setValueAtTime(380, now);
        creakFilter.frequency.exponentialRampToValueAtTime(920, now + 0.35);
        creakGain.gain.setValueAtTime(0.0001, now);
        creakGain.gain.exponentialRampToValueAtTime(0.16 * v, now + 0.12);
        creakGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.76);
        creak.connect(creakFilter);
        creakFilter.connect(creakGain);
        creakGain.connect(ctx.destination);
        registerNode(creak, [creak, creakFilter, creakGain]);
        creak.start(now);
        creak.stop(now + 0.78);

        // Two crisp glass stress-fracture ticks
        const noiseBuf = this.getNoiseBuffer(ctx);
        [0.18, 0.48].forEach((offset) => {
          const start = now + offset;
          const src = ctx.createBufferSource();
          src.buffer = noiseBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(3400, start);
          const g = ctx.createGain();
          g.gain.setValueAtTime(0.0001, start);
          g.gain.exponentialRampToValueAtTime(0.24 * v, start + 0.004);
          g.gain.exponentialRampToValueAtTime(0.0001, start + 0.055);
          src.connect(hp);
          hp.connect(g);
          g.connect(ctx.destination);
          registerNode(src, [src, hp, g]);
          src.start(start);
          src.stop(start + 0.065);
        });
        return true;
      }

      if (fx === 'kapsapp_shatter') {
        // REALISTIC FULL-SCREEN GLASS & UI SMASH EXPLOSION!
        const noiseBuf = this.getNoiseBuffer(ctx);

        // 1) Heavy physical impact boom
        const boom = ctx.createOscillator();
        const boomGain = ctx.createGain();
        boom.type = 'sine';
        boom.frequency.setValueAtTime(165, now);
        boom.frequency.exponentialRampToValueAtTime(30, now + 0.36);
        boomGain.gain.setValueAtTime(0.0001, now);
        boomGain.gain.exponentialRampToValueAtTime(0.45 * v, now + 0.01);
        boomGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.42);
        boom.connect(boomGain);
        boomGain.connect(ctx.destination);
        registerNode(boom, [boom, boomGain]);
        boom.start(now);
        boom.stop(now + 0.44);

        // 2) Broadband violent glass-crash blast
        const blast = ctx.createBufferSource();
        blast.buffer = noiseBuf;
        const blastHp = ctx.createBiquadFilter();
        blastHp.type = 'highpass';
        blastHp.frequency.setValueAtTime(1400, now);
        const blastGain = ctx.createGain();
        blastGain.gain.setValueAtTime(0.0001, now);
        blastGain.gain.exponentialRampToValueAtTime(0.42 * v, now + 0.008);
        blastGain.gain.exponentialRampToValueAtTime(0.06 * v, now + 0.24);
        blastGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.72);
        blast.connect(blastHp);
        blastHp.connect(blastGain);
        blastGain.connect(ctx.destination);
        registerNode(blast, [blast, blastHp, blastGain]);
        blast.start(now);
        blast.stop(now + 0.75);

        // 3) 12 staggered crystalline glass-shard tinkles raining down!
        const shardFreqs = [
          2850, 4120, 3380, 5210, 2490, 4680, 3890, 5740, 3120, 4410, 2940, 5020,
        ];
        shardFreqs.forEach((freq, idx) => {
          const start = now + 0.03 + idx * 0.055 + (idx % 3) * 0.02;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = idx % 2 === 0 ? 'triangle' : 'sine';
          osc.frequency.setValueAtTime(freq, start);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.92, start + 0.14);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.095 * v * (1 - idx * 0.05), start + 0.006);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.16);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.18);
        });
        return true;
      }

      if (fx === 'yawn_sigh') {
        // Gentle drowsy descending yawn/sigh as Big-Head Uğur gets sleepy
        const osc = ctx.createOscillator();
        const filter = ctx.createBiquadFilter();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(290, now);
        osc.frequency.exponentialRampToValueAtTime(340, now + 0.18);
        osc.frequency.exponentialRampToValueAtTime(165, now + 0.85);
        filter.type = 'bandpass';
        filter.Q.value = 2.6;
        filter.frequency.setValueAtTime(720, now);
        filter.frequency.exponentialRampToValueAtTime(420, now + 0.85);
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.14 * v, now + 0.16);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.9);
        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        registerNode(osc, [osc, filter, gain]);
        osc.start(now);
        osc.stop(now + 0.92);
        return true;
      }

      if (fx === 'sleep_snore') {
        // Soft comical sleeping snore breath (inhale rumble + exhale soft sigh)
        const noiseBuf = this.getNoiseBuffer(ctx);
        const breath = ctx.createBufferSource();
        breath.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 3.5;
        bp.frequency.setValueAtTime(240, now);
        bp.frequency.linearRampToValueAtTime(310, now + 0.42);
        bp.frequency.linearRampToValueAtTime(190, now + 0.88);
        const bg = ctx.createGain();
        bg.gain.setValueAtTime(0.0001, now);
        bg.gain.exponentialRampToValueAtTime(0.16 * v, now + 0.25);
        bg.gain.exponentialRampToValueAtTime(0.0001, now + 0.92);
        breath.connect(bp);
        bp.connect(bg);
        bg.connect(ctx.destination);
        registerNode(breath, [breath, bp, bg]);
        breath.start(now);
        breath.stop(now + 0.95);

        const purr = ctx.createOscillator();
        const pg = ctx.createGain();
        purr.type = 'sawtooth';
        purr.frequency.setValueAtTime(62, now);
        purr.frequency.linearRampToValueAtTime(74, now + 0.35);
        purr.frequency.linearRampToValueAtTime(52, now + 0.85);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.setValueAtTime(190, now);
        pg.gain.setValueAtTime(0.0001, now);
        pg.gain.exponentialRampToValueAtTime(0.075 * v, now + 0.24);
        pg.gain.exponentialRampToValueAtTime(0.0001, now + 0.88);
        purr.connect(lp);
        lp.connect(pg);
        pg.connect(ctx.destination);
        registerNode(purr, [purr, lp, pg]);
        purr.start(now);
        purr.stop(now + 0.9);
        return true;
      }

      if (fx === 'dream_enter') {
        // Ethereal shimmering pure-white dream fade harp swell
        const dreamNotes = [392.0, 493.88, 587.33, 739.99, 880.0, 1174.66, 1479.98, 1760.0];
        dreamNotes.forEach((freq, idx) => {
          const start = now + idx * 0.11;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.095 * v, start + 0.08);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 1.15);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 1.2);
        });
        return true;
      }

      if (fx === 'stadium_ambience') {
        // Swelling realistic night-stadium crowd roar on tunnel walkout
        const noiseBuf = this.getNoiseBuffer(ctx);
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        src.loop = true;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 0.9;
        bp.frequency.setValueAtTime(520, now);
        bp.frequency.exponentialRampToValueAtTime(960, now + 1.1);
        bp.frequency.exponentialRampToValueAtTime(640, now + 2.4);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.18 * v, now + 0.65);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 2.45);
        src.connect(bp);
        bp.connect(gain);
        gain.connect(ctx.destination);
        registerNode(src, [src, bp, gain]);
        src.start(now);
        src.stop(now + 2.5);
        return true;
      }

      if (fx === 'crowd_groan') {
        // Realistic disappointed stadium crowd "OOOOH!" groan when Beşiktaş concedes 0-1
        const noiseBuf = this.getNoiseBuffer(ctx);
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 2.4;
        bp.frequency.setValueAtTime(740, now);
        bp.frequency.exponentialRampToValueAtTime(290, now + 1.15);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.26 * v, now + 0.14);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 1.25);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        registerNode(src, [src, bp, g]);
        src.start(now);
        src.stop(now + 1.28);

        [220, 196].forEach((freq, idx) => {
          const osc = ctx.createOscillator();
          const og = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, now + idx * 0.05);
          osc.frequency.exponentialRampToValueAtTime(freq * 0.72, now + 1.05);
          og.gain.setValueAtTime(0.0001, now);
          og.gain.exponentialRampToValueAtTime(0.08 * v, now + 0.12);
          og.gain.exponentialRampToValueAtTime(0.0001, now + 1.1);
          osc.connect(og);
          og.connect(ctx.destination);
          registerNode(osc, [osc, og]);
          osc.start(now);
          osc.stop(now + 1.12);
        });
        return true;
      }

      if (fx === 'net_swish') {
        // Crisp football goal-net nylon swish & ripple on impact
        const noiseBuf = this.getNoiseBuffer(ctx);
        const src = ctx.createBufferSource();
        src.buffer = noiseBuf;
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.Q.value = 1.4;
        bp.frequency.setValueAtTime(3200, now);
        bp.frequency.exponentialRampToValueAtTime(1100, now + 0.24);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, now);
        g.gain.exponentialRampToValueAtTime(0.32 * v, now + 0.015);
        g.gain.exponentialRampToValueAtTime(0.0001, now + 0.28);
        src.connect(bp);
        bp.connect(g);
        g.connect(ctx.destination);
        registerNode(src, [src, bp, g]);
        src.start(now);
        src.stop(now + 0.3);
        return true;
      }

      if (fx === 'firework_burst') {
        // Stadium victory fireworks boom + sparkling crackles!
        const noiseBuf = this.getNoiseBuffer(ctx);
        [0, 0.26, 0.55].forEach((off) => {
          const start = now + off;
          const boom = ctx.createOscillator();
          const bg = ctx.createGain();
          boom.type = 'sine';
          boom.frequency.setValueAtTime(135, start);
          boom.frequency.exponentialRampToValueAtTime(34, start + 0.24);
          bg.gain.setValueAtTime(0.0001, start);
          bg.gain.exponentialRampToValueAtTime(0.24 * v, start + 0.012);
          bg.gain.exponentialRampToValueAtTime(0.0001, start + 0.28);
          boom.connect(bg);
          bg.connect(ctx.destination);
          registerNode(boom, [boom, bg]);
          boom.start(start);
          boom.stop(start + 0.3);

          const crackle = ctx.createBufferSource();
          crackle.buffer = noiseBuf;
          const hp = ctx.createBiquadFilter();
          hp.type = 'highpass';
          hp.frequency.setValueAtTime(2400, start + 0.04);
          const cg = ctx.createGain();
          cg.gain.setValueAtTime(0.0001, start + 0.04);
          cg.gain.exponentialRampToValueAtTime(0.18 * v, start + 0.06);
          cg.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
          crackle.connect(hp);
          hp.connect(cg);
          cg.connect(ctx.destination);
          registerNode(crackle, [crackle, hp, cg]);
          crackle.start(start + 0.04);
          crackle.stop(start + 0.45);
        });
        return true;
      }

      if (fx === 'dream_ripple') {
        // Classic cartoon/cinema dreamy harp glissando ("it was all a dream!")
        const harp = [
          523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51,
          1174.66, 1046.5, 880.0, 783.99, 659.25,
        ];
        harp.forEach((freq, idx) => {
          const start = now + idx * 0.068;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'sine';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.085 * v, start + 0.018);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.42);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.45);
        });
        return true;
      }

      if (fx === 'alarm_wake') {
        // Playful studio wake-up bubble pop + double bell chime
        const pop = ctx.createOscillator();
        const popGain = ctx.createGain();
        pop.type = 'sine';
        pop.frequency.setValueAtTime(340, now);
        pop.frequency.exponentialRampToValueAtTime(980, now + 0.075);
        popGain.gain.setValueAtTime(0.0001, now);
        popGain.gain.exponentialRampToValueAtTime(0.2 * v, now + 0.01);
        popGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.095);
        pop.connect(popGain);
        popGain.connect(ctx.destination);
        registerNode(pop, [pop, popGain]);
        pop.start(now);
        pop.stop(now + 0.11);

        [880, 1174.66, 1567.98].forEach((freq, idx) => {
          const start = now + 0.08 + idx * 0.09;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          osc.type = 'triangle';
          osc.frequency.setValueAtTime(freq, start);
          gain.gain.setValueAtTime(0.0001, start);
          gain.gain.exponentialRampToValueAtTime(0.11 * v, start + 0.015);
          gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.32);
          osc.connect(gain);
          gain.connect(ctx.destination);
          registerNode(osc, [osc, gain]);
          osc.start(start);
          osc.stop(start + 0.35);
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
