import {
  ChangeDetectionStrategy,
  Component,
  OnDestroy,
  OnInit,
  inject,
} from '@angular/core';
import {
  Point,
  StrokeMode,
  pieceAlphaAt,
} from './photo-corrections.util';
import { EditorPhoto } from './photo-editor.session';
import { createCanvas } from './photo-files.util';
import { drawPath } from './smart-brush.util';
import { CoarsePiece, coarsePiece, isBackground, pieceAt } from './tap-select/tap-mask.util';
import { TapMasks } from './tap-select/tap-selector';
import { WorkerTapSelector } from './tap-select/worker-tap-selector';
import { ZoomStage } from './zoom-stage';

/** Cuánto se ve la original donde se borró. */
const GHOST = 0.25;
/** Diámetro de entrada: «Seguir el borde» rinde con un pincel más grande. */
const BRUSH = 36;
const SMART_BRUSH = 60;
const TRAIL = { keep: 'rgba(22, 163, 74, 0.4)', erase: 'rgba(220, 38, 38, 0.4)' };
/** Pausa entre resaltados: manda el último punto del mouse. */
const HOVER_WAIT = 80;
export const NOT_FOUND_MESSAGE =
  'No encontré una pieza ahí. Probá en el medio o usá el pincel';
const BACKGROUND_MESSAGE = 'Eso es el fondo, queda borrado. Tocá una pieza';
export const RECOVERED_MESSAGE = 'Recuperaste una pieza';
export const REMOVED_MESSAGE = 'Quitaste una pieza';

/**
 * Corrige el recorte de la foto activa, que se ve entera: tocando la pieza que
 * falta o sobra, o pintando con el pincel.
 */
