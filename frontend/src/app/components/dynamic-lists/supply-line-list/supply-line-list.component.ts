import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  Input,
  OnChanges,
  OnDestroy,
  OnInit,
  SimpleChanges,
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
import {
  SupplyFamilies,
  parseSupplyChoice,
  supplyChoice,
  supplyFamilyLabel,
  supplyGroupKey,
} from '../../../shared/utils/supply-choice.util';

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
      [optionsEpoch]="optionsEpoch"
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
  implements OnInit, OnChanges, OnDestroy, ControlValueAccessor
{
  @Input() embedded = false;
  @Input() locked = false;
  /** «packaging»: lista de Packaging (solo insumos de esa categoría). */
  @Input() mode: SupplyLineMode = 'supplies';
  /** Con esto ofrece «todos los talles» además de cada uno (§31). */
  @Input() families: SupplyFamilies | null = null;
  /** Acá `supplyId` lleva también si es «solo» ese insumo (`supplyChoice`). */
  initialValue: EstampadoSupplyLine[] | null = null;

  private readonly suppliesService = inject(SuppliesService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroy$ = new Subject<void>();
  /** Avisa a la lista que cambiaron las opciones (las características llegan después). */
  optionsEpoch = 0;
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

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['families']) this.optionsEpoch++;
  }

  ngOnInit(): void {
    this.supplyConfig = this.buildConfig();
    this.suppliesService
      .watchSupplies()
      .pipe(takeUntil(this.destroy$))
      .subscribe((items: Supply[]) => {
        this.suppliesCatalog = suppliesForMode(items, this.mode);
        this.optionsEpoch++;
        this.cdr.markForCheck();
      });
  }

  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  writeValue(value: EstampadoSupplyLine[] | null): void {
    this.initialValue =
      value?.map(({ fixed, ...line }) => ({
        ...line,
        supplyId: supplyChoice({ supplyId: line.supplyId, fixed }),
      })) ?? null;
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
    this.onChange(
      value.map((line) => {
        const { supplyId, fixed } = parseSupplyChoice(line.supplyId ?? '');
        return { ...line, supplyId, ...(fixed ? { fixed: true } : {}) };
      }),
    );
    this.onTouched();
  }

  private getSupplyOptionsFor(
    line: EstampadoSupplyLine,
    allLines: EstampadoSupplyLine[],
  ): DbSelectOption[] {
    const others = allLines.filter(
      (item) => item.id !== line.id && item.supplyId,
    );
    const usedSupplyIds = new Set(
      others.map((item) => parseSupplyChoice(item.supplyId).supplyId),
    );
    const families = this.familyOptions(line, others);

    const single = sortAndDisambiguateOptions(
      this.suppliesCatalog
        .filter((supply) => !usedSupplyIds.has(supply.id))
        .map((supply) => {
          const general =
            this.families && supplyFamilyLabel(supply, this.families);
          const only = supply.characteristicsLabel?.trim();
          const name =
            general && only
              ? `${supply.name} · solo ${only}`
              : supplyDisplayName(supply);
          return {
            value: supplyChoice({ supplyId: supply.id, fixed: !!general }),
            label: `${name} · ${formatSupplyQuantity(supply.quantity, supply.unit)} en stock`,
          };
        }),
      (o) => shortId(parseSupplyChoice(o.value).supplyId),
    );
    return [...families, ...single];
  }

  /** «Remera spum · todos los talles», una por familia, con el stock sumado. */
  private familyOptions(
    line: EstampadoSupplyLine,
    others: EstampadoSupplyLine[],
  ): DbSelectOption[] {
    const families = this.families;
    if (!families) return [];
    const keyOf = (supplyId: string) => {
      const supply = this.suppliesCatalog.find((item) => item.id === supplyId);
      return supply ? supplyGroupKey(supply, families) : null;
    };
    const used = new Set(
      others
        .map((item) => parseSupplyChoice(item.supplyId))
        .filter((item) => !item.fixed)
        .map((item) => keyOf(item.supplyId)),
    );
    const groups = new Map<string, Supply[]>();
    for (const supply of this.suppliesCatalog) {
      const key = supplyGroupKey(supply, families);
      if (used.has(key) || !supplyFamilyLabel(supply, families)) continue;
      groups.set(key, [...(groups.get(key) ?? []), supply]);
    }
    const current = parseSupplyChoice(line.supplyId ?? '').supplyId;
    return sortAndDisambiguateOptions(
      [...groups.values()].map((items) => {
        // El ya elegido sigue siendo el de la receta: no cambia su costo base.
        const supply = items.find((item) => item.id === current) ?? items[0];
        const stock = items.reduce(
          (sum, item) => sum + Math.max(0, Number(item.quantity) || 0),
          0,
        );
        return {
          value: supply.id,
          label: `${supplyFamilyLabel(supply, families)} · ${formatSupplyQuantity(stock, supply.unit)} en stock sumando todo`,
        };
      }),
      (o) => shortId(o.value),
    );
  }

  /** Si los talles de «todos» no cuestan lo mismo. */
  private priceVaries(choice: string, supply: Supply): boolean {
    const families = this.families;
    if (!families || parseSupplyChoice(choice).fixed) return false;
    if (!supplyFamilyLabel(supply, families)) return false;
    const key = supplyGroupKey(supply, families);
    return this.suppliesCatalog.some(
      (item) =>
        supplyGroupKey(item, families) === key &&
        (Number(item.unitPrice) || 0) !== (Number(supply.unitPrice) || 0),
    );
  }

  private supplyOf(line: EstampadoSupplyLine): Supply | undefined {
    const { supplyId } = parseSupplyChoice(line.supplyId ?? '');
    return this.suppliesCatalog.find((item) => item.id === supplyId);
  }

  private unitPriceCell(line: EstampadoSupplyLine) {
    const supply = this.supplyOf(line);
    const price = Number(supply?.unitPrice) || 0;
    if (!supply || price <= 0) {
      return {
        text: this.money(0),
        hint: 'Falta precio',
        tone: 'missing' as const,
      };
    }
    return {
      text: this.money(price),
      tone: 'plain' as const,
      ...(this.priceVaries(line.supplyId, supply)
        ? { hint: 'Cambia por talle' }
        : {}),
    };
  }

  private lineCost(line: EstampadoSupplyLine): number {
    const supply = this.supplyOf(line);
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
