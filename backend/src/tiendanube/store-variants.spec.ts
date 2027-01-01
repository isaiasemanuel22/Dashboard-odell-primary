import type { Product } from '../common/interfaces';
import {
  priceForSelection,
  type VariantContext,
} from '../products/product-variants.util';
import { comparePrices } from './price-comparison.util';
import {
  StoreVariantReader,
  storeVariantSelections,
} from './store-variants.util';
import type { TiendanubeProduct } from './tiendanube.client';

type Cell = [size: string, color: string, price: number, stock?: number];

const SIZES = ['S', 'M', 'L', 'XL', 'XXL'];

/** Como vienen de la tienda: talle y color, con precio promocional. */
function shirt(
  cells: Cell[],
  { colorFirst = false, name = 'Remera Messi' } = {},
): TiendanubeProduct {
  const sort = (size: string, color: string) =>
    (colorFirst ? [color, size] : [size, color]).map((es) => ({ es }));
  return {
    id: 1,
    name: { es: name },
    published: true,
    attributes: sort('Talle', 'Color'),
    variants: cells.map(([size, color, price, stock], index) => ({
      id: index + 1,
      price: String(price + 3000),
      promotional_price: String(price),
      stock: stock ?? null,
      values: sort(size, color),
    })),
  };
}

const grid = (price: (size: string, color: string) => number): Cell[] =>
  SIZES.flatMap((size) =>
    ['Blanco', 'Negro'].map((color): Cell => [size, color, price(size, color)]),
  );

const emptyContext = (): VariantContext => ({
  characteristics: [],
  colors: [
    { id: 'clr-1', name: 'Negro', hex: '#000000' },
    { id: 'clr-2', name: 'blanco', hex: '#FFFFFF' },
  ],
});

const sizeCharacteristic = (patch = {}) => ({
  id: 'chr-1',
  name: 'talle',
  options: [
    { id: 'opt-s', label: 's' },
    { id: 'opt-m', label: 'M' },
  ],
  forSupplies: true,
  forProducts: true,
  chosenOnSale: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  ...patch,
});

const reader = (context: VariantContext) =>
  new StoreVariantReader(
    context,
    (prefix, items) => `${prefix}-${items.length + 1}`,
    '2027-01-01T00:00:00.000Z',
  );

function read(product: TiendanubeProduct, context = emptyContext()) {
  const result = reader(context).read(product);
  if (!result.ok) throw new Error(result.message);
  return result;
}