@Component({
  selector: 'db-photo-corrector',
  standalone: true,
  templateUrl: './photo-corrector.component.html',
  styleUrl: './photo-corrector.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class PhotoCorrectorComponent extends ZoomStage implements OnInit, OnDestroy {
  private readonly selector = inject(WorkerTapSelector);

  mode: StrokeMode = 'erase';
  override brushOpen = false;
  failed = false;
  preparing = true;
  private download: number | null = null;
  private message = '';
  private ready: Promise<boolean> = Promise.resolve(false);
  private taps: Promise<void> = Promise.resolve();
  private hoverNext: Point | null = null;
  private hovering = false;
  private highlight: { canvas: HTMLCanvasElement; side: number } | null = null;
  smart = true;

  override ngOnInit(): void {
    super.ngOnInit();
    this.prepare();
  }

  override ngOnDestroy(): void {
    this.session.endStroke();
    super.ngOnDestroy();
  }

  get photo(): EditorPhoto | null {
    return this.session.editing;
  }

  get hasStrokes(): boolean {
    return !!this.photo?.strokes.length;
  }

  /** Lo que se anuncia debajo del título. */
  get status(): string {
    if (!this.preparing) return this.message;
    if (this.download === null) return 'Preparando la foto…';
    const percent = Math.floor(Math.min(1, this.download) * 100);
    return `Preparando la foto… ${percent} %. La descarga es solo la primera vez.`;
  }

  retry(): void {
    this.brushOpen = false;
    this.moving = false;
    this.prepare();
  }

  toggleBrush(): void {
    this.session.endStroke();
    this.brushOpen = !this.brushOpen;
    this.moving = false;
    this.cross = null;
    this.message = '';
    this.clearHighlight();
    this.cursor.nativeElement.style.display = 'none';
  }

  reset(): void {
    this.message = '';
    this.clearHighlight();
    this.session.resetCorrections();
  }

  /** Recupera o quita la pieza de ese punto; los toques se atienden en orden. */
  tap(point: Point): Promise<void> {
    const photo = this.photo!;
    this.clearHighlight();
    this.taps = this.taps.then(() => this.applyTap(photo, point));
    return this.taps;
  }

  private prepare(): void {
    const photo = this.photo!;
    this.failed = false;
    this.preparing = true;
    this.download = null;
    this.message = '';
    this.ready = this.selector
      .prepare(photo.id, photo.source, (ratio) => {
        this.download = ratio;
        this.cdr.markForCheck();
      })
      .then(
        () => {
          this.preparing = false;
          this.cdr.markForCheck();
          return true;
        },
        () => {
          this.fail();
          return false;
        },
      );
  }

  /** Sin reconocimiento queda el pincel. */
  private fail(): void {
    if (this.destroyed) return;
    this.failed = true;
    this.preparing = false;
    this.brushOpen = true;
    this.message = '';
    this.clearHighlight();
    this.cdr.markForCheck();
  }

  private async applyTap(photo: EditorPhoto, point: Point): Promise<void> {
    const current = () => !this.destroyed && this.photo === photo && !this.brushOpen;
    if (!(await this.ready) || !current() || !this.insidePhoto(point)) return;
    const last = photo.strokes.at(-1);
    if (last?.piece && pieceAlphaAt(last.piece, point) >= 128) {
      this.session.revertPiece();
      this.announce(last.mode === 'keep' ? REMOVED_MESSAGE : RECOVERED_MESSAGE);
      return;
    }
    let masks: TapMasks;
    try {
      masks = await this.selector.select(photo.id, point);
    } catch {
      this.fail();
      return;
    }
    if (!current()) return;
    const mode = this.modeAt(point);
    // Un toque al fondo borrado no lo trae de vuelta entero.
    const coarse = mode === 'keep' ? coarsePiece(masks, photo.source, point) : null;
    if (coarse && isBackground(coarse, masks, photo.source)) {
      this.announce(BACKGROUND_MESSAGE);
      return;
    }
    const piece = pieceAt(photo.source, masks, point, mode);
    if (!piece) {
      this.announce(NOT_FOUND_MESSAGE);
      return;
    }
    this.session.addPiece(mode, point, piece);
    this.announce(mode === 'keep' ? RECOVERED_MESSAGE : REMOVED_MESSAGE);
  }

  private announce(message: string): void {
    this.message = message;
    this.refresh();
  }

  private insidePhoto({ x, y }: Point): boolean {
    const { width, height } = this.photo!.source;
    return x >= 0 && y >= 0 && x < width && y < height;
  }

  /** Lo que ya no se ve se recupera; lo que se ve se quita. */
  private modeAt({ x, y }: Point): StrokeMode {
    const canvas = createCanvas({ width: 1, height: 1 });
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    const source = this.session.cutoutResult(this.photo!)!;
    ctx.drawImage(source, Math.floor(x), Math.floor(y), 1, 1, 0, 0, 1, 1);
    return ctx.getImageData(0, 0, 1, 1).data[3] < 128 ? 'keep' : 'erase';
  }

  /** Resalta la pieza bajo el mouse: un pedido a la vez y gana el último. */
  private async hover(point: Point): Promise<void> {
    this.hoverNext = point;
    if (this.hovering) return;
    this.hovering = true;
    const photo = this.photo!;
    while (this.hoverNext && !this.destroyed) {
      const at: Point = this.hoverNext;
      try {
        const masks = await this.selector.select(photo.id, at);
        // Si mientras tanto salió o tocó, este resultado ya no vale.
        if (this.destroyed || this.photo !== photo || this.hoverNext === null) break;
        const found = this.insidePhoto(at) ? coarsePiece(masks, photo.source, at) : null;
        const mode = this.modeAt(at);
        const skip = !found || (mode === 'keep' && isBackground(found, masks, photo.source));
        this.highlight = skip ? null : paintHighlight(masks, found, mode);
        this.scheduleDraw();
      } catch {
        break;
      }
      if (this.hoverNext === at) this.hoverNext = null;
      await new Promise((resolve) => setTimeout(resolve, HOVER_WAIT));
    }
    this.hovering = false;
  }

  protected override clearHighlight(): void {
    this.hoverNext = null;
    if (!this.highlight) return;
    this.highlight = null;
    this.scheduleDraw();
  }

  /** Diámetro del pincel en pantalla. */
  get brush(): number {
    return this.chosenBrush ?? (this.smart ? SMART_BRUSH : BRUSH);
  }

  pick(mode: StrokeMode): void {
    this.mode = mode;
    this.moving = false;
  }

  protected override beginPaint(point: Point, radius: number): void {
    this.session.beginStroke(this.mode, radius, point, this.smart);
  }

  protected override movePaint(points: Point[]): void {
    this.session.extendStroke(points);
  }

  protected override finishPaint(): void {
    this.session.endStroke();
  }

  protected override cancelPaint(): void {
    this.session.cancelStroke();
  }

  protected override touch(point: Point): void {
    void this.tap(point);
  }

  protected override over(point: Point): void {
    if (!this.brushOpen && !this.preparing && !this.failed) void this.hover(point);
  }

  protected override arrow(step: [number, number], far: boolean): void {
    if (this.brushOpen) {
      this.pan(...step);
      return;
    }
    this.moveCross(step, far);
    if (!this.preparing && !this.failed) void this.hover(this.crossPoint());
  }

  protected override enter(): boolean {
    if (this.brushOpen) return false;
    const point = this.crossPoint();
    this.cdr.markForCheck();
    void this.tap(point);
    return true;
  }

  protected paint(ctx: CanvasRenderingContext2D, photo: EditorPhoto): void {
    if (!photo.cutout) return;
    ctx.globalAlpha = GHOST;
    ctx.drawImage(this.session.sourceOf(photo), 0, 0);
    ctx.globalAlpha = 1;
    ctx.drawImage(this.session.cutoutResult(photo)!, 0, 0);
    if (this.highlight) {
      const size = this.highlight.side;
      ctx.drawImage(this.highlight.canvas, 0, 0, size, size);
    }
    this.drawTrail(ctx, photo);
  }

  /** Recorrido del pincel que sigue el borde, mientras no se soltó. */
  private drawTrail(ctx: CanvasRenderingContext2D, photo: EditorPhoto): void {
    const stroke = photo.strokes.at(-1);
    if (!this.painting || !stroke?.smart) return;
    ctx.fillStyle = ctx.strokeStyle = TRAIL[stroke.mode];
    drawPath(ctx, stroke.points, stroke.radius);
  }
}

/** La pieza pintada a la resolución del modelo: solo para señalarla. */
function paintHighlight(
  masks: TapMasks,
  piece: CoarsePiece,
  mode: StrokeMode,
): { canvas: HTMLCanvasElement; side: number } {
  const canvas = createCanvas({ width: masks.side, height: masks.side });
  const image = new ImageData(masks.side, masks.side);
  const [r, g, b] = mode === 'keep' ? [22, 163, 74] : [220, 38, 38];
  for (let i = 0; i < piece.cells.length; i++) {
    if (piece.cells[i]) image.data.set([r, g, b, 110], i * 4);
  }
  canvas.getContext('2d')!.putImageData(image, 0, 0);
  return { canvas, side: masks.side / masks.scale };
}
