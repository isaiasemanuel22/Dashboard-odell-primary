import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { CurrencyArsPipe } from '../../shared/pipes/labels.pipe';
import { PriceRow } from '../../shared/utils/product-price-rows.util';
import { DbInlineNumberComponent } from '../db-inline-number/db-inline-number.component';

export interface PriceRowPercentChange {
  row: PriceRow;
  percent: number | null;
}

export interface PriceRowTotalChange {
  row: PriceRow;
  total: number | null;
}

/**
 * Tabla Ítem | Costo | % | Total (§16.6). Muestra las filas ya calculadas;
 * quien la usa decide qué hacer con los cambios. En `readonly` no se edita.
 * Las filas `<tr>` proyectadas van entre «Ganancia» y «Precio de venta».
 */
@Component({
  selector: 'app-price-items-table',
  standalone: true,
  imports: [CurrencyArsPipe, DbInlineNumberComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './price-items-table.component.html',
  styleUrl: './price-items-table.component.scss',
})
export class PriceItemsTableComponent {
  readonly rows = input<PriceRow[]>([]);
  /** Costo total. */
  readonly cost = input(0);
  /** Ganancia en pesos y su % sobre el costo. */
  readonly profit = input(0);
  readonly profitPercent = input<number | null>(null);
  /** Precio de venta (suma de totales o, con descuento, el de venta). */
  readonly salePrice = input(0);
  readonly saleLabel = input('Precio de venta');
  readonly readonly = input(false);

  readonly percentChange = output<PriceRowPercentChange>();
  readonly totalChange = output<PriceRowTotalChange>();
  readonly resetRow = output<PriceRow>();

  canEdit(row: PriceRow): boolean {
    return !this.readonly() && row.editable;
  }

  profitTone(): 'neg' | 'zero' | null {
    const profit = this.profit();
    return profit < 0 ? 'neg' : profit === 0 ? 'zero' : null;
  }
}
