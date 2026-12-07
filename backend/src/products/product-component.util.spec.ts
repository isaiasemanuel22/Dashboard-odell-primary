import { normalizeProductComponents } from './product-component.util';

describe('normalizeProductComponents', () => {
  const catalog = [
    { id: 'prod-7', name: 'Base árbol de equilibrio' },
    { id: 'prod-8', name: 'Tablero árbol de equilibrio' },
    { id: 'prod-9', name: 'Pieza juego árbol' },
  ];

  it('preserva el formato estándar', () => {
    expect(
      normalizeProductComponents([{ productId: 'prod-7', quantity: 2 }]),
    ).toEqual([{ productId: 'prod-7', quantity: 2, colorId: 'indistinto' }]);
  });

  it('acepta ids sueltos como strings', () => {
    expect(normalizeProductComponents(['prod-7', 'prod-8'])).toEqual([
      { productId: 'prod-7', quantity: 1, colorId: 'indistinto' },
      { productId: 'prod-8', quantity: 1, colorId: 'indistinto' },
    ]);
  });

  it('acepta alias legacy id/qty', () => {
    expect(normalizeProductComponents([{ id: 'prod-9', qty: 28 }])).toEqual([
      { productId: 'prod-9', quantity: 28, colorId: 'indistinto' },
    ]);
  });

  it('convierte mapas productId → cantidad', () => {
    expect(
      normalizeProductComponents({
        'prod-7': 1,
        'prod-8': 2,
      }),
    ).toEqual([
      { productId: 'prod-7', quantity: 1, colorId: 'indistinto' },
      { productId: 'prod-8', quantity: 2, colorId: 'indistinto' },
    ]);
  });

  it('resuelve piezas legacy guardadas solo con nombre', () => {
    expect(
      normalizeProductComponents(
        [
          { name: 'Base árbol de equilibrio', quantity: 1 },
          { name: 'Tablero árbol de equilibrio', quantity: 1 },
          { name: 'Pieza juego árbol', quantity: 28 },
        ],
        catalog,
      ),
    ).toEqual([
      { productId: 'prod-7', quantity: 1, colorId: 'indistinto' },
      { productId: 'prod-8', quantity: 1, colorId: 'indistinto' },
      { productId: 'prod-9', quantity: 28, colorId: 'indistinto' },
    ]);
  });

  it('acepta product como id de pieza', () => {
    expect(
      normalizeProductComponents([{ product: 'prod-7', quantity: 2 }]),
    ).toEqual([{ productId: 'prod-7', quantity: 2, colorId: 'indistinto' }]);
  });
});

describe('marginPercent de la pieza (§16.6)', () => {
  it('conserva un número finito 0–999 y descarta el resto', () => {
    const result = normalizeProductComponents([
      { productId: 'a', quantity: 1, marginPercent: 40 },
      { productId: 'b', quantity: 1, marginPercent: 0 },
      { productId: 'c', quantity: 1, marginPercent: 1500 },
      { productId: 'd', quantity: 1, marginPercent: '30' },
      { productId: 'e', quantity: 1, marginPercent: null },
    ]);
    expect(result.map((item) => item.marginPercent)).toEqual([
      40,
      0,
      undefined,
      undefined,
      undefined,
    ]);
  });
});
