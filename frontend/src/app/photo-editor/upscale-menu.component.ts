import {
  AfterViewInit,
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  Output,
  inject,
} from '@angular/core';
import { UPSCALE_NOTE, UpscaleChoices } from './photo-upscale.util';

/** Desplegable de «Agrandar». */
@Component({
  selector: 'db-upscale-menu',
  standalone: true,
  templateUrl: './upscale-menu.component.html',
  styleUrl: './parts-menu.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { tabindex: '-1' },
})
export class UpscaleMenuComponent implements AfterViewInit {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly note = UPSCALE_NOTE;
  @Input({ required: true }) choices!: UpscaleChoices;
  @Input() current: 1 | 2 | 4 = 1;
  @Output() pick = new EventEmitter<1 | 2 | 4>();

  /** El botón que lo abrió ya no está: el foco queda acá y Esc lo cierra. */
  ngAfterViewInit(): void {
    const element = this.host.nativeElement;
    (element.querySelector('button') ?? element).focus({ preventScroll: true });
  }
}
