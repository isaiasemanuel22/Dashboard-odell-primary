/**
 * La foto entera para pintarle o tocarle encima: zoom, mover, dos dedos, rueda,
 * teclado y pincel. La usan «Corregir el borrado» y «Borrar un detalle».
 */
import {
  AfterViewInit,
  ChangeDetectorRef,
  Directive,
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
import { Point, spacedPoints } from './photo-corrections.util';
import type { EditorPhoto, PhotoEditorSession } from './photo-editor.session';

export const MAX_ZOOM = 8;
const ZOOM_STEP = 1.5;
/** Movimiento a partir del cual un toque es un arrastre. */
const DRAG_THRESHOLD = 6;

@Directive()
export abstract class ZoomStage implements OnInit, AfterViewInit, OnDestroy {
  protected readonly cdr = inject(ChangeDetectorRef);
  protected readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @Input({ required: true }) session!: PhotoEditorSession;
  @Output() done = new EventEmitter<void>();

  @ViewChild('stage', { static: true }) protected stage!: ElementRef<HTMLElement>;
  @ViewChild('canvas', { static: true }) protected canvas!: ElementRef<HTMLCanvasElement>;
  @ViewChild('cursor', { static: true }) protected cursor!: ElementRef<HTMLElement>;

  /** Cruz para elegir con el teclado, en píxeles de la vista. */
  cross: { x: number; y: number } | null = null;
  moving = false;
  zoom = 1;
  protected destroyed = false;
  protected painting: { pointerId: number; last: Point; radius: number } | null = null;
  /** Tamaño que eligió el usuario; sin elegir, el de entrada del modo. */
  protected chosenBrush: number | null = null;

  /** Punto de la foto que queda en el centro de la vista. */
  private center: Point = { x: 0, y: 0 };
  private press: { pointerId: number; x: number; y: number; moved: boolean; tap: boolean } | null = null;
  private readonly pointers = new Map<number, { x: number; y: number }>();
  private pinch: { distance: number; zoom: number; anchor: Point } | null = null;
  private frameRequest = 0;
  private observer?: ResizeObserver;
  private subscription?: Subscription;

  abstract get photo(): EditorPhoto | null;
  /** Arrastrar pinta; si no, mueve la foto y un toque elige. */
  abstract get brushOpen(): boolean;
  /** Diámetro del pincel en pantalla. */
  abstract get brush(): number;
  /** Dibuja la foto, en sus propios píxeles. */
  protected abstract paint(ctx: CanvasRenderingContext2D, photo: EditorPhoto): void;

  protected beginPaint(_point: Point, _radius: number): void {}
  protected movePaint(_points: Point[]): void {}
  protected finishPaint(): void {}
  protected cancelPaint(): void {}
  /** Toque sin arrastrar. */
  protected touch(_point: Point): void {}
  /** Mouse encima, sin apretar. */
  protected over(_point: Point): void {}
  protected clearHighlight(): void {}

  ngOnInit(): void {
    const { width, height } = this.photo!.source;
    this.center = { x: width / 2, y: height / 2 };
    this.subscription = this.session.changes.subscribe(() => this.refresh());
    // En captura: Esc sale de este modo antes de que lo vea el diálogo.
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
    this.destroyed = true;
    this.subscription?.unsubscribe();
    this.observer?.disconnect();
    cancelAnimationFrame(this.frameRequest);
    document.removeEventListener('keydown', this.onEscape, true);
  }

  get maxZoom(): number {
    return MAX_ZOOM;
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
      if (this.painting) this.cancelPaint();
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
      this.beginPaint(point, radius);
    }
  }

  onPointerMove(event: PointerEvent): void {
    this.moveCursor(event);
    const previous = this.pointers.get(event.pointerId);
    if (!previous) {
      // Solo con mouse y sin apretar: en el celular no hay resaltado.
      if (event.pointerType === 'mouse') this.over(this.toPhoto(event.clientX, event.clientY));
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
      this.movePaint(points);
    }
  }

  onPointerUp(event: PointerEvent): void {
    if (this.painting?.pointerId === event.pointerId) {
      // Si el sistema corta el gesto, el trazo no vale.
      if (event.type === 'pointercancel') this.cancelPaint();
      else {
        const end = this.toPhoto(event.clientX, event.clientY);
        const [point] = spacedPoints(this.painting.last, [end], 1);
        if (point) this.movePaint([point]);
        this.finishPaint();
      }
      this.painting = null;
    }
    const press = this.press;
    if (press?.pointerId === event.pointerId) {
      this.press = null;
      if (press.tap && !press.moved && event.type === 'pointerup') {
        this.touch(this.toPhoto(event.clientX, event.clientY));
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
    if (step) this.arrow(step, event.shiftKey);
    else if (event.key === '+') this.zoomIn();
    else if (event.key === '-') this.zoomOut();
    else if (event.key !== 'Enter' && event.key !== ' ') return;
    else if (!this.enter()) return;
    event.preventDefault();
  }

  /** Enter o espacio; `true` si el modo lo usa. */
  protected enter(): boolean {
    return false;
  }

  /** Las flechas mueven la foto; el modo puede mover la cruz. */
  protected arrow(step: [number, number], _far: boolean): void {
    this.pan(...step);
  }

  draw(): void {
    if (this.destroyed) return;
    const photo = this.photo;
    if (!photo) return;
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
    this.paint(ctx, photo);
  }

  /** Las flechas mueven la cruz; al llegar al borde se mueve la foto. */
  protected moveCross([dx, dy]: [number, number], far: boolean): void {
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
  }

  /** El punto de la foto bajo la cruz; si no hay, la pone al medio. */
  protected crossPoint(): Point {
    const view = this.viewRect();
    this.cross ??= { x: view.width / 2, y: view.height / 2 };
    return this.toPhoto(view.left + this.cross.x, view.top + this.cross.y);
  }

  protected refresh(): void {
    this.cdr.markForCheck();
    this.scheduleDraw();
  }

  protected scheduleDraw(): void {
    cancelAnimationFrame(this.frameRequest);
    this.frameRequest = requestAnimationFrame(() => this.draw());
  }

  protected viewRect(): DOMRect {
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

  protected pan(dx: number, dy: number): void {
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
  protected moveCursor(event: PointerEvent | WheelEvent): void {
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
}
