import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
  OnChanges,
  ElementRef,
  viewChild,
  effect,
  signal,
  inject,
  PLATFORM_ID,
  afterNextRender,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { Earthquake } from '../../../core/models/earthquake.model';
import { FeedType } from '../../../core/config/map.config';

interface TimeRange {
  start: Date;
  end: Date;
}

function getMagnitudeColor(mag: number): string {
  if (mag >= 7) return '#ff2200';
  if (mag >= 5) return '#ff7700';
  if (mag >= 3) return '#ffaa00';
  return '#44cc66';
}

@Component({
  selector: 'app-timeline',
  templateUrl: './timeline.component.html',
  styleUrl: './timeline.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class TimelineComponent implements OnChanges {
  private readonly platformId = inject(PLATFORM_ID);

  readonly earthquakes = input<Earthquake[]>([]);
  readonly feedType = input<FeedType>('day');
  readonly timeRangeChange = output<TimeRange>();

  protected readonly canvasRef = viewChild<ElementRef<HTMLCanvasElement>>('timelineCanvas');
  protected readonly windowRef = viewChild<ElementRef<HTMLDivElement>>('timelineWindow');

  // Window position as fraction [0, 1]
  private windowStart = signal(0);
  private windowEnd = signal(1);

  private dragging: 'left' | 'right' | 'body' | null = null;
  private dragStartX = 0;
  private dragStartWindowStart = 0;
  private dragStartWindowEnd = 0;

  constructor() {
    afterNextRender(() => {
      this.drawCanvas();
    });

    effect(() => {
      const eqs = this.earthquakes();
      if (eqs && isPlatformBrowser(this.platformId)) {
        this.drawCanvas();
      }
    });
  }

  ngOnChanges(): void {
    // Reset window when feed type changes
    this.windowStart.set(0);
    this.windowEnd.set(1);
    this.drawCanvas();
  }

  private get totalDurationMs(): number {
    return this.feedType() === 'week' ? 7 * 24 * 3600 * 1000 : 24 * 3600 * 1000;
  }

  private get rangeEndMs(): number {
    return Date.now();
  }

  private get rangeStartMs(): number {
    return this.rangeEndMs - this.totalDurationMs;
  }

  private drawCanvas(): void {
    const canvasEl = this.canvasRef()?.nativeElement;
    if (!canvasEl) return;

    const ctx = canvasEl.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvasEl.getBoundingClientRect();
    canvasEl.width = rect.width * dpr;
    canvasEl.height = rect.height * dpr;
    ctx.scale(dpr, dpr);

    const W = rect.width;
    const H = rect.height;

    ctx.clearRect(0, 0, W, H);

    const eqs = this.earthquakes();
    const rangeStart = this.rangeStartMs;
    const totalDuration = this.totalDurationMs;

    for (const eq of eqs) {
      const t = eq.time.getTime();
      const x = ((t - rangeStart) / totalDuration) * W;
      const tickH = Math.min(H * 0.8, Math.max(4, (eq.magnitude / 10) * H * 0.9));

      ctx.fillStyle = getMagnitudeColor(eq.magnitude);
      ctx.globalAlpha = 0.7;
      ctx.fillRect(x - 0.5, H - tickH, 1, tickH);
    }

    ctx.globalAlpha = 1;
    this.updateWindowStyle();
  }

  private updateWindowStyle(): void {
    const winEl = this.windowRef()?.nativeElement;
    if (!winEl) return;
    const s = this.windowStart();
    const e = this.windowEnd();
    winEl.style.left = `${s * 100}%`;
    winEl.style.width = `${(e - s) * 100}%`;
  }

  private emitRange(): void {
    const total = this.totalDurationMs;
    const end = this.rangeEndMs;
    const start = this.rangeStartMs;
    const s = this.windowStart();
    const e = this.windowEnd();
    this.timeRangeChange.emit({
      start: new Date(start + s * total),
      end: new Date(start + e * total),
    });
  }

  protected onPointerDown(event: PointerEvent, handle: 'left' | 'right' | 'body'): void {
    event.stopPropagation();
    this.dragging = handle;
    this.dragStartX = event.clientX;
    this.dragStartWindowStart = this.windowStart();
    this.dragStartWindowEnd = this.windowEnd();
    (event.target as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected onPointerMove(event: PointerEvent): void {
    if (!this.dragging) return;

    const container = this.canvasRef()?.nativeElement.parentElement;
    if (!container) return;
    const W = container.getBoundingClientRect().width;
    const dx = (event.clientX - this.dragStartX) / W;

    const MIN_WINDOW = 0.05;

    if (this.dragging === 'left') {
      const newStart = Math.min(
        Math.max(0, this.dragStartWindowStart + dx),
        this.dragStartWindowEnd - MIN_WINDOW
      );
      this.windowStart.set(newStart);
    } else if (this.dragging === 'right') {
      const newEnd = Math.max(
        Math.min(1, this.dragStartWindowEnd + dx),
        this.dragStartWindowStart + MIN_WINDOW
      );
      this.windowEnd.set(newEnd);
    } else {
      // body drag
      const size = this.dragStartWindowEnd - this.dragStartWindowStart;
      const newStart = Math.min(Math.max(0, this.dragStartWindowStart + dx), 1 - size);
      this.windowStart.set(newStart);
      this.windowEnd.set(newStart + size);
    }

    this.updateWindowStyle();
  }

  protected onPointerUp(): void {
    if (this.dragging) {
      this.dragging = null;
      this.emitRange();
    }
  }
}
