import {
  ChangeDetectorRef,
  Component,
  DestroyRef,
  Input,
  OnInit,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  Characteristic,
  ColorConfig,
  EstampadoSupplyLine,
  Product,
  Supply,
} from '../../../../core/models';
import { SuppliesService } from '../../../../core/services/settings.service';
import { makeableUnits } from '../../../../shared/utils/variant-makeable.util';
import { CharacteristicsService } from '../../../../core/services/characteristics.service';
import {
  COLOR_CHARACTERISTIC_ID,
  optionLabel,
  saleCharacteristics,
} from '../../../../shared/utils/product-variants.util';
import { formatCurrencyArs } from '../../../../shared/utils/currency-ars.util';
import { productSalePrice } from '../../../../shared/utils/product-discount.util';
import {
  StockGrid,
  buildStockGrid,
  separatingEntries,
} from '../../product-form/sections/product-form-characteristics/product-form-characteristics.util';

import { VariantPriceRowsComponent } from '../../../../components/variant-price-rows/variant-price-rows.component';
import {
  VariantPriceRow,
  variantPriceRows,
} from '../../../../shared/utils/variant-supply-pricing.util';

/** Opciones que se venden y disponible por opción (§31). */
@Component({
  selector: 'app-product-detail-variants',
  standalone: true,
  imports: [VariantPriceRowsComponent],
  templateUrl: './product-detail-variants.component.html',
  styleUrl: './product-detail-variants.component.scss',
})
export class ProductDetailVariantsComponent implements OnInit {
  private readonly service = inject(CharacteristicsService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly suppliesService = inject(SuppliesService);
  private readonly cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) product!: Product;
  @Input() colors: ColorConfig[] = [];
  /** `prices`: solo los precios distintos por opción. */
  @Input() view: 'options' | 'prices' = 'options';

  private catalog: Characteristic[] = [];
  private supplies: Supply[] = [];

  ngOnInit(): void {
    if (this.view === 'options') {
      this.suppliesService
        .watchSupplies()
        .pipe(takeUntilDestroyed(this.destroyRef))
        .subscribe((items) => {
          this.supplies = items;
          this.cdr.markForCheck();
        });
    }
    this.service
      .watch()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => (this.catalog = items));
    this.service.refresh().subscribe({ error: () => undefined });
  }

  get options(): { id: string; name: string; labels: string[] }[] {
    return (this.product.characteristics ?? []).flatMap((entry) => {
      const name = this.characteristicName(entry.characteristicId);
      if (!name) return [];
      const labels = entry.optionIds
        .map((optionId) =>
          optionLabel(
            { characteristicId: entry.characteristicId, optionId },
            this.catalog,
            this.colors,
          ),
        )
        .filter(Boolean);
      return [{ id: entry.characteristicId, name, labels }];
    });
  }

  private characteristicName(id: string): string | undefined {
    if (id === COLOR_CHARACTERISTIC_ID) return 'Color';
    return this.catalog.find((item) => item.id === id)?.name;
  }

  /** Costo y precio por opción si el insumo de cada una no cuesta lo mismo. */
  get priceRows(): VariantPriceRow[] {
    return variantPriceRows(
      this.product,
      { characteristics: this.catalog, colors: this.colors },
      (price) => productSalePrice({ ...this.product, price }),
    );
  }

  /** «Talle L: $ 9.000», con el descuento del producto. */
  get otherPrices(): string[] {
    const rows = this.priceRows;
    if (rows.length) {
      return rows.map((row) => `${row.label}: ${formatCurrencyArs(row.price)}`);
    }
    return (this.product.variantPrices ?? []).flatMap((item) => {
      const names = item.options
        .map((entry) => {
          const labels = entry.optionIds
            .map((optionId) =>
              optionLabel(
                { characteristicId: entry.characteristicId, optionId },
                this.catalog,
                this.colors,
              ),
            )
            .filter(Boolean)
            .join(', ');
          if (!labels) return '';
          const name = this.characteristicName(entry.characteristicId);
          return name ? `${name} ${labels}` : labels;
        })
        .filter(Boolean)
        .join(' · ');
      const price = productSalePrice({ ...this.product, price: item.price });
      return names ? [`${names}: ${formatCurrencyArs(price)}`] : [];
    });
  }

  /** Terminadas disponibles y, si la receta varía, las que se pueden hacer. */
  get stock(): { table: StockGrid; toMake: Map<string, number> | null } | null {
    const grid = buildStockGrid(
      separatingEntries(this.product.characteristics ?? [], this.catalog),
      saleCharacteristics(this.product, this.catalog, this.colors),
      (this.product.variantAvailability ?? []).map((cell) => ({
        options: cell.options,
        quantity: cell.available,
      })),
    );
    if (!grid) return null;
    const toMake = makeableUnits(
      grid.rows.flatMap((row) => row.cells.map((cell) => cell.options)),
      this.product,
      (this.product as { supplies?: EstampadoSupplyLine[] }).supplies,
      {
        supplies: this.supplies,
        characteristics: this.catalog,
        colors: this.colors,
      },
    );
    const title = grid.title.replace(
      'Stock terminado',
      toMake ? 'Stock' : 'Disponible',
    );
    return { table: { ...grid, title }, toMake };
  }
}
