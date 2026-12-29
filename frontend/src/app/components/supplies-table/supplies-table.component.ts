import {
  ChangeDetectionStrategy,
  Component,
  EventEmitter,
  Input,
  OnChanges,
  Output,
} from '@angular/core';
import {
  Characteristic,
  ColorConfig,
  Supply,
  SupplyCategory,
} from '../../core/models';
import {
  SupplyGrid,
  SupplyListEntry,
  buildSupplyGrid,
  commonOptionLabels,
  groupSupplies,
} from '../../pages/supplies/supply-groups.util';
import {
  FILAMENT_TYPE_LABELS,
  RESIN_TYPE_LABELS,
  SUPPLY_CATEGORY_LABELS,
} from '../../shared/constants/labels';
import {
  resolveColorHex,
  resolveColorLabel,
  supplyRequiresColor,
} from '../../shared/utils/color.helpers';
import { supplyDisplayName } from '../../shared/utils/supply-name.util';
import { formatSupplyQuantity } from '../../shared/utils/supply-unit.util';
import {
  DB_DATA_TABLE,
  OdlActionEvent,
  OdlArea,
  OdlColumn,
  OdlRowAction,
  OdlTag,
} from '../db-data-table';

const CATEGORY_AREA: Record<SupplyCategory, OdlArea> = {
  [SupplyCategory.FDM]: 'impresion3d',
  [SupplyCategory.RESINA]: 'impresion3d',
  [SupplyCategory.ESTAMPADO]: 'estampado',
  [SupplyCategory.GENERAL]: 'general',
  [SupplyCategory.PACKAGING]: 'general',
};

const MONEY = new Intl.NumberFormat('es-AR', { maximumFractionDigits: 0 });

/** Fila de la tabla: un insumo o un grupo de variantes. */
export type SupplyTableRow = SupplyListEntry & {
  id: string;
  items: Supply[];
  grid: SupplyGrid | null;
};

@Component({
  selector: 'app-supplies-table',
  standalone: true,
  imports: [...DB_DATA_TABLE],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './supplies-table.component.html',
  styleUrl: './supplies-table.component.scss',
})
export class SuppliesTableComponent implements OnChanges {
  @Input({ required: true }) supplies!: Supply[];
  @Input() colorCatalog: ColorConfig[] = [];
  @Input() characteristics: Characteristic[] = [];
  /** false en «Ver uno por uno»: filas normales, sin agrupar. */
  @Input() grouped = true;
  @Output() edit = new EventEmitter<Supply>();
  @Output() delete = new EventEmitter<Supply>();

  rows: SupplyTableRow[] = [];
  /** Grupos que se están viendo uno por uno. */
  private readonly oneByOne = new Set<string>();

  readonly actions: OdlRowAction<SupplyTableRow>[] = [
    { id: 'editar', label: 'Editar', hidden: (row) => !!row.group },
    {
      id: 'eliminar',
      label: 'Eliminar',
      danger: true,
      hidden: (row) => !!row.group,
    },
  ];

  readonly columns: OdlColumn<SupplyTableRow>[] = [
    { key: 'name', header: 'Insumo' },
    {
      key: 'category',
      header: 'Categoría',
      type: 'tags',
      tags: (row) => [this.categoryTag(row.supply)],
    },
    {
      key: 'color',
      header: 'Color',
      type: 'swatch',
      value: (row) =>
        [...new Set(row.items.map((item) => this.colorName(item)))]
          .filter(Boolean)
          .join(', ') || null,
      swatch: (row) => {
        const ids = new Set(row.items.map((item) => item.colorId));
        return ids.size === 1 && this.showColor(row.supply)
          ? (this.colorHex(row.supply.colorId) ?? null)
          : null;
      },
    },
    {
      key: 'stock',
      header: 'Stock',
      align: 'end',
      value: (row) =>
        formatSupplyQuantity(
          row.items.reduce((sum, item) => sum + Number(item.quantity), 0),
          row.supply.unit,
        ),
      note: (row) => {
        const low = row.items.filter((item) => this.isLowStock(item));
        if (!low.length) return null;
        const empty = !row.group && row.supply.quantity <= 0;
        return { text: empty ? 'Sin stock' : 'Reponer', tone: 'danger' };
      },
    },
    {
      key: 'unitPrice',
      header: 'Precio / u',
      align: 'end',
      value: (row) => this.priceLabel(row.items),
      note: (row) =>
        row.items.some((item) => !item.unitPrice)
          ? { text: 'Falta precio', tone: 'danger' }
          : null,
    },
    {
      key: 'estado',
      header: 'Estado',
      type: 'badge',
      badge: (row) =>
        row.items.some((item) => this.isLowStock(item))
          ? { label: 'Stock bajo', tone: 'danger' }
          : { label: 'OK', tone: 'ok' },
    },
  ];

