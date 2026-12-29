import { Characteristic, ProductCharacteristic } from '../common/interfaces';
import {
  lineDisplayName,
  moveStock,
  normalizeProductVariants,
  priceForSelection,
  resolveSelection,
  salePriceForSelection,
  variantAvailability,
  VariantContext,
  VariantProduct,
} from './product-variants.util';

const characteristic = (
  id: string,
  name: string,
  options: string[],
  chosenOnSale: boolean,
): Characteristic => ({
  id,
  name,
  options: options.map((label) => ({ id: label, label })),
  forSupplies: true,
  forProducts: true,
  chosenOnSale,
  createdAt: '2026-01-01T00:00:00.000Z',
});

const context: VariantContext = {
  characteristics: [
    characteristic('talle', 'Talle', ['S', 'M', 'XL'], true),
    characteristic('tela', 'Tela', ['peinado'], false),
  ],
  colors: [
    { id: 'negro', name: 'Negro', hex: '#000000' },
    { id: 'blanco', name: 'Blanco', hex: '#ffffff' },
  ],
};

const config: ProductCharacteristic[] = [
  { characteristicId: 'talle', optionIds: ['M', 'XL'], separatesStock: true },
  { characteristicId: 'color', optionIds: ['negro'], separatesStock: true },
  { characteristicId: 'tela', optionIds: ['peinado'], separatesStock: false },
];

const cell = (talle: string, quantity: number) => ({
  options: [
    { characteristicId: 'talle', optionId: talle },
    { characteristicId: 'color', optionId: 'negro' },
  ],
  quantity,
});

const pick = (talle: string) => [
  { characteristicId: 'talle', optionId: talle },
  { characteristicId: 'color', optionId: 'negro' },
];

const normalize = (
  extra: Partial<Parameters<typeof normalizeProductVariants>[0]>,
) =>
  normalizeProductVariants(
    { composite: false, characteristics: config, plainStock: 9, ...extra },
    context,
  );

