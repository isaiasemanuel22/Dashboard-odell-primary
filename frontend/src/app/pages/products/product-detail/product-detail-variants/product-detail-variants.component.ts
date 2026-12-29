import { Component, DestroyRef, Input, OnInit, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Characteristic, ColorConfig, Product } from '../../../../core/models';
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

/** Opciones que se venden y disponible por opción (§31). */
@Component({
  selector: 'app-product-detail-variants',
  standalone: true,
  templateUrl: './product-detail-variants.component.html',
  styleUrl: './product-detail-variants.component.scss',
})
export class ProductDetailVariantsComponent implements OnInit {
  private readonly service = inject(CharacteristicsService);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) product!: Product;
  @Input() colors: ColorConfig[] = [];
  /** `prices`: solo los precios distintos por opción. */
  @Input() view: 'options' | 'prices' = 'options';

  private catalog: Characteristic[] = [];

  ngOnInit(): void {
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

  /** «Talle L: $ 9.000», con el descuento del producto. */
  get otherPrices(): string[] {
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

  get grid(): StockGrid | null {
    const grid = buildStockGrid(
      separatingEntries(this.product.characteristics ?? [], this.catalog),
      saleCharacteristics(this.product, this.catalog, this.colors),
      (this.product.variantAvailability ?? []).map((cell) => ({
        options: cell.options,
        quantity: cell.available,
      })),
    );
    return grid
      ? { ...grid, title: grid.title.replace('Stock terminado', 'Disponible') }
      : null;
  }
}
