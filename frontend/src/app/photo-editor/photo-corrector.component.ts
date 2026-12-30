import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  Input,
  OnDestroy,
  OnInit,
  Output,
  ViewChild,
  inject,
} from '@angular/core';
import { Subscription } from 'rxjs';
import {
  Point,
  StrokeMode,
  pieceAlphaAt,
  spacedPoints,
} from './photo-corrections.util';
import { EditorPhoto, PhotoEditorSession } from './photo-editor.session';
import { createCanvas } from './photo-files.util';
import { drawPath } from './smart-brush.util';
import { CoarsePiece, coarsePiece, isBackground, pieceAt } from './tap-select/tap-mask.util';
import { TapMasks } from './tap-select/tap-selector';
import { WorkerTapSelector } from './tap-select/worker-tap-selector';

const MAX_ZOOM = 8;
const ZOOM_STEP = 1.5;
/** Cuánto se ve la original donde se borró. */
const GHOST = 0.25;
/** Diámetro de entrada: «Seguir el borde» rinde con un pincel más grande. */
const BRUSH = 36;
const SMART_BRUSH = 60;
const TRAIL = { keep: 'rgba(22, 163, 74, 0.4)', erase: 'rgba(220, 38, 38, 0.4)' };
/** Movimiento a partir del cual un toque es un arrastre. */
const DRAG_THRESHOLD = 6;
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
export class PhotoCorrectorComponent implements OnInit, AfterViewInit, OnDestroy {
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly selector = inject(WorkerTapSelector);

  @Input({ required: true }) session!: PhotoEditorSession;
  @Output() done = new EventEmitter<void>();

  @ViewChild('stage', { static: true }) private stage!: ElementRef<HTMLElement>;
  @ViewChild('canvas', { static: true }) private canvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('cursor', { static: true }) private cursor!: ElementRef<HTMLElement>;

  mode: StrokeMode = 'erase';
  brushOpen = false;
  failed = false;
  preparing = true;
  /** Cruz para elegir con el teclado, en píxeles de la vista. */
  cross: { x: number; y: number } | null = null;
  private download: number | null = null;
  private message = '';
  private ready: Promise<boolean> = Promise.resolve(false);
  private taps: Promise<void> = Promise.resolve();
  private press: { pointerId: number; x: number; y: number; moved: boolean; tap: boolean } | null = null;
  private hoverNext: Point | null = null;
  private hovering = false;
  private highlight: { canvas: HTMLCanvasElement; side: number } | null = null;
  private destroyed = false;
  moving = false;
  smart = true;
  /** Tamaño que eligió el usuario; sin elegir, el de entrada del modo. */
  private chosenBrush: number | null = null;
  zoom = 1;

