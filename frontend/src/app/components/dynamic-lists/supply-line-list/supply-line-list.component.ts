import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnDestroy,
  OnInit,
  forwardRef,
  inject,
} from '@angular/core';
import { ControlValueAccessor, NG_VALUE_ACCESSOR } from '@angular/forms';
import {
  EstampadoSupplyLine,
  INDISTINTO_COLOR_ID,
  Supply,
} from '../../../core/models';
import { SuppliesService } from '../../../core/services/settings.service';
import { createEmptyEstampadoSupplyLine } from '../../../shared/utils/estampado.helpers';
import {
  SupplyLineMode,
  suppliesForMode,
} from '../../../shared/utils/supply-line-value.util';
import type { DbSelectOption } from '@dashboard-form';
import { Subject, takeUntil } from 'rxjs';
import {
  DynamicListComponent,
  DynamicListConfig,
} from '../dynamic-list/dynamic-list.component';
import {
  shortId,
  sortAndDisambiguateOptions,
} from '../../../shared/utils/search-text.util';
import { formatSupplyQuantity } from '../../../shared/utils/supply-unit.util';
import { supplyDisplayName } from '../../../shared/utils/supply-name.util';

@Component({
  selector: 'app-supply-line-list',
  standalone: true,
  imports: [DynamicListComponent],
  template: `
    <app-dynamic-list
      [initialValue]="initialValue"
      [config]="supplyConfig"
      [embedded]="embedded"
      [locked]="locked"
      (valueChange)="onListChange($event)"
    />
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  providers: [
    {
      provide: NG_VALUE_ACCESSOR,
      useExisting: forwardRef(() => SupplyLineListComponent),
      multi: true,
    },
  ],
})
export class SupplyLineListComponent
  implements OnInit, OnDestroy, ControlValueAccessor
{
  @Input() embedded = false;
  @Input() locked = false;
  /** «packaging»: lista de Packaging (solo insumos de esa categoría). */
  @Input() mode: SupplyLineMode = 'supplies';
  initialValue: EstampadoSupplyLine[] | null = null;

  private readonly suppliesService = inject(SuppliesService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy$ = new Subject<void>();
  private suppliesCatalog: Supply[] = [];
  private onChange: (value: EstampadoSupplyLine[]) => void = () => {};
  private onTouched: () => void = () => {};

  supplyConfig: DynamicListConfig<EstampadoSupplyLine> = this.buildConfig();

  private buildConfig(): DynamicListConfig<EstampadoSupplyLine> {
    const packaging = this.mode === 'packaging';
    return {
      legend: packaging ? 'Packaging' : 'Insumos',
      description: packaging
        ? 'Insumos de categoría Packaging. El precio suma el costo × 1,25.'
        : 'Del catálogo de insumos. El valor es cantidad × precio unitario, sin margen.',
      layout: 'table',
      addPlacement: 'inside',
      tableColumns: 'minmax(14rem, 2.2fr) 7.5rem 5.75rem 4.75rem 2rem',
      itemLabel: (index) =>
        `${packaging ? 'Packaging' : 'Insumo'} ${index + 1}`,
      addButtonLabel: packaging ? '+ Agregar packaging' : '+ Agregar insumo',
      emptyMessage: packaging
        ? 'Sin packaging configurado'
        : 'Sin insumos configurados',
      totalValueFn: (items) => {
        const total = items.reduce((sum, line) => sum + this.lineCost(line), 0);
        return `${packaging ? 'Packaging' : 'Insumos'} ${this.money(total)}`;
      },
      rowCost: (item) => this.lineCost(item),
      displayColumns: [
        {
          label: 'Precio / u',
          render: (item) => this.unitPriceCell(item),
        },
      ],
      minItems: 0,
      createItem: () => createEmptyEstampadoSupplyLine(),
      fields: [
        {
          type: 'select',
          name: 'supplyId',
          label: packaging ? 'Packaging' : 'Insumo',
          placeholder: packaging
            ? 'Seleccionar packaging...'
            : 'Seleccionar insumo...',
          optionsFn: (item, items) => this.getSupplyOptionsFor(item, items),
          changeFn: (item) => {
            item.colorId = INDISTINTO_COLOR_ID;
            // Otro insumo: el % de ganancia del anterior no vale (§16.6).
            item.marginPercent = null;
          },
        },
        {
          type: 'input',
          name: 'quantity',
          label: 'Cantidad',
          inputType: 'number',
          min: 0.01,
          step: 1,
          control: 'stepper',
        },
        {
          type: 'input',
          name: 'label',
          label: 'Etiqueta',
          hidden: true,
        },
        {
          // Lleva el % de ganancia guardado del ítem (§16.6); no se edita acá.
          type: 'input',
          name: 'marginPercent',
          label: 'Ganancia',
          hidden: true,
        },
        {
          type: 'color-select',
          name: 'colorId',
          label: 'Color',
          hidden: true,
          supplyIdFrom: (item) => item?.supplyId ?? null,
        },
      ],
    };
  }

  ngOnInit(): void {
    this.supplyConfig = this.buildConfig();
    this.suppliesService
      .watchSupplies()
      .pipe(takeUntil(this.destroy$))
      .subscribe((items: Supply[]) => {
        this.suppliesCatalog = suppliesForMode(items, this.mode);
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  writeValue(value: EstampadoSupplyLine[] | null): void {
    this.initialValue = value;
    this.cdr.markForCheck();
  }

  registerOnChange(fn: (value: EstampadoSupplyLine[]) => void): void {
    this.onChange = fn;
  }

  registerOnTouched(fn: () => void): void {
    this.onTouched = fn;
  }

  setDisabledState(isDisabled: boolean): void {
    this.locked = isDisabled;
    this.cdr.markForCheck();
  }

  onListChange(value: EstampadoSupplyLine[]): void {
    this.onChange(value);
    this.onTouched();
  }

  private getSupplyOptionsFor(
    line: EstampadoSupplyLine,
    allLines: EstampadoSupplyLine[],
  ): DbSelectOption[] {
    const usedSupplyIds = new Set(
      allLines
        .filter((item) => item.id !== line.id && item.supplyId)
        .map((item) => item.supplyId),
    );

    return sortAndDisambiguateOptions(
      this.suppliesCatalog
        .filter((supply) => !usedSupplyIds.has(supply.id))
        .map((supply) => ({
          value: supply.id,
          name: supplyDisplayName(supply),
          label: `${supplyDisplayName(supply)} · ${formatSupplyQuantity(supply.quantity, supply.unit)} en stock`,
        })),
      (o) => shortId(o.value),
    ).map(({ value, label }) => ({ value, label }));
  }

  private unitPriceCell(line: EstampadoSupplyLine) {
    const supply = this.suppliesCatalog.find(
      (item) => item.id === line.supplyId,
    );
    const price = Number(supply?.unitPrice) || 0;
    if (!supply || price <= 0) {
      return {
        text: this.money(0),
        hint: 'Falta precio',
        tone: 'missing' as const,
      };
    }
    return { text: this.money(price), tone: 'plain' as const };
  }

  private lineCost(line: EstampadoSupplyLine): number {
    const supply = this.suppliesCatalog.find(
      (item) => item.id === line.supplyId,
    );
    if (!supply) return 0;
    return (Number(supply.unitPrice) || 0) * (Number(line.quantity) || 0);
  }

  private money(value: number): string {
    return new Intl.NumberFormat('es-AR', {
      style: 'currency',
      currency: 'ARS',
      maximumFractionDigits: 0,
    }).format(value);
  }
}
