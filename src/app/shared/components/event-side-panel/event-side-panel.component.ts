import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { EarthquakeService } from '../../../core/services/earthquake.service';
import { PlaybackService } from '../../../core/services/playback.service';
import { SonificationService } from '../../../core/services/sonification.service';
import { MemeAudioService } from '../../../core/services/meme-audio.service';
import { Earthquake } from '../../../core/models/earthquake.model';
import { RelativeTimePipe } from '../../pipes/relative-time.pipe';

@Component({
  selector: 'app-event-side-panel',
  templateUrl: './event-side-panel.component.html',
  styleUrl: './event-side-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RelativeTimePipe],
})
export class EventSidePanelComponent {
  private readonly earthquakeService = inject(EarthquakeService);
  private readonly playbackService = inject(PlaybackService);
  private readonly sonificationService = inject(SonificationService);
  private readonly memeAudio = inject(MemeAudioService);

  readonly open = input<boolean>(false);
  readonly close = output<void>();
  readonly focusEarthquake = output<Earthquake>();

  protected readonly minMag = signal(0);
  protected readonly lastTriggeredId = signal<string | null>(null);

  protected readonly earthquakes = computed(() => {
    const min = this.minMag();
    return this.earthquakeService.earthquakes()
      .filter(eq => eq.magnitude >= min)
      .sort((a, b) => b.time.getTime() - a.time.getTime())
      .slice(0, 300);
  });

  protected readonly magFilters = [0, 2, 4, 5, 6] as const;

  protected getMagClass(mag: number): string {
    if (mag >= 7) return 'danger';
    if (mag >= 5) return 'amber';
    if (mag >= 3) return 'cyan';
    return 'dim';
  }

  protected formatDepth(km: number): string {
    return `${Math.round(km)} km`;
  }

  protected async onEntryClick(eq: Earthquake, event: MouseEvent): Promise<void> {
    event.stopPropagation();
    this.lastTriggeredId.set(eq.id);

    this.playbackService.triggerNow(eq);

    if (!this.sonificationService.audioReady()) {
      await this.sonificationService.init();
    }
    if (this.sonificationService.memeMode()) {
      this.memeAudio.play(eq, this.sonificationService.volume());
    } else {
      this.sonificationService.play(eq);
    }

    // Clear highlight after animation
    setTimeout(() => {
      if (this.lastTriggeredId() === eq.id) {
        this.lastTriggeredId.set(null);
      }
    }, 1500);
  }

  protected onLocate(eq: Earthquake, event: MouseEvent): void {
    event.stopPropagation();
    this.focusEarthquake.emit(eq);
  }

  protected onClose(event: MouseEvent): void {
    event.stopPropagation();
    this.close.emit();
  }

  protected setMinMag(mag: number, event: MouseEvent): void {
    event.stopPropagation();
    this.minMag.set(mag);
  }
}
