import { ProductType } from '../common/enums';
import type {
  Category,
  Product,
  TiendanubeCategoryLink,
} from '../common/interfaces';
import {
  CATEGORY_RENAMES,
  cleanupKey,
  IGNORED_CATEGORIES,
  NEW_CATEGORY,
  PRODUCT_CATEGORY_FALLBACK,
} from './category-cleanup';
import { localizedText, storeProductName } from './price-comparison.util';
import type {
  TiendanubeCategory,
  TiendanubeProduct,
} from './tiendanube.client';

const NAME_MAX = 255;
const PER_PRODUCT_MAX = 5;
const ALL_TYPES = [ProductType.FDM, ProductType.RESINA, ProductType.ESTAMPADO];

/** Producto de la tienda con su tipo en Odell (el actual o el que tendrá). */
export interface CategoryUser {
  product: TiendanubeProduct;
  type: ProductType;
}

export interface CategoryCopyInput {
  storeCategories: TiendanubeCategory[];
  users: CategoryUser[];
  /** Se modifican: para una vista previa hay que pasar copias. */
  categories: Category[];
  links: TiendanubeCategoryLink[];
  nextId: (categories: Category[]) => string;
  now: string;
}

/** Tipos que habilita un producto; un combo acepta cualquier categoría. */
function typesFor(type: ProductType): ProductType[] {
  if (type === ProductType.ESTAMPADO) return [ProductType.ESTAMPADO];
  if (type === ProductType.COMBO) return [];
  return [ProductType.FDM, ProductType.RESINA];
}

function addTypes(category: Category, types: ProductType[]): void {
  const missing = types.filter((t) => !category.productTypes.includes(t));
  if (missing.length) {
    category.productTypes = [...category.productTypes, ...missing];
  }
}

/** Nombre final en Odell, o null si no se copia. */
function finalName(category: TiendanubeCategory): string | null {
  const name = localizedText(category.name)?.replace(/\s+/g, ' ').trim();
  if (!name) return null;
  const key = cleanupKey(name);
  if (IGNORED_CATEGORIES.has(key)) return null;
  return CATEGORY_RENAMES.get(key) ?? name.slice(0, NAME_MAX).trim();
}

/**
 * Copia a Odell las categorías de la tienda que todavía no se copiaron (§29.6)
 * y devuelve cómo resolver las de cada producto.
 */
export function copyStoreCategories(input: CategoryCopyInput) {
  const { categories, links, users, now } = input;
  const created: Category[] = [];

  // Las embebidas en los productos completan lo que no venga en el listado.
  const stored = new Map<number, TiendanubeCategory>();
  for (const category of [
    ...users.flatMap((user) => user.product.categories ?? []),
    ...input.storeCategories,
  ]) {
    if (category.id != null) stored.set(category.id, category);
  }
  const typesByStoreId = new Map<number, Set<ProductType>>();
  for (const { product, type } of users) {
    for (const { id } of product.categories ?? []) {
      if (id == null) continue;
      const types = typesByStoreId.get(id) ?? new Set<ProductType>();
      for (const t of typesFor(type)) types.add(t);
      typesByStoreId.set(id, types);
    }
  }

  const byName = (name: string): Category | undefined =>
    categories.find((c) => cleanupKey(c.name) === cleanupKey(name));
  const create = (
    name: string,
    productTypes: ProductType[],
    parentId: string | null,
  ): Category => {
    const category: Category = {
      id: input.nextId(categories),
      name,
      productTypes,
      parentId,
      createdAt: now,
    };
    categories.push(category);
    created.push(category);
    return category;
  };

  const resolved = new Map<number, Category | null>();
  const resolve = (store: TiendanubeCategory, id: number): Category | null => {
    const done = resolved.get(id);
    if (done !== undefined) return done;
    resolved.set(id, null); // corta ciclos de la tienda
    const link = links.find((l) => l.id === String(id));
    if (link) {
      const linked = categories.find((c) => c.id === link.categoryId) ?? null;
      resolved.set(id, linked);
      return linked;
    }
    const name = finalName(store);
    if (!name) return null;
    const parentStore = store.parent ? stored.get(store.parent) : undefined;
    const parent = parentStore ? resolve(parentStore, store.parent!) : null;
    const parentId = parent && !parent.parentId ? parent.id : null;
    const types = [...(typesByStoreId.get(id) ?? [])];

    let category = byName(name);
    if (!category) {
      category = create(name, types.length ? types : [...ALL_TYPES], parentId);
    } else {
      addTypes(category, types);
      const { id: ownId } = category;
      if (
        !created.includes(category) &&
        !category.parentId &&
        parentId &&
        parentId !== ownId &&
        !categories.some((c) => c.parentId === ownId)
      ) {
        category.parentId = parentId;
      }
    }
    links.push({ id: String(id), categoryId: category.id, createdAt: now });
    resolved.set(id, category);
    return category;
  };

  // Primero las principales, para que las hijas encuentren a su padre.
  const ordered = [...stored].sort(
    ([, a], [, b]) => Number(!!a.parent) - Number(!!b.parent),
  );
  for (const [id, category] of ordered) resolve(category, id);

  const fallback = (product: TiendanubeProduct): Category | null => {
    const name = PRODUCT_CATEGORY_FALLBACK.get(
      cleanupKey(storeProductName(product)),
    );
    if (!name) return null;
    // Por la de la tienda, así vale aunque se haya renombrado o borrado.
    for (const [id, store] of stored) {
      if (finalName(store) === name) return resolved.get(id) ?? null;
    }
    const own = byName(name);
    if (own) return own;
    return name === NEW_CATEGORY ? create(name, [], null) : null;
  };

  /** Categorías que recibe un producto; les completa el tipo que falte. */
  const categoryIdsFor = ({ product, type }: CategoryUser): string[] => {
    const own = product.categories ?? [];
    const found = own.length
      ? own.map((store) => {
          if (store.id != null) return resolved.get(store.id) ?? null;
          const name = finalName(store);
          return (name && byName(name)) || null;
        })
      : [fallback(product)];
    const chosen = [...new Set(found.flatMap((c) => c ?? []))].slice(
      0,
      PER_PRODUCT_MAX,
    );
    for (const category of chosen) addTypes(category, typesFor(type));
    return chosen.map((category) => category.id);
  };

  /** Nombres de las creadas; las subcategorías como «Padre → Hija». */
  const createdNames = (): string[] =>
    created.map((category) => {
      const parent = categories.find((c) => c.id === category.parentId);
      return parent ? `${parent.name} → ${category.name}` : category.name;
    });

  return { categoryIdsFor, createdNames };
}

/** Solo reciben las de la tienda los que no tienen ninguna. */
export function needsCategories(
  product: Pick<Product, 'categoryIds'>,
): boolean {
  return !product.categoryIds?.length;
}
