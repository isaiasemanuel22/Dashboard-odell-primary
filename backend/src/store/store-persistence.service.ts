import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
  OnModuleInit,
} from '@nestjs/common';
import { AppConfigService } from '../config/app-config.service';
import { ALL_STORE_COLLECTIONS, StoreCollection } from './store.collections';
import { Prisma } from '@prisma/client';
import {
  GeneralSettings,
  Order,
  Quote,
  RetailSale,
} from '../common/interfaces';
import { PrismaService } from '../prisma/prisma.service';
import { resolveAllProductComponents } from '../products/product-component.util';
import {
  mapBrandFromDb,
  mapBrandToDb,
  mapCalendarEntryFromDb,
  mapFairFromDb,
  mapFairToDb,
  mapCalendarEntryToDb,
  mapCategoryFromDb,
  mapCategoryToDb,
  mapCharacteristicFromDb,
  mapCharacteristicToDb,
  mapPhotoBackgroundFromDb,
  mapPhotoBackgroundToDb,
  mapChatConversationFromDb,
  mapChatConversationToDb,
  mapChatMessageFromDb,
  mapChatMessageToDb,
  mapCustomerFromDb,
  mapCustomerToDb,
  mapImpresoFromDb,
  mapImpresoToDb,
  mapOrderFromDb,
  mapPrintJobFromDb,
  mapPrintJobToDb,
  mapProductFromDb,
  mapProductToDb,
  mapQuoteFromDb,
  mapRetailSaleFromDb,
  mapSettingsFromDb,
  mapSpoolFromDb,
  mapSpoolToDb,
  mapSupplierFromDb,
  mapSupplierToDb,
  mapSupplyFromDb,
  mapSupplyMovementFromDb,
  mapSupplyMovementToDb,
  mapSupplyToDb,
  mapTreasuryExpenseFromDb,
  mapTreasuryExpenseToDb,
  mapTiendanubeLinkFromDb,
  mapTiendanubeLinkToDb,
  mapTiendanubeCategoryLinkFromDb,
  mapTiendanubeCategoryLinkToDb,
} from './mappers';
import { adoptLegacyBrandNames } from './brand-link.util';
import { adoptLegacySuppliers } from '../supplies/supplier-migration.util';
import { createEmptyState, createSeedState } from './store.seed';
import { StoreService } from './store.service';
import { StoreState } from './store.state';
import {
  syncCollection as syncCollectionRows,
  syncOrders as syncOrderRows,
  syncQuotes as syncQuoteRows,
  syncRetailSales as syncRetailSaleRows,
  syncSettings as syncSettingsRow,
} from './store-document.sync';

/** `select` con todas las columnas menos las nuevas: ninguna vieja se pierde. */
function selectWithout<T>(
  fields: Record<string, string>,
  excluded: string[],
): T {
  return Object.fromEntries(
    Object.values(fields)
      .filter((field) => !excluded.includes(field))
      .map((field) => [field, true as const]),
  ) as T;
}

export interface PersistenceStatus {
  dbEnabled: boolean;
  healthy: boolean;
  lastError: string | null;
  lastSuccessAt: string | null;
  pending: boolean;
}

