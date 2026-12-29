import { lineDisplayName } from '../../shared/utils/product-variants.util';
import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  ElementRef,
  EventEmitter,
  HostListener,
  Input,
  Output,
  inject,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Order } from '../../core/models';
import {
  CurrencyArsPipe,
  DateShortPipe,
  OrderStatusLabelPipe,
  PlainTextPipe,
} from '../../shared/pipes/labels.pipe';
import { orderIsOverdue } from '../../shared/utils/order.helpers';
import { DbButtonComponent } from '../db-button/db-button.component';
import {
  StatusMenuComponent,
  type StatusMenuOption,
} from '../status-menu/status-menu.component';
import { StatusActionsComponent } from '../status-actions/status-actions.component';
import { orderStatusOptions } from '../../shared/utils/status-options.util';
import { DbServiceBadgeComponent } from '../db-service-badge/db-service-badge.component';

@Component({
  selector: 'app-order-card',
  standalone: true,
  imports: [
    NgTemplateOutlet,
    RouterLink,
    CurrencyArsPipe,
    DateShortPipe,
    OrderStatusLabelPipe,
    PlainTextPipe,
    DbButtonComponent,
    DbServiceBadgeComponent,
    StatusActionsComponent,
    StatusMenuComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './order-card.component.html',
  styleUrl: './order-card.component.scss',
})
export class OrderCardComponent {
  readonly displayName = lineDisplayName;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) order!: Order;
  /** card: ficha suelta. table: fila. detail: solo el panel expandido. */
  @Input() layout: 'table' | 'card' | 'detail' = 'table';
  /** Hay un cambio de estado en curso para este pedido. */
  @Input() statusBusy = false;
  /** Paso elegido en la etiqueta de estado o en el panel desplegado. */
  @Output() statusAction = new EventEmitter<string>();
  @Output() edit = new EventEmitter<Order>();
  @Output() delete = new EventEmitter<Order>();

  expanded = false;
  menuOpen = false;
  menuUp = false;

  get statusOptions(): StatusMenuOption[] {
    return orderStatusOptions(this.order);
  }

  get summaryLabel(): string {
    const products = this.order.items.length;
    const units = this.order.items.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0),
      0,
    );
    const productWord = products === 1 ? 'producto' : 'productos';
    const unitWord = units === 1 ? 'unidad' : 'unidades';
    return `${products} ${productWord} · ${units} ${unitWord}`;
  }

  finishedCount(item: Order['items'][number]): number {
    const produced = item.producedQuantity ?? item.produced ?? 0;
    return Math.min(item.quantity, Math.max(0, produced));
  }

  progressPercent(item: Order['items'][number]): number {
    if (!item.quantity) return 0;
    return Math.round((this.finishedCount(item) / item.quantity) * 100);
  }

  get isOverdue(): boolean {
    return orderIsOverdue(this.order.dueDate, this.order.status);
  }

  toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen = !this.menuOpen;
    if (this.menuOpen) {
      this.menuUp = this.shouldOpenUp(event.currentTarget as HTMLElement);
    }
  }

  /** Abre hacia arriba si abajo no entra el menú dentro del contenedor con scroll ni del viewport. */
  private shouldOpenUp(button: HTMLElement): boolean {
    const menuHeight = 150;
    const rect = button.getBoundingClientRect();
    let limit = window.innerHeight;
    let node = button.parentElement;
    while (node) {
      const overflowY = getComputedStyle(node).overflowY;
      if (overflowY !== 'visible') {
        limit = Math.min(limit, node.getBoundingClientRect().bottom);
        break;
      }
      node = node.parentElement;
    }
    const spaceBelow = limit - rect.bottom;
    const spaceAbove = rect.top;
    return spaceBelow < menuHeight && spaceAbove > spaceBelow;
  }

  confirmDelete(): void {
    this.menuOpen = false;
    this.delete.emit(this.order);
  }

  @HostListener('document:click', ['$event'])
  closeMenuFromOutside(event: MouseEvent): void {
    if (!this.menuOpen) return;
    if (this.host.nativeElement.contains(event.target as Node)) return;
    this.menuOpen = false;
    this.cdr.markForCheck();
  }
}
