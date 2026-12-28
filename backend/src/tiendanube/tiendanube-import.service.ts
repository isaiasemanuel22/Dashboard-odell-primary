import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { Category, Product } from '../common/interfaces';
import { ProductsService } from '../products/products.service';
import {
  TiendanubeCategoryLinkRepository,
  TiendanubeLinkRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import { StoreService } from '../store/store.service';
import { cleanupKey, IGNORED_PRODUCTS } from './category-cleanup';
import { matchStoreProducts, storeProductName } from './price-comparison.util';
import type { StoreMatch } from './price-comparison.util';
import { copyStoreCategories, needsCategories } from './store-categories.util';
import type { CategoryUser } from './store-categories.util';
import { storeProductType, toImportedProduct } from './store-product.util';
import type {
  TiendanubeCategory,
  TiendanubeProduct,
} from './tiendanube.client';

type SkipReason = 'sizes' | 'ambiguous' | 'deleted' | 'error';

export interface StoreCatalog {
  products: TiendanubeProduct[];
  categories: TiendanubeCategory[];
}

export interface MissingProducts {
  missing: { storeProductId: number; name: string }[];
  toLink: { storeProductId: number; productId: string; name: string }[];
  waitingSizes: { storeProductId: number; name: string }[];
  notImportable: { storeProductId: number; name: string; message: string }[];
  categoriesToCopy: string[];
  toCategorize: { productId: string; name: string }[];
}

export interface ImportResult {
  importedAt: string;
  created: { productId: string; name: string }[];
  linked: { productId: string; name: string }[];
  skipped: {
    storeProductId: number;
    name: string;
    reason: SkipReason;
    message: string;
  }[];
  categoriesCreated: string[];
  categorized: { productId: string; name: string }[];
}

const SKIP_MESSAGES = {
  sizes: 'Tiene varios talles o variantes: espera los talles.',
  ambiguous:
    'Hay más de un producto con ese nombre. Cambiá el nombre para que no se repita.',
  deleted: 'Ya se había traído y lo borraste en Odell: no se vuelve a crear.',
  noName: 'En la tienda no tiene nombre. Ponele uno y probá de nuevo.',
  failed: 'No se pudo crear. Probá de nuevo.',
};

const NOT_READY_MESSAGE =
  'Todavía no se puede importar: falta actualizar la base de datos y reiniciar la app.';
const NOT_SAVED_MESSAGE =
  'Los productos no se pudieron guardar. Probá de nuevo en un momento.';

type Plan = Array<
  | { action: 'none'; match: StoreMatch<Product>; product: Product }
  | { action: 'link'; match: StoreMatch<Product>; product: Product }
  | { action: 'create'; match: StoreMatch<Product> }
  | {
      action: 'skip';
      match: StoreMatch<Product>;
      reason: SkipReason;
      message: string;
    }
>;

/** Criterio de nombre repetido del alta: sin ninguna tilde, ni la de la ñ. */
function looseName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

/** El producto de la tienda con el tipo que tiene o tendrá en Odell. */
function user(step: Plan[number]): CategoryUser {
  const product = step.match.store;
  const type =
    step.action === 'none' || step.action === 'link'
      ? step.product.type
      : storeProductType(product);
  return { product, type };
}

/** Trae a Odell los productos de la tienda que faltan (§29.6). */
@Injectable()
export class TiendanubeImportService {
  private readonly logger = new Logger(TiendanubeImportService.name);
  private running: Promise<ImportResult> | null = null;

  constructor(
    private readonly store: StoreService,
    private readonly links: TiendanubeLinkRepository,
    private readonly categoryLinks: TiendanubeCategoryLinkRepository,
    private readonly products: ProductsService,
    private readonly persistence: StorePersistenceService,
  ) {}

  preview(catalog: StoreCatalog): MissingProducts {
    const result: MissingProducts = {
      missing: [],
      toLink: [],
      waitingSizes: [],
      notImportable: [],
      categoriesToCopy: [],
      toCategorize: [],
    };
    const plan = this.plan(catalog.products);
    // Sobre copias: la vista previa no cambia nada.
    const copy = this.copyCategories(
      catalog,
      plan,
      this.store.categories.map((category) => ({ ...category })),
      [...this.categoryLinks.findAll()],
      new Date().toISOString(),
    );
    const categorized = new Set<string>();
    for (const step of plan) {
      if (step.action === 'create') copy.categoryIdsFor(user(step));
      if (step.action !== 'none' && step.action !== 'link') continue;
      const { id, name } = step.product;
      if (categorized.has(id) || !needsCategories(step.product)) continue;
      if (!copy.categoryIdsFor(user(step)).length) continue;
      categorized.add(id);
      result.toCategorize.push({ productId: id, name });
    }
    result.categoriesToCopy = copy.createdNames();

    for (const step of plan) {
      if (step.action === 'none') continue;
      const item = {
        storeProductId: step.match.store.id,
        name: step.match.name,
      };
      if (step.action === 'create') result.missing.push(item);
      else if (step.action === 'link') {
        result.toLink.push({ ...item, productId: step.product.id });
      } else if (step.reason === 'sizes') result.waitingSizes.push(item);
      else if (step.reason !== 'deleted') {
        result.notImportable.push({ ...item, message: step.message });
      }
    }
    return result;
  }

  assertReady(): void {
    const collections = [
      'categories',
      'tiendanubeLinks',
      'tiendanubeCategoryLinks',
    ] as const;
    if (!collections.every((c) => this.persistence.isCollectionAvailable(c))) {
      throw new BadRequestException(NOT_READY_MESSAGE);
    }
  }

  /** Un pedido simultáneo recibe el resultado del que ya está corriendo. */
  import(load: () => Promise<StoreCatalog>): Promise<ImportResult> {
    this.running ??= this.run(load).finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async run(load: () => Promise<StoreCatalog>): Promise<ImportResult> {
    this.assertReady();
    const catalog = await load();
    const now = new Date().toISOString();
    const result: ImportResult = {
      importedAt: now,
      created: [],
      linked: [],
      skipped: [],
      categoriesCreated: [],
      categorized: [],
    };
    const plan = this.plan(catalog.products);
    const copy = this.copyCategories(
      catalog,
      plan,
      this.store.categories,
      this.categoryLinks.findAll(),
      now,
    );

    for (const step of plan) {
      if (step.action === 'none' || step.action === 'link') {
        const { product } = step;
        const categoryIds = needsCategories(product)
          ? copy.categoryIdsFor(user(step))
          : [];
        if (categoryIds.length) {
          product.categoryIds = categoryIds;
          result.categorized.push({
            productId: product.id,
            name: product.name,
          });
        }
      }
      if (step.action === 'none') continue;
      const { store, name } = step.match;
      const link = {
        id: String(store.id),
        variantId:
          store.variants?.length === 1 ? String(store.variants[0].id) : null,
        createdAt: now,
      };
      const skip = (reason: SkipReason, message: string) =>
        result.skipped.push({
          storeProductId: store.id,
          name,
          reason,
          message,
        });

      if (step.action === 'skip') {
        skip(step.reason, step.message);
      } else if (step.action === 'link') {
        this.links.save({
          ...link,
          productId: step.product.id,
          imported: false,
        });
        result.linked.push({ productId: step.product.id, name });
      } else {
        try {
          const product = this.products.createImported(
            toImportedProduct(store, copy.categoryIdsFor(user(step))),
          );
          this.links.save({ ...link, productId: product.id, imported: true });
          result.created.push({ productId: product.id, name: product.name });
        } catch (error) {
          if (error instanceof ConflictException) {
            skip('ambiguous', SKIP_MESSAGES.ambiguous);
          } else {
            this.logger.warn(
              `No se pudo importar ${store.id}: ${error instanceof Error ? error.message : String(error)}`,
            );
            skip('error', SKIP_MESSAGES.failed);
          }
        }
      }
    }

    result.categoriesCreated = copy.createdNames();

    const saved = await this.persistence.persistAndConfirm([
      'categories',
      'products',
      'brands',
      'tiendanubeLinks',
      'tiendanubeCategoryLinks',
    ]);
    if (!saved) throw new ServiceUnavailableException(NOT_SAVED_MESSAGE);
    return result;
  }

  private copyCategories(
    catalog: StoreCatalog,
    plan: Plan,
    categories: Category[],
    links: ReturnType<TiendanubeCategoryLinkRepository['findAll']>,
    now: string,
  ) {
    return copyStoreCategories({
      storeCategories: catalog.categories,
      users: plan
        .filter((step) => step.action !== 'skip' || step.reason !== 'deleted')
        .map(user),
      categories,
      links,
      nextId: (list) => this.store.nextId('cat', list),
      now,
    });
  }

  private plan(storeProducts: TiendanubeProduct[]): Plan {
    const matches = matchStoreProducts<Product>(
      this.store.products,
      storeProducts.filter(
        (p) => !IGNORED_PRODUCTS.has(cleanupKey(storeProductName(p))),
      ),
      this.links.findAll(),
    );
    const taken = new Map<string, number>();
    for (const product of this.store.products) {
      taken.set(looseName(product.name), 1);
    }
    for (const match of matches) {
      if (match.kind !== 'new') continue;
      const key = looseName(match.name);
      taken.set(key, (taken.get(key) ?? 0) + 1);
    }

    return matches.map((match): Plan[number] => {
      const skip = (reason: SkipReason, message: string): Plan[number] => ({
        action: 'skip',
        match,
        reason,
        message,
      });
      switch (match.kind) {
        case 'linked':
          return { action: 'none', match, product: match.product };
        case 'toLink':
          return { action: 'link', match, product: match.product };
        case 'ambiguous':
          return skip('ambiguous', SKIP_MESSAGES.ambiguous);
        case 'deleted':
          return skip('deleted', SKIP_MESSAGES.deleted);
        default:
          if ((match.store.variants?.length ?? 0) > 1) {
            return skip('sizes', SKIP_MESSAGES.sizes);
          }
          if (!Object.values(match.store.name ?? {}).some((t) => t?.trim())) {
            return skip('error', SKIP_MESSAGES.noName);
          }
          if ((taken.get(looseName(match.name)) ?? 0) > 1) {
            return skip('ambiguous', SKIP_MESSAGES.ambiguous);
          }
          return { action: 'create', match };
      }
    });
  }
}
