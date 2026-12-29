import { ChangeDetectionStrategy, Component, Input } from '@angular/core';
import { CurrencyArsPipe } from '../../shared/pipes/labels.pipe';
import { priceFromCostAndMargin } from '../../shared/utils/pricing.util';

/**
 * Importe de una barra del desglose: el costo y, al lado, ese costo con su
 * margen. Los del proceso reciben el % (`marginPercent`); insumos y packaging
 * tienen regla propia (§16.3, §27.2) y pasan el importe ya calculado (`price`).
 */
@Component({
  selector: 'app-cost-with-margin',
  standalone: true,
  imports: [CurrencyArsPipe],
  template: `
    <span class="amount">
      <span class="amount__label">Costo</span>
      <strong>{{ cost | currencyArs }}</strong>
    </span>
    @if (total !== null) {
      <span class="amount amount--price">
        <span class="amount__label">Con margen</span>
        <strong>{{ total | currencyArs }}</strong>
      </span>
    }
  `,
  styleUrl: './cost-with-margin.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CostWithMarginComponent {
  @Input({ required: true }) cost = 0;
  /** % del proceso; `null` mientras cargan los Ajustes. */
  @Input() marginPercent: number | null = null;
  @Input() price: number | null = null;

  get total(): number | null {
    if (!(this.cost > 0)) return null;
    if (this.price !== null) return this.price;
    return this.marginPercent === null
      ? null
      : priceFromCostAndMargin(this.cost, this.marginPercent);
  }
}
