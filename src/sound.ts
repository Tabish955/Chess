type SoundKind = 'move' | 'capture' | 'end';

const STORAGE_KEY = 'fianchetto:sound';

class SoundBank {
  private ctx: AudioContext | null = null;
  enabled: boolean;

  constructor() {
    this.enabled = readSetting(STORAGE_KEY, true);
  }

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
    writeSetting(STORAGE_KEY, enabled);
  }

  play(kind: SoundKind): void {
    if (!this.enabled) return;
    try {
      this.ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext!)();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      const now = this.ctx.currentTime;
      if (kind === 'move') this.click(now, 1250, 0.05);
      else if (kind === 'capture') this.thud(now);
      else this.cadence(now);
    } catch {
      // Audio unavailable (autoplay policy, no device); stay silent.
    }
  }

  private click(at: number, frequency: number, duration: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(frequency, at);
    osc.frequency.exponentialRampToValueAtTime(frequency * 0.55, at + duration);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.24, at + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + duration);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + duration + 0.02);
  }

  private thud(at: number): void {
    if (!this.ctx) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(190, at);
    osc.frequency.exponentialRampToValueAtTime(82, at + 0.11);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(0.32, at + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.14);
    osc.connect(gain).connect(this.ctx.destination);
    osc.start(at);
    osc.stop(at + 0.16);
    this.click(at + 0.01, 900, 0.04);
  }

  private cadence(at: number): void {
    if (!this.ctx) return;
    const notes = [392, 494, 587];
    notes.forEach((freq, index) => {
      const t = at + index * 0.11;
      const osc = this.ctx!.createOscillator();
      const gain = this.ctx!.createGain();
      osc.type = 'sine';
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.16, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.16);
      osc.connect(gain).connect(this.ctx!.destination);
      osc.start(t);
      osc.stop(t + 0.18);
    });
  }
}

export function readSetting<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function writeSetting<T>(key: string, value: T): void {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or blocked; settings just won't persist.
  }
}

export const sounds = new SoundBank();
