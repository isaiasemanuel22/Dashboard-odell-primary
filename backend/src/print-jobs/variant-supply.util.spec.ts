import { SupplyCategory } from '../common/enums';
import { Characteristic, Supply } from '../common/interfaces';
import { resolveRecipeSupply } from './variant-supply.util';

const supply = (
  id: string,
  name: string,
  talle?: string,
  colorId?: string,
): Supply => ({
  id,
  name,
  category: SupplyCategory.GENERAL,
  unit: 'u',
  quantity: 5,
  minStock: 0,
  unitPrice: 1,
  priceFromSettings: false,
  colorId,
  characteristics: talle
    ? [{ characteristicId: 'talle', optionId: talle }]
    : undefined,
  updatedAt: '2026-01-01T00:00:00.000Z',
});

const catalog = {
  supplies: [
    supply('m-negro', 'Remera lisa', 'm', 'negro'),
    supply('xl-negro', 'Remera lisa', 'xl', 'negro'),
    supply('m-blanco', 'Remera lisa', 'm', 'blanco'),
    supply('tinta', 'Tinta', undefined, 'negro'),
    supply('hilo-negro', 'Hilo', undefined, 'negro'),
    supply('hilo-blanco', 'Hilo', undefined, 'blanco'),
  ],
  characteristics: [
    {
      id: 'talle',
      name: 'Talle',
      options: [
        { id: 'm', label: 'M' },
        { id: 'xl', label: 'XL' },
      ],
    } as Characteristic,
  ],
  colors: [
    { id: 'negro', name: 'Negro', hex: '#000000' },
    { id: 'blanco', name: 'Blanco', hex: '#ffffff' },
  ],
};

const byId = (id: string) => catalog.supplies.find((item) => item.id === id)!;
const talle = (optionId: string) => ({ characteristicId: 'talle', optionId });
const color = (optionId: string) => ({ characteristicId: 'color', optionId });
const resolve = (recipe: string, selection: ReturnType<typeof talle>[]) =>
  resolveRecipeSupply(byId(recipe), selection, catalog);

describe('resolveRecipeSupply', () => {
  it('usa el insumo que coincide con lo elegido', () => {
    expect(resolve('m-negro', [talle('xl')]).supply?.id).toBe('xl-negro');
    expect(resolve('m-negro', [talle('m'), color('blanco')]).supply?.id).toBe(
      'm-blanco',
    );
  });

  it('si no existe el que hace falta no usa otro', () => {
    expect(resolve('m-negro', [talle('xl'), color('blanco')])).toEqual({
      missingName: 'Remera lisa · XL · Blanco',
    });
  });

  it('sin características solo cambia de color si ese color existe', () => {
    expect(resolve('hilo-negro', [color('blanco')]).supply?.id).toBe(
      'hilo-blanco',
    );
    expect(resolve('tinta', [color('blanco')]).supply?.id).toBe('tinta');
  });

  it('sin elección queda el de la receta', () => {
    expect(resolveRecipeSupply(byId('m-negro'), undefined, catalog)).toEqual({
      supply: byId('m-negro'),
    });
  });
});
