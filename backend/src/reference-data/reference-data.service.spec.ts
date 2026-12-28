import { CustomerType, ProductType } from '../common/enums';
import { Product } from '../common/interfaces';
import { StoreService } from '../store/store.service';
import { createEmptyState } from '../store/store.seed';
import { ReferenceDataService } from './reference-data.service';

describe('ReferenceDataService', () => {
  it('devuelve clientes, categorías y productos', () => {
    const store = new StoreService();
    const state = createEmptyState();
    state.customers.push({
      id: 'cust-1',
      name: 'Cliente',
      email: 'a@test.com',
      phone: '123',
      type: CustomerType.PARTICULAR,
      createdAt: '2026-07-01T10:00:00.000Z',
    });
    state.categories.push({
      id: 'cat-1',
      name: 'General',
      productTypes: [ProductType.FDM],
      createdAt: '2026-07-01T10:00:00.000Z',
    });
    store.applyState(state);

    const service = new ReferenceDataService(store);
    const data = service.getAll();

    expect(data.customers).toHaveLength(1);
    expect(data.categories).toHaveLength(1);
    expect(Array.isArray(data.products)).toBe(true);
  });

  it('marca costPending sin recalcular ni mutar el store', () => {
    const store = new StoreService();
    const state = createEmptyState();
    const product = (id: string, cost: number, extra = {}) =>
      ({ id, name: id, price: 1000, cost, ...extra }) as unknown as Product;
    state.products.push(
      product('importado', 0),
      product('completado', 50, { costPending: true }),
      product('vinculado', 0),
      product('propio', 0),
    );
    const link = (id: string, productId: string, imported: boolean) => ({
      id,
      variantId: null,
      productId,
      imported,
      createdAt: '2026-12-28T10:00:00.000Z',
    });
    state.tiendanubeLinks = [
      link('1', 'importado', true),
      link('2', 'completado', true),
      link('3', 'vinculado', false),
    ];
    store.applyState(state);
    const before = JSON.stringify(store.products);

    const { products } = new ReferenceDataService(store).getAll();

    expect(products.map((entry) => entry.costPending)).toEqual([
      true,
      undefined,
      undefined,
      undefined,
    ]);
    expect(products[0]).toEqual({ ...store.products[0], costPending: true });
    expect(products[1]).not.toHaveProperty('costPending');
    expect(products[1].cost).toBe(50);
    expect(JSON.stringify(store.products)).toBe(before);
  });
});
