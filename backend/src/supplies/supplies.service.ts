import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  Optional,
  forwardRef,
} from '@nestjs/common';
import {
  FilamentType,
  ResinType,
  SupplyCategory,
  TreasuryExpenseCategory,
} from '../common/enums';
import { toCents } from '../common/utils/money.util';
import { Supply, SupplyCharacteristic } from '../common/interfaces';
import {
  supplyRequiresColor,
  validateSupplyColorId,
} from '../common/color.util';
import { CostCalculatorService } from '../settings/cost-calculator.service';
import { PricingSyncService } from '../pricing/pricing-sync.service';
import {
  FamilyOptions,
  familyOptions,
  inheritNewOptions,
  newOptions,
} from '../products/supply-inheritance.util';
import { variantContext } from '../products/product-stock.util';
import { supplyFamilyKey } from '../print-jobs/variant-supply.util';
import { StoreChangeService } from '../store/store-change.service';
import { assignSupplyBrand } from '../store/brand-link.util';
import { StoreService } from '../store/store.service';
import {
  CharacteristicRepository,
  SupplyRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import {
  supplyCharacteristicsLabel,
  supplyDisplayName,
} from './supply-display-name.util';
import { OrderTasksService } from '../print-jobs/order-tasks.service';
import { SpoolsService } from '../spools/spools.service';
import { applyStockChange } from './apply-stock-change.util';
import { countProductsUsingSupply } from './supply-affected-products.util';
import {
  appendSupplyPriceHistory,
  normalizeSupplyPriceHistory,
} from './supply-price-history.util';
import {
  defaultSupplyUnit,
  normalizeSupplyCategory,
} from './supply-category.util';
import { syncSupplySupplierText } from './supplier-migration.util';
import { SuppliesReorderService } from './supplies-reorder.service';

const NOT_READY_MESSAGE =
  'Todavía no se pueden guardar los insumos: falta actualizar la base de datos y reiniciar la app.';

export interface SupplyPriceChangeRow {
  supplyId: string;
  name: string;
  unit: string;
  priceBefore: number;
  priceNow: number;
  variationPercent: number;
  affectedProducts: number;
}

@Injectable()
export class SuppliesService {
  constructor(
    private readonly supplies: SupplyRepository,
    private readonly store: StoreService,
    private readonly costCalculator: CostCalculatorService,
    private readonly storeChange: StoreChangeService,
    private readonly orderTasks: OrderTasksService,
    private readonly pricingSync: PricingSyncService,
    private readonly reorderService: SuppliesReorderService,
    private readonly characteristics: CharacteristicRepository,
    private readonly persistence: StorePersistenceService,
    @Optional()
    @Inject(forwardRef(() => SpoolsService))
    private readonly spools?: SpoolsService,
  ) {}

  findAll(category?: SupplyCategory): Supply[] {
    return this.supplies.findAll(category);
  }

  findLowStock(): Supply[] {
    return this.supplies.findLowStock();
  }

  /** Copia para la API con la etiqueta calculada (no se guarda). */
  present(supply: Supply): Supply {
    return {
      ...supply,
      characteristicsLabel: supplyCharacteristicsLabel(
        supply,
        this.characteristics.findAll(),
      ),
    };
  }

  presentAll(supplies: Supply[]): Supply[] {
    return supplies.map((supply) => this.present(supply));
  }

  getReorder(now = new Date()) {
    return this.reorderService.getReorder(now);
  }

  findOne(id: string): Supply {
    const supply = this.supplies.findById(id);
    if (!supply) {
      throw new NotFoundException(`Insumo ${id} no encontrado`);
    }
    return supply;
  }

  resolveDefaultPrice(data: {
    category: SupplyCategory;
    brand?: string;
    filamentType?: FilamentType;
    resinType?: ResinType;
  }) {
    return this.costCalculator.getUnitPriceForSupply(
      data.category,
      data.brand,
      data.filamentType,
      data.resinType,
    );
  }

  create(data: Omit<Supply, 'id' | 'updatedAt'>): Supply {
    this.assertWritable(data.characteristics);
    this.validateCharacteristics(data.characteristics);
    const prepared = this.prepare(data);
    const before = this.familySnapshot(prepared as Supply);
    const created = this.insert(prepared);
    this.inheritInProducts(before);
    return created;
  }

  /** Un insumo por ítem («Cargar varios», §31): se crean todos o ninguno. */
  createBatch(
    base: Omit<Supply, 'id' | 'updatedAt' | 'quantity' | 'characteristics'>,
    items: { quantity: number; characteristics: SupplyCharacteristic[] }[],
  ): Supply[] {
    this.assertWritable(items.flatMap((item) => item.characteristics));
    const seen = new Set<string>();
    for (const item of items) {
      this.validateCharacteristics(item.characteristics);
      const key = item.characteristics
        .map((value) => `${value.characteristicId}:${value.optionId}`)
        .sort()
        .join('|');
      if (seen.has(key)) {
        throw new BadRequestException(
          'Hay dos insumos con las mismas características',
        );
      }
      seen.add(key);
    }
    // Se arman y validan todos antes de crear el primero.
    const prepared = items.map((item) =>
      this.prepare({
        ...base,
        quantity: item.quantity,
        characteristics: item.characteristics,
      }),
    );
    // Los productos se revisan una sola vez, con todo el lote creado.
    const before = this.familySnapshot(...(prepared as Supply[]));
    const created = prepared.map((data) => this.insert(data));
    this.inheritInProducts(before);
    return created;
  }

  update(id: string, data: Partial<Omit<Supply, 'id'>>): Supply {
    const existing = this.findOne(id);
    this.assertWritable(data.characteristics);
    // Omitidas no cambian (ni se vuelven a validar); [] las quita.
    if (data.characteristics != null) {
      this.validateCharacteristics(data.characteristics);
    }
    const merged = this.normalizeSupply({
      ...existing,
      ...data,
      characteristics: data.characteristics ?? existing.characteristics,
    });
    this.validateSupply(merged);

    if (
      merged.category === SupplyCategory.FDM &&
      data.unitPrice !== undefined &&
      data.unitPrice !== existing.unitPrice
    ) {
      merged.priceFromSettings = false;
    }

    const unitPriceChanged =
      data.unitPrice !== undefined &&
      Number(data.unitPrice) !== Number(existing.unitPrice);

    const priceHistory = unitPriceChanged
      ? appendSupplyPriceHistory(
          existing.priceHistory,
          Number(merged.unitPrice) || 0,
        )
      : normalizeSupplyPriceHistory(existing.priceHistory);

    const quantityChanged =
      data.quantity !== undefined &&
      Number(data.quantity) !== Number(existing.quantity);
    if (quantityChanged) {
      this.spools?.assertStockCoversOpenSpools(
        existing,
        Number(merged.quantity),
      );
    }

    const before = this.familySnapshot(merged as Supply);

    const saved = this.supplies.save({
      ...merged,
      id: existing.id,
      quantity: quantityChanged
        ? Number(existing.quantity)
        : Number(merged.quantity),
      priceHistory,
      updatedAt: new Date().toISOString(),
    });

    if (quantityChanged) {
      const delta = Number(merged.quantity) - Number(existing.quantity);
      applyStockChange(this.store, saved, delta, 'adjust');
      this.supplies.save(saved);
      this.noteStockChange(Number(existing.quantity), saved);
      this.storeChange.recordChange({
        collections: ['supplies', 'supplyMovements'],
        realtime: {
          scopes: ['supplies', 'print-jobs', 'dashboard'],
          action: 'update',
          entity: 'supply',
          id: saved.id,
        },
      });
    }

    if (unitPriceChanged) {
      this.storeChange.recordChange({
        collections: ['supplies'],
        realtime: {
          scopes: ['supplies'],
          action: 'update',
          entity: 'settings',
        },
      });
      this.pricingSync.syncAllProductsAndOrders('supply_price');
    }

    this.inheritInProducts(before);
    return saved;
  }

  /**
   * Subir stock avisa a las tareas bloqueadas. Bajar a 0 las bloquea si
   * necesitan este insumo. Un ajuste que no llega a 0 no cambia tareas.
   */
  noteStockChange(previousQuantity: number, supply: Supply): void {
    const previous = Number(previousQuantity);
    const next = Number(supply.quantity);
    if (next > previous + 1e-9) {
      this.orderTasks.notifySupplyAvailability();
      return;
    }
    if (previous > 1e-9 && next <= 1e-9) {
      const blocked = this.orderTasks.blockTasksForDepletedSupply(supply);
      if (!blocked) return;
      this.storeChange.recordChange({
        collections: ['printJobs'],
        realtime: {
          scopes: ['print-jobs', 'orders', 'dashboard'],
          action: 'update',
          entity: 'print-job',
        },
      });
    }
  }

  recordPurchase(
    supplyId: string,
    data: { quantityDelta: number; unitPrice?: number },
    options: { persist?: boolean; notify?: boolean } = {},
  ): Supply {
    const persist = options.persist !== false;
    const notify = options.notify !== false;
    const delta = Number(data.quantityDelta);
    if (!Number.isFinite(delta) || delta <= 0) {
      throw new BadRequestException('La cantidad debe ser mayor a cero');
    }

    const existing = this.findOne(supplyId);
    const unitPrice =
      data.unitPrice !== undefined ? Number(data.unitPrice) : undefined;
    const unitPriceChanged =
      unitPrice !== undefined &&
      toCents(unitPrice) !== toCents(existing.unitPrice);

    const priceHistory = unitPriceChanged
      ? appendSupplyPriceHistory(existing.priceHistory, unitPrice)
      : normalizeSupplyPriceHistory(existing.priceHistory);

    if (unitPriceChanged) {
      existing.unitPrice = unitPrice!;
      existing.priceFromSettings = false;
    }
    existing.priceHistory = priceHistory;

    applyStockChange(this.store, existing, delta, 'purchase');
    const saved = this.supplies.save(existing);

    if (persist) {
      this.storeChange.recordChange({
        collections: ['supplies', 'supplyMovements'],
        realtime: {
          scopes: ['supplies', 'print-jobs', 'dashboard'],
          action: 'update',
          entity: 'supply',
          id: supplyId,
        },
      });
    }

    if (notify) {
      this.orderTasks.notifySupplyAvailability();
    }

    if (unitPriceChanged && persist) {
      this.pricingSync.syncAllProductsAndOrders('supply_price');
    }

    return saved;
  }

  notifySupplyAvailability(): void {
    this.orderTasks.notifySupplyAvailability();
  }

  getPriceChanges(days = 90): SupplyPriceChangeRow[] {
    const safeDays = Math.min(Math.max(Math.trunc(Number(days) || 90), 1), 365);
    const periodStartMs = Date.now() - safeDays * 24 * 60 * 60 * 1000;
    const rows: SupplyPriceChangeRow[] = [];

    for (const supply of this.store.supplies) {
      const history = normalizeSupplyPriceHistory(supply.priceHistory);
      if (!history.length) continue;

      const priceBefore = this.resolvePriceBefore(history, periodStartMs);
      if (priceBefore == null) continue;

      const priceNow = Number(supply.unitPrice) || 0;
      if (Math.round(priceBefore) === Math.round(priceNow)) continue;

      const variationPercent =
        priceBefore === 0
          ? priceNow === 0
            ? 0
            : 100
          : ((priceNow - priceBefore) / priceBefore) * 100;

      if (variationPercent === 0) continue;

      const changedInPeriod = history.some(
        (entry) => new Date(entry.at).getTime() >= periodStartMs,
      );
      if (!changedInPeriod) continue;

      rows.push({
        supplyId: supply.id,
        name: supplyDisplayName(supply, this.characteristics.findAll()),
        unit: supply.unit,
        priceBefore,
        priceNow,
        variationPercent,
        affectedProducts: countProductsUsingSupply(
          this.store.products,
          supply,
          this.store.generalSettings,
        ),
      });
    }

    return rows.sort(
      (a, b) => Math.abs(b.variationPercent) - Math.abs(a.variationPercent),
    );
  }

  remove(id: string): void {
    if (!this.supplies.findById(id)) {
      throw new NotFoundException(`Insumo ${id} no encontrado`);
    }
    const supply = this.supplies.findById(id)!;
    const name = supplyDisplayName(supply, this.characteristics.findAll());

    if (
      this.store.spools.some(
        (spool) => spool.supplyId === id && !spool.finishedAt,
      )
    ) {
      throw new BadRequestException(
        `No se puede eliminar «${name}»: tiene bobinas abiertas. Terminá o quitá las bobinas primero.`,
      );
    }

    const productsUsing = countProductsUsingSupply(
      this.store.products,
      supply,
      this.store.generalSettings,
    );
    if (productsUsing > 0) {
      throw new BadRequestException(
        `No se puede eliminar «${name}»: lo usan ${productsUsing} ${productsUsing === 1 ? 'producto' : 'productos'}. Sacalo de esos productos primero.`,
      );
    }

    if (
      this.store.treasuryExpenses.some(
        (record) =>
          record.category === TreasuryExpenseCategory.SUPPLY_PURCHASE &&
          record.referenceId === id &&
          !record.voidedAt,
      )
    ) {
      throw new BadRequestException(
        `No se puede eliminar «${name}»: tiene compras registradas en Tesorería. Eliminá o anulá esas compras primero.`,
      );
    }

    this.supplies.remove(id);
  }

  private prepare(
    data: Omit<Supply, 'id' | 'updatedAt'>,
  ): Omit<Supply, 'id' | 'updatedAt'> {
    const normalized = this.normalizeSupply(data);
    this.validateSupply(normalized);
    return normalized;
  }

  /** Opciones de cada familia antes de guardar. */
  private familySnapshot(...incoming: Supply[]): Map<string, FamilyOptions> {
    return new Map(
      incoming.map((supply) => {
        const key = supplyFamilyKey(supply);
        return [key, familyOptions(key, this.store.supplies)];
      }),
    );
  }

  /** Una opción nueva llega a los productos con `allOptions` (§31). */
  private inheritInProducts(before: Map<string, FamilyOptions>): void {
    const added = new Map<string, FamilyOptions>();
    for (const [key, previous] of before) {
      const options = newOptions(
        previous,
        familyOptions(key, this.store.supplies),
      );
      if (options.size) added.set(key, options);
    }
    if (!added.size) return;
    const changed = inheritNewOptions(
      this.store.products,
      this.store.supplies,
      added,
      variantContext(this.store),
    );
    if (!changed.length) return;
    for (const product of changed) this.store.replaceProduct(product);
    this.storeChange.recordChange({
      collections: ['products'],
      realtime: {
        scopes: ['products', 'dashboard', 'sales'],
        action: 'update',
        entity: 'product',
      },
    });
  }

  private insert(data: Omit<Supply, 'id' | 'updatedAt'>): Supply {
    return this.supplies.create({
      ...data,
      priceHistory: appendSupplyPriceHistory([], Number(data.unitPrice) || 0),
    });
  }

  /** Sin la columna (o la tabla) nueva los insumos se leen pero no se editan. */
  private assertWritable(characteristics?: SupplyCharacteristic[]): void {
    if (
      !this.persistence.isCollectionAvailable('supplies') ||
      (characteristics?.length &&
        !this.persistence.isCollectionAvailable('characteristics'))
    ) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
  }

  private validateCharacteristics(values?: SupplyCharacteristic[]): void {
    const seen = new Set<string>();
    for (const value of values ?? []) {
      const characteristic = this.characteristics.findById(
        value.characteristicId,
      );
      if (!characteristic) {
        throw new BadRequestException('La característica no existe');
      }
      if (!characteristic.forSupplies) {
        throw new BadRequestException(
          `«${characteristic.name}» no se usa en insumos`,
        );
      }
      if (
        !characteristic.options.some((option) => option.id === value.optionId)
      ) {
        throw new BadRequestException(
          `La opción elegida de «${characteristic.name}» no existe`,
        );
      }
      if (seen.has(characteristic.id)) {
        throw new BadRequestException(
          `Elegí una sola opción de «${characteristic.name}»`,
        );
      }
      seen.add(characteristic.id);
    }
  }

  private resolvePriceBefore(
    history: { at: string; unitPrice: number }[],
    periodStartMs: number,
  ): number | null {
    let before: number | null = null;
    for (const entry of history) {
      const atMs = new Date(entry.at).getTime();
      if (!Number.isFinite(atMs)) continue;
      if (atMs <= periodStartMs) {
        before = entry.unitPrice;
        continue;
      }
      if (before == null) {
        return entry.unitPrice;
      }
      break;
    }
    return before;
  }

  private validateSupply(data: Partial<Supply>): void {
    if (!data.name?.trim()) {
      throw new BadRequestException('El nombre es obligatorio');
    }

    const category = normalizeSupplyCategory(data.category);
    if (data.quantity !== undefined && Number(data.quantity) < 0) {
      throw new BadRequestException('La cantidad no puede ser negativa');
    }
    if (category === SupplyCategory.FDM && !data.filamentType) {
      throw new BadRequestException('Seleccioná el tipo de filamento');
    }
    if (
      category === SupplyCategory.RESINA &&
      data.resinType &&
      !data.brand?.trim() &&
      !data.brandId
    ) {
      throw new BadRequestException('La marca es obligatoria');
    }
    if (
      category === SupplyCategory.FDM &&
      !data.brand?.trim() &&
      !data.brandId
    ) {
      throw new BadRequestException('La marca es obligatoria');
    }
    if (data.unitPrice !== undefined && Number(data.unitPrice) < 0) {
      throw new BadRequestException('El precio no puede ser negativo');
    }
    if (!data.unit) {
      data.unit = defaultSupplyUnit(category);
    }
    if (supplyRequiresColor(category)) {
      validateSupplyColorId(
        this.store.generalSettings.colors ?? [],
        data.colorId,
        true,
      );
    }
  }

  private normalizeSupply(
    data: Partial<Supply> & Pick<Supply, 'name'>,
  ): Omit<Supply, 'id' | 'updatedAt'> {
    const category = normalizeSupplyCategory(data.category);
    let supplierId = data.supplierId?.trim() || undefined;
    let supplierText = data.supplier?.trim() || undefined;

    if (supplierId) {
      const linked = this.store.getSupplierById(supplierId);
      if (!linked) {
        throw new BadRequestException(`Proveedor ${supplierId} no encontrado`);
      }
      supplierText = linked.name;
    } else if (supplierText) {
      const byName = this.store.suppliers.find(
        (s) => s.name.trim().toLowerCase() === supplierText!.toLowerCase(),
      );
      if (byName) {
        supplierId = byName.id;
        supplierText = byName.name;
      }
    }

    const supply = {
      name: data.name.trim(),
      category,
      filamentType: data.filamentType,
      resinType: data.resinType,
      brandId: data.brandId,
      brand: data.brand?.trim(),
      unit: data.unit ?? defaultSupplyUnit(category),
      quantity: Number(data.quantity) || 0,
      minStock: Number(data.minStock) || 0,
      unitPrice: Number(data.unitPrice) || 0,
      priceFromSettings: data.priceFromSettings === true,
      supplier: supplierText,
      supplierId,
      spoolGrams:
        data.spoolGrams !== undefined && data.spoolGrams !== null
          ? Math.trunc(Number(data.spoolGrams)) || undefined
          : data.spoolGrams === null
            ? null
            : undefined,
      colorId: data.colorId,
      priceHistory: normalizeSupplyPriceHistory(data.priceHistory),
      characteristics: data.characteristics?.length
        ? data.characteristics.map(({ characteristicId, optionId }) => ({
            characteristicId,
            optionId,
          }))
        : undefined,
    };
    assignSupplyBrand(this.store, supply as Supply);
    if (supply.supplierId) {
      syncSupplySupplierText(supply as Supply, this.store.suppliers);
    }
    return supply;
  }
}