  /** Punto de la foto que queda en el centro de la vista. */
  private center: Point = { x: 0, y: 0 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private painting: { pointerId: number; last: Point; radius: number } | null = null;
  private pinch: { distance: number; zoom: number; anchor: Point } | null = null;
  private frameRequest = 0;
  private observer?: ResizeObserver;
  private subscription?: Subscription;

  ngOnInit(): void {
    const { width, height } = this.photo!.source;
    this.center = { x: width / 2, y: height / 2 };
    this.subscription = this.session.changes.subscribe(() => this.refresh());
    // En captura: Esc sale de la corrección antes de que lo vea el diálogo.
    document.addEventListener('keydown', this.onEscape, true);
    this.prepare();
  }

  ngAfterViewInit(): void {
    if (typeof ResizeObserver !== 'undefined') {
      this.observer = new ResizeObserver(() => this.scheduleDraw());
      this.observer.observe(this.stage.nativeElement);
    }
    this.stage.nativeElement.focus({ preventScroll: true });
    this.scheduleDraw();
  }

  ngOnDestroy(): void {
    this.destroyed = true;
    this.session.endStroke();
    this.subscription?.unsubscribe();
    this.observer?.disconnect();
    cancelAnimationFrame(this.frameRequest);
    document.removeEventListener('keydown', this.onEscape, true);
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

  private clearHighlight(): void {
    this.hoverNext = null;
    if (!this.highlight) return;
    this.highlight = null;
    this.scheduleDraw();
  }

  /** Diámetro del pincel en pantalla. */
  get brush(): number {
    return this.chosenBrush ?? (this.smart ? SMART_BRUSH : BRUSH);
  }

  get maxZoom(): number {
    return MAX_ZOOM;
  }

  pick(mode: StrokeMode): void {
    this.mode = mode;
    this.moving = false;
  }

  setBrush(value: string): void {
    this.chosenBrush = Number(value);
  }

  zoomIn(): void {
    this.zoomAt(this.zoom * ZOOM_STEP);
  }

  zoomOut(): void {
    this.zoomAt(this.zoom / ZOOM_STEP);
  }

  seeWhole(): void {
    this.zoom = 1;
    this.refresh();
  }

  /** Píxeles de pantalla por píxel de la foto. */
  get scale(): number {
    const { width, height } = this.photo!.source;
    const view = this.viewRect();
    return Math.min(view.width / width, view.height / height) * this.zoom;
  }

  toPhoto(clientX: number, clientY: number): Point {
    const view = this.viewRect();
    const scale = this.scale;
    return {
      x: this.center.x + (clientX - view.left - view.width / 2) / scale,
      y: this.center.y + (clientY - view.top - view.height / 2) / scale,
    };
  }

  onPointerDown(event: PointerEvent): void {
    event.preventDefault();
    this.stage.nativeElement.focus({ preventScroll: true });
    try {
      this.stage.nativeElement.setPointerCapture(event.pointerId);
    } catch {
      // Puntero ya soltado: se sigue sin capturarlo.
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    this.cross = null;

    if (this.pointers.size === 2) {
      // Segundo dedo: era un gesto, no un trazo ni un toque.
      if (this.painting) this.session.cancelStroke();
      this.painting = null;
      this.press = null;
      this.clearHighlight();
      const { distance, middle } = this.gesture();
      this.pinch = { distance, zoom: this.zoom, anchor: this.toPhoto(middle.x, middle.y) };
      return;
    }
    if (this.pointers.size > 2 || event.button > 1) return;

    const drag = event.button === 1 || (this.brushOpen && this.moving);
    if (drag || !this.brushOpen) {
      this.press = {
        pointerId: event.pointerId,
        x: event.clientX,
        y: event.clientY,
        // Con «Mover» o el botón del medio se arrastra desde el primer píxel.
        moved: drag,
        tap: !drag,
      };
    } else {
      const point = this.toPhoto(event.clientX, event.clientY);
      const radius = this.brush / 2 / this.scale;
      this.painting = { pointerId: event.pointerId, last: point, radius };
      this.session.beginStroke(this.mode, radius, point, this.smart);
    }
  }

  onPointerMove(event: PointerEvent): void {
    this.moveCursor(event);
    const previous = this.pointers.get(event.pointerId);
    if (!previous) {
      // Solo con mouse y sin apretar: en el celular no hay resaltado.
      if (!this.brushOpen && !this.preparing && !this.failed && event.pointerType === 'mouse') {
        void this.hover(this.toPhoto(event.clientX, event.clientY));
      }
      return;
    }
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const press = this.press?.pointerId === event.pointerId ? this.press : null;

    if (this.pinch && this.pointers.size >= 2) {
      const { distance, middle } = this.gesture();
      this.zoomAt(
        (this.pinch.zoom * distance) / this.pinch.distance,
        middle,
        this.pinch.anchor,
      );
    } else if (press) {
      if (press.moved) {
        this.pan(previous.x - event.clientX, previous.y - event.clientY);
      } else if (Math.hypot(event.clientX - press.x, event.clientY - press.y) > DRAG_THRESHOLD) {
        press.moved = true;
        this.clearHighlight();
        this.pan(press.x - event.clientX, press.y - event.clientY);
      }
    } else if (this.painting?.pointerId === event.pointerId) {
      const coalesced = event.getCoalescedEvents?.() ?? [];
      const events = coalesced.length ? coalesced : [event];
      const points = spacedPoints(
        this.painting.last,
        events.map((e) => this.toPhoto(e.clientX, e.clientY)),
        this.painting.radius / 3,
      );
      if (!points.length) return;
      this.painting.last = points[points.length - 1];
      this.session.extendStroke(points);
    }
  }

  onPointerUp(event: PointerEvent): void {
    if (this.painting?.pointerId === event.pointerId) {
      // Si el sistema corta el gesto, el trazo no vale.
      if (event.type === 'pointercancel') this.session.cancelStroke();
      else {
        const end = this.toPhoto(event.clientX, event.clientY);
        const [point] = spacedPoints(this.painting.last, [end], 1);
        if (point) this.session.extendStroke([point]);
        this.session.endStroke();
      }
      this.painting = null;
    }
    const press = this.press;
    if (press?.pointerId === event.pointerId) {
      this.press = null;
      if (press.tap && !press.moved && event.type === 'pointerup') {
        void this.tap(this.toPhoto(event.clientX, event.clientY));
      }
    }
    this.pointers.delete(event.pointerId);
    if (this.pointers.size < 2) this.pinch = null;
  }

  onPointerLeave(): void {
    this.cursor.nativeElement.style.display = 'none';
    this.clearHighlight();
  }

  onWheel(event: WheelEvent): void {
    event.preventDefault();
    const at = { x: event.clientX, y: event.clientY };
    this.zoomAt(this.zoom * Math.exp(-event.deltaY * 0.0015), at, this.toPhoto(at.x, at.y));
    this.moveCursor(event);
  }

  onKey(event: KeyboardEvent): void {
    const steps: Record<string, [number, number]> = {
      ArrowLeft: [-40, 0],
      ArrowRight: [40, 0],
      ArrowUp: [0, -40],
      ArrowDown: [0, 40],
    };
    const step = steps[event.key];
    if (step && this.brushOpen) this.pan(...step);
    else if (step) this.moveCross(step, event.shiftKey);
    else if (event.key === '+') this.zoomIn();
    else if (event.key === '-') this.zoomOut();
    else if (!this.brushOpen && (event.key === 'Enter' || event.key === ' ')) this.tapCross();
    else return;
    event.preventDefault();
  }

  draw(): void {
    if (this.destroyed) return;
    const photo = this.photo;
    if (!photo?.cutout) return;
    const canvas = this.canvas.nativeElement;
    const view = this.viewRect();
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(view.width * ratio);
    const height = Math.round(view.height * ratio);
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
    }
    this.clampCenter();
    const scale = this.scale;
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, width, height);
    ctx.setTransform(
      scale * ratio,
      0,
      0,
      scale * ratio,
      (view.width / 2 - this.center.x * scale) * ratio,
      (view.height / 2 - this.center.y * scale) * ratio,
    );
    ctx.globalAlpha = GHOST;
    ctx.drawImage(photo.source, 0, 0);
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

  /** Las flechas mueven la cruz; al llegar al borde se mueve la foto. */
  private moveCross([dx, dy]: [number, number], far: boolean): void {
    const view = this.viewRect();
    const from = this.cross ?? { x: view.width / 2, y: view.height / 2 };
    const factor = far ? 1 : 0.25;
    const x = from.x + dx * factor;
    const y = from.y + dy * factor;
    this.cross = {
      x: Math.max(0, Math.min(view.width, x)),
      y: Math.max(0, Math.min(view.height, y)),
    };
    if (x !== this.cross.x || y !== this.cross.y) this.pan(x - this.cross.x, y - this.cross.y);
    else this.refresh();
    if (!this.preparing && !this.failed) void this.hover(this.crossPoint());
  }

  private tapCross(): void {
    const view = this.viewRect();
    this.cross ??= { x: view.width / 2, y: view.height / 2 };
    this.cdr.markForCheck();
    void this.tap(this.crossPoint());
  }

  private crossPoint(): Point {
    const view = this.viewRect();
    return this.toPhoto(view.left + this.cross!.x, view.top + this.cross!.y);
  }

  private viewRect(): DOMRect {
    return this.canvas.nativeElement.getBoundingClientRect();
  }

  private gesture(): { distance: number; middle: Point } {
    const [a, b] = [...this.pointers.values()];
    return {
      distance: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
      middle: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    };
  }

  /** Cambia el zoom dejando `anchor` (de la foto) bajo `at` (de la pantalla). */
  private zoomAt(zoom: number, at?: Point, anchor?: Point): void {
    this.zoom = Math.max(1, Math.min(MAX_ZOOM, zoom));
    if (at && anchor) {
      const view = this.viewRect();
      this.center = {
        x: anchor.x - (at.x - view.left - view.width / 2) / this.scale,
        y: anchor.y - (at.y - view.top - view.height / 2) / this.scale,
      };
    }
    this.clampCenter();
    this.refresh();
  }

  private pan(dx: number, dy: number): void {
    const scale = this.scale;
    this.center = { x: this.center.x + dx / scale, y: this.center.y + dy / scale };
    this.clampCenter();
    this.refresh();
  }

  private clampCenter(): void {
    const { width, height } = this.photo!.source;
    const view = this.viewRect();
    const scale = this.scale;
    const clamp = (value: number, size: number, visible: number) =>
      size <= visible
        ? size / 2
        : Math.max(visible / 2, Math.min(size - visible / 2, value));
    this.center = {
      x: clamp(this.center.x, width, view.width / scale),
      y: clamp(this.center.y, height, view.height / scale),
    };
  }

  /** Círculo del pincel; en pantallas táctiles lo tapa el dedo, no se muestra. */
  private moveCursor(event: PointerEvent | WheelEvent): void {
    const style = this.cursor.nativeElement.style;
    const touch = 'pointerType' in event && event.pointerType === 'touch';
    if (touch || this.moving || !this.brushOpen) {
      style.display = 'none';
      return;
    }
    const view = this.viewRect();
    style.display = 'block';
    style.left = `${event.clientX - view.left}px`;
    style.top = `${event.clientY - view.top}px`;
  }

  private readonly onEscape = (event: KeyboardEvent): void => {
    if (event.key !== 'Escape') return;
    // Un aviso abierto por encima (otro diálogo) se queda con su Esc.
    const target = event.target as HTMLElement;
    const dialog = target.closest?.('.cdk-dialog-container');
    if (dialog && !dialog.contains(this.host.nativeElement)) return;
    event.preventDefault();
    event.stopPropagation();
    this.done.emit();
  };

  private refresh(): void {
    this.cdr.markForCheck();
    this.scheduleDraw();
  }

  private scheduleDraw(): void {
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = requestAnimationFrame(() => this.draw());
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
