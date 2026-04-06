import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { DecimalPipe } from '@angular/common';
import { Earthquake } from '../../../core/models/earthquake.model';
import { MagnitudeLabelPipe } from '../../pipes/magnitude-label.pipe';
import { RelativeTimePipe } from '../../pipes/relative-time.pipe';

@Component({
  selector: 'app-info-panel',
  templateUrl: './info-panel.component.html',
  styleUrl: './info-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MagnitudeLabelPipe, RelativeTimePipe, DecimalPipe],
})
export class InfoPanelComponent {
  readonly earthquake = input<Earthquake | null>(null);
  readonly close = output<void>();
  readonly replay = output<void>();
  readonly backToList = output<void>();

  protected onClose(event: MouseEvent): void {
    event.stopPropagation();
    this.close.emit();
  }

  protected onReplay(event: MouseEvent): void {
    event.stopPropagation();
    this.replay.emit();
  }

  protected onBackToList(event: MouseEvent): void {
    event.stopPropagation();
    this.backToList.emit();
  }
}
