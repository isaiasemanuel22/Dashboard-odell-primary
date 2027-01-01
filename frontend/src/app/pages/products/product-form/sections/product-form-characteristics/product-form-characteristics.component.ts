import {
  Component,
  DestroyRef,
  EventEmitter,
  Input,
  OnChanges,
  OnInit,
  Output,
  SimpleChanges,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import {
  DbButtonComponent,
  DbCheckboxComponent,
  DbColorSelectComponent,
  DbInputComponent,
} from '@general-components';
import {
  Characteristic,
  ColorConfig,
  INDISTINTO_COLOR_ID,
  Product,
  ProductCharacteristic,
  ProductType,
  Supply,
} from '../../../../../core/models';
import { SuppliesService } from '../../../../../core/services/settings.service';
import { FormDialogService } from '../../../../../modals/form-dialog.service';
import {
  COLOR_CHARACTERISTIC_ID,
  saleCharacteristics,
} from '../../../../../shared/utils/product-variants.util';
import { makeableUnits } from '../../../../../shared/utils/variant-makeable.util';
import { SettingsFacade } from '../../../../../store/settings/settings.facade';
import { ProductFormGroup } from '../../services/product-form-state-manager.service';
import {
  StockCell,
  StockGrid,
  VariantFormValue,
  buildStockGrid,
  effectivePrices,
  effectiveStock,
  isInfoOnly,
  joinWithAnd,
  separatesByDefault,
  separatingEntries,
  setCell,
  stockTotal,
} from './product-form-characteristics.util';
import {
  InheritedCharacteristic,
  applyInheritance,
  followFixedSupplies,
  inheritedCharacteristics,
  missingInheritance,
  recipeSupplyIds,
  withAllOptionsFlag,
} from './supply-inheritance.util';

export interface CharacteristicRowView {
  id: string;
  name: string;
  isColor: boolean;
  infoOnly: boolean;
  separatesStock: boolean;
  options: { id: string; label: string; hex?: string; on: boolean }[];
  /** Insumo de la receta que la da; null si es propia del producto. */
  from: string | null;
  /** Marcadas que el insumo no tiene. */
  missing: string[];
}

/** Sección «Características» del formulario de producto (§31). */
@Component({
  selector: 'app-product-form-characteristics',
  standalone: true,
  imports: [
    FormsModule,
    DbButtonComponent,
    DbCheckboxComponent,
    DbColorSelectComponent,
    DbInputComponent,
  ],
  templateUrl: './product-form-characteristics.component.html',
  styleUrl: './product-form-characteristics.component.scss',
})
export class ProductFormCharacteristicsComponent implements OnInit, OnChanges {
  private readonly formDialogs = inject(FormDialogService);
  private readonly settingsFacade = inject(SettingsFacade);
  private readonly destroyRef = inject(DestroyRef);
  private readonly suppliesService = inject(SuppliesService);

  @Input({ required: true }) form!: ProductFormGroup;
  /** Al cambiar, la receta se toma como ya vista (no hereda sola). */
  @Input() product: Product | null = null;
  @Input() catalog: Characteristic[] = [];
  /** El stock terminado cambió desde acá: hay que refrescar ese campo. */
  @Output() readonly stockChanged = new EventEmitter<void>();

  adding = false;
  colors: ColorConfig[] = [];
  /** Stock que había antes de repartir por opciones. */
  held = 0;
  /** Valor del selector «+ Agregar color»; vuelve a vacío tras cada elección. */
  colorPick = INDISTINTO_COLOR_ID;
  private supplies: Supply[] = [];
  /** Insumos de la receta que ya se consideraron. */
  private seenSupplies: string[] = [];

  ngOnChanges(changes: SimpleChanges): void {
    if (changes['product'] && !changes['product'].firstChange) {
      this.seenSupplies = this.recipeIds;
    }
  }

  ngOnInit(): void {
    this.seenSupplies = this.recipeIds;
    this.suppliesService
      .watchSupplies()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((items) => (this.supplies = items));
    // Solo lo que cambia el usuario: la carga del producto no emite.
    this.form.controls.supplyLines.valueChanges
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.onRecipeChange());
    this.settingsFacade
      .watchUntilDestroyed(this.destroyRef)
      .subscribe((settings) => (this.colors = settings?.colors ?? []));
  }

  private get value(): VariantFormValue {
    return {
      characteristics: this.form.controls.characteristics.value,
      variantStock: this.form.controls.variantStock.value,
      variantPrices: this.form.controls.variantPrices.value,
    };
  }

  get rows(): CharacteristicRowView[] {
    const inherited = this.inherited(this.recipeIds);
    return this.value.characteristics.map((entry) => {
      const id = entry.characteristicId;
      const isColor = id === COLOR_CHARACTERISTIC_ID;
      const found = this.catalog.find((item) => item.id === id);
      const family = inherited.get(id);
      const known: { id: string; label: string; hex?: string }[] = isColor
        ? this.colors.map(({ id, name, hex }) => ({ id, label: name, hex }))
        : (found?.options ?? []);
      const byId = (optionId: string) =>
        known.find((item) => item.id === optionId) ?? {
          id: optionId,
          label: optionId,
        };
      // Con insumo: lo de la familia más lo ya marcado. Color propio: lo marcado.
      const listed = family
        ? [
            ...known.filter(
              (item) =>
                family.optionIds.includes(item.id) ||
                entry.optionIds.includes(item.id),
            ),
            // Una marcada que ya no está en Ajustes sigue a la vista.
            ...entry.optionIds
              .filter((optionId) => !known.some((item) => item.id === optionId))
              .map(byId),
          ]
        : isColor
          ? entry.optionIds.map(byId)
          : known;
      return {
        id,
        name: isColor ? 'Color' : (found?.name ?? '…'),
        isColor,
        infoOnly: isInfoOnly(id, this.catalog),
        separatesStock: entry.separatesStock,
        options: listed.map((option) => ({
          ...option,
          on: entry.optionIds.includes(option.id),
        })),
        from: family?.supplyName ?? null,
        missing: family
          ? entry.optionIds
              .filter((optionId) => !family.optionIds.includes(optionId))
              .map((optionId) => byId(optionId).label)
          : [],
      };
    });
  }

  /** A la receta le falta traer algo (producto guardado antes de heredar). */
  get canInherit(): boolean {
    return (
      missingInheritance(
        this.value.characteristics,
        this.inherited(this.recipeIds),
      ).length > 0
    );
  }

  /** «Traer del insumo». */
  inheritFromRecipe(): void {
    const inherited = this.inherited(this.recipeIds);
    const current = this.value.characteristics;
    const ids = missingInheritance(current, inherited);
    this.commit(applyInheritance(current, ids, inherited, this.catalog));
  }

  /** Unidades que se pueden hacer por celda; null si la receta no varía. */
  get makeable(): Map<string, number> | null {
    const grid = this.grid;
    if (!grid) return null;
    return makeableUnits(
      grid.rows.flatMap((row) => row.cells.map((cell) => cell.options)),
      this.value,
      this.form.controls.supplyLines.value,
      this.supplyCatalog,
    );
  }

  private get recipeIds(): string[] {
    return recipeSupplyIds(this.form.controls.supplyLines.value);
  }

  private get supplyCatalog() {
    return {
      supplies: this.supplies,
      characteristics: this.catalog,
      colors: this.colors,
    };
  }

  private inherited(
    supplyIds: readonly string[],
  ): Map<string, InheritedCharacteristic> {
    return inheritedCharacteristics(
      supplyIds,
      this.supplyCatalog,
      this.colorAllowed,
    );
  }

  private onRecipeChange(): void {
    const previous = this.seenSupplies;
    const ids = this.recipeIds;
    const added = ids.filter((id) => !previous.includes(id));
    const removed = previous.filter((id) => !ids.includes(id));
    if (!added.length && !removed.length) return;
    this.seenSupplies = ids;

    const before = this.inherited(previous);
    const after = this.inherited(ids);
    const current = this.value.characteristics;
    const touched = this.inherited([...added, ...removed]);
    const next = applyInheritance(
      current,
      [...this.inherited(added).keys()],
      after,
      this.catalog,
    ).map((entry) =>
      touched.has(entry.characteristicId) && after.has(entry.characteristicId)
        ? withAllOptionsFlag(entry, after)
        : entry,
    );
    if (JSON.stringify(next) !== JSON.stringify(current)) this.commit(next);
    this.followFixed(added, removed, before, after);

    const dropped = this.value.characteristics
      .map((entry) => entry.characteristicId)
      .filter((id) => before.has(id) && !after.has(id));
    if (!dropped.length) return;
    const without = () =>
      this.value.characteristics.filter(
        (entry) => !dropped.includes(entry.characteristicId),
      );
    const names = this.rows
      .filter((row) => dropped.includes(row.id))
      .map((row) => row.name);
    this.confirmLoss(
      without(),
      `Quitar ${joinWithAnd(names)}`,
      dropped.map((id) => this.splitLossMessage(id)).find(Boolean) ?? '',
      // Sin confirmar queda como propia del producto.
      () =>
        this.commit(
          this.value.characteristics.map((entry) =>
            dropped.includes(entry.characteristicId)
              ? withAllOptionsFlag(entry, after)
              : entry,
          ),
        ),
    );
  }

  private followFixed(
    added: string[],
    removed: string[],
    before: Map<string, InheritedCharacteristic>,
    after: Map<string, InheritedCharacteristic>,
  ): void {
    const current = this.value.characteristics;
    const next = followFixedSupplies(current, added, removed, before, after);
    if (JSON.stringify(next) === JSON.stringify(current)) return;
    const stock = this.value.variantStock;
    const units = (characteristics: ProductCharacteristic[]) =>
      stockTotal(
        effectiveStock(stock, separatingEntries(characteristics, this.catalog)),
      );
    const lost = units(current) - units(next);
    this.confirmLoss(
      next,
      'Ofrecer solo lo que da el insumo',
      lost > 0
        ? `El stock de las opciones que se quitan (${lost}) se pierde al guardar.`
        : '',
    );
  }

  /** En 3D el color todavía no cambia el material que se descuenta (§31). */
  private get colorAllowed(): boolean {
    const type = this.form.controls.type?.value;
    return type !== ProductType.FDM && type !== ProductType.RESINA;
  }

  /** Las que todavía se pueden sumar. */
  get available(): { id: string; name: string }[] {
    const used = this.value.characteristics.map(
      (entry) => entry.characteristicId,
    );
    return [
      ...this.catalog.filter((item) => item.forProducts),
      ...(this.colorAllowed
        ? [{ id: COLOR_CHARACTERISTIC_ID, name: 'Color' }]
        : []),
    ].filter((item) => !used.includes(item.id));
  }

  get grid(): StockGrid | null {
    const value = this.value;
    const separating = separatingEntries(value.characteristics, this.catalog);
    return buildStockGrid(
      separating,
      saleCharacteristics(value, this.catalog, this.colors),
      effectiveStock(value.variantStock, separating),
    );
  }

  get unassigned(): number {
    return this.grid && !this.total ? this.held : 0;
  }

  private get total(): number {
    const value = this.value;
    return stockTotal(
      effectiveStock(
        value.variantStock,
        separatingEntries(value.characteristics, this.catalog),
      ),
    );
  }

  add(id: string): void {
    // Arranca sin opciones: hay que marcarlas (§31).
    this.append(id, []);
    this.adding = false;
  }

  createNew(): void {
    this.formDialogs
      .openCharacteristic({
        forProduct: true,
        createNew: true,
        isAdded: (id) => this.entry(id) != null,
        add: (id) => this.add(id),
        remove: () => undefined,
        select: (id, optionIds) => {
          this.append(id, optionIds);
          this.adding = false;
        },
      })
      .subscribe();
  }

  addOption(characteristicId: string): void {
    this.formDialogs
      .openCharacteristic({
        forProduct: true,
        optionFor: characteristicId,
        isAdded: () => true,
        add: () => undefined,
        remove: () => undefined,
        select: (id, optionIds) => {
          const current = this.entry(id)?.optionIds ?? [];
          this.setOptions(id, [...current, ...optionIds]);
        },
      })
      .subscribe();
  }

  toggleOption(characteristicId: string, optionId: string): void {
    const current = this.entry(characteristicId)?.optionIds ?? [];
    if (!current.includes(optionId)) {
      this.setOptions(characteristicId, [...current, optionId]);
      return;
    }
    this.removeOption(characteristicId, optionId);
  }

  pickColor(colorId: string): void {
    this.colorPick = colorId;
    queueMicrotask(() => (this.colorPick = INDISTINTO_COLOR_ID));
    if (!colorId || colorId === INDISTINTO_COLOR_ID) return;
    const current = this.entry(COLOR_CHARACTERISTIC_ID)?.optionIds ?? [];
    if (current.includes(colorId)) return;
    this.setOptions(COLOR_CHARACTERISTIC_ID, [...current, colorId]);
  }

  removeOption(characteristicId: string, optionId: string): void {
    const inherited = this.inherited(this.recipeIds);
    const next = this.value.characteristics.map((entry) =>
      entry.characteristicId === characteristicId
        ? withAllOptionsFlag(
            {
              ...entry,
              optionIds: entry.optionIds.filter((id) => id !== optionId),
            },
            inherited,
          )
        : entry,
    );
    const label =
      this.rows
        .find((row) => row.id === characteristicId)
        ?.options.find((option) => option.id === optionId)?.label ?? '';
    const units = stockTotal(
      effectiveStock(
        this.value.variantStock,
        separatingEntries(this.value.characteristics, this.catalog),
      ).filter((cell) =>
        cell.options.some(
          (ref) =>
            ref.characteristicId === characteristicId &&
            ref.optionId === optionId,
        ),
      ),
    );
    this.confirmLoss(
      next,
      `Quitar «${label}»`,
      units ? `El stock de «${label}» (${units}) se pierde al guardar.` : '',
    );
  }

  remove(characteristicId: string): void {
    const name =
      this.rows.find((row) => row.id === characteristicId)?.name ?? '';
    const next = this.value.characteristics.filter(
      (entry) => entry.characteristicId !== characteristicId,
    );
    this.confirmLoss(
      next,
      `Quitar ${name}`,
      this.splitLossMessage(characteristicId),
    );
  }

  setSeparates(characteristicId: string, separatesStock: boolean): void {
    const next = this.value.characteristics.map((entry) =>
      entry.characteristicId === characteristicId
        ? { ...entry, separatesStock }
        : entry,
    );
    if (separatesStock) {
      this.commit(next);
      return;
    }
    this.confirmLoss(
      next,
      'Dejar de separar stock',
      this.splitLossMessage(characteristicId),
    );
  }

  setQuantity(cell: StockCell, raw: string | number): void {
    const quantity = Math.max(0, Math.trunc(Number(raw) || 0));
    if (quantity === cell.quantity) return;
    this.held = 0;
    this.form.controls.variantStock.setValue(
      setCell(this.value.variantStock, cell.options, quantity),
    );
    this.form.controls.finishedStock.setValue(this.total);
    this.stockChanged.emit();
  }

  hasMarked(row: CharacteristicRowView): boolean {
    return row.options.some((option) => option.on);
  }

  /** «Marcá al menos un talle». */
  emptyHint(name: string): string {
    const lower = name.toLowerCase();
    return `Marcá al menos ${lower.endsWith('a') ? 'una' : 'un'} ${lower}`;
  }

  private splitLossMessage(characteristicId: string): string {
    const separates = separatingEntries(
      this.value.characteristics,
      this.catalog,
    ).some((entry) => entry.characteristicId === characteristicId);
    const units = this.total;
    return separates && units
      ? `El reparto del stock (${units}) se pierde al guardar.`
      : '';
  }

  private entry(id: string): ProductCharacteristic | undefined {
    return this.value.characteristics.find(
      (item) => item.characteristicId === id,
    );
  }

  private append(characteristicId: string, optionIds: string[]): void {
    if (this.entry(characteristicId)) return;
    const current = this.value.characteristics;
    this.commit([
      ...current,
      {
        characteristicId,
        optionIds,
        separatesStock: separatesByDefault(
          characteristicId,
          current,
          this.catalog,
        ),
      },
    ]);
  }

  private setOptions(characteristicId: string, optionIds: string[]): void {
    const inherited = this.inherited(this.recipeIds);
    this.commit(
      this.value.characteristics.map((entry) =>
        entry.characteristicId === characteristicId
          ? withAllOptionsFlag(
              { ...entry, optionIds: [...new Set(optionIds)] },
              inherited,
            )
          : entry,
      ),
    );
  }

  /** Pregunta antes de perder stock cargado u otros precios. */
  private confirmLoss(
    next: ProductCharacteristic[],
    title: string,
    stockMessage: string,
    onCancel?: () => void,
  ): void {
    const value = this.value;
    const count = (characteristics: ProductCharacteristic[]) =>
      JSON.stringify(
        effectivePrices(value.variantPrices, characteristics, this.catalog),
      );
    const losesPrices = count(value.characteristics) !== count(next);
    if (!stockMessage && !losesPrices) {
      this.commit(next);
      return;
    }
    this.formDialogs
      .openConfirm({
        title,
        message: [
          stockMessage,
          losesPrices ? 'Cambian los «Otros precios» que la usan.' : '',
        ]
          .filter(Boolean)
          .join(' '),
        confirmLabel: 'Quitar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (confirmed) this.commit(next);
        else onCancel?.();
      });
  }

  private commit(characteristics: ProductCharacteristic[]): void {
    const value = this.value;
    const before = separatingEntries(value.characteristics, this.catalog);
    const after = separatingEntries(characteristics, this.catalog);
    const stock = this.form.controls.finishedStock;
    const beforeTotal = before.length
      ? this.total
      : Math.max(0, Math.trunc(Number(stock.value) || 0));

    // En el orden de Ajustes y «Color» al final: así se arma el nombre.
    const position = (entry: ProductCharacteristic) => {
      if (entry.characteristicId === COLOR_CHARACTERISTIC_ID) {
        return this.catalog.length + 1;
      }
      const index = this.catalog.findIndex(
        (item) => item.id === entry.characteristicId,
      );
      return index < 0 ? this.catalog.length : index;
    };
    this.form.controls.characteristics.setValue(
      [...characteristics].sort((a, b) => position(a) - position(b)),
    );
    if (after.length) {
      const total = this.total;
      stock.setValue(total);
      if (total) this.held = 0;
      else if (beforeTotal) this.held = beforeTotal;
    } else if (before.length) {
      stock.setValue(beforeTotal || this.held);
      this.held = 0;
    }
    this.stockChanged.emit();
  }
}
