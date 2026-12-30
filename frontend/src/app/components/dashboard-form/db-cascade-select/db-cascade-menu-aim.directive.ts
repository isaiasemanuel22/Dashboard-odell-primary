import { MENU_AIM } from '@angular/cdk/menu';
import type { Menu, MenuAim } from '@angular/cdk/menu';
import { DOCUMENT } from '@angular/common';
import { Directive, NgZone, OnDestroy, inject } from '@angular/core';
import {
  Point,
  isInBox,
  isInSafeTriangle,
  nearEdge,
  submenuSide,
} from './safe-triangle';

/**
 * El renglón se decide por el elemento bajo el puntero y no por geometría: con
 * bordes en píxeles fraccionarios, un punto puede caer en dos renglones.
 */
interface PointerSample extends Point {
  target: Node | null;
}

/** Cuánto hay que quedarse quieto sobre un renglón para cambiar igual. */
export const AIM_IDLE_MS = 200;
/** Cuánto se puede desandar sin que cuente como retroceso. */
const RETREAT_PX = 4;

/**
 * Reemplaza a `cdkTargetMenuAim`: mientras el puntero avanza hacia el submenú
 * abierto, los renglones que cruza no lo cierran, tarde lo que tarde.
 */
@Directive({
  selector: '[dbCascadeMenuAim]',
  standalone: true,
  providers: [{ provide: MENU_AIM, useExisting: DbCascadeMenuAimDirective }],
})
export class DbCascadeMenuAimDirective implements MenuAim, OnDestroy {
  private readonly document = inject(DOCUMENT);
  private readonly zone = inject(NgZone);

  private menu: HTMLElement | null = null;
  private last: PointerSample | null = null;
  /** Último punto dentro del renglón dueño del submenú. */
  private apex: Point | null = null;
  private apexRow: Element | null = null;
  private pending: (() => void) | null = null;
  /** Lo más cerca del submenú que se llegó mientras se espera. */
  private closest = Infinity;
  private timer: ReturnType<typeof setTimeout> | undefined;

  initialize(menu: Menu): void {
    this.menu = menu.nativeElement;
    this.zone.runOutsideAngular(() =>
      this.document.addEventListener('mousemove', this.onMove),
    );
  }

  toggle(doToggle: () => void): void {
    const open = this.openSubmenu();
    if (open) this.trackApex(open.row, this.last);
    if (!open || this.apexRow !== open.row || !this.apex) {
      this.discard();
      doToggle();
      return;
    }
    // Siempre el del renglón donde está el puntero ahora.
    if (!this.pending) this.closest = Infinity;
    this.pending = doToggle;
    this.wait();
  }

  ngOnDestroy(): void {
    this.document.removeEventListener('mousemove', this.onMove);
    this.discard();
  }

  private openSubmenu(): { row: Element; panel: Element } | null {
    const row = this.menu?.querySelector('[aria-expanded="true"]');
    const id = row?.getAttribute('aria-controls');
    const panel = id ? this.document.getElementById(id) : null;
    return row && panel ? { row, panel } : null;
  }

  private trackApex(row: Element, point: PointerSample | null): void {
    if (point && row.contains(point.target)) {
      this.apex = point;
      this.apexRow = row;
    }
  }

  private readonly onMove = (event: MouseEvent): void => {
    const point = {
      x: event.clientX,
      y: event.clientY,
      target: event.target as Node | null,
    };
    const open = this.openSubmenu();
    if (open) {
      this.trackApex(open.row, this.last);
      this.trackApex(open.row, point);
    }
    this.last = point;
    if (!this.pending) return;

    if (!open || this.apexRow !== open.row || !this.apex) {
      this.run();
      return;
    }
    const submenu = open.panel.getBoundingClientRect();
    // Volvió al renglón dueño o llegó al submenú: no hay nada que cambiar.
    if (this.apex === point || isInBox(point, submenu)) {
      this.discard();
      return;
    }
    const distance =
      submenuSide(this.apex, submenu) *
      (nearEdge(this.apex, submenu) - point.x);
    const heading =
      isInSafeTriangle(point, this.apex, submenu) &&
      distance <= this.closest + RETREAT_PX;
    if (heading) {
      this.closest = Math.min(this.closest, distance);
      this.wait();
    } else if (this.isInMenu(point)) {
      this.run();
    } else {
      this.discard();
    }
  };

  private isInMenu(point: Point): boolean {
    return !!this.menu && isInBox(point, this.menu.getBoundingClientRect());
  }

  private wait(): void {
    clearTimeout(this.timer);
    this.zone.runOutsideAngular(() => {
      this.timer = setTimeout(() => {
        if (this.last && this.isInMenu(this.last)) this.run();
        else this.discard();
      }, AIM_IDLE_MS);
    });
  }

  private run(): void {
    const doToggle = this.pending;
    this.discard();
    doToggle?.();
  }

  private discard(): void {
    clearTimeout(this.timer);
    this.pending = null;
  }
}
