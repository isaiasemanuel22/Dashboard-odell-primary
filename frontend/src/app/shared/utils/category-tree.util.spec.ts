import { Category, ProductType } from '../../core/models';
import {
  buildCategoryTree,
  categoryFilterOptionsFor,
  expandCategoryIds,
  flattenCategoryTree,
  mergeTargets,
  parentCandidates,
  productInCategory,
} from './category-tree.util';

const cat = (
  id: string,
  parentId: string | null = null,
  productTypes: ProductType[] = [ProductType.FDM],
): Category => ({ id, name: id, parentId, productTypes, createdAt: '' });

describe('category-tree.util', () => {
  const categories = [
    cat('Mates', 'Cocina'),
    cat('Cocina'),
    cat('Deco'),
    cat('Cuadros', 'Deco', [ProductType.ESTAMPADO]),
    cat('Huerfana', 'no-existe'),
  ];

  it('arma el árbol y trata un padre inexistente como principal', () => {
    expect(flattenCategoryTree(categories).map((e) => e.label)).toEqual([
      'Cocina',
      'Cocina › Mates',
      'Deco',
      'Deco › Cuadros',
      'Huerfana',
    ]);
    expect(buildCategoryTree(categories).length).toBe(3);
  });

  it('ordena alfabéticamente en español principales y subcategorías', () => {
    const unsorted = [
      cat('Zócalos'),
      cat('Útiles'),
      cat('Árbol'),
      cat('Ñandú', 'Árbol'),
      cat('Nido', 'Árbol'),
    ];
    expect(flattenCategoryTree(unsorted).map((e) => e.category.id)).toEqual([
      'Árbol',
      'Nido',
      'Ñandú',
      'Útiles',
      'Zócalos',
    ]);
  });

  it('expande una principal a sus subcategorías y no al revés', () => {
    expect([...expandCategoryIds('Cocina', categories)]).toEqual([
      'Cocina',
      'Mates',
    ]);
    expect([...expandCategoryIds('Mates', categories)]).toEqual(['Mates']);
  });

  it('filtrar por una principal incluye productos de sus subcategorías', () => {
    const product = { categoryIds: ['Mates'] };
    expect(productInCategory(product, 'Cocina', categories)).toBeTrue();
    expect(productInCategory(product, 'Deco', categories)).toBeFalse();
    expect(
      productInCategory({ categoryIds: ['Cocina'] }, 'Mates', categories),
    ).toBeFalse();
  });

  it('ofrece la principal si una subcategoría es del tipo', () => {
    expect(
      categoryFilterOptionsFor(categories, ProductType.ESTAMPADO).map(
        (o) => o.value,
      ),
    ).toEqual(['all', 'Deco', 'Cuadros']);
  });

  it('como padre solo ofrece principales distintas de ella', () => {
    expect(
      parentCandidates(categories[1], categories).map((c) => c.id),
    ).toEqual(['Deco', 'Huerfana']);
  });

  it('al unir no ofrece ella misma ni subcategorías si tiene hijas', () => {
    const targets = (index: number) =>
      mergeTargets(categories[index], categories).map((e) => e.category.id);
    expect(targets(1)).toEqual(['Deco', 'Huerfana']);
    expect(targets(0)).toEqual(['Cocina', 'Deco', 'Cuadros', 'Huerfana']);
  });
});
