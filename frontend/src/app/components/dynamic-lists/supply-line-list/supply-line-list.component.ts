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
import type { DbCascadeOption } from '@dashboard-form';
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
          childrenLabel: 'Talles y opciones',
          cascadeFn: (item, items) => this.getSupplyOptionsFor(item, items),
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

  /**
   * «Remera spum · todos los talles» con cada «solo XXL» al costado, y después
   * los insumos sueltos. No repite lo que ya usan otras líneas.
   */
  private getSupplyOptionsFor(
    line: EstampadoSupplyLine,
    allLines: EstampadoSupplyLine[],
  ): DbCascadeOption[] {
    const others = allLines
      .filter((item) => item.id !== line.id && item.supplyId)
      .map((item) => parseSupplyChoice(item.supplyId));
    const usedIds = new Set(others.map((item) => item.supplyId));
    const { families } = this;

    const groups = new Map<string, Supply[]>();
    const single: Supply[] = [];
    for (const supply of this.suppliesCatalog) {
      if (families && supplyFamilyLabel(supply, families)) {
        const key = supplyGroupKey(supply, families);
        groups.set(key, [...(groups.get(key) ?? []), supply]);
      } else if (!usedIds.has(supply.id)) {
        single.push(supply);
      }
    }

    const current = parseSupplyChoice(line.supplyId ?? '').supplyId;
    const grouped = [...groups].flatMap(([key, items]): DbCascadeOption[] => {
      const children = this.sorted(
        items
          .filter((supply) => !usedIds.has(supply.id))
          .map((supply) => {
            const only = supply.characteristicsLabel?.trim();
            return this.option(
              supplyChoice({ supplyId: supply.id, fixed: true }),
              only ? `Solo ${only}` : supplyDisplayName(supply),
              supply.quantity,
              supply.unit,
              only ? `${supply.name} · solo ${only}` : undefined,
            );
          }),
      ).sort((a, b) => this.optionOrder(a.value) - this.optionOrder(b.value));
      // El ya elegido sigue siendo el de la receta: no cambia su costo base.
      const supply = items.find((item) => item.id === current) ?? items[0];
      const taken = others.some(
        (other) =>
          !other.fixed && items.some((item) => item.id === other.supplyId),
      );
      if (taken && !children.length) return [];
      const stock = items.reduce(
        (sum, item) => sum + Math.max(0, Number(item.quantity) || 0),
        0,
      );
      return [
        {
          ...this.option(
            taken ? `familia:${key}` : supply.id,
            supplyFamilyLabel(supply, families!)!,
            stock,
            supply.unit,
          ),
          ...(taken ? { disabled: true } : {}),
          children,
        },
      ];
    });

    return [
      ...this.sorted(grouped),
      ...this.sorted(
        single.map((supply) =>
          this.option(
            supply.id,
            supplyDisplayName(supply),
            supply.quantity,
            supply.unit,
          ),
        ),
      ),
    ];
  }

  /** S, M, L… en el orden de Ajustes, no alfabético. */
  private optionOrder(choice: string): number {
    const { supplyId } = parseSupplyChoice(choice);
    const own = this.suppliesCatalog.find((item) => item.id === supplyId);
    return (this.families?.characteristics ?? []).reduce((order, item) => {
      const optionId = own?.characteristics?.find(
        (value) => value.characteristicId === item.id,
      )?.optionId;
      const index = item.options.findIndex((option) => option.id === optionId);
      return order * (item.options.length + 1) + index + 1;
    }, 0);
  }

  private option(
    value: string,
    label: string,
    quantity: number,
    unit: Supply['unit'],
    fullName = label,
  ): DbCascadeOption {
    const detail = formatSupplyQuantity(quantity, unit);
    return {
      value,
      label,
      detail,
      selectedLabel: `${fullName} · ${detail} en stock`,
    };
  }

  /** Alfabético; los que se leen igual se distinguen con el final del ID. */
  private sorted(options: DbCascadeOption[]): DbCascadeOption[] {
    return sortAndDisambiguateOptions(
      options.map((option) => ({
        value: option.value,
        label: `${option.label} · ${option.detail}`,
        option,
      })),
      ({ value }) => shortId(parseSupplyChoice(value).supplyId),
    ).map(({ label, option }) => {
      const suffix = label.slice(`${option.label} · ${option.detail}`.length);
      return suffix
        ? {
            ...option,
            label: option.label + suffix,
            selectedLabel: (option.selectedLabel ?? '') + suffix,
          }
        : option;
    });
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
