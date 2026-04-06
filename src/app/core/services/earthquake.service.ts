import { inject, Injectable, signal, effect, OnDestroy } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Earthquake, UsgsResponse } from '../models/earthquake.model';
import { FeedType, USGS_FEEDS } from '../config/map.config';

@Injectable({ providedIn: 'root' })
export class EarthquakeService implements OnDestroy {
  private readonly http = inject(HttpClient);

  readonly earthquakes = signal<Earthquake[]>([]);
  readonly loading = signal(false);
  readonly error = signal<string | null>(null);
  readonly feedType = signal<FeedType>('day');

  private refreshInterval: ReturnType<typeof setInterval> | null = null;

  constructor() {
    // Reload whenever feedType changes
    effect(() => {
      const feed = this.feedType();
      void this.load(feed);
    });

    // Auto-refresh every minute for ~1min live latency
    this.refreshInterval = setInterval(() => {
      void this.load(this.feedType());
    }, 60 * 1000);
  }

  async load(feed: FeedType): Promise<void> {
    this.loading.set(true);
    this.error.set(null);

    try {
      const data = await new Promise<UsgsResponse>((resolve, reject) => {
        this.http.get<UsgsResponse>(USGS_FEEDS[feed]).subscribe({
          next: resolve,
          error: reject,
        });
      });

      const earthquakes = data.features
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
        } satisfies Earthquake));

      this.earthquakes.set(earthquakes);
    } catch {
      this.error.set('Failed to load earthquake data');
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy(): void {
    if (this.refreshInterval !== null) {
      clearInterval(this.refreshInterval);
    }
  }
}
