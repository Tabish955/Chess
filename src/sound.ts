type SoundKind = 'move' | 'capture' | 'castle' | 'promote' | 'check' | 'end';

export type { SoundKind };

const STORAGE_KEY = 'fianchetto:sound';
const BASE = import.meta.env?.BASE_URL ?? './';

const SAMPLE_FILES: Record<SoundKind, string> = {
  move: 'sounds/move.mp3',
  capture: 'sounds/capture.mp3',
  castle: 'sounds/castle.mp3',
  promote: 'sounds/promote.mp3',
  check: 'sounds/check.mp3',
  end: 'sounds/gameend.mp3',
};

class SoundBank {
  private ctx: AudioContext | null = null;
  private samples = new Map<SoundKind, HTMLAudioElement | null>();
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
    if (this.playSample(kind)) return;
    this.playSynth(kind);
  }

  /** Play a bundled sample; returns false if it is not usable (missing file, blocked). */
  private playSample(kind: SoundKind): boolean {
    try {
      let audio = this.samples.get(kind);
      if (audio === null) return false; // previously failed; go straight to synth
      if (!audio) {
        audio = new Audio(BASE + SAMPLE_FILES[kind]);
        audio.preload = 'auto';
        this.samples.set(kind, audio);
      }
      const instance = audio.cloneNode() as HTMLAudioElement;
      instance.volume = 0.9;
      const played = instance.play();
      if (played && typeof played.catch === 'function') {
        played.catch(() => {
          this.samples.set(kind, null);
        });
      }
      return true;
    } catch {
      this.samples.set(kind, null);
      return false;
    }
  }

  /** WebAudio-generated fallback tones, used when samples cannot play. */
  private playSynth(kind: SoundKind): void {
    try {
      this.ctx ??= new (window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext!)();
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      const now = this.ctx.currentTime;
      if (kind === 'move') this.click(now, 1250, 0.05);
      else if (kind === 'capture') this.thud(now);
      else if (kind === 'end') this.cadence(now);
      else if (kind === 'check') this.click(now, 1560, 0.09);
      else if (kind === 'castle') this.click(now, 880, 0.06);
      else this.click(now, 1760, 0.06);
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
