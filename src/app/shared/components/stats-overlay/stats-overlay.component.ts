import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { EarthquakeService } from '../../../core/services/earthquake.service';

@Component({
  selector: 'app-stats-overlay',
  templateUrl: './stats-overlay.component.html',
  styleUrl: './stats-overlay.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class StatsOverlayComponent {
  private readonly earthquakeService = inject(EarthquakeService);

  protected readonly expanded = signal(true);

  private readonly earthquakes = this.earthquakeService.earthquakes;

  protected readonly totalCount = computed(() => this.earthquakes().length);

  protected readonly biggestEq = computed(() => {
    const eqs = this.earthquakes();
    if (eqs.length === 0) return null;
    return eqs.reduce((max, eq) => eq.magnitude > max.magnitude ? eq : max);
  });

  protected readonly mostActiveRegion = computed(() => {
    const eqs = this.earthquakes();
    if (eqs.length === 0) return null;

    const counts = new Map<string, number>();
    for (const eq of eqs) {
      // USGS place format: "15km N of City, Region" — take part after last comma
      const parts = eq.place.split(',');
      const region = (parts[parts.length - 1] ?? eq.place).trim();
      counts.set(region, (counts.get(region) ?? 0) + 1);
    }

    let topRegion = '';
    let topCount = 0;
    for (const [region, count] of counts) {
      if (count > topCount) {
        topCount = count;
        topRegion = region;
      }
    }
    return { region: topRegion, count: topCount };
  });

  protected readonly tsunamiCount = computed(() =>
    this.earthquakes().filter(eq => eq.tsunami).length
  );

  protected getMagClass(mag: number): string {
    if (mag >= 7) return 'danger';
    if (mag >= 5) return 'amber';
    if (mag >= 3) return 'cyan';
    return 'dim';
  }

  protected toggle(event: MouseEvent): void {
    event.stopPropagation();
    this.expanded.update(v => !v);
  }
}
