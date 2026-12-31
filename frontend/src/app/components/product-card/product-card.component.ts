import { formatDuration } from '../../shared/utils/duration.util';
import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  Output,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  Product,
  ProductEstampado,
  ProductType,
  ServiceProfitMargins,
  WholesaleDiscountSettings,
  isProduct3D,
} from '../../core/models';
import { Category } from '../../core/models';
import { PAPER_TYPE_LABELS } from '../../shared/constants/labels';
import {
  CurrencyArsPipe,
  DateShortPipe,
  ProductTypeLabelPipe,
} from '../../shared/pipes/labels.pipe';
import {
  formatPrintDimensionsCm,
  hasValidPrintSize,
} from '../../shared/utils/estampado.helpers';
import {
  productUsesPieceAssembly,
  resolveCategoryNamesText,
  resolveProductUnitPrice,
} from '../../shared/utils/product.helpers';
import {
  isFixedPriceProduct,
  totalMarginPercentRounded,
} from '../../shared/utils/product-margin.util';
import { resolveProfitArea } from '../../shared/utils/profit-area.util';
import { productListStock } from '../../shared/utils/stock.helpers';
import {
  normalizeWholesaleDiscount,
  wholesalePriceFromList,
} from '../../shared/utils/wholesale-example.util';
import {
  hasProductDiscount,
  productDiscountLabel,
  productSalePrice,
} from '../../shared/utils/product-discount.util';
import {
  hasPriceRange,
  variantMinPrice,
} from '../../shared/utils/product-variants.util';
import { ProductImageCarouselComponent } from '../product-image-carousel/product-image-carousel.component';
import { DbRowMenuComponent } from '../db-row-menu/db-row-menu.component';
import { CostPendingTagComponent } from '../cost-pending-tag/cost-pending-tag.component';
import { TiendanubeTagComponent } from '../tiendanube-tag/tiendanube-tag.component';
import type {
  TiendanubeAction,
  TiendanubeActionItem,
  TiendanubeBusy,
} from '../../core/services/tiendanube-publication.service';

