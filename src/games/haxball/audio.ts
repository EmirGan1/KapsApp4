import { HaxSimEvent } from "./types";

/**
 * Procedural Web Audio synthesizer for HaxBall:
 * Crisp leather kick thump, metallic goalpost clang, dual-tone pea referee whistle,
 * goal horn + crowd cheer swell, and full-time triple whistle.
 */
export class HaxBallAudio {
  private ctx: AudioContext | null = null;
  private muted = false;
  private volume = 0.65;
  private noiseBuffer: AudioBuffer | null = null;

  public setMuted(muted: boolean): void {
    this.muted = muted;
  }

  public setVolume(vol: number): void {
    this.volume = Math.max(0, Math.min(1, vol));
  }

  public unlock(): void {
    if (typeof window === "undefined") return;
    if (!this.ctx) {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.buildNoiseBuffer();
    }
    if (this.ctx.state === "suspended") {
      this.ctx.resume().catch(() => {});
    }
  }

  private buildNoiseBuffer(): void {
    if (!this.ctx) return;
    const len = this.ctx.sampleRate * 1.2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buf;
  }

  public playEvents(events: HaxSimEvent[]): void {
    if (this.muted || this.volume <= 0.01 || !events.length) return;
    for (const ev of events) {
      switch (ev.type) {
        case "kick":
          this.playKick(ev.power ?? 1.0);
          break;
        case "post":
          this.playPostClang(ev.power ?? 1.0);
          break;
        case "wall":
          this.playWallThud(ev.power ?? 0.5);
          break;
        case "whistle":
          this.playWhistle(false);
          break;
        case "goal":
          this.playGoal();
          break;
        case "overtime":
          this.playOvertimeChime();
          break;
        case "match_over":
          this.playWhistle(true);
          break;
      }
    }
  }

  private ensureContext(): AudioContext | null {
    if (this.muted || this.volume <= 0.01) return null;
    if (!this.ctx) this.unlock();
    if (!this.ctx || this.ctx.state !== "running") return null;
    return this.ctx;
  }

  private playKick(power: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const pitchVar = 0.94 + Math.random() * 0.12;
    const gain = this.volume * Math.min(0.45, 0.24 * Math.max(0.6, power));

    // Low punchy leather thump
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "triangle";
    osc.frequency.setValueAtTime(165 * pitchVar, now);
    osc.frequency.exponentialRampToValueAtTime(48 * pitchVar, now + 0.085);
    g.gain.setValueAtTime(gain, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.1);

    // Crisp leather slap transient
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(950 * pitchVar, now);
      filt.Q.setValueAtTime(1.4, now);
      const ng = ctx.createGain();
      ng.gain.setValueAtTime(gain * 0.45, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.035);
      src.connect(filt).connect(ng).connect(ctx.destination);
      src.start(now);
      src.stop(now + 0.04);
    }
  }

  private playPostClang(power: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const vol = this.volume * Math.min(0.32, 0.18 * Math.max(0.5, power));

    // Metallic dual harmonic ring
    [520, 1185].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = idx === 0 ? "triangle" : "sine";
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.96, now + 0.24);
      g.gain.setValueAtTime(vol / (idx + 1), now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.26);
      osc.connect(g).connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.28);
    });
  }

  private playWallThud(power: number): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(52, now + 0.05);
    g.gain.setValueAtTime(this.volume * 0.12 * Math.max(0.3, power), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(g).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  private playWhistle(triple: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const bursts = triple
      ? [
          { start: 0, dur: 0.14 },
          { start: 0.2, dur: 0.14 },
          { start: 0.42, dur: 0.42 },
        ]
      : [{ start: 0, dur: 0.24 }];

    for (const b of bursts) {
      const t0 = now + b.start;
      const osc = ctx.createOscillator();
      const lfo = ctx.createOscillator();
      const lfoGain = ctx.createGain();
      const g = ctx.createGain();

      osc.type = "sine";
      osc.frequency.setValueAtTime(2820, t0);
      lfo.type = "sine";
      lfo.frequency.setValueAtTime(38, t0); // authentic referee pea flutter
      lfoGain.gain.setValueAtTime(95, t0);
      lfo.connect(lfoGain).connect(osc.frequency);

      g.gain.setValueAtTime(0.001, t0);
      g.gain.linearRampToValueAtTime(this.volume * 0.14, t0 + 0.02);
      g.gain.setValueAtTime(this.volume * 0.12, t0 + b.dur - 0.03);
      g.gain.exponentialRampToValueAtTime(0.001, t0 + b.dur);

      osc.connect(g).connect(ctx.destination);
      osc.start(t0);
      lfo.start(t0);
      osc.stop(t0 + b.dur + 0.02);
      lfo.stop(t0 + b.dur + 0.02);
    }
  }

  private playGoal(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    // Warm celebratory brass chord swell
    const chord = [261.63, 329.63, 392.0, 523.25];
    chord.forEach((freq, i) => {
      const osc = ctx.createOscillator();
      const filt = ctx.createBiquadFilter();
      const g = ctx.createGain();
      osc.type = "sawtooth";
      osc.frequency.setValueAtTime(freq, now + i * 0.035);
      filt.type = "lowpass";
      filt.frequency.setValueAtTime(1150, now);
      g.gain.setValueAtTime(0.001, now + i * 0.035);
      g.gain.linearRampToValueAtTime(this.volume * 0.065, now + i * 0.035 + 0.06);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.95);
      osc.connect(filt).connect(g).connect(ctx.destination);
      osc.start(now + i * 0.035);
      osc.stop(now + 1.0);
    });

    // Stadium crowd cheer swell
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filt = ctx.createBiquadFilter();
      filt.type = "bandpass";
      filt.frequency.setValueAtTime(750, now);
      filt.Q.setValueAtTime(0.7, now);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now);
      g.gain.linearRampToValueAtTime(this.volume * 0.16, now + 0.15);
      g.gain.exponentialRampToValueAtTime(0.001, now + 1.15);
      src.connect(filt).connect(g).connect(ctx.destination);
      src.start(now);
      src.stop(now + 1.18);
    }
  }

  private playOvertimeChime(): void {
    const ctx = this.ensureContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    [440, 659.25].forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = "triangle";
      osc.frequency.setValueAtTime(freq, now + idx * 0.12);
      g.gain.setValueAtTime(this.volume * 0.16, now + idx * 0.12);
      g.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.12 + 0.45);
      osc.connect(g).connect(ctx.destination);
      osc.start(now + idx * 0.12);
      osc.stop(now + idx * 0.12 + 0.48);
    });
  }
}
