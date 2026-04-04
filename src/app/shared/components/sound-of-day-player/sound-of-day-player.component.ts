import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { SoundOfDayService } from '../../../core/services/sound-of-day.service';

@Component({
  selector: 'app-sound-of-day-player',
  templateUrl: './sound-of-day-player.component.html',
  styleUrl: './sound-of-day-player.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SoundOfDayPlayerComponent {
  protected readonly sod = inject(SoundOfDayService);

  protected formatDate(d: Date): string {
    return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  }

  protected onToggle(event: MouseEvent): void {
    event.stopPropagation();
    if (this.sod.state() === 'playing') {
      this.sod.stop();
    } else {
      void this.sod.start();
    }
  }
}
