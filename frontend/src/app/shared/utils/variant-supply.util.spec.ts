import { Characteristic, ColorConfig, Supply } from '../../core/models';
import { resolveRecipeSupply, supplyNotices } from './variant-supply.util';

const characteristics = [
  {
    id: 'talle',
    name: 'Talle',
    options: [
      { id: 'm', label: 'M' },
      { id: 'l', label: 'L' },
    ],
  },
] as Characteristic[];
const colors: ColorConfig[] = [
  { id: 'neg', name: 'Negro', hex: '#000' },
  { id: 'bla', name: 'Blanco', hex: '#fff' },
];
const supply = (id: string, talle: string, quantity: number, colorId = 'neg') =>
  ({
    id,
    name: 'Remera lisa',
    category: 'textil',
    unit: 'un',
    quantity,
    colorId,
    characteristics: [{ characteristicId: 'talle', optionId: talle }],
  }) as unknown as Supply;
const supplies = [supply('m', 'm', 2), supply('l', 'l', 0)];
const ink = {
  id: 'ink',
  name: 'Tinta',
  category: 'tinta',
  unit: 'ml',
  quantity: 9,
} as unknown as Supply;
const catalog = { supplies: [...supplies, ink], characteristics, colors };
const size = (optionId: string) => [{ characteristicId: 'talle', optionId }];

describe('variant supply', () => {
  it('toma el insumo que coincide con lo elegido', () => {
    expect(
      resolveRecipeSupply(supplies[0], size('l'), catalog).supply?.id,
    ).toBe('l');
  });

  it('avisa el nombre del que falta', () => {
    expect(
      resolveRecipeSupply(
        supplies[0],
        [...size('l'), { characteristicId: 'color', optionId: 'bla' }],
        catalog,
      ).missingName,
    ).toBe('Remera lisa · L · Blanco');
  });

  it('sin características solo cambia si existe ese color; sin elección es la receta', () => {
    const color = [{ characteristicId: 'color', optionId: 'bla' }];
    expect(resolveRecipeSupply(ink, color, catalog).supply).toBe(ink);
    expect(resolveRecipeSupply(ink, [], catalog).supply).toBe(ink);
  });

  it('descuenta entre líneas que usan el mismo insumo', () => {
    const recipe = [
      { id: 'a', supplyId: 'm', quantity: 1 },
      { id: 'b', supplyId: 'ink', quantity: 1 },
    ];
    const line = (talle: string, toProduce: number) => ({
      toProduce,
      selection: size(talle),
      recipe,
    });
    expect(
      supplyNotices(
        [line('m', 1), line('m', 3), line('l', 2), line('m', 0), null],
        catalog,
      ).map((notice) => notice?.text ?? null),
    ).toEqual([
      'Hay 2 de Remera lisa · M · Negro',
      'Hay 1 de Remera lisa · M · Negro: hay que comprar 2 más',
      'Sin Remera lisa · L · Negro: hay que comprar 2',
      null,
      null,
    ]);
  });
});
