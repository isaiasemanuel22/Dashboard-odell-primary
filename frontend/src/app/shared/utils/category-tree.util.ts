import type { DbCascadeOption } from '../../components/dashboard-form/db-cascade-select/db-cascade-select.types';
import { Category, Product, ProductType } from '../../core/models';

/** Categorías en dos niveles: principal y subcategorías. */
export interface CategoryNode {
  category: Category;
  children: Category[];
}

export interface CategoryEntry {
  category: Category;
  /** Principal de una subcategoría; `null` si es principal. */
  parent: Category | null;
  /** «Sub» se muestra como «Principal › Sub». */
  label: string;
}

/**
 * Principal de una categoría. Con un `parentId` que no existe (o que apunta a
 * otra subcategoría) se trata como principal.
 */
export function categoryParent(
  category: Category,
  categories: Category[],
): Category | null {
  if (!category.parentId || category.parentId === category.id) return null;
  const parent = categories.find((c) => c.id === category.parentId);
  if (!parent) return null;
  const grandParent = categories.find((c) => c.id === parent.parentId);
  return grandParent ? null : parent;
}

const byName = (a: Category, b: Category): number =>
  a.name.localeCompare(b.name, 'es');

/** Principales con sus subcategorías, ambas en orden alfabético. */
export function buildCategoryTree(categories: Category[]): CategoryNode[] {
  return categories
    .filter((category) => !categoryParent(category, categories))
    .sort(byName)
    .map((category) => ({
      category,
      children: categories
        .filter((c) => categoryParent(c, categories)?.id === category.id)
        .sort(byName),
    }));
}

/** El árbol en una lista: cada principal seguida de sus subcategorías. */
export function flattenCategoryTree(categories: Category[]): CategoryEntry[] {
  return buildCategoryTree(categories).flatMap(({ category, children }) => [
    { category, parent: null, label: category.name },
    ...children.map((child) => ({
      category: child,
      parent: category,
      label: `${category.name} › ${child.name}`,
    })),
  ]);
}

/**
 * Árbol para el menú de «agregar categoría»: elegibles son las permitidas y
 * todavía no elegidas. Una principal que no lo es, pero tiene alguna hija
 * elegible, queda deshabilitada (solo abre el submenú).
 */
export function categoryCascadeOptions(
  categories: Category[],
  allowedIds: Set<string>,
  selectedIds: Set<string>,
): DbCascadeOption[] {
  const eligible = ({ id }: Category): boolean =>
    allowedIds.has(id) && !selectedIds.has(id);
  const toOption = ({ id, name }: Category): DbCascadeOption => ({
    value: id,
    label: name,
  });
  return buildCategoryTree(categories).flatMap(({ category, children }) => {
    const options = children.filter(eligible).map(toOption);
    const self = eligible(category);
    if (!options.length) return self ? [toOption(category)] : [];
    return [
      {
        ...toOption(category),
        ...(self ? {} : { disabled: true }),
        children: options,
      },
    ];
  });
}

/** La categoría y, si es principal, sus subcategorías. */
export function expandCategoryIds(
  categoryId: string,
  categories: Category[],
): Set<string> {
  const node = buildCategoryTree(categories).find(
    (n) => n.category.id === categoryId,
  );
  return new Set([categoryId, ...(node?.children.map((c) => c.id) ?? [])]);
}

export function productInCategory(
  product: Pick<Product, 'categoryIds'>,
  categoryId: string,
  categories: Category[],
): boolean {
  const ids = expandCategoryIds(categoryId, categories);
  return product.categoryIds.some((id) => ids.has(id));
}

/** Cuántos productos hay en esas categorías, sin repetir. */
export function countProductsInCategories(
  products: Pick<Product, 'categoryIds'>[],
  ids: Set<string>,
): number {
  return products.filter((p) => p.categoryIds.some((id) => ids.has(id)))
    .length;
}

/**
 * Opciones de filtro por categoría para un tipo de producto. Una principal
 * también aparece si alguna de sus subcategorías es de ese tipo.
 */
export function categoryFilterOptionsFor(
  categories: Category[],
  type: ProductType | 'all',
): { value: string; label: string }[] {
  const matches = (category: Category): boolean =>
    type === 'all' || category.productTypes.includes(type);
  return [
    { value: 'all', label: 'Todas' },
    ...flattenCategoryTree(categories)
      .filter(({ category, parent }) =>
        parent
          ? matches(category)
          : categories.some(
              (c) =>
                expandCategoryIds(category.id, categories).has(c.id) &&
                matches(c),
            ),
      )
      .map(({ category, label }) => ({ value: category.id, label })),
  ];
}

export function hasSubcategories(
  category: Category,
  categories: Category[],
): boolean {
  return categories.some(
    (c) => categoryParent(c, categories)?.id === category.id,
  );
}

/** Principales que se pueden elegir en «Dentro de». */
export function parentCandidates(
  category: Category | null,
  categories: Category[],
): Category[] {
  return buildCategoryTree(categories)
    .map((node) => node.category)
    .filter((c) => c.id !== category?.id);
}

/**
 * Destinos posibles al unir: cualquiera menos ella misma; si tiene
 * subcategorías, solo principales.
 */
export function mergeTargets(
  source: Category,
  categories: Category[],
): CategoryEntry[] {
  const onlyRoots = hasSubcategories(source, categories);
  return flattenCategoryTree(categories).filter(
    ({ category, parent }) =>
      category.id !== source.id && (!onlyRoots || !parent),
  );
}
