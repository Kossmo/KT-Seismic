import { inject, Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { SonificationService } from './sonification.service';
import { Earthquake, UsgsResponse } from '../models/earthquake.model';

export type SoundOfDayState = 'idle' | 'loading' | 'playing' | 'done';

const PLAYBACK_DURATION_MS = 60_000;

@Injectable({ providedIn: 'root' })
export class SoundOfDayService {
  private readonly http = inject(HttpClient);
  private readonly sonification = inject(SonificationService);

  readonly state = signal<SoundOfDayState>('idle');
  readonly progress = signal(0); // 0–1, advances exactly when each sound plays
  readonly count = signal(0);
  readonly date = signal<Date | null>(null);

  private timeoutIds: ReturnType<typeof setTimeout>[] = [];

  async start(): Promise<void> {
    if (this.state() === 'loading' || this.state() === 'playing') return;

    if (!this.sonification.audioReady()) {
      await this.sonification.init();
    }

    this.state.set('loading');

    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    this.date.set(new Date(yesterday));

    const startStr = this.toDateStr(yesterday);
    const endStr   = this.toDateStr(new Date());
    const url = `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&starttime=${startStr}&endtime=${endStr}&orderby=time-asc`;

    let earthquakes: Earthquake[];
    try {
      const data = await new Promise<UsgsResponse>((resolve, reject) => {
        this.http.get<UsgsResponse>(url).subscribe({ next: resolve, error: reject });
      });
      earthquakes = data.features
        .filter(f => f.properties.mag !== null)
        .map(f => ({
          id: f.id,
          magnitude: f.properties.mag as number,
          place: f.properties.place ?? 'Unknown location',
          time: new Date(f.properties.time),
          lat: f.geometry.coordinates[1],
          lng: f.geometry.coordinates[0],
          depth: f.geometry.coordinates[2],
          significance: f.properties.sig,
          tsunami: f.properties.tsunami === 1,
          title: f.properties.title,
        }));
    } catch {
      this.state.set('idle');
      return;
    }

    const total = earthquakes.length;
    this.count.set(total);
    if (total === 0) {
      this.state.set('idle');
      return;
    }

    const firstMs = earthquakes[0].time.getTime();
    const lastMs  = earthquakes[total - 1].time.getTime();
    const spanMs  = Math.max(lastMs - firstMs, 1);

    this.clearTimeouts();
    this.progress.set(0);
    this.state.set('playing');

    // Progress advances in lock-step with each sound — no RAF, no drift
    let played = 0;
    for (const eq of earthquakes) {
      const delayMs = ((eq.time.getTime() - firstMs) / spanMs) * PLAYBACK_DURATION_MS;
      const id = setTimeout(() => {
        if (this.state() !== 'playing') return;
        this.sonification.play(eq);
        played++;
        this.progress.set(played / total);
      }, delayMs);
      this.timeoutIds.push(id);
    }

    // End — fires slightly after the last sound to let it play out
    const endId = setTimeout(() => this.onDone(), PLAYBACK_DURATION_MS + 500);
    this.timeoutIds.push(endId);
  }

  stop(): void {
    this.clearTimeouts();
    this.state.set('idle');
    this.progress.set(0);
  }

  private onDone(): void {
    this.clearTimeouts();
    this.progress.set(1);
    this.state.set('done');
  }

  private clearTimeouts(): void {
    for (const id of this.timeoutIds) clearTimeout(id);
    this.timeoutIds = [];
  }

  private toDateStr(d: Date): string {
    return d.toISOString().split('T')[0];
  }
}
