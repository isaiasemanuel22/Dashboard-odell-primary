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
import { Point, StrokeMode, spacedPoints } from './photo-corrections.util';
import { EditorPhoto, PhotoEditorSession } from './photo-editor.session';
import { drawPath } from './smart-brush.util';

const MAX_ZOOM = 8;
const ZOOM_STEP = 1.5;
/** Cuánto se ve la original donde se borró. */
const GHOST = 0.25;
/** Diámetro de entrada: «Seguir el borde» rinde con un pincel más grande. */
const BRUSH = 36;
const SMART_BRUSH = 60;
const TRAIL = { keep: 'rgba(22, 163, 74, 0.4)', erase: 'rgba(220, 38, 38, 0.4)' };

/** Pincel para corregir el recorte de la foto activa: se ve entera, sin ajustes. */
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

  @Input({ required: true }) session!: PhotoEditorSession;
  @Output() done = new EventEmitter<void>();

  @ViewChild('stage', { static: true }) private stage!: ElementRef<HTMLElement>;
  @ViewChild('canvas', { static: true }) private canvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('cursor', { static: true }) private cursor!: ElementRef<HTMLElement>;

  mode: StrokeMode = 'erase';
  moving = false;
  smart = true;
  /** Tamaño que eligió el usuario; sin elegir, el de entrada del modo. */
  private chosenBrush: number | null = null;
  zoom = 1;

  /** Punto de la foto que queda en el centro de la vista. */
  private center: Point = { x: 0, y: 0 };
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private painting: { pointerId: number; last: Point; radius: number } | null = null;
  private panning: number | null = null;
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
    this.session.endStroke();
    this.subscription?.unsubscribe();
    this.observer?.disconnect();
    cancelAnimationFrame(this.frameRequest);
    document.removeEventListener('keydown', this.onEscape, true);
  }

  get photo(): EditorPhoto | null {
    return this.session.active;
  }

  get hasStrokes(): boolean {
    return !!this.photo?.strokes.length;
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

    if (this.pointers.size === 2) {
      // Segundo dedo: era un gesto, no un trazo.
      if (this.painting) this.session.cancelStroke();
      this.painting = null;
      this.panning = null;
      const { distance, middle } = this.gesture();
      this.pinch = { distance, zoom: this.zoom, anchor: this.toPhoto(middle.x, middle.y) };
      return;
    }
    if (this.pointers.size > 2) return;

    if (this.moving || event.button === 1) {
      this.panning = event.pointerId;
    } else if (event.button <= 0) {
      const point = this.toPhoto(event.clientX, event.clientY);
      const radius = this.brush / 2 / this.scale;
      this.painting = { pointerId: event.pointerId, last: point, radius };
      this.session.beginStroke(this.mode, radius, point, this.smart);
    }
  }

  onPointerMove(event: PointerEvent): void {
    this.moveCursor(event);
    const previous = this.pointers.get(event.pointerId);
    if (!previous) return;
    this.pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });

    if (this.pinch && this.pointers.size >= 2) {
      const { distance, middle } = this.gesture();
      this.zoomAt(
        (this.pinch.zoom * distance) / this.pinch.distance,
        middle,
        this.pinch.anchor,
      );
    } else if (this.panning === event.pointerId) {
      this.pan(previous.x - event.clientX, previous.y - event.clientY);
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
    this.pointers.delete(event.pointerId);
    if (this.panning === event.pointerId) this.panning = null;
    if (this.pointers.size < 2) this.pinch = null;
  }

  onPointerLeave(): void {
    this.cursor.nativeElement.style.display = 'none';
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
    if (step) this.pan(...step);
    else if (event.key === '+') this.zoomIn();
    else if (event.key === '-') this.zoomOut();
    else return;
    event.preventDefault();
  }

  draw(): void {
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
    this.drawTrail(ctx, photo);
  }

  /** Recorrido del pincel que sigue el borde, mientras no se soltó. */
  private drawTrail(ctx: CanvasRenderingContext2D, photo: EditorPhoto): void {
    const stroke = photo.strokes.at(-1);
    if (!this.painting || !stroke?.smart) return;
    ctx.fillStyle = ctx.strokeStyle = TRAIL[stroke.mode];
    drawPath(ctx, stroke.points, stroke.radius);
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
    if (touch || this.moving) {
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
