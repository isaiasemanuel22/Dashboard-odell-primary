import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { DbButtonComponent } from '@general-components';
import { VariantPickerComponent } from '../components/variant-picker/variant-picker.component';
import { LineCharacteristic, Product } from '../core/models';
import { CharacteristicsService } from '../core/services/characteristics.service';
import { SettingsService } from '../core/services/settings.service';
import { formatCurrencyArs } from '../shared/utils/currency-ars.util';
import {
  autoSelection,
  missingSelection,
  saleCharacteristics,
  variantSalePrice,
} from '../shared/utils/product-variants.util';
import { joinWithAnd } from '../pages/products/product-form/sections/product-form-characteristics/product-form-characteristics.util';
import { FormDialogShellComponent } from './form-dialog-shell/form-dialog-shell.component';

export interface VariantChooseDialogData {
  product: Product;
  /** Cuántas se pueden sumar de lo elegido. Sin esto no se controla stock. */
  availableFor?: (selection: LineCharacteristic[]) => number;
  /** Solo informa cuántas quedan: se puede sumar igual (catálogo). */
  allowWithoutStock?: boolean;
}

/** Elegir talle, color, etc. antes de sumar un producto a la venta (§31). */
@Component({
  selector: 'app-variant-choose-dialog',
  standalone: true,
  imports: [
    FormDialogShellComponent,
    DbButtonComponent,
    VariantPickerComponent,
  ],
  template: `
    <app-form-dialog-shell
      [title]="data.product.name"
      size="sm"
      [footerBar]="true"
      (close)="cancel()"
    >
      <app-variant-picker
        [characteristics]="characteristics()"
        [selection]="selection()"
        [colors]="colors()"
        (selectionChange)="choice.set($event)"
      />
      <p class="vc__status" role="status">{{ status() }}</p>
      <db-button
        modalFooter
        label="Cancelar"
        variant="secondary"
        format="soft"
        (clicked)="cancel()"
      />
      <db-button
        modalFooter
        label="Agregar"
        variant="primary"
        format="solid"
        [disabled]="!canConfirm()"
        (clicked)="confirm()"
      />
    </app-form-dialog-shell>
  `,
  styles: `
    .vc__status {
      margin: 0.75rem 0 1rem;
      font-weight: 500;
    }
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class VariantChooseDialogComponent {
  readonly data = inject<VariantChooseDialogData>(DIALOG_DATA);
  private readonly dialogRef =
    inject<DialogRef<LineCharacteristic[] | undefined>>(DialogRef);
  private readonly characteristicsService = inject(CharacteristicsService);
  private readonly settingsService = inject(SettingsService);

  private readonly loaded = toSignal(this.characteristicsService.watch(), {
    initialValue: null,
  });
  private readonly catalog = computed(() => this.loaded() ?? []);
  private readonly settings = toSignal(
    this.settingsService.watchGeneralSettings(),
    { initialValue: null },
  );

  readonly choice = signal<LineCharacteristic[]>([]);
  readonly colors = computed(() => this.settings()?.colors ?? []);
  readonly characteristics = computed(() =>
    saleCharacteristics(this.data.product, this.catalog(), this.colors()),
  );

  /** Lo elegido más las características de una sola opción. */
  readonly selection = computed<LineCharacteristic[]>(() => {
    const items = this.characteristics();
    return autoSelection(this.data.product, this.choice(), this.catalog()).map(
      (ref) => {
        const item = items.find((entry) => entry.id === ref.characteristicId);
        return {
          ...ref,
          name: item?.name,
          label: item?.options.find((option) => option.id === ref.optionId)
            ?.label,
        };
      },
    );
  });

  private readonly missing = computed(() =>
    missingSelection(this.data.product, this.selection(), this.catalog()),
  );
  private readonly available = computed(() =>
    this.data.availableFor?.(this.selection()),
  );

  readonly canConfirm = computed(
    () =>
      this.loaded() !== null &&
      !this.missing().length &&
      (this.data.allowWithoutStock || (this.available() ?? 1) > 0),
  );

  readonly status = computed(() => {
    const missing = this.missing();
    if (missing.length) {
      return `Elegí ${joinWithAnd(missing).toLowerCase()}`;
    }
    const price = formatCurrencyArs(
      variantSalePrice(this.data.product, this.selection()),
    );
    const available = this.available();
    if (available == null) return price;
    return available > 0
      ? `${price} · ${available === 1 ? 'queda' : 'quedan'} ${available}`
      : `${price} · sin stock`;
  });

  constructor() {
    this.characteristicsService.refresh().subscribe({ error: () => undefined });
  }

  confirm(): void {
    if (this.canConfirm()) this.dialogRef.close(this.selection());
  }

  cancel(): void {
    this.dialogRef.close(undefined);
  }
}