@Injectable()
export class StorePersistenceService
  implements OnModuleInit, OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(StorePersistenceService.name);
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  private dbEnabled = false;
  private persistQueued = false;
  private healthy = true;
  /** Fallo de una colección secundaria durante el guardado en curso. */
  private secondaryError: string | null = null;
  private lastError: string | null = null;
  private lastSuccessAt: string | null = null;
  /**
   * Solo true tras cargar datos reales o seed intencional.
   * Evita que un arranque con store vacío (DB “vacía” mal detectada o tras
   * un db push destructivo) reescriba MySQL con colecciones vacías.
   */
  private allowBootstrapPersist = false;
  private readonly dirtyCollections = new Set<StoreCollection>();
  /**
   * Colecciones que no se pudieron leer al arrancar: en memoria quedan vacías,
   * así que nunca se guardan (guardarlas borraría sus filas en MySQL).
   */
  private readonly unloadedCollections = new Set<StoreCollection>();
  private loadError: string | null = null;
  /** Cadena que serializa los guardados: nunca hay dos transacciones a la vez. */
  private persistChain: Promise<void> = Promise.resolve();
  private consecutiveFailures = 0;
  private static readonly MAX_PERSIST_RETRIES = 3;
  private static readonly PERSIST_TIMEOUT_MS = 30_000;

  constructor(
    private readonly prismaService: PrismaService,
    private readonly store: StoreService,
    private readonly config: AppConfigService,
  ) {}

  private get db() {
    return this.prismaService.prisma;
  }

  async onModuleInit(): Promise<void> {
    const databaseUrl = this.config.databaseUrl;
    if (!databaseUrl) {
      if (this.config.requireDatabase) {
        throw new Error('DATABASE_URL es obligatoria');
      }
      this.store.applySeed();
      this.logger.warn(
        'DATABASE_URL no configurada. Usando datos en memoria (no persisten).',
      );
      return;
    }

    try {
      await this.prismaService.$connect();
      this.dbEnabled = true;

      if (await this.isEmptyDatabase()) {
        // Marca la tabla de vínculos como no disponible si falta.
        await this.loadTiendanubeLinks();
        await this.loadTiendanubeCategoryLinks();
        await this.loadCharacteristics();
        await this.loadPhotoBackgrounds();
        await this.loadSupplies();
        await this.loadProducts();
        await this.loadOrders();
        await this.loadQuotes();
        await this.loadRetailSales();
        if (this.config.autoSeed) {
          this.logger.log('Base de datos vacía: cargando datos iniciales…');
          this.store.applySeed();
          await this.persistNow(ALL_STORE_COLLECTIONS);
          this.allowBootstrapPersist = true;
          this.logger.log('Datos iniciales guardados en MySQL');
        } else {
          this.store.applyState(createEmptyState());
          this.allowBootstrapPersist = false;
          this.logger.log(
            'Base de datos vacía. Arrancando sin datos de demo (no se reescribe MySQL al boot).',
          );
        }
        return;
      }

      const state = await this.loadState();
      this.store.applyState(state);
      this.allowBootstrapPersist = true;
      this.logger.log('Datos cargados desde MySQL');
    } catch (error) {
      this.dbEnabled = false;
      this.allowBootstrapPersist = false;
      this.markUnhealthy(this.errorMessage(error));

      if (this.config.requireDatabase) {
        throw error;
      }

      this.store.applySeed();
      this.logger.warn(
        `MySQL no disponible (${this.errorMessage(error)}). Usando datos en memoria.`,
      );
    }
  }

  async onApplicationBootstrap(): Promise<void> {
    if (!this.dbEnabled || !this.allowBootstrapPersist) return;
    await this.persistNow(ALL_STORE_COLLECTIONS);
  }

  async onApplicationShutdown(): Promise<void> {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }

    // Espera el guardado en curso; si falló, su reintento deja todo sucio.
    await this.persistChain;

    if (!this.dbEnabled || !this.persistQueued) return;

    this.persistQueued = false;
    const collections = this.dirtyCollections.size
      ? [...this.dirtyCollections]
      : ALL_STORE_COLLECTIONS;
    this.dirtyCollections.clear();
    await this.persistNow(collections);
  }

  /** false si su tabla no se pudo leer al arrancar (no se guarda). */
  isCollectionAvailable(collection: StoreCollection): boolean {
    return !this.unloadedCollections.has(collection);
  }

  /** Guarda ya y espera el resultado; false si no quedó guardado. */
  async persistAndConfirm(collections: StoreCollection[]): Promise<boolean> {
    if (!this.dbEnabled) return true;
    await this.persistNow(collections);
    return this.healthy;
  }

  getStatus(): PersistenceStatus {
    return {
      dbEnabled: this.dbEnabled,
      healthy: this.healthy && !this.loadError,
      lastError: this.lastError ?? this.loadError,
      lastSuccessAt: this.lastSuccessAt,
      pending: this.persistQueued,
    };
  }

  /** Borra todos los registros en memoria/DB y deja el store vacío. */
  async clearDatabase(): Promise<void> {
    this.store.applyState(createEmptyState());

    if (!this.dbEnabled) {
      this.logger.warn('Base vaciada en memoria (MySQL no disponible).');
      return;
    }

    await this.persistNow(ALL_STORE_COLLECTIONS);
    this.logger.log('Base de datos vaciada.');
  }

  schedulePersist(collections?: StoreCollection[]): void {
    if (!this.dbEnabled) return;

    const target = collections?.length ? collections : ALL_STORE_COLLECTIONS;
    for (const collection of target) {
      this.dirtyCollections.add(collection);
    }

    this.persistQueued = true;
    if (this.persistTimer) return;

    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      void this.flushPersistQueue();
    }, 400);
  }

  private async flushPersistQueue(): Promise<void> {
    if (!this.persistQueued) return;
    this.persistQueued = false;

    const collections = this.dirtyCollections.size
      ? [...this.dirtyCollections]
      : ALL_STORE_COLLECTIONS;
    this.dirtyCollections.clear();
    await this.persistNow(collections);
  }

  private persistNow(collections: StoreCollection[]): Promise<void> {
    if (!this.dbEnabled) return Promise.resolve();

    const run = this.persistChain.then(() => this.runPersist(collections));
    this.persistChain = run;
    return run;
  }

  /** Nunca rechaza: un fallo vuelve a marcar las colecciones y agenda reintento. */
  private async runPersist(collections: StoreCollection[]): Promise<void> {
    const loaded = collections.filter(
      (collection) => !this.unloadedCollections.has(collection),
    );
    if (!loaded.length) return;

    try {
      this.secondaryError = null;
      await this.saveStatePartial(this.store.toState(), loaded);
      if (this.secondaryError) {
        // El guardado principal anduvo, pero una colección secundaria no.
        this.markUnhealthy(this.secondaryError);
        return;
      }
      this.healthy = true;
      this.lastError = null;
      this.lastSuccessAt = new Date().toISOString();
      this.consecutiveFailures = 0;
    } catch (error) {
      const message = this.errorMessage(error);
      this.markUnhealthy(message);
      this.logger.error(`Error al guardar en MySQL: ${message}`);

      for (const collection of collections) {
        this.dirtyCollections.add(collection);
      }
      this.persistQueued = true;
      this.consecutiveFailures += 1;
      if (
        this.consecutiveFailures <= StorePersistenceService.MAX_PERSIST_RETRIES
      ) {
        this.schedulePersist(collections);
      }
    }
  }

  private noteSecondaryFailure(message: string): void {
    this.logger.warn(message);
    this.secondaryError = message;
  }

  private noteLoadFailure(
    collection: StoreCollection,
    label: string,
    error: unknown,
  ): void {
    this.unloadedCollections.add(collection);
    this.loadError = `No se pudieron cargar ${label} (${this.errorMessage(error)}). No se guardan hasta reiniciar con la tabla legible: ${[...this.unloadedCollections].join(', ')}.`;
    this.logger.error(this.loadError);
  }

  private markUnhealthy(message: string): void {
    this.healthy = false;
    this.lastError = message;
  }

  private async isEmptyDatabase(): Promise<boolean> {
    const settings = await this.db.appSettings.findUnique({ where: { id: 1 } });
    if (settings) return false;

    const [categories, products, customers, supplies] = await Promise.all([
      this.db.category.count(),
      this.db.product.count(),
      this.db.customer.count(),
      this.db.supply.count(),
    ]);
    return (
      categories === 0 && products === 0 && customers === 0 && supplies === 0
    );
  }

  private async loadTreasuryExpenses() {
    try {
      return await this.db.treasuryExpense.findMany();
    } catch (error) {
      this.noteLoadFailure('treasuryExpenses', 'egresos de billetera', error);
      return [];
    }
  }

  private async loadCalendarEntries() {
    try {
      return await this.db.calendarEntry.findMany();
    } catch (error) {
      this.noteLoadFailure('calendarEntries', 'entradas de calendario', error);
      return [];
    }
  }

  private async loadFairs() {
    try {
      return await this.db.fair.findMany();
    } catch (error) {
      this.noteLoadFailure('fairs', 'las ferias', error);
      return [];
    }
  }

  private async loadSuppliers() {
    try {
      return await this.db.supplier.findMany();
    } catch (error) {
      this.noteLoadFailure('suppliers', 'proveedores', error);
      return [];
    }
  }

  private async loadSpools() {
    try {
      return await this.db.spool.findMany();
    } catch (error) {
      this.noteLoadFailure('spools', 'bobinas', error);
      return [];
    }
  }

  private async loadSupplyMovements() {
    try {
      return await this.db.supplyMovement.findMany();
    } catch (error) {
      this.noteLoadFailure('supplyMovements', 'movimientos de stock', error);
      return [];
    }
  }

  private async loadChatConversations() {
    try {
      return await this.db.chatConversation.findMany();
    } catch (error) {
      this.noteLoadFailure('chatConversations', 'las conversaciones', error);
      return [];
    }
  }

  private async loadChatMessages() {
    try {
      return await this.db.chatMessage.findMany();
    } catch (error) {
      this.noteLoadFailure('chatMessages', 'los mensajes de chats', error);
      return [];
    }
  }

  private async loadTiendanubeLinks() {
    try {
      return await this.db.tiendanubeProductLink.findMany();
    } catch (error) {
      this.noteLoadFailure(
        'tiendanubeLinks',
        'los vínculos con Tiendanube',
        error,
      );
      return [];
    }
  }

  private async loadTiendanubeCategoryLinks() {
    try {
      return await this.db.tiendanubeCategoryLink.findMany();
    } catch (error) {
      this.noteLoadFailure(
        'tiendanubeCategoryLinks',
        'las categorías copiadas de Tiendanube',
        error,
      );
      return [];
    }
  }

  /**
   * Sin la columna `parent_id` (falta el db push) se leen las columnas viejas
   * para que la app funcione, pero las categorías no se guardan.
   */
  private async loadCategories() {
    try {
      return await this.db.category.findMany();
    } catch (error) {
      const rows = await this.db.category.findMany({
        select: { id: true, name: true, productTypes: true, createdAt: true },
      });
      this.noteLoadFailure('categories', 'las categorías completas', error);
      return rows.map((row) => ({ ...row, parentId: null }));
    }
  }

  private async loadCharacteristics() {
    try {
      return await this.db.characteristic.findMany({
        // El orden de la colección define el de la etiqueta del insumo.
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    } catch (error) {
      this.noteLoadFailure('characteristics', 'las características', error);
      return [];
    }
  }

  private async loadPhotoBackgrounds() {
    try {
      return await this.db.photoBackground.findMany({
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      });
    } catch (error) {
      this.noteLoadFailure('photoBackgrounds', 'los fondos de fotos', error);
      return [];
    }
  }

  /**
   * Sin la columna `characteristics` (falta el db push) se leen las columnas
   * viejas para que la app funcione, pero los insumos no se guardan.
   */
  private async loadSupplies() {
    try {
      return await this.db.supply.findMany();
    } catch (error) {
      const rows = await this.db.supply.findMany({
        select: {
          id: true,
          name: true,
          category: true,
          filamentType: true,
          resinType: true,
          brandId: true,
          unit: true,
          quantity: true,
          minStock: true,
          unitPrice: true,
          priceFromSettings: true,
          supplier: true,
          supplierId: true,
          spoolGrams: true,
          colorId: true,
          priceHistory: true,
          updatedAt: true,
        },
      });
      this.noteLoadFailure('supplies', 'los insumos completos', error);
      return rows.map((row) => ({ ...row, characteristics: null }));
    }
  }

  /*
   * Sin las columnas `characteristics` (falta el db push) se leen las columnas
   * viejas para que la app funcione, pero esas colecciones no se guardan.
   */
  private async loadProducts() {
    try {
      return await this.db.product.findMany();
    } catch (error) {
      const rows = await this.db.product.findMany({
        select: selectWithout<Prisma.ProductSelect>(
          Prisma.ProductScalarFieldEnum,
          ['characteristics', 'variantStock', 'variantPrices'],
        ),
      });
      this.noteLoadFailure('products', 'los productos completos', error);
      return rows as Awaited<ReturnType<typeof this.db.product.findMany>>;
    }
  }

  private async loadOrders() {
    const orderBy = { sortIndex: 'asc' as const };
    try {
      return await this.db.order.findMany({
        include: { items: { orderBy } },
      });
    } catch (error) {
      const rows = await this.db.order.findMany({
        include: {
          items: {
            orderBy,
            select: selectWithout<Prisma.OrderItemSelect>(
              Prisma.OrderItemScalarFieldEnum,
              ['characteristics'],
            ),
          },
        },
      });
      this.noteLoadFailure('orders', 'los pedidos completos', error);
      return rows;
    }
  }

  private async loadQuotes() {
    const orderBy = { sortIndex: 'asc' as const };
    try {
      return await this.db.quote.findMany({
        include: { items: { orderBy } },
      });
    } catch (error) {
      const rows = await this.db.quote.findMany({
        include: {
          items: {
            orderBy,
            select: selectWithout<Prisma.QuoteItemSelect>(
              Prisma.QuoteItemScalarFieldEnum,
              ['characteristics'],
            ),
          },
        },
      });
      this.noteLoadFailure('quotes', 'los presupuestos completos', error);
      return rows;
    }
  }

  private async loadRetailSales() {
    const orderBy = { sortIndex: 'asc' as const };
    try {
      return await this.db.retailSale.findMany({
        include: { items: { orderBy } },
      });
    } catch (error) {
      const rows = await this.db.retailSale.findMany({
        include: {
          items: {
            orderBy,
            select: selectWithout<Prisma.RetailSaleItemSelect>(
              Prisma.RetailSaleItemScalarFieldEnum,
              ['characteristics'],
            ),
          },
        },
      });
      this.noteLoadFailure('retailSales', 'las ventas completas', error);
      return rows;
    }
  }

  private async loadState(): Promise<StoreState> {
    const [
      settingsRow,
      brands,
      categories,
      customers,
      products,
      supplies,
      impresos,
      orders,
      quotes,
      printJobs,
      retailSales,
      treasuryExpenses,
      calendarEntries,
      fairs,
      suppliers,
      spools,
      supplyMovements,
      chatConversations,
      chatMessages,
      tiendanubeLinks,
      tiendanubeCategoryLinks,
      characteristics,
      photoBackgrounds,
    ] = await Promise.all([
      this.db.appSettings.findUnique({ where: { id: 1 } }),
      this.db.brand.findMany(),
      this.loadCategories(),
      this.db.customer.findMany(),
      this.loadProducts(),
      this.loadSupplies(),
      this.db.impreso.findMany(),
      this.loadOrders(),
      this.loadQuotes(),
      this.db.printJob.findMany(),
      this.loadRetailSales(),
      this.loadTreasuryExpenses(),
      this.loadCalendarEntries(),
      this.loadFairs(),
      this.loadSuppliers(),
      this.loadSpools(),
      this.loadSupplyMovements(),
      this.loadChatConversations(),
      this.loadChatMessages(),
      this.loadTiendanubeLinks(),
      this.loadTiendanubeCategoryLinks(),
      this.loadCharacteristics(),
      this.loadPhotoBackgrounds(),
    ]);

    if (!settingsRow) {
      return createSeedState();
    }

    const state = {
      generalSettings: mapSettingsFromDb(settingsRow),
      brands: brands.map((row) => mapBrandFromDb(row)),
      categories: categories.map((row) => mapCategoryFromDb(row)),
      characteristics: characteristics.map((row) =>
        mapCharacteristicFromDb(row),
      ),
      photoBackgrounds: photoBackgrounds.map((row) =>
        mapPhotoBackgroundFromDb(row),
      ),
      customers: customers.map((row) => mapCustomerFromDb(row)),
      products: resolveAllProductComponents(
        products.map((row) => mapProductFromDb(row)),
      ),
      supplies: supplies.map((row) => mapSupplyFromDb(row)),
      impresos: impresos.map((row) => mapImpresoFromDb(row)),
      orders: orders.map((row) =>
        mapOrderFromDb(row as Parameters<typeof mapOrderFromDb>[0]),
      ),
      quotes: quotes.map((row) =>
        mapQuoteFromDb(row as Parameters<typeof mapQuoteFromDb>[0]),
      ),
      printJobs: printJobs.map((row) => mapPrintJobFromDb(row)),
      retailSales: retailSales.map((row) =>
        mapRetailSaleFromDb(row as Parameters<typeof mapRetailSaleFromDb>[0]),
      ),
      treasuryExpenses: treasuryExpenses.map((row) =>
        mapTreasuryExpenseFromDb(row),
      ),
      calendarEntries: calendarEntries.map((row) =>
        mapCalendarEntryFromDb(row),
      ),
      fairs: fairs.map((row) => mapFairFromDb(row)),
      suppliers: suppliers.map((row) => mapSupplierFromDb(row)),
      spools: spools.map((row) => mapSpoolFromDb(row)),
      supplyMovements: supplyMovements.map((row) =>
        mapSupplyMovementFromDb(row),
      ),
      chatConversations: chatConversations.map((row) =>
        mapChatConversationFromDb(row),
      ),
      chatMessages: chatMessages.map((row) => mapChatMessageFromDb(row)),
      tiendanubeLinks: tiendanubeLinks.map((row) =>
        mapTiendanubeLinkFromDb(row),
      ),
      tiendanubeCategoryLinks: tiendanubeCategoryLinks.map((row) =>
        mapTiendanubeCategoryLinkFromDb(row),
      ),
    };
    adoptLegacyBrandNames(state);
    adoptLegacySuppliers(state);
    return state;
  }

  private async saveStatePartial(
    state: StoreState,
    collections: StoreCollection[],
  ): Promise<void> {
    const dirty = new Set(collections);

    await this.db.$transaction(
      async (tx) => {
        if (dirty.has('settings')) {
          await this.syncSettings(tx, state.generalSettings);
        }
        if (dirty.has('brands')) {
          await this.syncCollection(
            tx,
            state.brands,
            (ids) => tx.brand.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.brand.upsert({
                where: { id: row.id },
                create: mapBrandToDb(row),
                update: mapBrandToDb(row),
              }),
          );
        }
        if (dirty.has('categories')) {
          await this.syncCollection(
            tx,
            state.categories,
            (ids) => tx.category.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.category.upsert({
                where: { id: row.id },
                create: mapCategoryToDb(row),
                update: mapCategoryToDb(row),
              }),
          );
        }
        if (dirty.has('characteristics')) {
          await this.syncCollection(
            tx,
            state.characteristics ?? [],
            (ids) =>
              tx.characteristic.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.characteristic.upsert({
                where: { id: row.id },
                create: mapCharacteristicToDb(row),
                update: mapCharacteristicToDb(row),
              }),
          );
        }
        if (dirty.has('photoBackgrounds')) {
          await this.syncCollection(
            tx,
            state.photoBackgrounds ?? [],
            (ids) =>
              tx.photoBackground.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.photoBackground.upsert({
                where: { id: row.id },
                create: mapPhotoBackgroundToDb(row),
                update: mapPhotoBackgroundToDb(row),
              }),
          );
        }
        if (dirty.has('customers')) {
          await this.syncCollection(
            tx,
            state.customers,
            (ids) => tx.customer.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.customer.upsert({
                where: { id: row.id },
                create: mapCustomerToDb(row),
                update: mapCustomerToDb(row),
              }),
          );
        }
        if (dirty.has('products')) {
          await this.syncCollection(
            tx,
            state.products,
            (ids) => tx.product.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.product.upsert({
                where: { id: row.id },
                create: mapProductToDb(row),
                update: mapProductToDb(row),
              }),
          );
        }
        if (dirty.has('supplies')) {
          await this.syncCollection(
            tx,
            state.supplies,
            (ids) => tx.supply.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.supply.upsert({
                where: { id: row.id },
                create: mapSupplyToDb(row),
                update: mapSupplyToDb(row),
              }),
          );
        }
        if (dirty.has('impresos')) {
          await this.syncCollection(
            tx,
            state.impresos,
            (ids) => tx.impreso.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.impreso.upsert({
                where: { id: row.id },
                create: mapImpresoToDb(row),
                update: mapImpresoToDb(row),
              }),
          );
        }
        if (dirty.has('orders')) {
          await this.syncOrders(tx, state.orders);
        }
        if (dirty.has('quotes')) {
          await this.syncQuotes(tx, state.quotes);
        }
        if (dirty.has('printJobs')) {
          await this.syncCollection(
            tx,
            state.printJobs,
            (ids) => tx.printJob.deleteMany({ where: { id: { notIn: ids } } }),
            (row) =>
              tx.printJob.upsert({
                where: { id: row.id },
                create: mapPrintJobToDb(row),
                update: mapPrintJobToDb(row),
              }),
          );
        }
        if (dirty.has('retailSales')) {
          await this.syncRetailSales(tx, state.retailSales);
        }
        if (dirty.has('treasuryExpenses')) {
          try {
            await this.syncCollection(
              tx,
              state.treasuryExpenses,
              (ids) =>
                tx.treasuryExpense.deleteMany({
                  where: { id: { notIn: ids } },
                }),
              (row) =>
                tx.treasuryExpense.upsert({
                  where: { id: row.id },
                  create: mapTreasuryExpenseToDb(row),
                  update: mapTreasuryExpenseToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar egresos de billetera (${this.errorMessage(error)}).`,
            );
          }
        }
        if (dirty.has('calendarEntries')) {
          try {
            await this.syncCollection(
              tx,
              state.calendarEntries,
              (ids) =>
                tx.calendarEntry.deleteMany({
                  where: { id: { notIn: ids } },
                }),
              (row) =>
                tx.calendarEntry.upsert({
                  where: { id: row.id },
                  create: mapCalendarEntryToDb(row),
                  update: mapCalendarEntryToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar entradas de calendario (${this.errorMessage(error)}).`,
            );
          }
        }
        if (dirty.has('fairs')) {
          try {
            await this.syncCollection(
              tx,
              state.fairs,
              (ids) => tx.fair.deleteMany({ where: { id: { notIn: ids } } }),
              (row) =>
                tx.fair.upsert({
                  where: { id: row.id },
                  create: mapFairToDb(row),
                  update: mapFairToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar las ferias (${this.errorMessage(error)}).`,
            );
          }
        }
        if (dirty.has('suppliers')) {
          try {
            await this.syncCollection(
              tx,
              state.suppliers,
              (ids) =>
                tx.supplier.deleteMany({
                  where: { id: { notIn: ids } },
                }),
              (row) =>
                tx.supplier.upsert({
                  where: { id: row.id },
                  create: mapSupplierToDb(row),
                  update: mapSupplierToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar proveedores (${this.errorMessage(error)}).`,
            );
          }
        }
        if (dirty.has('spools')) {
          try {
            await this.syncCollection(
              tx,
              state.spools,
              (ids) =>
                tx.spool.deleteMany({
                  where: { id: { notIn: ids } },
                }),
              (row) =>
                tx.spool.upsert({
                  where: { id: row.id },
                  create: mapSpoolToDb(row),
                  update: mapSpoolToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar bobinas (${this.errorMessage(error)}).`,
            );
          }
        }
        if (dirty.has('supplyMovements')) {
          try {
            await this.syncCollection(
              tx,
              state.supplyMovements,
              (ids) =>
                tx.supplyMovement.deleteMany({
                  where: { id: { notIn: ids } },
                }),
              (row) =>
                tx.supplyMovement.upsert({
                  where: { id: row.id },
                  create: mapSupplyMovementToDb(row),
                  update: mapSupplyMovementToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar movimientos de stock (${this.errorMessage(error)}).`,
            );
          }
        }
        if (dirty.has('chatConversations')) {
          try {
            await this.syncCollection(
              tx,
              state.chatConversations,
              (ids) =>
                tx.chatConversation.deleteMany({
                  where: { id: { notIn: ids } },
                }),
              (row) =>
                tx.chatConversation.upsert({
                  where: { id: row.id },
                  create: mapChatConversationToDb(row),
                  update: mapChatConversationToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar las conversaciones (${this.errorMessage(error)}).`,
            );
          }
        }
        if (dirty.has('chatMessages')) {
          try {
            await this.syncCollection(
              tx,
              state.chatMessages,
              (ids) =>
                tx.chatMessage.deleteMany({
                  where: { id: { notIn: ids } },
                }),
              (row) =>
                tx.chatMessage.upsert({
                  where: { id: row.id },
                  create: mapChatMessageToDb(row),
                  update: mapChatMessageToDb(row),
                }),
            );
          } catch (error) {
            this.noteSecondaryFailure(
              `No se pudieron guardar los mensajes de chats (${this.errorMessage(error)}).`,
            );
          }
        }
        // Sin try: se guardan junto con los productos o no se guarda nada.
        if (dirty.has('tiendanubeLinks')) {
          await this.syncCollection(
            tx,
            state.tiendanubeLinks ?? [],
            (ids) =>
              tx.tiendanubeProductLink.deleteMany({
                where: { storeProductId: { notIn: ids } },
              }),
            (row) =>
              tx.tiendanubeProductLink.upsert({
                where: { storeProductId: row.id },
                create: mapTiendanubeLinkToDb(row),
                update: mapTiendanubeLinkToDb(row),
              }),
          );
        }
        if (dirty.has('tiendanubeCategoryLinks')) {
          await this.syncCollection(
            tx,
            state.tiendanubeCategoryLinks ?? [],
            (ids) =>
              tx.tiendanubeCategoryLink.deleteMany({
                where: { storeCategoryId: { notIn: ids } },
              }),
            (row) =>
              tx.tiendanubeCategoryLink.upsert({
                where: { storeCategoryId: row.id },
                create: mapTiendanubeCategoryLinkToDb(row),
                update: mapTiendanubeCategoryLinkToDb(row),
              }),
          );
        }
      },
      { timeout: StorePersistenceService.PERSIST_TIMEOUT_MS },
    );
  }

  private async syncSettings(
    tx: Prisma.TransactionClient,
    settings: GeneralSettings,
  ): Promise<void> {
    await syncSettingsRow(tx, settings);
  }

  private async syncOrders(
    tx: Prisma.TransactionClient,
    orders: Order[],
  ): Promise<void> {
    await syncOrderRows(tx, orders);
  }

  private async syncQuotes(
    tx: Prisma.TransactionClient,
    quotes: Quote[],
  ): Promise<void> {
    await syncQuoteRows(tx, quotes);
  }

  private async syncRetailSales(
    tx: Prisma.TransactionClient,
    sales: RetailSale[],
  ): Promise<void> {
    await syncRetailSaleRows(tx, sales);
  }

  private async syncCollection<T extends { id: string }>(
    tx: Prisma.TransactionClient,
    rows: T[],
    deleteOrphans: (ids: string[]) => Promise<unknown>,
    upsert: (row: T) => Promise<unknown>,
  ): Promise<void> {
    await syncCollectionRows(tx, rows, deleteOrphans, upsert);
  }

  private errorMessage(error: unknown): string {
    return error instanceof Error ? error.message : String(error);
  }
}
