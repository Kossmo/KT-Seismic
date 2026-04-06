import { Injectable, signal, computed, OnDestroy } from '@angular/core';
import { Earthquake } from '../models/earthquake.model';

export type PlaybackSpeed = 1 | 10 | 100 | 1000 | 10000;
export type PlaybackMode = 'replay' | 'live';

export interface ActiveWave {
  id: string;
  lat: number;
  lng: number;
  magnitude: number;
  startedAt: number; // performance.now()
  duration: number;  // ms
  color: string;
}

function getWaveColor(mag: number): string {
  if (mag >= 7) return '#ff3333';
  if (mag >= 5) return '#ffaa00';
  return '#00e5ff';
}

function getWaveDuration(mag: number): number {
  return 1500 + mag * 200;
}

@Injectable({ providedIn: 'root' })
export class PlaybackService implements OnDestroy {
  // Public signals
  readonly currentTime = signal<Date>(new Date());
  readonly playing = signal(false);
  readonly speed = signal<PlaybackSpeed>(10);
  readonly mode = signal<PlaybackMode>('replay');
  readonly activeWaves = signal<ActiveWave[]>([]);
  readonly recentEarthquakes = signal<Earthquake[]>([]);

  // Dataset bounds (set when earthquakes load)
  private dataStart: Date = new Date();
  private dataEnd: Date = new Date();
  private earthquakes: Earthquake[] = [];

  // Playback loop
  private rafId: number | null = null;
  private lastRealTime: number | null = null;
  // Track which earthquakes were already triggered
  private triggeredIds = new Set<string>();

  // Live mode: pending setTimeout handles so they can be cancelled
  private liveTimeouts = new Set<ReturnType<typeof setTimeout>>();
  // Live mode offset: play each event at eq.time + this delay (= poll interval)
  private readonly LIVE_OFFSET_MS = 60_000;

  readonly progress = computed(() => {
    const current = this.currentTime().getTime();
    const start = this.dataStart.getTime();
    const end = this.dataEnd.getTime();
    if (end === start) return 0;
    return Math.max(0, Math.min(1, (current - start) / (end - start)));
  });

  setDataset(earthquakes: Earthquake[]): void {
    // In live mode: differential update — only trigger genuinely new events
    if (this.mode() === 'live') {
      this.updateLive(earthquakes);
      return;
    }

    // Replay mode: full reset
    this.earthquakes = [...earthquakes].sort((a, b) => a.time.getTime() - b.time.getTime());
    this.triggeredIds.clear();
    this.activeWaves.set([]);
    this.recentEarthquakes.set([]);

    if (earthquakes.length === 0) return;

    this.dataStart = this.earthquakes[0].time;
    this.dataEnd = this.earthquakes[this.earthquakes.length - 1].time;
    this.currentTime.set(new Date(this.dataStart));
  }

  private updateLive(earthquakes: Earthquake[]): void {
    const sorted = [...earthquakes].sort((a, b) => a.time.getTime() - b.time.getTime());
    this.earthquakes = sorted;
    if (sorted.length > 0) {
      this.dataStart = sorted[0].time;
      this.dataEnd = sorted[sorted.length - 1].time;
    }

    // Find events not seen before
    const newOnes = sorted.filter(eq => !this.triggeredIds.has(eq.id));
    if (newOnes.length === 0) return;

    for (const eq of newOnes) {
      this.triggeredIds.add(eq.id);

      // Schedule each event at its original time + LIVE_OFFSET_MS, preserving relative spacing
      const delay = Math.max(0, eq.time.getTime() + this.LIVE_OFFSET_MS - Date.now());
      const t = setTimeout(() => {
        this.liveTimeouts.delete(t);
        if (this.mode() !== 'live') return;

        this.activeWaves.update(waves => [...waves, {
          id: eq.id,
          lat: eq.lat,
          lng: eq.lng,
          magnitude: eq.magnitude,
          startedAt: performance.now(),
          duration: getWaveDuration(eq.magnitude),
          color: getWaveColor(eq.magnitude),
        }]);
        this.recentEarthquakes.update(recent => [eq, ...recent].slice(0, 8));
      }, delay);

      this.liveTimeouts.add(t);
    }
  }

  private clearLiveTimeouts(): void {
    for (const t of this.liveTimeouts) clearTimeout(t);
    this.liveTimeouts.clear();
  }

