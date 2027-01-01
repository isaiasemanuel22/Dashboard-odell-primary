import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  Output,
  SimpleChanges,
  forwardRef,
  inject,
} from '@angular/core';
import {
  ControlValueAccessor,
  FormArray,
  FormControl,
  FormGroup,
  NG_VALUE_ACCESSOR,
  ReactiveFormsModule,
} from '@angular/forms';
import { Subject, takeUntil } from 'rxjs';
import { DbButtonComponent } from '../../db-button/db-button.component';
import { DbIconTrashComponent } from '../../db-icon-trash/db-icon-trash.component';
import { CurrencyArsPipe } from '../../../shared/pipes/labels.pipe';
import {
  DbCascadeSelectComponent,
  DbColorSelectComponent,
  DbInputComponent,
  DbSelectComponent,
  DbTextareaComponent,
} from '@dashboard-form';
import type { DbCascadeOption, DbSelectOption } from '@dashboard-form';
import { FilamentType, INDISTINTO_COLOR_ID, SupplyCategory } from '../../../core/models';
import { normalizeColorId } from '../../../shared/utils/color.helpers';
import {
  DynamicFieldConfig,
  DynamicInputFieldConfig,
  DynamicListConfig,
  DynamicSelectFieldConfig,
  DynamicColorSelectFieldConfig,
} from './dynamic-list.types';

export type {
  DynamicDimensionsFieldConfig,
  DynamicFieldConfig,
  DynamicInputFieldConfig,
  DynamicListConfig,
  DynamicSelectFieldConfig,
  DynamicTextareaFieldConfig,
} from './dynamic-list.types';

