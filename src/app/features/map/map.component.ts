import {
  ChangeDetectionStrategy,
  Component,
  inject,
  signal,
  effect,
  untracked,
  afterNextRender,
  OnDestroy,
} from '@angular/core';
import type * as L from 'leaflet';
import type { HeatLayer } from 'leaflet.heat';
import { EarthquakeService } from '../../core/services/earthquake.service';
import { SonificationService } from '../../core/services/sonification.service';
import { MemeAudioService } from '../../core/services/meme-audio.service';
import { PlaybackService } from '../../core/services/playback.service';
import { WaveRendererService } from '../../core/services/wave-renderer.service';
import { Earthquake } from '../../core/models/earthquake.model';
import { MAP_CONFIG } from '../../core/config/map.config';
import { InfoPanelComponent } from '../../shared/components/info-panel/info-panel.component';
import { PlaybackBarComponent } from '../../shared/components/playback-bar/playback-bar.component';
import { EventLogComponent } from '../../shared/components/event-log/event-log.component';
import { EventSidePanelComponent } from '../../shared/components/event-side-panel/event-side-panel.component';
import { StatsOverlayComponent } from '../../shared/components/stats-overlay/stats-overlay.component';
import { SoundOfDayPlayerComponent } from '../../shared/components/sound-of-day-player/sound-of-day-player.component';
import { AboutPanelComponent } from '../../shared/components/about-panel/about-panel.component';

@Component({
  selector: 'app-map',
  templateUrl: './map.component.html',
  styleUrl: './map.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [InfoPanelComponent, PlaybackBarComponent, EventLogComponent, EventSidePanelComponent, StatsOverlayComponent, SoundOfDayPlayerComponent, AboutPanelComponent],
})
export class MapComponent implements OnDestroy {
  protected readonly earthquakeService = inject(EarthquakeService);
  protected readonly sonificationService = inject(SonificationService);
  protected readonly playbackService = inject(PlaybackService);
  private readonly waveRenderer = inject(WaveRendererService);
  private readonly memeAudio = inject(MemeAudioService);

  protected readonly selectedEarthquake = signal<Earthquake | null>(null);
  protected readonly sidePanelOpen = signal(false);
  protected readonly aboutOpen = signal(false);
  protected readonly heatmapVisible = signal(false);
  protected readonly faultLinesVisible = signal(false);

  private map: L.Map | null = null;
  private leaflet: typeof import('leaflet') | null = null;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  private leafletHeat: ((latlngs: Array<[number, number, number?]>, options?: object) => HeatLayer) | null = null;
  private heatLayer: HeatLayer | null = null;
  private heatMoveHandler: (() => void) | null = null;
  private faultLayer: L.GeoJSON | null = null;
  private faultData: unknown = null; // cached after first fetch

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

    // Update heatmap when visibility or data changes
    effect(() => {
      const visible = this.heatmapVisible();
      const eqs = this.earthquakeService.earthquakes();
      this.updateHeatmap(visible, eqs);
    });

    // Toggle fault lines layer
    effect(() => {
      void this.updateFaultLines(this.faultLinesVisible());
    });

