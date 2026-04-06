import { Injectable, signal } from '@angular/core';
import type { Synth, Filter, Reverb, Volume } from 'tone';
import { Earthquake } from '../models/earthquake.model';

// Volume in dB from slider value (0-100)
function sliderToDb(v: number): number {
  if (v === 0) return -Infinity;
  // Map 0-100 → -40dB to 0dB with a slight curve
  return -40 + (v / 100) * 40;
}

@Injectable({ providedIn: 'root' })
export class SonificationService {
  readonly audioReady = signal(false);

  constructor() {
    // Initialize audio context silently on the first user interaction
    // (browser autoplay policy requires a gesture — this satisfies it transparently)
    const initOnce = () => void this.init();
    document.addEventListener('click', initOnce, { once: true, passive: true });
    document.addEventListener('touchstart', initOnce, { once: true, passive: true });
    document.addEventListener('keydown', initOnce, { once: true });
  }
  readonly muted = signal(false);
  readonly memeMode = signal(false);
  readonly volume = signal(60); // 0-100

  private synth: Synth | null = null;
  private filter: Filter | null = null;
  private reverb: Reverb | null = null;
  private volumeNode: Volume | null = null;

  async init(): Promise<void> {
    if (this.audioReady()) return;

    const Tone = await import('tone');
    await Tone.start();

    this.reverb = new Tone.Reverb({ decay: 4, wet: 0.3 });
    this.filter = new Tone.Filter({ frequency: 2000, type: 'lowpass' });
    this.volumeNode = new Tone.Volume(sliderToDb(this.volume()));
    this.synth = new Tone.Synth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.05, decay: 0.3, sustain: 0.4, release: 1.5 },
    });

    this.synth.chain(this.filter, this.reverb, this.volumeNode, Tone.getDestination());
    this.audioReady.set(true);
  }

  play(eq: Earthquake): void {
    if (!this.audioReady() || this.muted() || !this.synth || !this.filter || !this.reverb) return;

    const mag = Math.max(0, eq.magnitude);
    const depth = Math.max(0, eq.depth);

    // Frequency: lower = bigger quake, sine stays clean at high freq
    const freq = 900 / (mag + 1);

    // Waveform + envelope by magnitude tier
    if (mag >= 7) {
      // Deep, slow, imposing rumble
      this.synth.oscillator.type = 'triangle';
      this.synth.envelope.attack = 0.35;
      this.synth.envelope.decay = 0.8;
      this.synth.envelope.sustain = 0.6;
      this.synth.envelope.release = 4.0;
    } else if (mag >= 5) {
      // Low resonant thud, building
      this.synth.oscillator.type = 'triangle';
      this.synth.envelope.attack = 0.15;
      this.synth.envelope.decay = 0.5;
      this.synth.envelope.sustain = 0.5;
      this.synth.envelope.release = 2.5;
    } else if (mag >= 3) {
      // Medium ping with a bit of body
      this.synth.oscillator.type = 'sine';
      this.synth.envelope.attack = 0.04;
      this.synth.envelope.decay = 0.3;
      this.synth.envelope.sustain = 0.3;
      this.synth.envelope.release = 1.5;
    } else {
      // Small, delicate tick
      this.synth.oscillator.type = 'sine';
      this.synth.envelope.attack = 0.01;
      this.synth.envelope.decay = 0.15;
      this.synth.envelope.sustain = 0.1;
      this.synth.envelope.release = 0.8;
    }

    const duration = mag >= 5 ? mag * 0.6 : mag * 0.3;
    const synthVolume = -22 + mag * 2.8;

    // Filter: big quakes get a low-pass to kill harsh harmonics → warm rumble
    const depthFilterCap = depth < 70 ? 4000 : Math.max(250, 4000 - (depth / 700) * 3750);
    const magFilterCap = mag >= 5 ? Math.min(depthFilterCap, 800) : depthFilterCap;
    this.filter.frequency.value = magFilterCap;

    // Reverb: deeper fault → more spacious; big quakes get a floor
    const reverbWet = Math.max(mag >= 5 ? 0.45 : 0.15, Math.min(depth / 700, 0.85));
    this.reverb.wet.value = reverbWet;

    this.synth.volume.value = synthVolume;
    this.synth.triggerAttackRelease(freq, Math.max(0.2, duration));
  }

  toggleMemeMode(): void {
    this.memeMode.update(v => !v);
  }

  toggleMute(): void {
    this.muted.update(v => !v);
    if (this.volumeNode) {
      this.volumeNode.mute = this.muted();
    }
  }

  setVolume(value: number): void {
    const clamped = Math.max(0, Math.min(100, value));
    this.volume.set(clamped);
    if (this.volumeNode) {
      this.volumeNode.volume.value = sliderToDb(clamped);
    }
  }
}