@Component({
  selector: 'app-dynamic-list',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    DbCascadeSelectComponent,
    DbButtonComponent,
    DbIconTrashComponent,
    DbColorSelectComponent,
    DbSelectComponent,
    DbInputComponent,
    DbTextareaComponent,
    CurrencyArsPipe,
  ],
  templateUrl: './dynamic-list.component.html',
  styleUrl: './dynamic-list.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => DynamicListComponent),
      multi: true,
    },
  ],
})
export class DynamicListComponent<T extends object>
  implements OnInit, OnChanges, OnDestroy, ControlValueAccessor
{
  private readonly cdr = inject(ChangeDetectorRef);
  private fieldChangeDestroy$ = new Subject<void>();
  private onChange: (value: T[]) => void = () => {};
  private onTouched: () => void = () => {};
  /** Filas cuyo color venía Indistinto del catálogo: se puede elegir y no se vuelve a bloquear. */
  private readonly editableColorRowIds = new Set<string>();

  /** Valor inicial al crear/editar; solo actualizar al resetear el formulario padre. */
  @Input() initialValue: T[] | null = null;
  @Input() config!: DynamicListConfig<T>;
  /** Dentro de un bloque que ya tiene título: sin encabezado y con nota y acción en la barra. */
  @Input() embedded = false;
  /** Solo lectura (p. ej. línea con producto de catálogo). */
  @Input() locked = false;
  /**
   * Señal externa para re-evaluar optionsFn (colores/stock) sin resetear filas.
   * Quien configura la lista (p. ej. filamentos) lo incrementa al cargar Ajustes/insumos (OnPush).
   */
  @Input() optionsEpoch = 0;

  @Output() valueChange = new EventEmitter<T[]>();
  @Output() footerAction = new EventEmitter<void>();

  /** Formulario reactivo raíz; el array editable está en `formGroup.controls.items`. */
  readonly formGroup = new FormGroup({
    items: new FormArray<FormGroup>([]),
  });

  get itemsArray(): FormArray<FormGroup> {
    return this.formGroup.controls.items;
  }

  ngOnInit(): void {
    this.resetFromInitial();
    this.applyLockedState();
  }

  ngOnChanges(changes: SimpleChanges): void {
    const configChanged = !!changes['config'] && !changes['config'].firstChange;
    const valueChanged =
      !!changes['initialValue'] && !changes['initialValue'].firstChange;
    if (configChanged || valueChanged) {
      // El padre reescribe la misma lista en cada tecla. Reconstruir el form
      // desarma el input con foco y los gramos quedan en pantalla pero no en el modelo.
      if (
        configChanged ||
        !this.sameItems(this.initialValue, this.rawItems())
      ) {
        this.resetFromInitial();
        this.applyLockedState();
      }
    }
    if (changes['locked'] && !changes['locked'].firstChange) {
      this.applyLockedState();
    }
    if (changes['optionsEpoch'] && !changes['optionsEpoch'].firstChange) {
      this.cdr.markForCheck();
    }
  }

  ngOnDestroy(): void {
    this.fieldChangeDestroy$.next();
    this.fieldChangeDestroy$.complete();
  }

  writeValue(value: T[] | null): void {
    if (this.sameItems(value, this.rawItems())) {
      this.initialValue = value;
      return;
    }
    this.initialValue = value;
    this.resetFromInitial();
    this.applyLockedState();
  }

  registerOnChange(fn: (value: T[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.locked = isDisabled;
    this.applyLockedState();
  }

  private applyLockedState(): void {
    if (!this.locked) {
      this.editableColorRowIds.clear();
      for (const group of this.itemsArray.controls) {
        group.enable({ emitEvent: false });
      }
      this.cdr.markForCheck();
      return;
    }

    const presentIds = new Set<string>();
    for (const group of this.itemsArray.controls) {
      const rowId = String(group.get('id')?.value ?? '');
      presentIds.add(rowId);
      const colorCtrl = group.get('colorId');
      // Solo se marca editable si el catálogo traía Indistinto; al elegir un color
      // el id ya está en el set y no se vuelve a bloquear.
      if (colorCtrl && this.isIndistintoColor(colorCtrl.value)) {
        this.editableColorRowIds.add(rowId);
      }

      for (const [name, control] of Object.entries(group.controls)) {
        const keepColorEditable =
          name === 'colorId' && this.editableColorRowIds.has(rowId);
        if (keepColorEditable) {
          control.enable({ emitEvent: false });
        } else {
          control.disable({ emitEvent: false });
        }
      }
    }
    for (const id of [...this.editableColorRowIds]) {
      if (!presentIds.has(id)) {
        this.editableColorRowIds.delete(id);
      }
    }
    this.cdr.markForCheck();
  }

  private isIndistintoColor(value: unknown): boolean {
    return normalizeColorId(value) === INDISTINTO_COLOR_ID;
  }

  fieldLabel(field: DynamicFieldConfig<T>): string {
    if (field.type === 'dimensions') return field.label ?? '';
    return field.label;
  }

  showField(field: DynamicFieldConfig<T>): boolean {
    return !('hidden' in field && field.hidden);
  }

  asideLabel(): string {
    return this.config.headerAside?.() ?? '';
  }

  step(index: number, field: DynamicInputFieldConfig<T>, direction: number): void {
    const control = this.itemsArray.at(index)?.get(field.name);
    if (!control) return;
    const current = Number(control.value) || 0;
    const amount = field.step ?? 1;
    const min = field.min ?? Number.NEGATIVE_INFINITY;
    const max = field.max ?? Number.POSITIVE_INFINITY;
    const next = Math.min(max, Math.max(min, current + direction * amount));
    control.setValue(Math.round(next * 1000) / 1000);
  }

  canRemove(): boolean {
    if (this.locked) return false;
    const count = this.itemsArray.length;
    if (!this.config?.showRemoveButton) {
      return count > (this.config?.minItems ?? 0);
    }
    return this.config.showRemoveButton(this.rawItems());
  }

  selectOptions(
    field: DynamicSelectFieldConfig<T>,
    index: number,
  ): DbSelectOption[] {
    const group = this.itemsArray.at(index);
    const item = group ? this.rawItem(group) : ({} as T);
    return field.optionsFn
      ? field.optionsFn(item, this.rawItems())
      : (field.options ?? []);
  }

  cascadeOptions(
    field: DynamicSelectFieldConfig<T>,
    index: number,
  ): DbCascadeOption[] {
    const group = this.itemsArray.at(index);
    const item = group ? this.rawItem(group) : ({} as T);
    return field.cascadeFn?.(item, this.rawItems()) ?? [];
  }

  colorFilter(
    field: DynamicColorSelectFieldConfig<T>,
    index: number,
  ): {
    filamentType: FilamentType | null;
    resinType: string | null;
    supplyCategory: SupplyCategory | null;
    supplyId: string | null;
  } {
    const group = this.itemsArray.at(index);
    const item = group ? this.rawItem(group) : ({} as T);
    return {
      filamentType: (field.filamentTypeFrom?.(item) ?? null) as FilamentType | null,
      resinType: field.resinTypeFrom?.(item) ?? null,
      supplyCategory: (field.supplyCategoryFrom?.(item) ?? null) as SupplyCategory | null,
      supplyId: field.supplyIdFrom?.(item) ?? null,
    };
  }

  onAdd(): void {
    if (!this.config?.createItem) {
      return;
    }
    const group = this.buildItemGroup(this.config.createItem());
    this.itemsArray.push(group);
    this.wireFieldChanges(group, this.itemsArray.length - 1);
    this.emitValue();
    this.onTouched();
  }

  onRemove(index: number): void {
    this.itemsArray.removeAt(index);
    const minItems = this.config?.minItems ?? 0;

    if (this.itemsArray.length < minItems && this.config?.createItem) {
      while (this.itemsArray.length < minItems) {
        const group = this.buildItemGroup(this.config.createItem());
        this.itemsArray.push(group);
        this.wireFieldChanges(group, this.itemsArray.length - 1);
      }
    }

    this.emitValue();
    this.onTouched();
  }

  fieldTrack(index: number, field: DynamicFieldConfig<T>): string {
    if (field.type === 'dimensions') {
      return `dimensions-${field.widthName}-${field.lengthName}-${index}`;
    }
    if (field.type === 'color-select') {
      return `color-select-${field.name}-${index}`;
    }
    return `${field.type}-${field.name}-${index}`;
  }

  /** Mismo contenido: no importa el orden de las claves ni si un vacío falta. */
  private sameItems(next: T[] | null | undefined, current: T[]): boolean {
    const incoming = next ?? [];
    if (incoming.length !== current.length) return false;
    try {
      return this.fingerprint(incoming) === this.fingerprint(current);
    } catch {
      return false;
    }
  }

  private fingerprint(items: T[]): string {
    return JSON.stringify(items, (_key, value: unknown) => {
      if (!value || typeof value !== 'object' || Array.isArray(value)) {
        return value;
      }
      return Object.fromEntries(
        Object.entries(value)
          .filter(([, v]) => v !== null && v !== undefined && v !== '')
          .sort(([a], [b]) => a.localeCompare(b)),
      );
    });
  }

  private resetFromInitial(): void {
    if (!this.config) {
      return;
    }

    const items = this.resolveInitialItems();
    this.rebuildForm(items);
  }

  private resolveInitialItems(): T[] {
    if (!this.config?.createItem) {
      return this.initialValue?.length ? structuredClone(this.initialValue) : [];
    }

    const minItems = this.config.minItems ?? 0;
    if (this.initialValue?.length) {
      return structuredClone(this.initialValue);
    }
    if (minItems > 0) {
      return Array.from({ length: minItems }, () => this.config.createItem());
    }
    return [];
  }

  private rebuildForm(items: T[]): void {
    this.fieldChangeDestroy$.next();
    this.itemsArray.clear({ emitEvent: false });

    for (const item of items) {
      const group = this.buildItemGroup(item);
      this.itemsArray.push(group, { emitEvent: false });
      this.wireFieldChanges(group, this.itemsArray.length - 1);
    }

    this.cdr.markForCheck();
  }

  rawItems(): T[] {
    return this.itemsArray.getRawValue() as T[];
  }

  rawItem(group: FormGroup): T {
    return group.getRawValue() as T;
  }

  private buildItemGroup(item: T): FormGroup {
    const row = item as Record<string, unknown>;
    const controls: Record<string, FormControl<unknown>> = {
      id: new FormControl(row['id'] ?? '', { nonNullable: true }),
    };

    for (const field of this.config.fields) {
      if (field.type === 'dimensions') {
        controls[field.widthName] = new FormControl(row[field.widthName] ?? null);
        controls[field.lengthName] = new FormControl(
          row[field.lengthName] ?? null,
        );
      } else {
        const raw = row[field.name];
        let fallback: unknown = raw ?? null;
        if (field.type === 'color-select') {
          fallback = normalizeColorId(raw);
        } else if (
          field.type === 'input' &&
          field.inputType === 'number' &&
          field.min != null &&
          field.min >= 1 &&
          (raw === null || raw === undefined || raw === '')
        ) {
          fallback = field.min;
        }
        controls[field.name] = new FormControl(fallback);
      }
    }

    // Metadatos de fila que no son campos editables (p. ej. source `.3mf`).
    for (const [key, value] of Object.entries(row)) {
      if (!(key in controls)) {
        controls[key] = new FormControl(value ?? null);
      }
    }

    return new FormGroup(controls);
  }

  private wireFieldChanges(group: FormGroup, index: number): void {
    for (const field of this.config.fields) {
      for (const controlName of this.controlNamesForField(field)) {
        group
          .get(controlName)
          ?.valueChanges.pipe(takeUntil(this.fieldChangeDestroy$))
          .subscribe(() => {
            // El índice cambia al borrar una fila anterior: se busca al emitir.
            const current = this.itemsArray.controls.indexOf(group);
            this.onFieldChange(current >= 0 ? current : index, field);
          });
      }
    }
  }

  private controlNamesForField(field: DynamicFieldConfig<T>): string[] {
    if (field.type === 'dimensions') {
      return [field.widthName, field.lengthName];
    }
    return [field.name];
  }

  private onFieldChange(index: number, field: DynamicFieldConfig<T>): void {
    const group = this.itemsArray.at(index);
    if (!group) {
      return;
    }

    if ('changeFn' in field && field.changeFn) {
      const item = { ...group.getRawValue() } as T;
      field.changeFn(item, this.rawItems());
      group.patchValue(item, { emitEvent: false });
    }

    this.emitValue();
    this.onTouched();
    if (this.locked && field.type === 'color-select') {
      this.applyLockedState();
    }
  }

  private emitValue(): void {
    const value = structuredClone(this.rawItems());
    this.valueChange.emit(value);
    this.onChange(value);
    this.cdr.markForCheck();
  }
}