    // Sonify new waves as they appear
    effect(() => {
      const recent = this.playbackService.recentEarthquakes();
      if (recent.length === 0) return;
      untracked(() => {
        if (this.sonificationService.memeMode()) {
          this.memeAudio.play(recent[0], this.sonificationService.volume());
        } else {
          this.sonificationService.play(recent[0]);
        }
      });
    });
  }

  private async initMap(): Promise<void> {
    // In production, esbuild wraps CJS modules so dynamic import() returns { default: L }.
    // We must unwrap .default to get the actual Leaflet namespace.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const leafletModule = await import('leaflet') as any;
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const L = (leafletModule.default ?? leafletModule) as typeof import('leaflet');
    this.leaflet = L;

    // leaflet.heat must be loaded via CDN script tag (not bundled) and needs a mutable
    // plain-object copy of L — ESM namespaces are sealed so it can't patch them directly.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const mutableL: Record<string, unknown> = Object.assign({}, L as any);
    (window as any)['L'] = mutableL;
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://unpkg.com/leaflet.heat@0.2.0/dist/leaflet-heat.js';
      script.onload = () => resolve();
      script.onerror = () => reject(new Error('leaflet.heat CDN load failed'));
      document.head.appendChild(script);
    });
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.leafletHeat = mutableL['heatLayer'] as any;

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

    L.tileLayer(MAP_CONFIG.tileUrl, {
      attribution: MAP_CONFIG.tileAttribution,
      subdomains: 'abcd',
      maxZoom: MAP_CONFIG.maxZoom,
    }).addTo(this.map);

    this.waveRenderer.init(this.map);
  }

  private updateHeatmap(visible: boolean, eqs: Earthquake[]): void {
    // Remove existing layer and move listener
    if (this.heatLayer) {
      this.heatLayer.remove();
      this.heatLayer = null;
    }
    if (this.heatMoveHandler && this.map) {
      this.map.off('move', this.heatMoveHandler);
      this.heatMoveHandler = null;
    }
    if (!visible || !this.map || !this.leafletHeat || eqs.length === 0) return;

    const points = eqs.map(eq =>
      [eq.lat, eq.lng, Math.min(eq.magnitude / 8, 1)] as [number, number, number]
    );
    this.heatLayer = this.leafletHeat(points, {
      radius: 25,
      blur: 15,
      maxZoom: 10,
      gradient: { 0.3: '#44cc66', 0.6: '#ffaa00', 1.0: '#ff3333' },
    }).addTo(this.map);

    // leaflet.heat only redraws on moveend — force redraw during pan/fly
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.heatMoveHandler = () => (this.heatLayer as any)?._reset();
    this.map.on('move', this.heatMoveHandler);
  }

  private async updateFaultLines(visible: boolean): Promise<void> {
    if (this.faultLayer) {
      this.faultLayer.remove();
      this.faultLayer = null;
    }
    if (!visible || !this.map || !this.leaflet) return;

    if (!this.faultData) {
      try {
        const res = await fetch('https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json');
        this.faultData = await res.json();
      } catch {
        this.faultLinesVisible.set(false);
        return;
      }
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    this.faultLayer = this.leaflet.geoJSON(this.faultData as any, {
      style: {
        color: '#00e5ff',
        weight: 0.8,
        opacity: 0.18,
        fill: false,
      },
    }).addTo(this.map);
  }

  protected onSelectEarthquake(eq: Earthquake): void {
    this.selectedEarthquake.set(eq);
  }

  protected onClosePanel(): void {
    this.selectedEarthquake.set(null);
  }

  protected onFocusEarthquake(eq: Earthquake): void {
    this.map?.flyTo([eq.lat, eq.lng], 7, { animate: true, duration: 1.2 });
    // On mobile the side panel is a full-width bottom sheet — close it and show
    // the info panel so the user can see the fly-to and replay the event
    if (window.innerWidth <= 768) {
      this.sidePanelOpen.set(false);
      this.selectedEarthquake.set(eq);
    }
  }

  protected onReplayFromInfoPanel(): void {
    const eq = this.selectedEarthquake();
    if (eq) this.playbackService.triggerNow(eq);
  }

  protected onBackToList(): void {
    this.selectedEarthquake.set(null);
    this.sidePanelOpen.set(true);
  }

  protected toggleSidePanel(event: MouseEvent): void {
    event.stopPropagation();
    this.sidePanelOpen.update(v => !v);
  }

  ngOnDestroy(): void {
    if (this.heatMoveHandler && this.map) {
      this.map.off('move', this.heatMoveHandler);
    }
    this.heatLayer?.remove();
    this.faultLayer?.remove();
    this.waveRenderer.destroy();
    if (this.map) {
      this.map.remove();
      this.map = null;
    }
  }
}
