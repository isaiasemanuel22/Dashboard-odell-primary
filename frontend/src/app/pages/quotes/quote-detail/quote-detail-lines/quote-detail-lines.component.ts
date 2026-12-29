import { lineDisplayName } from '../../../../shared/utils/product-variants.util';
import { formatDuration } from '../../../../shared/utils/duration.util';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { Product, Quote, QuoteItem } from '../../../../core/models';
import {
  DB_DATA_TABLE,
  DbInlineNumberComponent,
  OdlColumn,
} from '@general-components';
import {
  calculateOrderDiscount,
  isDesignService,
} from '../../../../shared/utils/order.helpers';
import {
  applyLinePercent,
  applyLineTotal,
  documentProfitSummary,
  isLinePercentEditable,
  lineCost,
  lineProfit,
  type DocumentProfitSummary,
  type LineProfit,
} from '../../../../shared/utils/line-profit.util';
import {
  COST_PENDING_HINT,
  COST_PENDING_NOTE,
  isLineCostPending,
} from '../../../orders/order-form/order-form-line-profit.util';
import { formatFdmFilamentsSummary } from '../../../../shared/utils/fdm.helpers';
import { isImpresion3DLine } from '../../../../shared/utils/order-fdm-quote.util';
import { resolveLinePrintUnitPrice } from '../../../../shared/utils/design-print.util';
import { DEPOSIT_FACTOR } from '../../../../shared/utils/quote-document.util';
import { serviceTypeLabel } from '../../../../shared/constants/labels';
import {
  storedWholesaleFloorApplied,
  WHOLESALE_FLOOR_NOTE,
} from '../../../../shared/utils/wholesale-example.util';
import { CurrencyArsPipe } from '../../../../shared/pipes/labels.pipe';

/** Línea cambiada: la original y la que queda con el nuevo % o total. */
export interface QuoteLineEdit {
  item: QuoteItem;
  next: QuoteItem;
}

@Component({
  selector: 'app-quote-detail-lines',
  standalone: true,
  imports: [RouterLink, CurrencyArsPipe, DbInlineNumberComponent, ...DB_DATA_TABLE],
  templateUrl: './quote-detail-lines.component.html',
  styleUrl: './quote-detail-lines.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
})
export class QuoteDetailLinesComponent {
  readonly displayName = lineDisplayName;
  @Input({ required: true }) quote!: Quote;
  /** % y total editables (borrador o enviado, §16.6). */
  @Input() editable = false;
  /** Catálogo, para saber qué líneas no tienen costo (§29.6). */
  @Input() products: Product[] = [];
  @Output() readonly lineChange = new EventEmitter<QuoteLineEdit>();

  readonly isDesignService = isDesignService;
  readonly wholesaleFloorNote = WHOLESALE_FLOOR_NOTE;

  lineWholesaleFloored(item: QuoteItem): boolean {
    return storedWholesaleFloorApplied(item);
  }

  readonly depositPercent = Math.round(DEPOSIT_FACTOR * 100);
  readonly lineColumns: OdlColumn<QuoteItem>[] = [
    { key: 'service', header: 'Servicio', value: (item) => serviceTypeLabel(item.serviceType) },
    { key: 'product', header: 'Concepto / producto' },
    { key: 'quantity', header: 'Cant.', type: 'number' },
    { key: 'unitPrice', header: 'Precio unit.' },
    { key: 'cost', header: 'Costo', align: 'end' },
    { key: 'percent', header: '%', align: 'end' },
    { key: 'total', header: 'Total', align: 'end' },
  ];

  readonly costPendingHint = COST_PENDING_HINT;
  readonly costPendingNote = COST_PENDING_NOTE;

  /** Producto sin costo cargado (§29.6): costo y ganancia van como «—». */
  lineCostPending(item: QuoteItem): boolean {
    return isLineCostPending(item, this.products, lineCost(item));
  }

  get costPending(): boolean {
    return !!this.quote.items?.some((item) => this.lineCostPending(item));
  }

  lineProfitOf(item: QuoteItem): LineProfit {
    return lineProfit(item);
  }

  lineCostOf(item: QuoteItem): number {
    return lineCost(item);
  }

  linePercentEditable(item: QuoteItem): boolean {
    return isLinePercentEditable(item);
  }

  get profitSummary(): DocumentProfitSummary {
    return documentProfitSummary(this.quote.items, {
      discount: this.quoteDiscount,
    });
  }

  formatPercent(value: number): string {
    return value.toLocaleString('es-AR', { maximumFractionDigits: 1 });
  }

  onPercent(item: QuoteItem, percent: number | null): void {
    if (percent === null) return;
    this.lineChange.emit({ item, next: applyLinePercent(item, percent) });
  }

  onTotal(item: QuoteItem, total: number | null): void {
    if (total === null) return;
    this.lineChange.emit({ item, next: applyLineTotal(item, total) });
  }

  get quoteDiscount(): number {
    return calculateOrderDiscount(
      this.quote.items,
      this.quote.discountPercent,
      this.quote.discountAmount,
    );
  }

  get discountLabel(): string {
    const percent = this.quote.discountPercent ?? 0;
    if (percent > 0) {
      const formatted = percent.toLocaleString('es-AR', {
        maximumFractionDigits: 2,
      });
      return `Descuento ${formatted}%`;
    }
    return 'Descuento';
  }

  get depositAmount(): number {
    return Math.round(this.quote.total * DEPOSIT_FACTOR);
  }

  fdmItemSpecs(item: QuoteItem): string {
    if (!isImpresion3DLine(item.serviceType)) return '';
    return formatFdmFilamentsSummary(item);
  }

  itemPrintHours(item: QuoteItem): number | null {
    const hours = Number(item.printTimeHours);
    return Number.isFinite(hours) && hours > 0 ? hours : null;
  }

  readonly formatDuration = formatDuration;

  printUnitPrice(item: QuoteItem): number {
    return resolveLinePrintUnitPrice(item);
  }
}
