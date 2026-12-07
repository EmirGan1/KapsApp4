/**
 * KapChess Synthesized Web Audio Sound Effects
 * Clean, woody tactile chess audio with zero external MP3 dependencies.
 */

export type ChessSoundType =
  | 'move'
  | 'capture'
  | 'check'
  | 'castle'
  | 'promote'
  | 'game_start'
  | 'game_end'
  | 'low_time'
  | 'puzzle_correct'
  | 'puzzle_wrong'
  | 'notify';

class KapChessAudioEngine {
  private ctx: AudioContext | null = null;
  private enabled = true;
  private volume = 0.7;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public configure(enabled: boolean, volume: number): void {
    this.enabled = enabled;
    this.volume = Math.max(0, Math.min(1, volume));
  }

  private playTone(
    freq: number,
    endFreq: number,
    durationSec: number,
    type: OscillatorType,
    gainPeak: number,
    delaySec = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.enabled || this.volume <= 0) return;

    const now = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();

    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq !== freq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + durationSec);
    }

    const peak = Math.max(0.001, gainPeak * this.volume);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(peak, now + 0.006);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + durationSec + 0.02);
  }

  public play(sound: ChessSoundType): void {
    if (!this.enabled || this.volume <= 0) return;
    switch (sound) {
      case 'move':
        // Crisp wooden thock
        this.playTone(210, 95, 0.055, 'triangle', 0.32);
        this.playTone(540, 220, 0.025, 'sine', 0.12);
        break;
      case 'capture':
        this.playTone(170, 62, 0.085, 'sawtooth', 0.24);
        this.playTone(680, 180, 0.045, 'triangle', 0.2);
        break;
      case 'castle':
        this.playTone(220, 100, 0.05, 'triangle', 0.28, 0);
        this.playTone(260, 120, 0.05, 'triangle', 0.28, 0.075);
        break;
      case 'check':
        this.playTone(660, 520, 0.09, 'sine', 0.26, 0);
        this.playTone(880, 740, 0.11, 'triangle', 0.22, 0.06);
        break;
      case 'promote':
        this.playTone(440, 440, 0.07, 'triangle', 0.2, 0);
        this.playTone(660, 660, 0.08, 'triangle', 0.22, 0.06);
        this.playTone(880, 920, 0.12, 'sine', 0.24, 0.12);
        break;
      case 'game_start':
        this.playTone(392, 392, 0.08, 'sine', 0.18, 0);
        this.playTone(523.25, 523.25, 0.12, 'sine', 0.22, 0.09);
        break;
      case 'game_end':
        this.playTone(523.25, 523.25, 0.1, 'triangle', 0.2, 0);
        this.playTone(659.25, 659.25, 0.12, 'triangle', 0.2, 0.1);
        this.playTone(783.99, 783.99, 0.2, 'sine', 0.24, 0.2);
        break;
      case 'low_time':
        this.playTone(940, 900, 0.055, 'square', 0.12);
        break;
      case 'puzzle_correct':
        this.playTone(587.33, 587.33, 0.08, 'sine', 0.2, 0);
        this.playTone(880, 880, 0.16, 'sine', 0.24, 0.08);
        break;
      case 'puzzle_wrong':
        this.playTone(220, 155, 0.16, 'sawtooth', 0.18);
        break;
      case 'notify':
        this.playTone(698.46, 880, 0.1, 'sine', 0.16);
        break;
    }
  }
}

export const kapChessAudio = new KapChessAudioEngine();
