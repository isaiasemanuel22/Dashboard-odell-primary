import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { CurrencyArsPipe } from '../../shared/pipes/labels.pipe';
import { VariantPriceRow } from '../../shared/utils/variant-supply-pricing.util';

/** Costo y precio de cada talle cuando su insumo no cuesta lo mismo (§31). */
@Component({
  selector: 'app-variant-price-rows',
  standalone: true,
  imports: [CurrencyArsPipe],
  template: `
    <table class="vpr">
      <caption>
        Según el insumo de cada opción
      </caption>
      <thead>
        <tr>
          <th scope="col">Opción</th>
          <th scope="col">Costo</th>
          <th scope="col">Precio</th>
        </tr>
      </thead>
      <tbody>
        @for (row of rows(); track row.label) {
          <tr>
            <th scope="row">{{ row.label }}</th>
            <td>{{ row.cost | currencyArs }}</td>
            <td>{{ row.price | currencyArs }}</td>
          </tr>
        }
      </tbody>
    </table>
  `,
  styleUrl: './variant-price-rows.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VariantPriceRowsComponent {
  readonly rows = input.required<VariantPriceRow[]>();
}
