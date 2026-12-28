import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ProductType } from '../common/enums';
import { Product } from '../common/interfaces';
import {
  CategoryRepository,
  ProductRepository,
  TiendanubeCategoryLinkRepository,
} from '../store/repositories';
import { StorePersistenceService } from '../store/store-persistence.service';
import { StoreService } from '../store/store.service';
import { CategoriesService } from './categories.service';

function setup() {
  const store = new StoreService();
  const persistence = {
    isCollectionAvailable: jest.fn(() => true),
    persistAndConfirm: jest.fn().mockResolvedValue(true),
  };
  const service = new CategoriesService(
    new CategoryRepository(store),
    new ProductRepository(store),
    new TiendanubeCategoryLinkRepository(store),
    persistence as unknown as StorePersistenceService,
  );
  const add = (
    name: string,
    parentId: string | null = null,
    type = ProductType.FDM,
  ) => service.create({ name, parentId, productTypes: [type] });
  const product = (id: string, categoryIds: string[]) =>
    store.products.push({ id, categoryIds } as unknown as Product);
  return { store, service, persistence, add, product };
}

describe('CategoriesService', () => {
  it('mantiene el índice del store al crear y eliminar', () => {
    const { store, service } = setup();

    const created = service.create({
      name: 'Accesorios',
      productTypes: [ProductType.FDM],
    });

    expect(store.getCategoryById(created.id)).toEqual(created);
    expect(store.categories).toHaveLength(1);

    service.remove(created.id);

    expect(store.getCategoryById(created.id)).toBeUndefined();
    expect(store.categories).toHaveLength(0);
  });

  it('renombra una categoría y rechaza nombres repetidos o vacíos', () => {
    const { store, service } = setup();
    const a = service.create({ name: 'A', productTypes: [ProductType.FDM] });
    service.create({ name: 'B', productTypes: [ProductType.FDM] });

    expect(service.update(a.id, { name: ' Nueva ' }).name).toBe('Nueva');
    expect(store.getCategoryById(a.id)?.name).toBe('Nueva');
    expect(service.update(a.id, { name: 'nueva' }).name).toBe('nueva');
    expect(() => service.update(a.id, { name: 'b' })).toThrow(
      BadRequestException,
    );
    expect(() => service.update(a.id, { name: '  ' })).toThrow(
      BadRequestException,
    );
    expect(() => service.update('cat-999', { name: 'X' })).toThrow(
      NotFoundException,
    );
  });

  it('compara sin tildes y no frena al editar un repetido viejo', () => {
    const { service, store, add } = setup();
    const deco = add('Decoración');
    expect(() => add('decoracion')).toThrow(/Ya existe/);
    add('Año');
    expect(() => add('Ano')).not.toThrow();
    store.categories.push({ ...deco, id: 'cat-9', name: 'Decoracion' });
    expect(() => service.update(deco.id, { name: 'Decoración' })).not.toThrow();
  });

  it('permite un solo nivel de subcategorías', () => {
    const { service, add } = setup();
    const a = add('A');
    const b = add('B', a.id);
    const c = add('C');
    expect(() => add('D', 'cat-99')).toThrow(/no existe/);
    expect(() => add('D', b.id)).toThrow(/solo hay un nivel/);
    expect(() => service.update(c.id, { parentId: c.id })).toThrow(/sí misma/);
    expect(() => service.update(a.id, { parentId: c.id })).toThrow(
      /Tiene subcategorías/,
    );
    expect(() => service.remove(a.id)).toThrow(/subcategorías/);
    expect(service.update(b.id, { name: 'B2' }).parentId).toBe(a.id);
    expect(service.update(b.id, { parentId: null }).parentId).toBeNull();
  });

  it('une: productos sin repetir, hijas, tipos y vínculos', async () => {
    const { service, store, persistence, add, product } = setup();
    const source = add('Deco', null, ProductType.ESTAMPADO);
    const target = add('Decoración');
    const child = add('Hija', source.id);
    product('p1', [source.id, target.id]);
    product('p2', [source.id]);
    store.tiendanubeCategoryLinks.push({
      id: '7',
      categoryId: source.id,
      createdAt: '',
    });

    const merged = await service.merge(source.id, target.id);

    expect(merged.productTypes).toEqual([
      ProductType.FDM,
      ProductType.ESTAMPADO,
    ]);
    expect(store.products.map((p) => p.categoryIds)).toEqual([
      [target.id],
      [target.id],
    ]);
    expect(child.parentId).toBe(target.id);
    expect(store.tiendanubeCategoryLinks[0].categoryId).toBe(target.id);
    expect(store.getCategoryById(source.id)).toBeUndefined();
    expect(persistence.persistAndConfirm).toHaveBeenCalledWith([
      'categories',
      'products',
      'tiendanubeCategoryLinks',
    ]);
  });

  it('une madre con hija en los dos sentidos sin dejar ciclos', async () => {
    const { service, store, add } = setup();
    const mother = add('Madre');
    const a = add('A', mother.id);
    const b = add('B', mother.id);
    await service.merge(mother.id, a.id);
    expect(a.parentId).toBeNull();
    expect(b.parentId).toBe(a.id);
    await service.merge(b.id, a.id);
    expect(store.categories).toEqual([a]);
  });

  it('no une una madre con la subcategoría de otra', async () => {
    const { service, add } = setup();
    const source = add('A');
    add('A1', source.id);
    const target = add('B1', add('B').id);
    await expect(service.merge(source.id, target.id)).rejects.toThrow(
      /es una subcategoría/,
    );
    await expect(service.merge(source.id, source.id)).rejects.toThrow(/otra/);
  });

  it('al borrar deja el vínculo sin categoría y sin columna no cambia nada', () => {
    const { service, store, persistence, add } = setup();
    const a = add('A');
    store.tiendanubeCategoryLinks.push({
      id: '7',
      categoryId: a.id,
      createdAt: '',
    });
    persistence.isCollectionAvailable.mockReturnValueOnce(false);
    expect(() => service.remove(a.id)).toThrow(/actualizar la base/);
    service.remove(a.id);
    expect(store.tiendanubeCategoryLinks[0].categoryId).toBeNull();
  });
});
