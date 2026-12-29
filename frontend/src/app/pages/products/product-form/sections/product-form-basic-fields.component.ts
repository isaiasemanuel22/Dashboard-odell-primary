import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnInit,
  Output,
  inject,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ProductType } from '../../../../core/models';
import {
  DbCheckboxComponent,
  DbInputComponent,
  DbSelectComponent,
  DbTextareaComponent,
} from '@dashboard-form';
import type { DbSelectOption } from '@dashboard-form';
import { MobileToggleRowComponent } from '../../../../components/mobile-toggle-row/mobile-toggle-row.component';

export interface ProductFormBasicFieldsValue {
  type: ProductType;
  name: string;
  description: string;
  published: boolean;
  includesPieces: boolean;
  finishedStock: number;
  preferredPrinterId: string | null;
}

@Component({
  selector: 'app-product-form-basic-fields',
  standalone: true,
  imports: [
    FormsModule,
    DbCheckboxComponent,
    DbInputComponent,
    DbSelectComponent,
    DbTextareaComponent,
    MobileToggleRowComponent,
  ],
  templateUrl: './product-form-basic-fields.component.html',
  styleUrl: '../product-form.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormBasicFieldsComponent implements OnInit {
  private readonly cdr = inject(ChangeDetectorRef);

  @Input({ required: true }) productTypeOptions!: DbSelectOption[];
  @Input() preferredPrinterOptions: DbSelectOption[] = [];
  /** En mobile el tipo vive fuera, en el segmentado del form. */
  @Input() hideTypeSwitch = false;
  @Output() readonly valueChange =
    new EventEmitter<ProductFormBasicFieldsValue>();

  type: ProductType = ProductType.FDM;
  name = '';
  description = '';
  published = true;
  /** El usuario ya pasó por el nombre (para mostrar el error en rojo). */
  nameTouched = false;
  /** El formulario pide marcar en rojo lo que falta. */
  @Input() showErrors = false;
  /** El stock se suma de las opciones (§31): el campo es de solo lectura. */
  @Input() stockLocked = false;
  includesPieces = false;
  finishedStock = 0;
  /** '' = cualquiera (null en el form). */
  preferredPrinterId = '';

  private ready = false;
  private lastEmitted: ProductFormBasicFieldsValue | null = null;

  @Input() set value(value: ProductFormBasicFieldsValue | null) {
    if (!value) {
      return;
    }

    if (!this.isSameValue(value, this.currentValue())) {
      this.type = value.type;
      this.name = value.name;
      this.description = value.description ?? '';
      this.published = value.published;
      this.includesPieces = value.includesPieces;
      this.finishedStock = value.finishedStock;
      this.preferredPrinterId = value.preferredPrinterId ?? '';
    }

    this.lastEmitted = { ...value };
    this.ready = true;
    this.cdr.markForCheck();
  }

  ngOnInit(): void {
    queueMicrotask(() => {
      if (!this.ready) {
        this.ready = true;
        this.cdr.markForCheck();
      }
    });
  }

  get showIncludesPiecesCheckbox(): boolean {
    return this.type !== ProductType.COMBO;
  }

  get showPreferredPrinter(): boolean {
    return this.type === ProductType.FDM;
  }

  selectType(value: string): void {
    this.type = value as ProductType;
    this.onFieldChange();
  }

  typeLabel(value: string): string {
    if (value === ProductType.FDM) return 'Impresión FDM';
    return this.productTypeOptions.find((option) => option.value === value)?.label ?? value;
  }

  onFieldChange(): void {
    const next = this.currentValue();
    if (!this.ready) {
      this.ready = true;
    }

    if (this.isSameValue(next, this.lastEmitted)) {
      return;
    }

    this.lastEmitted = { ...next };
    this.valueChange.emit(next);
  }

  onIncludesPiecesChange(checked: boolean): void {
    this.includesPieces = checked;
    if (!this.ready) {
      this.ready = true;
    }

    const next = this.currentValue();
    if (this.isSameValue(next, this.lastEmitted)) {
      return;
    }

    this.lastEmitted = { ...next };
    this.valueChange.emit(next);
    this.cdr.markForCheck();
  }

  readValue(): ProductFormBasicFieldsValue {
    return this.currentValue();
  }

  private currentValue(): ProductFormBasicFieldsValue {
    return {
      type: this.type,
      name: this.name,
      description: this.description,
      published: this.published,
      includesPieces:
        this.type === ProductType.COMBO ? true : this.includesPieces,
      finishedStock: Math.max(0, Math.trunc(Number(this.finishedStock) || 0)),
      preferredPrinterId:
        this.type === ProductType.FDM
          ? this.preferredPrinterId.trim() || null
          : null,
    };
  }

  private isSameValue(
    a: ProductFormBasicFieldsValue,
    b: ProductFormBasicFieldsValue | null,
  ): boolean {
    if (!b) {
      return false;
    }

    return (
      a.type === b.type &&
      a.name === b.name &&
      a.description === b.description &&
      a.published === b.published &&
      a.includesPieces === b.includesPieces &&
      a.finishedStock === b.finishedStock &&
      a.preferredPrinterId === b.preferredPrinterId
    );
  }
}