  play(): void {
    if (this.playing()) return;
    this.clearLiveTimeouts();
    this.playing.set(true);
    this.mode.set('replay');
    // Re-seed triggered state to current position (handles transition from live mode)
    const current = this.currentTime().getTime();
    this.triggeredIds.clear();
    for (const eq of this.earthquakes) {
      if (eq.time.getTime() <= current) this.triggeredIds.add(eq.id);
    }
    this.lastRealTime = null;
    this.startLoop();
  }

  pause(): void {
    this.playing.set(false);
    this.stopLoop();
  }

  seek(fraction: number): void {
    const start = this.dataStart.getTime();
    const end = this.dataEnd.getTime();
    const target = new Date(start + fraction * (end - start));
    this.currentTime.set(target);

    // Reset triggered state up to this point
    this.triggeredIds.clear();
    for (const eq of this.earthquakes) {
      if (eq.time <= target) {
        this.triggeredIds.add(eq.id);
      }
    }
    this.activeWaves.set([]);
  }

  rewind(): void {
    this.clearLiveTimeouts();
    this.pause();
    this.triggeredIds.clear();
    this.activeWaves.set([]);
    this.recentEarthquakes.set([]);
    this.currentTime.set(new Date(this.dataStart));
  }

  goLive(): void {
    this.clearLiveTimeouts();
    // Pre-seed all known earthquakes as triggered so the next poll only fires new arrivals
    for (const eq of this.earthquakes) {
      this.triggeredIds.add(eq.id);
    }
    this.mode.set('live');
    this.playing.set(true);
    this.currentTime.set(new Date());
    this.activeWaves.set([]);
    this.lastRealTime = null;
    this.startLoop();
  }

  setSpeed(s: PlaybackSpeed): void {
    this.speed.set(s);
  }

  private startLoop(): void {
    const tick = (now: number) => {
      if (!this.playing()) return;

      if (this.lastRealTime !== null) {
        const deltaReal = now - this.lastRealTime;
        const deltaMap = this.mode() === 'live' ? deltaReal : deltaReal * this.speed();
        const newTime = new Date(this.currentTime().getTime() + deltaMap);

        // Clamp to data range in replay mode
        if (this.mode() === 'replay' && newTime >= this.dataEnd) {
          this.currentTime.set(new Date(this.dataEnd));
          this.triggerEarthquakesBetween(this.currentTime(), newTime);
          this.pause();
          return;
        }

        // In live mode, triggering is handled by updateLive() on each poll
        if (this.mode() === 'replay') {
          this.triggerEarthquakesBetween(this.currentTime(), newTime);
        }
        this.currentTime.set(newTime);
      }

      this.lastRealTime = now;

      // Expire old waves
      this.pruneWaves();

      this.rafId = requestAnimationFrame(tick);
    };

    this.rafId = requestAnimationFrame(tick);
  }

  private stopLoop(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.lastRealTime = null;
  }

  private triggerEarthquakesBetween(from: Date, to: Date): void {
    const toMs = to.getTime();
    const fromMs = from.getTime();
    const newWaves: ActiveWave[] = [];
    const newRecent: Earthquake[] = [];

    for (const eq of this.earthquakes) {
      const t = eq.time.getTime();
      if (t > fromMs && t <= toMs && !this.triggeredIds.has(eq.id)) {
        this.triggeredIds.add(eq.id);
        newWaves.push({
          id: eq.id,
          lat: eq.lat,
          lng: eq.lng,
          magnitude: eq.magnitude,
          startedAt: performance.now(),
          duration: getWaveDuration(eq.magnitude),
          color: getWaveColor(eq.magnitude),
        });
        newRecent.push(eq);
      }
    }

    if (newWaves.length > 0) {
      this.activeWaves.update(waves => [...waves, ...newWaves]);
      this.recentEarthquakes.update(recent => {
        const updated = [...newRecent, ...recent];
        return updated.slice(0, 8);
      });
    }
  }

  private pruneWaves(): void {
    const now = performance.now();
    this.activeWaves.update(waves =>
      waves.filter(w => now - w.startedAt < w.duration + 500)
    );
  }

  triggerNow(eq: Earthquake): void {
    const wave: ActiveWave = {
      id: `manual-${eq.id}-${Date.now()}`,
      lat: eq.lat,
      lng: eq.lng,
      magnitude: eq.magnitude,
      startedAt: performance.now(),
      duration: getWaveDuration(eq.magnitude),
      color: getWaveColor(eq.magnitude),
    };
    this.activeWaves.update(waves => [...waves, wave]);
  }

  ngOnDestroy(): void {
    this.clearLiveTimeouts();
    this.stopLoop();
  }
}