  ngOnChanges(): void {
    const entries: SupplyListEntry[] = this.grouped
      ? groupSupplies(this.supplies)
      : this.supplies.map((supply) => ({ supply }));
    this.rows = entries.map((entry) => ({
      ...entry,
      id: entry.group ? `group:${entry.group.key}` : entry.supply.id,
      items: entry.group?.supplies ?? [entry.supply],
      grid: entry.group
        ? buildSupplyGrid(entry.group.supplies, this.characteristics, (id) =>
            resolveColorLabel(id, this.colorCatalog),
          )
        : null,
    }));
  }

  onAction(event: OdlActionEvent<SupplyTableRow>): void {
    if (event.actionId === 'editar') this.edit.emit(event.row.supply);
    if (event.actionId === 'eliminar') this.delete.emit(event.row.supply);
  }

  subtitle(row: SupplyTableRow): string {
    if (!row.group) {
      return [
        this.materialLine(row.supply),
        row.supply.characteristicsLabel,
      ]
        .filter(Boolean)
        .join(' · ');
    }
    return [
      this.materialLine(row.supply),
      ...commonOptionLabels(row.items, this.characteristics),
      `${row.items.length} variantes`,
    ]
      .filter(Boolean)
      .join(' · ');
  }

  showsOneByOne(row: SupplyTableRow): boolean {
    return !row.grid || this.oneByOne.has(row.id);
  }

  toggleOneByOne(row: SupplyTableRow): void {
    if (!this.oneByOne.delete(row.id)) this.oneByOne.add(row.id);
  }

  cellLabel(supply: Supply): string {
    const color = this.colorName(supply);
    const low = this.isLowStock(supply) ? ', stock bajo' : '';
    return `Editar ${supplyDisplayName(supply)}${color ? `, ${color}` : ''}: ${this.stockLabel(supply)}${low}`;
  }

  stockLabel(supply: Supply): string {
    return formatSupplyQuantity(supply.quantity, supply.unit);
  }

  isLowStock(supply: Supply): boolean {
    return supply.quantity <= supply.minStock;
  }

  colorText(colorId: string): string {
    return resolveColorLabel(colorId, this.colorCatalog) || '—';
  }

  colorHex(colorId: string | undefined): string | undefined {
    return resolveColorHex(colorId, this.colorCatalog);
  }

  private priceLabel(items: Supply[]): string {
    const prices = items.map((item) => Number(item.unitPrice) || 0);
    const min = Math.min(...prices);
    const max = Math.max(...prices);
    return min === max
      ? `$ ${MONEY.format(min)}`
      : `$ ${MONEY.format(min)} – $ ${MONEY.format(max)}`;
  }

  private materialLine(supply: Supply): string {
    const material = supply.filamentType
      ? FILAMENT_TYPE_LABELS[supply.filamentType] ?? supply.filamentType.toUpperCase()
      : supply.resinType
        ? RESIN_TYPE_LABELS[supply.resinType as keyof typeof RESIN_TYPE_LABELS] ??
          supply.resinType
        : '';
    return [supply.brand, material].filter(Boolean).join(' · ');
  }

  private showColor(supply: Supply): boolean {
    return supplyRequiresColor(supply.category);
  }

  private colorName(supply: Supply): string {
    return this.showColor(supply)
      ? resolveColorLabel(supply.colorId, this.colorCatalog)
      : '';
  }

  private categoryTag(supply: Supply): OdlTag {
    return {
      label: SUPPLY_CATEGORY_LABELS[supply.category] ?? supply.category,
      area: CATEGORY_AREA[supply.category] ?? 'general',
    };
  }
}
