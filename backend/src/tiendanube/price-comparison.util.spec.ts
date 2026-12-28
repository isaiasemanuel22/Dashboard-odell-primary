import {
  ComparableProduct,
  comparePrices,
  normalizeProductName,
} from './price-comparison.util';
import type { TiendanubeProduct, TiendanubeVariant } from './tiendanube.client';

function odell(
  id: string,
  name: string,
  price: number,
  extra: Partial<ComparableProduct> = {},
): ComparableProduct {
  return { id, name, price, published: true, ...extra };
}

function store(
  id: number,
  name: string,
  ...variants: Array<Omit<TiendanubeVariant, 'id'>>
): TiendanubeProduct {
  return {
    id,
    name: { es: name },
    published: true,
    variants: variants.map((variant, index) => ({ id: index, ...variant })),
  };
}

describe('comparePrices', () => {
  it('marca igual y distinto, con la diferencia', () => {
    const { rows, summary } = comparePrices(
      [odell('a', 'Taza', 1500), odell('b', 'Vaso', 1000)],
      [
        store(1, 'Taza', { price: '1500.00' }),
        store(2, 'Vaso', { price: '1200.00' }),
      ],
    );
    expect(rows).toEqual([
      expect.objectContaining({
        status: 'different',
        odellProductId: 'b',
        storeProductId: 2,
        odellPrice: 1000,
        storePriceMin: 1200,
        storePriceMax: 1200,
        storePublished: true,
        difference: 200,
      }),
      expect.objectContaining({ status: 'equal', difference: 0 }),
    ]);
    expect(summary).toEqual({
      matched: 2,
      different: 1,
      onlyInOdell: 0,
      onlyInStore: 0,
      ambiguous: 0,
    });
  });

  it('usa el precio de Odell con su descuento y el promocional de la tienda', () => {
    const { rows } = comparePrices(
      [odell('a', 'Taza', 2000, { discountPercent: 10 })],
      [store(1, 'Taza', { price: '2000.00', promotional_price: '1800.00' })],
    );
    expect(rows[0]).toMatchObject({ status: 'equal', odellPrice: 1800 });
  });

  it('ignora un promocional en cero', () => {
    const { rows } = comparePrices(
      [odell('a', 'Taza', 2000)],
      [store(1, 'Taza', { price: '2000.00', promotional_price: '0.00' })],
    );
    expect(rows[0].status).toBe('equal');
  });

  it('es distinto si alguna variante difiere y toma la más alejada', () => {
    const { rows } = comparePrices(
      [odell('a', 'Remera', 1000)],
      [
        store(
          1,
          'Remera',
          { price: '1000.00' },
          { price: '700.00' },
          { price: '1100.00' },
          { price: null },
        ),
      ],
    );
    expect(rows[0]).toMatchObject({
      status: 'different',
      storePriceMin: 700,
      storePriceMax: 1100,
      difference: -300,
    });
  });

  it('marca sin precio cuando ninguna variante lo tiene', () => {
    const { rows, summary } = comparePrices(
      [odell('a', 'Busto', 5000)],
      [store(1, 'Busto', { price: null }, { price: null })],
    );
    expect(rows[0]).toMatchObject({
      status: 'no_price',
      storePriceMin: null,
      difference: null,
    });
    expect(summary.matched).toBe(1);
  });

  it('empareja sin tildes, mayúsculas ni espacios repetidos, pero respeta la ñ', () => {
    expect(normalizeProductName('  Lámpara   LUNA ')).toBe('lampara luna');
    expect(normalizeProductName('Muñeco')).toBe('muñeco');
    const { summary } = comparePrices(
      [odell('a', 'Lámpara  Luna', 100), odell('b', 'Año', 100)],
      [
        store(1, 'LAMPARA LUNA', { price: '100' }),
        store(2, 'Ano', { price: '100' }),
      ],
    );
    expect(summary).toMatchObject({
      matched: 1,
      onlyInOdell: 1,
      onlyInStore: 1,
    });
  });

  it('no empareja nombres parecidos', () => {
    const { summary } = comparePrices(
      [odell('a', 'Taza', 100)],
      [store(1, 'Taza grande', { price: '100' })],
    );
    expect(summary).toMatchObject({ matched: 0 });
  });

  it('marca ambiguo un nombre repetido en cualquiera de los lados', () => {
    const { rows, summary } = comparePrices(
      [
        odell('a', 'Taza', 100),
        odell('b', 'taza', 200),
        odell('c', 'Vaso', 100),
      ],
      [
        store(1, 'Taza', { price: '100' }),
        store(2, 'Vaso', { price: '100' }),
        store(3, 'VASO', { price: '100' }),
        store(4, 'Mate', { price: '100' }),
        store(5, 'Mate', { price: '100' }),
      ],
    );
    expect(summary).toMatchObject({ matched: 0, ambiguous: 3 });
    expect(rows.every((row) => row.status === 'ambiguous')).toBe(true);
    expect(rows[0].storeProductId).toBeNull();
  });

  it('lista lo que está en un solo lado y omite los internos de Odell', () => {
    const { rows, summary } = comparePrices(
      [
        odell('a', 'Solo Odell', 100),
        odell('b', 'Pieza interna', 100, { published: false }),
      ],
      [{ ...store(1, 'Solo tienda', { price: '300' }), published: false }],
    );
    expect(rows).toEqual([
      expect.objectContaining({
        status: 'only_odell',
        odellProductId: 'a',
        odellPrice: 100,
      }),
      expect.objectContaining({
        status: 'only_store',
        storeProductId: 1,
        storePriceMin: 300,
        storePublished: false,
      }),
    ]);
    expect(summary).toMatchObject({ onlyInOdell: 1, onlyInStore: 1 });
  });

  it('ordena por estado y las distintas por mayor diferencia absoluta', () => {
    const { rows } = comparePrices(
      [
        odell('e', 'Igual', 100),
        odell('o', 'Odell', 100),
        odell('n', 'Sin precio', 100),
        odell('d1', 'Poco', 100),
        odell('d2', 'Mucho', 1000),
        odell('r1', 'Repetido', 100),
        odell('r2', 'Repetido', 100),
      ],
      [
        store(1, 'Igual', { price: '100' }),
        store(2, 'Sin precio', { price: null }),
        store(3, 'Poco', { price: '110' }),
        store(4, 'Mucho', { price: '500' }),
        store(5, 'Tienda', { price: '1' }),
      ],
    );
    expect(rows.map((row) => row.name)).toEqual([
      'Mucho',
      'Poco',
      'Repetido',
      'Sin precio',
      'Odell',
      'Tienda',
      'Igual',
    ]);
  });
});
