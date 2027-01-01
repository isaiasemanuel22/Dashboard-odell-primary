import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  HostListener,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';

export interface PhotoViewerData {
  /** Ya resueltas: se usan tal cual. */
  urls: string[];
  index: number;
  name: string;
}

/** Recorrido mínimo del dedo para pasar de foto. */
const SWIPE_PX = 50;

@Component({
  selector: 'app-photo-viewer',
  standalone: true,
  templateUrl: './photo-viewer.component.html',
  styleUrl: './photo-viewer.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoViewerComponent {
  readonly data = inject<PhotoViewerData>(DIALOG_DATA);
  private readonly ref = inject<DialogRef<void>>(DialogRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly cdr = inject(ChangeDetectorRef);

  index = Math.min(Math.max(this.data.index, 0), this.data.urls.length - 1);
  readonly failed = new Set<number>();
  private touch: { x: number; y: number } | null = null;

  constructor() {
    // El foco puede quedar en el contenedor del diálogo, fuera de este elemento.
    this.ref.keydownEvents
      .pipe(takeUntilDestroyed())
      .subscribe((event) => {
        if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
        event.preventDefault();
        this.step(event.key === 'ArrowLeft' ? -1 : 1);
      });
  }

  get multiple(): boolean {
    return this.data.urls.length > 1;
  }

  step(delta: number): void {
    const total = this.data.urls.length;
    this.index = (this.index + delta + total) % total;
    this.cdr.markForCheck();
  }

  close(): void {
    this.ref.close();
  }

  /** Tocar el fondo cierra; la foto y los botones no. */
  @HostListener('click', ['$event'])
  onClick(event: MouseEvent): void {
    const target = event.target as HTMLElement;
    if (
      target === this.host.nativeElement ||
      target.classList.contains('pv__stage')
    ) {
      this.close();
    }
  }

  @HostListener('touchstart', ['$event'])
  onTouchStart(event: TouchEvent): void {
    const [finger] = Array.from(event.touches);
    this.touch =
      event.touches.length === 1 ? { x: finger.clientX, y: finger.clientY } : null;
  }

  @HostListener('touchend', ['$event'])
  onTouchEnd(event: TouchEvent): void {
    const start = this.touch;
    this.touch = null;
    const finger = event.changedTouches[0];
    if (!start || !finger || !this.multiple) return;
    const dx = finger.clientX - start.x;
    const dy = finger.clientY - start.y;
    if (Math.abs(dx) < SWIPE_PX || Math.abs(dx) <= Math.abs(dy)) return;
    this.step(dx < 0 ? 1 : -1);
  }
}