@Component({
  selector: 'app-product-card',
  standalone: true,
  imports: [
    RouterLink,
    CurrencyArsPipe,
    DateShortPipe,
    ProductTypeLabelPipe,
    ProductImageCarouselComponent,
    DbRowMenuComponent,
    CostPendingTagComponent,
    TiendanubeTagComponent,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './product-card.component.html',
  styleUrl: './product-card.component.scss',
})
export class ProductCardComponent {
  @Input({ required: true }) product!: Product;
  @Input({ required: true }) categories!: Category[];
  @Input() showAddToCart = false;
  @Input() catalogProducts: Product[] = [];
  /** Costo de mano de obra por hora (ajustes generales) para medir el margen sin MO. */
  @Input() laborCostPerHour: number | null = null;
  @Input() profitMargins: ServiceProfitMargins | null = null;
  @Input() wholesaleDiscount: WholesaleDiscountSettings | null = null;
  @Output() edit = new EventEmitter<Product>();
  @Input() duplicating = false;
  @Output() duplicate = new EventEmitter<Product>();
  @Input() showDelete = true;
  @Output() delete = new EventEmitter<Product>();
  @Output() addToCart = new EventEmitter<Product>();
  /** Visible u oculto en Tiendanube; null si no está en la tienda. */
  @Input() tiendanubePublished: boolean | null = null;
  @Input() tiendanubeActions: readonly TiendanubeActionItem[] = [];
  /** Acción de Tiendanube en curso (de cualquier producto). */
  @Input() tiendanubeBusy: TiendanubeBusy | null = null;
  @Output() tiendanubeAction = new EventEmitter<TiendanubeAction>();

  menuOpen = false;

  get categoryNames(): string {
    return resolveCategoryNamesText(this.product.categoryIds, this.categories);
  }

  get finishedStock(): number {
    return productListStock(this.product);
  }

  /** «Sin stock» solo importa si hay stock reservado; con 0 y sin reservas no se muestra. */
  get showStockPill(): boolean {
    return (
      this.finishedStock > 0 || (this.product.stockOverview?.reserved ?? 0) > 0
    );
  }

  get canAddToCart(): boolean {
    return this.product.published !== false;
  }

  /** Sin stock → pedido (§8); con stock → venta de mostrador vía carrito. */
  get cartButtonLabel(): string {
    return 'Agregar al carrito';
  }

  get hasFixedPrice(): boolean {
    return isFixedPriceProduct(this.product);
  }

  get piecesSum(): number | null {
    if (!productUsesPieceAssembly(this.product)) return null;
    if (!(this.product.components?.length > 0)) return null;
    const catalog =
      this.catalogProducts.length > 0 ? this.catalogProducts : [this.product];
    const sum = resolveProductUnitPrice(this.product, catalog);
    return sum > 0 ? sum : null;
  }

  /** Precio de lista guardado (antes del descuento del producto). */
  get listPrice(): number {
    return Number(this.product.price) || 0;
  }

  get hasDiscount(): boolean {
    return hasProductDiscount(this.product);
  }

  /** Precio de venta (lista − descuento). Base del mayorista y del margen. */
  get salePrice(): number {
    return Number(productSalePrice(this.product)) || 0;
  }

  get discountTag(): string {
    return productDiscountLabel(this.product);
  }

  /** Con precios distintos por opción se muestra «Desde» el menor (§31). */
  get hasPriceRange(): boolean {
    return hasPriceRange(this.product);
  }

  get shownListPrice(): number {
    return this.hasPriceRange ? variantMinPrice(this.product) : this.listPrice;
  }

  get shownSalePrice(): number {
    return this.hasPriceRange
      ? productSalePrice({ ...this.product, price: this.shownListPrice })
      : this.salePrice;
  }

  /** Null si el área no aplica o el descuento está inactivo → mostrar «—». */
  get wholesalePrice(): number | null {
    const area = resolveProfitArea(this.product);
    const discount = normalizeWholesaleDiscount(this.wholesaleDiscount);
    if (
      !discount.enabled ||
      !area ||
      !discount.serviceTypes.includes(area)
    ) {
      return null;
    }
    return wholesalePriceFromList(
      this.salePrice,
      discount.percent,
      this.product.cost,
    );
  }

  /** Margen total (§16.1.1): (precio de venta − costo total) ÷ costo total. */
  get totalMargin(): number | null {
    if (this.product.costPending) return null;
    return totalMarginPercentRounded(this.salePrice, this.product.cost);
  }

  /** Ganancia (> 0) → verde. */
  get isTotalMarginGain(): boolean {
    return (this.totalMargin ?? 0) > 0;
  }

  /** Pérdida (< 0) → rojo. Exactamente 0 queda neutro. */
  get isTotalMarginLoss(): boolean {
    return (this.totalMargin ?? 0) < 0;
  }

  get marginBarWidth(): number {
    const margin = this.totalMargin;
    if (margin == null) return 0;
    return Math.min(Math.max(margin, 0), 100);
  }

  get specLine(): string {
    const product = this.product;
    if (product.components?.length) {
      const count = product.components.length;
      return `${count} ${count === 1 ? 'pieza' : 'piezas'}`;
    }
    if (isProduct3D(product)) {
      const parts: string[] = [];
      const size = product.size?.trim();
      if (size) parts.push(size);
      if (product.grams > 0) {
        const unit = product.type === ProductType.RESINA ? 'ml' : 'g';
        parts.push(`${this.formatQty(product.grams)} ${unit}`);
      }
      if (product.printTimeHours > 0) {
        const hours = formatDuration(product.printTimeHours);
        parts.push(size ? `${hours} imp.` : `${hours} impresión`);
      }
      return parts.join(' · ');
    }
    if (product.type === ProductType.ESTAMPADO) {
      return this.estampadoSpec(product);
    }
    return product.size?.trim() ?? '';
  }

  tiendanubeLabel(item: TiendanubeActionItem): string {
    const busy = this.tiendanubeBusy;
    return busy?.productId === this.product.id && busy.action === item.action
      ? busy.label || item.label
      : item.label;
  }

  toggleMenu(): void {
    this.menuOpen = !this.menuOpen;
  }

  private estampadoSpec(product: ProductEstampado): string {
    const line = (product.prints ?? [])
      .map((print) => {
        const size = hasValidPrintSize(print.widthCm, print.lengthCm, print.heightCm)
          ? formatPrintDimensionsCm(print.widthCm!, print.lengthCm, print.heightCm)
          : '';
        const label = print.label?.trim() || PAPER_TYPE_LABELS[print.paperType] || '';
        return [label, size].filter(Boolean).join(' ');
      })
      .filter(Boolean)
      .join(' · ');
    return line || product.size?.trim() || '';
  }

  private formatQty(value: number): string {
    return new Intl.NumberFormat('es-AR', {
      maximumFractionDigits: 1,
    }).format(value);
  }
}
