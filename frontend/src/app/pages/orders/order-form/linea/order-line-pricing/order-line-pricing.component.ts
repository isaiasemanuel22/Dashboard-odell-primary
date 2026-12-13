import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { CurrencyArsPipe } from '../../../../../shared/pipes/labels.pipe';
import { DbInlineNumberComponent } from '@general-components';
import { KeepTypingDirective } from '../../../../../shared/directives/keep-typing.directive';

@Component({
  selector: 'app-order-line-pricing',
  standalone: true,
  imports: [KeepTypingDirective, FormsModule, CurrencyArsPipe, DbInlineNumberComponent],
  templateUrl: './order-line-pricing.component.html',
  styleUrl: './order-line-pricing.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    class: 'order-line__pricing order-line__pricing--quote order-line__pricing--panel',
    '[class.order-line__pricing--design]': 'designLayout',
    '[class.order-line__pricing--wholesale]': 'showWholesaleColumns',
  },
})
export class OrderLinePricingComponent {
  @Input() designLayout = false;
  @Input() quoteVariant = false;
  @Input() quantity: number | string = 1;
  @Input() lineIndex = 0;
  @Input() usePlainCostPrefix = false;
  @Input() unitCostFormatted = '';
  @Input() unitCostHint = '';
  /** Servicio de un tercero / insumo: el costo se carga a mano. */
  @Input() unitCostEditable = false;
  @Input() unitCostValue: number | string = 0;
  @Input() unitPriceError = '';
  @Input() manualPrice = false;

  /** Margen de la línea (ver line-profit.util); null si el costo es 0. */
  @Input() percent: number | null = null;
  @Input() percentEditable = true;
  /** Ayuda del %: «gana $X». */
  @Input() profitHint = '';
  @Input() profitNegative = false;
  /** Total de la línea (con mayorista aplicado si corresponde). */
  @Input() total = 0;
  /** Ayuda del total: «precio unitario $X» o la que corresponda al tipo. */
  @Input() priceHint = '';
  @Input() priceHintWarn = false;

  /** Vista previa mayorista: columnas Lista (tachada) + Mayorista. */
  @Input() showWholesaleColumns = false;
  @Input() listUnitPrice = 0;
  @Input() wholesaleUnitPrice = 0;
  @Input() wholesaleMarginHint = '';
  @Input() wholesaleMarginWarn = false;
  @Input() closedPriceNote = '';

  @Output() unitCostChange = new EventEmitter<number | string>();
  @Output() percentCommit = new EventEmitter<number | null>();
  @Output() totalCommit = new EventEmitter<number | null>();
  @Output() resetPrice = new EventEmitter<void>();

  get unitCostDisplay(): string {
    if (this.unitCostValue === '' || this.unitCostValue == null) return '';
    const amount = Math.round(Number(this.unitCostValue) || 0);
    return new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 }).format(amount);
  }

  onUnitCostDisplayChange(raw: string): void {
    const digits = String(raw ?? '').replace(/\D/g, '');
    this.unitCostChange.emit(digits ? Math.round(Number(digits)) : 0);
  }
}
