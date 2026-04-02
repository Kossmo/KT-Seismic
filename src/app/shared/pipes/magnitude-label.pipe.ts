import { Pipe, PipeTransform } from '@angular/core';

@Pipe({ name: 'magnitudeLabel', standalone: true })
export class MagnitudeLabelPipe implements PipeTransform {
  transform(mag: number): string {
    if (mag < 2) return 'Micro';
    if (mag < 3) return 'Minor';
    if (mag < 4) return 'Light';
    if (mag < 5) return 'Moderate';
    if (mag < 6) return 'Strong';
    if (mag < 7) return 'Major';
    return 'Great';
  }
}
