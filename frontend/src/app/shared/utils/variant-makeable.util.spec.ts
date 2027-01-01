import { Characteristic, Supply } from '../../core/models';
import { makeableUnits } from './variant-makeable.util';

const characteristic = (id: string, ids: string[]): Characteristic =>
  ({
    id,
    name: id,
    options: ids.map((item) => ({ id: item, label: item })),
    chosenOnSale: true,
    forProducts: true,
  }) as Characteristic;

const talle = characteristic('talle', ['s', 'xl']);
const tela = characteristic('tela', ['peinado', 'cardado']);

const supply = (
  id: string,
  name: string,
  quantity: number,
  values: Record<string, string> = {},
): Supply =>
  ({
    id,
    name,
    category: 'estampado',
    unit: 'u',
    quantity,
    characteristics: Object.entries(values).map(
      ([characteristicId, optionId]) => ({ characteristicId, optionId }),
    ),
  }) as unknown as Supply;

const line = (supplyId: string, quantity = 1) => ({
  id: supplyId,
  supplyId,
  quantity,
});

const size = (optionId: string) => [{ characteristicId: 'talle', optionId }];

const product = (...ids: string[]) => ({
  characteristics: ids.map((id) => ({
    characteristicId: id,
    optionIds: (id === 'talle' ? talle : tela).options.map((item) => item.id),
    separatesStock: id === 'talle',
  })),
});

const run = (
  supplies: Supply[],
  recipe: ReturnType<typeof line>[],
  ids = ['talle'],
) =>
  makeableUnits([size('s'), size('xl')], product(...ids), recipe, {
    supplies,
    characteristics: [talle, tela],
    colors: [],
  });

describe('makeableUnits (§31)', () => {
  const shirts = [
    supply('s', 'Remera', 0, { talle: 's' }),
    supply('xl', 'Remera', 5, { talle: 'xl' }),
    supply('tinta', 'Tinta', 1),
  ];

  it('da las del insumo de cada talle y la tinta no limita', () => {
    const result = run(shirts, [line('xl'), line('tinta', 10)])!;
    expect(result.get('talle:xl')).toBe(5);
    expect(result.get('talle:s')).toBe(0);
  });

  it('divide por la cantidad por unidad', () => {
    expect(run(shirts, [line('xl', 2)])!.get('talle:xl')).toBe(2);
  });

  it('con dos insumos que varían toma el mínimo', () => {
    const result = run(
      [...shirts, supply('e-xl', 'Etiqueta', 2, { talle: 'xl' })],
      [line('xl'), line('e-xl')],
    )!;
    expect(result.get('talle:xl')).toBe(2);
    // Sin etiqueta S: combinación sin insumo.
    expect(result.get('talle:s')).toBe(0);
  });

  it('suma las telas, que no separan stock, sin repetir insumo', () => {
    const result = run(
      [
        supply('a', 'Remera', 3, { talle: 'xl', tela: 'peinado' }),
        supply('b', 'Remera', 4, { talle: 'xl', tela: 'cardado' }),
      ],
      [line('a')],
      ['talle', 'tela'],
    )!;
    expect(result.get('talle:xl')).toBe(7);

    // La receta no distingue tela: es el mismo insumo, se cuenta una vez.
    expect(run(shirts, [line('xl')], ['talle', 'tela'])!.get('talle:xl')).toBe(
      5,
    );
  });

  it('con «solo» un talle cuenta siempre ese insumo', () => {
    const fixed = { ...line('xl'), fixed: true };
    expect([...run(shirts, [fixed])!.values()]).toEqual([5, 5]);
  });

  it('si la receta no varía no hay dato', () => {
    expect(run(shirts, [line('tinta')])).toBeNull();
  });
});
