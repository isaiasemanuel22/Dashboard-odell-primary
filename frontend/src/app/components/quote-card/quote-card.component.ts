import { lineDisplayName } from '../../shared/utils/product-variants.util';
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
import { Quote } from '../../core/models';
import {
  CurrencyArsPipe,
  DateShortPipe,
  QuoteStatusLabelPipe,
} from '../../shared/pipes/labels.pipe';
import { DbButtonComponent } from '../db-button/db-button.component';
import { DbServiceBadgeComponent } from '../db-service-badge/db-service-badge.component';
import { StatusActionsComponent } from '../status-actions/status-actions.component';
import type { StatusMenuOption } from '../status-menu/status-menu.component';
import { quoteStatusOptions } from '../../shared/utils/status-options.util';
import { isQuoteEditable } from '../../shared/utils/quote.helpers';

import { isQuoteExpired } from '../../shared/utils/quote-validity.util';

@Component({
  selector: 'app-quote-card',
  standalone: true,
  imports: [
    RouterLink,
    CurrencyArsPipe,
    DateShortPipe,
    QuoteStatusLabelPipe,
    DbButtonComponent,
    DbServiceBadgeComponent,
    StatusActionsComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './quote-card.component.html',
  styleUrl: './quote-card.component.scss',
})
export class QuoteCardComponent {
  readonly displayName = lineDisplayName;
  private readonly host = inject(ElementRef<HTMLElement>);
  private readonly cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) quote!: Quote;
  /** detail: solo el panel expandido, para usarlo dentro de db-data-table. */
  @Input() layout: 'row' | 'detail' = 'row';
  /** Hay un cambio de estado en curso para este presupuesto. */
  @Input() statusBusy = false;
  /** Paso de estado elegido en el panel. */
  @Output() statusAction = new EventEmitter<string>();
  @Output() edit = new EventEmitter<Quote>();
  @Output() delete = new EventEmitter<Quote>();

  expanded = false;
  menuOpen = false;

  get statusOptions(): StatusMenuOption[] {
    return quoteStatusOptions(this.quote);
  }

  get summaryLabel(): string {
    const concepts = this.quote.items.length;
    if (!concepts) return 'Sin líneas';
    const units = this.quote.items.reduce(
      (sum, item) => sum + (Number(item.quantity) || 0),
      0,
    );
    const conceptWord = concepts === 1 ? 'concepto' : 'conceptos';
    const unitWord = units === 1 ? 'unidad' : 'unidades';
    return `${concepts} ${conceptWord} · ${units} ${unitWord}`;
  }

  get expired(): boolean {
    return isQuoteExpired(this.quote);
  }

  get canEdit(): boolean {
    return isQuoteEditable(this.quote.status);
  }

  get canDelete(): boolean {
    return this.quote.status !== 'aceptado';
  }

  toggleMenu(event: MouseEvent): void {
    event.stopPropagation();
    this.menuOpen = !this.menuOpen;
  }

  confirmDelete(): void {
    this.menuOpen = false;
    this.delete.emit(this.quote);
  }

  @HostListener('document:click', ['$event'])
  closeMenuFromOutside(event: MouseEvent): void {
    if (!this.menuOpen) return;
    if (this.host.nativeElement.contains(event.target as Node)) return;
    this.menuOpen = false;
    this.cdr.markForCheck();
  }
}
