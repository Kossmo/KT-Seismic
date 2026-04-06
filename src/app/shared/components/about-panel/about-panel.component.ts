import {
  ChangeDetectionStrategy,
  Component,
  output,
} from '@angular/core';

@Component({
  selector: 'app-about-panel',
  templateUrl: './about-panel.component.html',
  styleUrl: './about-panel.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AboutPanelComponent {
  readonly close = output<void>();

  protected onClose(event: MouseEvent): void {
    event.stopPropagation();
    this.close.emit();
  }
}
