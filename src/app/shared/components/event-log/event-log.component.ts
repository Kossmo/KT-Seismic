import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { Earthquake } from '../../../core/models/earthquake.model';

function getMagnitudeClass(mag: number): string {
  if (mag >= 7) return 'danger';
  if (mag >= 5) return 'amber';
  return 'cyan';
}

function formatTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

@Component({
  selector: 'app-event-log',
  templateUrl: './event-log.component.html',
  styleUrl: './event-log.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class EventLogComponent {
  readonly earthquakes = input<Earthquake[]>([]);
  readonly select = output<Earthquake>();

  protected getMagnitudeClass = getMagnitudeClass;
  protected formatTime = formatTime;

  protected shortenPlace(place: string): string {
    // Remove "X km N of ..." prefix if too long
    const match = place.match(/of (.+)$/);
    if (match && match[1].length < 30) return match[1];
    return place.length > 28 ? place.slice(0, 27) + '…' : place;
  }
}