describe('Talles y colores de la tienda (§29.6, §31)', () => {
  it('crea lo que falta en Ajustes y pone el color al final', () => {
    const context = emptyContext();
    const source = reader(context);
    const result = source.read(
      shirt(
        grid(() => 20000),
        { colorFirst: true },
      ),
    );
    expect(context.characteristics).toEqual([
      expect.objectContaining({
        name: 'Talle',
        forProducts: true,
        chosenOnSale: true,
      }),
    ]);
    expect(context.characteristics[0].options.map((o) => o.label)).toEqual(
      SIZES,
    );
    expect(source.addedNames()).toEqual(SIZES.map((size) => `Talle: ${size}`));
    expect(result).toMatchObject({
      ok: true,
      detail: 'Talle: S, M, L, XL, XXL · Color: Blanco, Negro',
      variants: {
        price: 20000,
        characteristics: [
          { characteristicId: 'chr-1', separatesStock: true },
          { characteristicId: 'color', optionIds: ['clr-2', 'clr-1'] },
        ],
        variantStock: [],
      },
    });
  });

  it('reusa las opciones de Ajustes aunque cambie la mayúscula', () => {
    const context = emptyContext();
    context.characteristics.push(sizeCharacteristic());
    const source = reader(context);
    source.read(shirt(grid(() => 1)));
    source.read(shirt(grid(() => 1)));
    expect(source.addedNames()).toEqual([
      'talle: L',
      'talle: XL',
      'talle: XXL',
    ]);
    expect(context.characteristics).toHaveLength(1);
    expect(context.characteristics[0].options.slice(0, 2)).toEqual([
      { id: 'opt-s', label: 's' },
      { id: 'opt-m', label: 'M' },
    ]);
  });

  const big = (size: string) => size.startsWith('X');
  it.each([
    ['por talle', (s: string) => (big(s) ? 23000 : 20000), 1],
    [
      'Cool Wolf',
      (s: string, c: string) =>
        big(s) || (s === 'L' && c === 'Negro') ? 23000 : 20000,
      2,
    ],
    [
      'Mickey',
      // El general es 23000: bajan S, M y L en blanco.
      (s: string, c: string) => (big(s) || c === 'Negro' ? 23000 : 20000),
      1,
    ],
    [
      'Enduro',
      (s: string, c: string) => (big(s) && c === 'Negro' ? 23000 : 20000),
      1,
    ],
    [
      'Deadpool',
      (s: string, c: string) =>
        (s === 'L' || s === 'XXL') && c === 'Negro' ? 20000 : 18000,
      1,
    ],
    [
      'todos distintos',
      (s: string, c: string) => 1000 * SIZES.indexOf(s) + c.length * 7 + 1,
      undefined,
    ],
  ])('cada combinación conserva su precio: %s', (_, price, entries) => {
    const context = emptyContext();
    const product = shirt(grid(price));
    const { variants } = read(product, context);
    const selections = storeVariantSelections(product, context)!;
    expect(
      selections.map((selection) => priceForSelection(variants, selection)),
    ).toEqual(grid(price).map((cell) => cell[2]));
    if (entries) expect(variants.variantPrices).toHaveLength(entries);
  });

  it('pasa el stock de cada combinación', () => {
    const { variants } = read(
      shirt([
        ['S', 'Blanco', 1, 3],
        ['S', 'Negro', 1, 0],
        ['M', 'Blanco', 1],
        ['M', 'Negro', 1, 2],
      ]),
    );
    expect(variants.variantStock.map((cell) => cell.quantity)).toEqual([3, 2]);
  });

  it.each<[string, TiendanubeProduct, VariantContext, RegExp]>([
    [
      'sin atributos',
      { ...shirt(grid(() => 1)), attributes: undefined },
      emptyContext(),
      /No se entiende/,
    ],
    [
      'combinaciones faltantes',
      shirt(grid(() => 1).slice(1)),
      emptyContext(),
      /faltan combinaciones/,
    ],
    [
      'variante sin precio',
      {
        ...shirt(grid(() => 1)),
        variants: shirt(grid(() => 1)).variants!.map((v, i) =>
          i ? v : { ...v, price: null, promotional_price: null },
        ),
      },
      emptyContext(),
      /no tiene precio/,
    ],
    [
      'color desconocido',
      shirt([
        ['S', 'Negro', 1],
        ['S', 'Camuflado', 1],
      ]),
      emptyContext(),
      /El color «Camuflado»/,
    ],
    [
      'Talle no es de productos',
      shirt(grid(() => 1)),
      {
        ...emptyContext(),
        characteristics: [sizeCharacteristic({ forProducts: false })],
      },
      /En Ajustes, marcá «talle»/,
    ],
  ])('%s: avisa y no cambia Ajustes', (_, product, context, message) => {
    const before = structuredClone(context);
    const result = reader(context).read(product);
    expect(result).toEqual({
      ok: false,
      message: expect.stringMatching(message) as string,
    });
    expect(context).toEqual(before);
  });

  describe('comparar precios', () => {
    const store = shirt(grid((s) => (big(s) ? 23000 : 20000)));
    const compare = (patch: Partial<Product> = {}) => {
      const context = emptyContext();
      const { variants } = read(store, context);
      const product = {
        id: 'prod-1',
        name: 'Remera Messi',
        published: true,
        ...variants,
        ...patch,
      } as Product;
      return comparePrices([product], [store], 'es', [], context).rows[0];
    };

    it('compara talle por talle', () => {
      expect(compare()).toMatchObject({ status: 'equal', difference: 0 });
    });

    it('muestra la variante más alejada', () => {
      expect(compare({ variantPrices: undefined })).toMatchObject({
        status: 'different',
        odellPrice: 20000,
        storePriceMin: 23000,
        storePriceMax: 23000,
        difference: 3000,
      });
    });
  });
});
