import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  effect,
  afterNextRender,
  OnDestroy,
} from '@angular/core';
import type * as L from 'leaflet';
import { EarthquakeService } from '../../core/services/earthquake.service';
import { SonificationService } from '../../core/services/sonification.service';
import { PlaybackService } from '../../core/services/playback.service';
import { WaveRendererService } from '../../core/services/wave-renderer.service';
import { Earthquake } from '../../core/models/earthquake.model';
import { MAP_CONFIG } from '../../core/config/map.config';
import { InfoPanelComponent } from '../../shared/components/info-panel/info-panel.component';
import { PlaybackBarComponent } from '../../shared/components/playback-bar/playback-bar.component';
import { EventLogComponent } from '../../shared/components/event-log/event-log.component';
import { EventSidePanelComponent } from '../../shared/components/event-side-panel/event-side-panel.component';

@Component({
  selector: 'app-map',
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InfoPanelComponent, PlaybackBarComponent, EventLogComponent, EventSidePanelComponent],
})
export class MapComponent implements OnDestroy {
  protected readonly earthquakeService = inject(EarthquakeService);
  protected readonly sonificationService = inject(SonificationService);
  protected readonly playbackService = inject(PlaybackService);
  private readonly waveRenderer = inject(WaveRendererService);

  protected readonly selectedEarthquake = signal<Earthquake | null>(null);
  protected readonly sidePanelOpen = signal(false);

  private map: L.Map | null = null;

  constructor() {
    afterNextRender(() => {
      void this.initMap();
    });

    // When earthquake data loads, feed it into the playback engine
    effect(() => {
      const earthquakes = this.earthquakeService.earthquakes();
      if (earthquakes.length > 0) {
        this.playbackService.setDataset(earthquakes);
      }
    });

    // Forward active waves to the renderer
    effect(() => {
      const waves = this.playbackService.activeWaves();
      this.waveRenderer.updateWaves(waves);
    });

    // Sonify new waves as they appear
    effect(() => {
      const recent = this.playbackService.recentEarthquakes();
      if (recent.length > 0) {
        this.sonificationService.play(recent[0]);
      }
    });
  }

  private async initMap(): Promise<void> {
    const L = await import('leaflet');

    const mapEl = document.getElementById('seismic-map');
    if (!mapEl) return;

    const worldBounds = L.latLngBounds([-85, -180], [85, 180]);

    this.map = L.map(mapEl, {
      center: MAP_CONFIG.center,
      zoom: MAP_CONFIG.zoom,
      minZoom: MAP_CONFIG.minZoom,
      maxZoom: MAP_CONFIG.maxZoom,
      maxBounds: worldBounds,
      maxBoundsViscosity: 1.0,
      preferCanvas: true,
      zoomControl: false,      // repositioned manually
      attributionControl: false, // repositioned manually
    });

    // Attribution top-left (below status badge)
    L.control.attribution({ position: 'topleft', prefix: '' }).addTo(this.map);


    L.tileLayer(MAP_CONFIG.tileUrl, {
      attribution: MAP_CONFIG.tileAttribution,
      subdomains: 'abcd',
      maxZoom: MAP_CONFIG.maxZoom,
    }).addTo(this.map);

    this.waveRenderer.init(this.map);
  }

  protected async onMapClick(): Promise<void> {
    if (!this.sonificationService.audioReady()) {
      await this.sonificationService.init();
    }
  }

  protected onSelectEarthquake(eq: Earthquake): void {
    this.selectedEarthquake.set(eq);
  }

  protected onClosePanel(): void {
    this.selectedEarthquake.set(null);
  }

  protected toggleSidePanel(event: MouseEvent): void {
    event.stopPropagation();
    this.sidePanelOpen.update(v => !v);
  }

  ngOnDestroy(): void {
    this.waveRenderer.destroy();
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }
}