describe('product-variants.util', () => {
  it('suma el stock de las celdas e ignora el que manda el cliente', () => {
    const result = normalize({ variantStock: [cell('M', 2), cell('XL', 3)] });
    expect(result.stock).toBe(5);
    expect(normalize({ variantStock: [] }).stock).toBe(0);
  });

  it('sin características o sin separar stock usa el stock de siempre', () => {
    expect(normalize({ characteristics: [] })).toEqual({ stock: 9 });
    expect(
      normalize({
        characteristics: [
          {
            characteristicId: 'tela',
            optionIds: ['peinado'],
            separatesStock: true,
          },
        ],
      }),
    ).toMatchObject({ stock: 9 });
  });

  it.each([
    [{ composite: true }, /combo/],
    [
      {
        characteristics: [
          { characteristicId: 'x', optionIds: ['a'], separatesStock: true },
        ],
      },
      /no existe/,
    ],
    [{ characteristics: [{ ...config[0], optionIds: [] }] }, /al menos una/],
    [
      { characteristics: [{ ...config[0], optionIds: ['M', 'M'] }] },
      /repetidas/,
    ],
    [{ characteristics: [{ ...config[0], optionIds: ['XXL'] }] }, /no existe/],
    [{ variantStock: [cell('S', 1)] }, /no coincide/],
    [{ variantStock: [cell('M', 1.5)] }, /entero/],
    [
      {
        variantPrices: [
          {
            options: [{ characteristicId: 'talle', optionIds: ['XL'] }],
            price: 0,
          },
        ],
      },
      /mayor a 0/,
    ],
    [
      {
        variantPrices: [
          {
            options: [{ characteristicId: 'talle', optionIds: ['S'] }],
            price: 5,
          },
        ],
      },
      /no están marcadas/,
    ],
  ])('rechaza configuraciones inválidas %#', (extra, message) => {
    expect(() => normalize(extra)).toThrow(message);
  });

  it('al sacar opciones su stock no se guarda, salvo que estén pedidas', () => {
    const previous = {
      characteristics: config,
      variantStock: [cell('M', 2), cell('XL', 1)],
      stock: 3,
    };
    const without = [{ ...config[0], optionIds: ['M'] }, config[1]];
    expect(normalize({ characteristics: without, previous })).toMatchObject({
      stock: 2,
      variantStock: [cell('M', 2)],
    });
    expect(normalize({ characteristics: [], previous, plainStock: 3 })).toEqual(
      { stock: 0 },
    );
    expect(
      normalize({
        characteristics: [],
        previous,
        plainStock: 7,
        plainStockSent: true,
      }),
    ).toEqual({ stock: 7 });
    // Dejar de separar stock no saca nada.
    expect(
      normalize({
        characteristics: config.map((item) => ({
          ...item,
          separatesStock: false,
        })),
        previous,
      }),
    ).toMatchObject({ stock: 3 });
    expect(() =>
      normalize({
        characteristics: without,
        previous,
        openSelections: [pick('XL')],
      }),
    ).toThrow(/«XL»: está en pedidos abiertos/);
  });

  it('al empezar a separar stock no pierde las unidades que había', () => {
    expect(
      normalize({ previous: { characteristics: [], stock: 4 } }),
    ).toMatchObject({ stock: 4, variantStock: [cell('M', 4)] });
  });

  it('cobra la excepción con más entradas; si empatan, la primera', () => {
    const product = {
      price: 20000,
      discountAmount: 1000,
      variantPrices: [
        {
          options: [{ characteristicId: 'talle', optionIds: ['XL'] }],
          price: 23000,
        },
        {
          options: [{ characteristicId: 'talle', optionIds: ['XL'] }],
          price: 99,
        },
        {
          options: [
            { characteristicId: 'talle', optionIds: ['XL'] },
            { characteristicId: 'color', optionIds: ['negro'] },
          ],
          price: 25000,
        },
      ],
    };
    expect(priceForSelection(product, pick('M'))).toBe(20000);
    expect(priceForSelection(product, pick('XL'))).toBe(25000);
    expect(
      priceForSelection(product, [
        { characteristicId: 'talle', optionId: 'XL' },
      ]),
    ).toBe(23000);
    expect(salePriceForSelection(product, pick('XL'))).toBe(24000);
  });

  it('completa la única opción, pide las demás y saca la foto', () => {
    const product = { name: 'Remera Messi', characteristics: config };
    const selection = resolveSelection(
      product,
      [{ characteristicId: 'talle', optionId: 'M' }],
      context,
      1,
    );
    expect(selection).toEqual([
      { characteristicId: 'talle', optionId: 'M', name: 'Talle', label: 'M' },
      {
        characteristicId: 'color',
        optionId: 'negro',
        name: 'Color',
        label: 'Negro',
      },
    ]);
    expect(
      lineDisplayName({
        productName: 'Remera Messi',
        characteristics: selection,
      }),
    ).toBe('Remera Messi · M · Negro');
    expect(() => resolveSelection(product, [], context, 2)).toThrow(
      'Línea 2: elegí talle de «Remera Messi»',
    );
    expect(() => resolveSelection(product, pick('S'), context, 1)).toThrow(
      /no se vende/,
    );
  });

  it('guarda lo elegido en el orden de Ajustes, con Color al final', () => {
    const selection = resolveSelection(
      {
        name: 'Remera',
        characteristics: [
          config[1],
          { ...config[2], optionIds: ['peinado'] },
          { ...config[0], optionIds: ['M'] },
        ],
      },
      [],
      {
        ...context,
        characteristics: context.characteristics.map((item) => ({
          ...item,
          chosenOnSale: true,
        })),
      },
      1,
    );
    expect(selection?.map((item) => item.label)).toEqual([
      'M',
      'peinado',
      'Negro',
    ]);
  });

  it('mueve la celda elegida; sin elección usa las disponibles en orden', () => {
    const product: VariantProduct = {
      characteristics: config,
      variantStock: [cell('M', 2), cell('XL', 3)],
      stock: 5,
    };
    moveStock(product, pick('XL'), -1, context);
    expect(product).toMatchObject({
      stock: 4,
      variantStock: [cell('M', 2), cell('XL', 2)],
    });
    moveStock(product, undefined, -2, context, [
      { selection: pick('M'), quantity: 1 },
    ]);
    expect(product).toMatchObject({
      stock: 2,
      variantStock: [cell('M', 1), cell('XL', 1)],
    });
  });

  it('reparte las reservas sin elección por celda', () => {
    const rows = variantAvailability(
      {
        characteristics: config,
        variantStock: [cell('M', 2), cell('XL', 3)],
        stock: 5,
      },
      context,
      [{ quantity: 3 }, { selection: pick('M'), quantity: 1 }],
    );
    expect(rows.map((row) => [row.reserved, row.available])).toEqual([
      [2, 0],
      [2, 1],
    ]);
  });
});
