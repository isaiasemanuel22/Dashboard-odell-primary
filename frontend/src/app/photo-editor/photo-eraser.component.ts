import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
} from '@angular/core';
import type { Point } from './photo-corrections.util';
import type { EditorPhoto } from './photo-editor.session';
import { drawPath } from './smart-brush.util';
import { ZoomStage } from './zoom-stage';

/** Diámetro de entrada del pincel. */
const BRUSH = 28;
const TRAIL = 'rgba(220, 38, 38, 0.45)';
export const TOO_BIG_MESSAGE = 'Es muy grande para borrarlo bien. Probá por partes';

/** «Borrar un detalle»: se pinta encima y al soltar se rellena con lo de alrededor. */
@Component({
  selector: 'db-photo-eraser',
  standalone: true,
  templateUrl: './photo-eraser.component.html',
  styleUrl: './photo-corrector.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoEraserComponent extends ZoomStage implements OnDestroy {
  filling = false;
  private message = '';
  private trail: { points: Point[]; radius: number } | null = null;

  get photo(): EditorPhoto | null {
    return this.session.active;
  }

  get brushOpen(): boolean {
    return true;
  }

  get brush(): number {
    return this.chosenBrush ?? BRUSH;
  }

  get hasDetails(): boolean {
    return !!this.photo?.details.length;
  }

  get status(): string {
    return this.filling ? 'Rellenando…' : this.message;
  }

  reset(): void {
    this.message = '';
    this.session.resetDetails();
  }

  /** Rellena lo pintado; mientras tanto no se aceptan otros trazos. */
  async erase(points: readonly Point[], radius: number): Promise<void> {
    this.filling = true;
    this.message = '';
    this.refresh();
    try {
      const result = await this.session.eraseDetail(points, radius);
      if (result === 'too-big') this.message = TOO_BIG_MESSAGE;
      else if (result === 'done') this.message = 'Listo, quedó borrado';
    } catch (error) {
      this.message = (error as Error).message;
    }
    this.filling = false;
    this.trail = null;
    if (this.destroyed) return;
    this.refresh();
  }

  protected override beginPaint(point: Point, radius: number): void {
    if (this.filling) return;
    this.message = '';
    this.trail = { points: [point], radius };
    this.refresh();
  }

  protected override movePaint(points: Point[]): void {
    if (this.filling || !this.trail) return;
    this.trail.points.push(...points);
    this.scheduleDraw();
  }

  protected override finishPaint(): void {
    if (this.filling || !this.trail) return;
    void this.erase(this.trail.points, this.trail.radius);
  }

  protected override cancelPaint(): void {
    if (this.filling) return;
    this.trail = null;
    this.scheduleDraw();
  }

  /** Con el teclado, Enter borra lo que hay bajo la cruz. */
  protected override arrow(step: [number, number], far: boolean): void {
    this.moveCross(step, far);
  }

  protected override enter(): boolean {
    const point = this.crossPoint();
    this.cdr.markForCheck();
    if (!this.filling) {
      const radius = this.brush / 2 / this.scale;
      this.trail = { points: [point], radius };
      void this.erase([point], radius);
    }
    return true;
  }

  protected paint(ctx: CanvasRenderingContext2D, photo: EditorPhoto): void {
    const cut = this.session.effective(photo).removeBg ? this.session.cutoutResult(photo) : null;
    if (cut) {
      ctx.globalAlpha = 0.25;
      ctx.drawImage(this.session.sourceOf(photo), 0, 0);
      ctx.globalAlpha = 1;
      ctx.drawImage(cut, 0, 0);
    } else ctx.drawImage(this.session.sourceOf(photo), 0, 0);
    if (!this.trail) return;
    ctx.fillStyle = ctx.strokeStyle = TRAIL;
    drawPath(ctx, this.trail.points, this.trail.radius);
  }
}
