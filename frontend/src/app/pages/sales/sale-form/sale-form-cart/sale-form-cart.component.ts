import { selectionText } from '../../../../shared/utils/product-variants.util';
import { ChangeDetectionStrategy, Component, EventEmitter, Input, Output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SaleCartLine, SaleCartLineCardComponent, SaleCartLineComponent } from '@general-components';
import { CurrencyArsPipe } from '../../../../shared/pipes/labels.pipe';
import { lineDisplayName } from '../../../../shared/utils/product-variants.util';

@Component({
  selector: 'app-sale-form-cart',
  standalone: true,
  imports: [RouterLink, SaleCartLineComponent, SaleCartLineCardComponent, CurrencyArsPipe],
  templateUrl: './sale-form-cart.component.html',
  styleUrl: './sale-form-cart.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { style: 'display: contents' },
})
export class SaleFormCartComponent {
  readonly selectionText = selectionText;
  readonly displayName = lineDisplayName;
  @Input() cart: SaleCartLine[] = [];
  @Input() useCardLayout = false;
  @Input() subtotal = 0;
  @Input() discount = 0;
  @Input() total = 0;
  @Input() profit = 0;
  @Input() hasDiscount = false;

  /** Layout del modal desktop (RdVentaMostrador): líneas con stepper y subtotal. */
  @Input() modalLayout = false;
  @Input() stockFor: (line: SaleCartLine) => number = () => 0;
  @Input() imageFor: (line: SaleCartLine) => string | null = () => null;

  @Output() quantityChange = new EventEmitter<{ line: SaleCartLine; quantity: number }>();
  @Output() remove = new EventEmitter<string>();
}
