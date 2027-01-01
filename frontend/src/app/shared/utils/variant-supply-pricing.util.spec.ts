import { Characteristic, Supply } from '../../core/models';
import {
  parseSupplyChoice,
  supplyChoice,
  supplyFamilyLabel,
  supplyGroupKey,
} from './supply-choice.util';
import {
  suppliesForSelection,
  supplyPricing,
  variantPriceRows,
} from './variant-supply-pricing.util';

const characteristic = (
  id: string,
  name: string,
  labels: string[],
  chosenOnSale = true,
): Characteristic =>
  ({
    id,
    name,
    options: labels.map((label) => ({ id: label.toLowerCase(), label })),
    forProducts: true,
    chosenOnSale,
  }) as Characteristic;

const talle = characteristic('talle', 'Talle', ['S', 'M', 'XXL']);
const colors = [
  { id: 'negro', name: 'Negro', hex: '#000000' },
  { id: 'blanco', name: 'Blanco', hex: '#ffffff' },
];

const supply = (
  id: string,
  size: string,
  unitPrice: number,
  colorId = 'negro',
): Supply =>
  ({
    id,
    name: 'Remera spum',
    category: 'estampado',
    unit: 'u',
    quantity: 4,
    unitPrice,
    colorId,
    characteristics: [{ characteristicId: 'talle', optionId: size }],
  }) as unknown as Supply;

const supplies = [
  supply('s', 's', 5000),
  supply('m', 'm', 5000),
  supply('xxl', 'xxl', 6000),
];
const catalog = { supplies, characteristics: [talle], colors };
const line = { id: 'l', supplyId: 'm', quantity: 1 };
const size = (optionId: string) => [{ characteristicId: 'talle', optionId }];
const shirt = (...colorIds: string[]) => ({
  characteristics: [
    {
      characteristicId: 'talle',
      optionIds: ['s', 'm', 'xxl'],
      separatesStock: true,
    },
    ...(colorIds.length
      ? [
          {
            characteristicId: 'color',
            optionIds: colorIds,
            separatesStock: true,
          },
        ]
      : []),
  ],
});

describe('supplyPricing (§31)', () => {
  it('cada talle toma el precio de su insumo; con precio fijo solo el costo', () => {
    const run = (fixedPrice: boolean) =>
      supplyPricing({ ...shirt(), supplies: [line], fixedPrice }, catalog, 10);
    // 1.000 más de insumo: costo + 10 % de error; precio × 2 + error.
    expect(run(false)).toEqual([
      { options: size('xxl'), cost: 1100, price: 2100 },
    ]);
    expect(run(true)).toEqual([{ options: size('xxl'), cost: 1100, price: 0 }]);
  });

  it('no nombra el color si todos dan lo mismo', () => {
    const withWhite = [
      ...supplies,
      supply('s-b', 's', 5000, 'blanco'),
      supply('m-b', 'm', 5000, 'blanco'),
      supply('xxl-b', 'xxl', 6000, 'blanco'),
    ];
    expect(
      supplyPricing(
        {
          ...shirt('negro', 'blanco'),
          supplies: [line],
          fixedPrice: false,
        },
        { ...catalog, supplies: withWhite },
        0,
      ),
    ).toEqual([{ options: size('xxl'), cost: 1000, price: 2000 }]);
  });

  it('«solo» un talle no cambia ni el insumo ni el precio', () => {
    const fixed = { ...line, fixed: true };
    expect(suppliesForSelection([line], size('xxl'), catalog)[0].supplyId).toBe(
      'xxl',
    );
    expect(suppliesForSelection([fixed], size('xxl'), catalog)).toEqual([
      fixed,
    ]);
    expect(
      supplyPricing(
        { ...shirt(), supplies: [fixed], fixedPrice: false },
        catalog,
        0,
      ),
    ).toEqual([]);
  });

  it('junta las opciones que dan lo mismo y respeta «Otros precios»', () => {
    const product = {
      ...shirt(),
      cost: 7000,
      price: 20000,
      supplyPricing: [{ options: size('xxl'), cost: 1000, price: 2000 }],
    };
    const rows = (extra = {}) =>
      variantPriceRows({ ...product, ...extra }, catalog, (price) => price);
    expect(rows()).toEqual([
      { label: 'S, M', cost: 7000, price: 20000 },
      { label: 'XXL', cost: 8000, price: 22000 },
    ]);
    expect(
      rows({
        variantPrices: [
          {
            options: [{ characteristicId: 'talle', optionIds: ['xxl'] }],
            price: 25000,
          },
        ],
      })[1].price,
    ).toBe(25000);
    expect(rows({ supplyPricing: [] })).toEqual([]);
  });
});

describe('supplyChoice (§31)', () => {
  const families = { characteristics: [talle], color: true };

  it('guarda el insumo y si es «solo» ese', () => {
    expect(supplyChoice(line)).toBe('m');
    expect(supplyChoice({ supplyId: '', fixed: true })).toBe('');
    expect(
      parseSupplyChoice(supplyChoice({ supplyId: 'm', fixed: true })),
    ).toEqual({ supplyId: 'm', fixed: true });
  });

  it('nombra la familia y agrupa sus talles', () => {
    expect(supplyFamilyLabel(supplies[0], families)).toBe(
      'Remera spum · todos los talles',
    );
    const tela = characteristic('tela', 'Tela', ['Spum', 'Peinado'], false);
    const withFabric = (optionId: string) => ({
      ...supplies[0],
      characteristics: [
        ...size('s'),
        { characteristicId: 'tela', optionId },
      ],
    });
    const both = { characteristics: [talle, tela], color: true };
    expect(supplyFamilyLabel(withFabric('spum'), both)).toBe(
      'Remera spum · Spum · todos los talles',
    );
    expect(supplyGroupKey(withFabric('spum'), both)).not.toBe(
      supplyGroupKey(withFabric('peinado'), both),
    );
    expect(supplyGroupKey(supplies[0], families)).toBe(
      supplyGroupKey(supplies[2], families),
    );
    expect(
      supplyFamilyLabel({ ...supplies[0], characteristics: [] }, families),
    ).toBeNull();
  });
});
