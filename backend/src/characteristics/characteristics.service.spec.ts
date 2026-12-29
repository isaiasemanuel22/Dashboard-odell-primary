import { Characteristic, Supply } from '../common/interfaces';
import {
  CharacteristicRepository,
  ProductRepository,
  SupplyRepository,
} from '../store/repositories';
import { StoreService } from '../store/store.service';
import { CharacteristicsService } from './characteristics.service';

describe('CharacteristicsService', () => {
  function setup(unavailable: string[] = []) {
    const store = new StoreService();
    const service = new CharacteristicsService(
      new CharacteristicRepository(store),
      new SupplyRepository(store),
      {
        isCollectionAvailable: (name: string) => !unavailable.includes(name),
      } as never,
      new ProductRepository(store),
    );
    return { store, service };
  }

  const talle = {
    name: 'Talle',
    options: [{ label: 'S' }, { label: 'M' }],
    forSupplies: true,
  };

  function use(store: StoreService, item: Characteristic, option = 0) {
    store.supplies.push({
      id: `sup-${store.supplies.length + 1}`,
      updatedAt: '2026-01-01T00:00:00.000Z',
      characteristics: [
        { characteristicId: item.id, optionId: item.options[option].id },
      ],
    } as Supply);
  }

  it('crea y lista con el uso', () => {
    const { store, service } = setup();
    const created = service.create(talle);
    expect(created).toMatchObject({
      name: 'Talle',
      forProducts: false,
      chosenOnSale: false,
      usedOptionIds: [],
      suppliesCount: 0,
    });
    use(store, created);
    use(store, created);
    expect(service.findAll()[0]).toMatchObject({
      usedOptionIds: [created.options[0].id],
      suppliesCount: 2,
    });
  });

  it.each([
    [{ ...talle, name: '  ' }, /nombre es obligatorio/],
    [{ ...talle, name: 'a'.repeat(61) }, /60/],
    [{ ...talle, name: 'CÓLOR' }, /Color y Marca/],
    [{ ...talle, name: 'marca' }, /Color y Marca/],
    [{ ...talle, options: [] }, /al menos una opción/],
    [{ ...talle, options: [{ label: ' ' }] }, /vacías/],
    [{ ...talle, options: [{ label: 'S' }, { label: ' s ' }] }, /repetida/],
    [{ ...talle, options: [{ id: 'otra', label: 'S' }] }, /no es de esta/],
    [{ ...talle, forSupplies: false }, /insumos, productos o ambos/],
  ])('rechaza datos inválidos %#', (data, message) => {
    const { store, service } = setup();
    expect(() => service.create(data)).toThrow(message);
    expect(store.characteristics).toHaveLength(0);
  });

  it('no repite nombres', () => {
    const { service } = setup();
    service.create(talle);
    expect(() => service.create({ ...talle, name: ' tálle ' })).toThrow(
      /Ya existe/,
    );
  });

  it('cambia nombre y orden conservando los ids', () => {
    const { store, service } = setup();
    const created = service.create(talle);
    use(store, created);
    const [s, m] = created.options;
    const updated = service.update(created.id, {
      name: 'Talles',
      options: [
        { id: m.id, label: 'Medium' },
        { id: s.id, label: 'S' },
        { label: 'L' },
      ],
    });
    expect(updated.name).toBe('Talles');
    expect(updated.options.map((o) => o.label)).toEqual(['Medium', 'S', 'L']);
    expect(updated.options[1].id).toBe(s.id);
  });

  it('no borra ni apaga lo que está en uso, sin cambiar nada', () => {
    const { store, service } = setup();
    const created = service.create(talle);
    use(store, created);
    const [, m] = created.options;
    expect(() =>
      service.update(created.id, {
        name: 'Otro',
        options: [{ id: m.id, label: 'M' }],
      }),
    ).toThrow(/la usa 1 insumo/);
    expect(() =>
      service.update(created.id, { forSupplies: false, forProducts: true }),
    ).toThrow(/1 insumo/);
    expect(() => service.remove(created.id)).toThrow(/1 insumo/);
    expect(store.characteristics[0]).toMatchObject({
      name: 'Talle',
      forSupplies: true,
    });
    expect(store.characteristics[0].options).toHaveLength(2);
  });

  it('borra una sin uso', () => {
    const { store, service } = setup();
    service.remove(service.create(talle).id);
    expect(store.characteristics).toHaveLength(0);
  });

  it('sin la tabla no deja escribir', () => {
    const { service } = setup(['characteristics']);
    expect(() => service.create(talle)).toThrow(/actualizar la base/);
    expect(() => service.update('chr-1', {})).toThrow(/actualizar la base/);
    expect(() => service.remove('chr-1')).toThrow(/actualizar la base/);
  });
});
