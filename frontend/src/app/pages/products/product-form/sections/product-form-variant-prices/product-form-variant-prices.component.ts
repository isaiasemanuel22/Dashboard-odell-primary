import { Component, DestroyRef, Input, OnInit, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { DbButtonComponent, DbInputComponent } from '@general-components';
import {
  Characteristic,
  ColorConfig,
  VariantPrice,
} from '../../../../../core/models';
import {
  SaleCharacteristic,
  saleCharacteristics,
} from '../../../../../shared/utils/product-variants.util';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import { ProductFormGroup } from '../../services/product-form-state-manager.service';
import { effectivePrice } from '../product-form-characteristics/product-form-characteristics.util';

interface PriceRowView {
  /** Posición en el formulario. */
  index: number;
  label: string;
  price: number;
}

/** «Otros precios»: excepciones al precio general por opción (§31). */
@Component({
  selector: 'app-product-form-variant-prices',
  standalone: true,
  imports: [FormsModule, DbButtonComponent, DbInputComponent],
  templateUrl: './product-form-variant-prices.component.html',
  styleUrl: './product-form-variant-prices.component.scss',
})
export class ProductFormVariantPricesComponent implements OnInit {
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly destroyRef = inject(DestroyRef);

  @Input({ required: true }) form!: ProductFormGroup;
  @Input() catalog: Characteristic[] = [];

  private colors: ColorConfig[] = [];
  /** Fila en edición; -1 = una nueva; null = cerrado. */
  editing: number | null = null;
  draft: Record<string, string[]> = {};
  draftPrice: number | string = '';
  error = '';

  ngOnInit(): void {
    this.settingsFacade
      .watchUntilDestroyed(this.destroyRef)
      .subscribe((settings) => (this.colors = settings?.colors ?? []));
  }

  get sale(): SaleCharacteristic[] {
    return saleCharacteristics(
      {
        characteristics: this.form.controls.characteristics?.value ?? [],
      },
      this.catalog ?? [],
      this.colors,
    );
  }

  /** Solo con características para elegir y en productos sin piezas. */
  get visible(): boolean {
    return (
      this.sale.length > 0 &&
      this.form.controls.type.value !== 'combo' &&
      !this.form.controls.includesPieces.value
    );
  }

  get rows(): PriceRowView[] {
    const characteristics = this.form.controls.characteristics.value;
    const sale = this.sale;
    return this.form.controls.variantPrices.value.flatMap((item, index) => {
      const effective = effectivePrice(item, characteristics, this.catalog);
      return effective
        ? [{ index, label: describe(effective, sale), price: item.price }]
        : [];
    });
  }

  isDraft(characteristicId: string, optionId: string): boolean {
    return this.draft[characteristicId]?.includes(optionId) ?? false;
  }

  open(index: number): void {
    const current = this.form.controls.variantPrices.value[index];
    this.editing = index;
    this.error = '';
    this.draftPrice = current?.price ?? '';
    this.draft = Object.fromEntries(
      (current?.options ?? []).map((entry) => [
        entry.characteristicId,
        [...entry.optionIds],
      ]),
    );
  }

  close(): void {
    this.editing = null;
    this.error = '';
  }

  toggle(characteristicId: string, optionId: string): void {
    const current = this.draft[characteristicId] ?? [];
    this.draft = {
      ...this.draft,
      [characteristicId]: current.includes(optionId)
        ? current.filter((id) => id !== optionId)
        : [...current, optionId],
    };
    this.error = '';
  }

  save(): void {
    const options = this.sale.flatMap((item) => {
      const optionIds = item.options
        .map((option) => option.id)
        .filter((id) => this.isDraft(item.id, id));
      return optionIds.length
        ? [{ characteristicId: item.id, optionIds }]
        : [];
    });
    const price = Math.round(Number(this.draftPrice) || 0);
    if (!options.length) {
      this.error = 'Elegí al menos una opción.';
      return;
    }
    if (!(price > 0)) {
      this.error = 'Cargá el precio.';
      return;
    }
    const prices = [...this.form.controls.variantPrices.value];
    if (this.editing != null && this.editing >= 0) {
      prices[this.editing] = { options, price };
    } else {
      prices.push({ options, price });
    }
    this.write(prices);
    this.close();
  }

  setPrice(index: number, raw: string | number): void {
    const price = Math.max(0, Math.round(Number(raw) || 0));
    this.write(
      this.form.controls.variantPrices.value.map((item, i) =>
        i === index ? { ...item, price } : item,
      ),
    );
  }

  remove(index: number): void {
    this.write(
      this.form.controls.variantPrices.value.filter((_, i) => i !== index),
    );
    this.close();
  }

  private write(prices: VariantPrice[]): void {
    this.form.controls.variantPrices.setValue(prices);
  }
}

/** «Talle XL y XXL · Color Negro». */
function describe(
  price: VariantPrice,
  sale: readonly SaleCharacteristic[],
): string {
  return sale
    .flatMap((item) => {
      const entry = price.options.find((e) => e.characteristicId === item.id);
      if (!entry) return [];
      const labels = item.options
        .filter((option) => entry.optionIds.includes(option.id))
        .map((option) => option.label);
      const list =
        labels.length > 1
          ? `${labels.slice(0, -1).join(', ')} y ${labels[labels.length - 1]}`
          : labels[0];
      return [`${item.name} ${list}`];
    })
    .join(' · ');
}
