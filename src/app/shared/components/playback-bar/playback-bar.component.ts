import {
  ChangeDetectionStrategy,
  Component,
  inject,
  computed,
} from '@angular/core';
import { EarthquakeService } from '../../../core/services/earthquake.service';
import { PlaybackService, PlaybackSpeed } from '../../../core/services/playback.service';
import { FEED_LABELS, FeedType } from '../../../core/config/map.config';

@Component({
  selector: 'app-playback-bar',
  templateUrl: './playback-bar.component.html',
  styleUrl: './playback-bar.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PlaybackBarComponent {
  protected readonly playback = inject(PlaybackService);
  protected readonly earthquakeService = inject(EarthquakeService);

  protected readonly feedLabels = FEED_LABELS;
  protected readonly feedTypes: FeedType[] = ['day', 'week', 'month'];
  protected readonly speeds: PlaybackSpeed[] = [1, 10, 100, 1000, 10000];

  protected formatSpeed(s: PlaybackSpeed): string {
    if (s >= 10000) return '10k×';
    if (s >= 1000) return '1k×';
    return `${s}×`;
  }

  protected readonly currentTimeStr = computed(() => {
    const d = this.playback.currentTime();
    return this.formatUtc(d);
  });

  protected readonly progressValue = computed(() =>
    Math.round(this.playback.progress() * 10000)
  );

  private formatUtc(d: Date): string {
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ` +
           `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())} UTC`;
  }

  protected onScrub(event: Event): void {
    const value = Number((event.target as HTMLInputElement).value);
    this.playback.seek(value / 10000);
  }

  protected onFeedChange(feed: FeedType, event: MouseEvent): void {
    event.stopPropagation();
    this.earthquakeService.feedType.set(feed);
    this.playback.rewind();
  }

  protected onPlayPause(event: MouseEvent): void {
    event.stopPropagation();
    if (this.playback.playing()) {
      this.playback.pause();
    } else {
      this.playback.play();
    }
  }

  protected onRewind(event: MouseEvent): void {
    event.stopPropagation();
    this.playback.rewind();
  }

  protected onLive(event: MouseEvent): void {
    event.stopPropagation();
    this.playback.goLive();
  }

  protected onSpeed(s: PlaybackSpeed, event: MouseEvent): void {
    event.stopPropagation();
    this.playback.setSpeed(s);
  }
}
