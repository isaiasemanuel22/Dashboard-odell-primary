import { isInSafeTriangle } from './safe-triangle';

describe('triángulo seguro', () => {
  const apex = { x: 200, y: 100 };
  const right = { left: 350, right: 550, top: 80, bottom: 200 };
  const left = { left: -150, right: 50, top: 80, bottom: 200 };

  it('a la derecha: la diagonal hacia el submenú queda adentro', () => {
    expect(isInSafeTriangle({ x: 250, y: 110 }, apex, right)).toBeTrue();
    expect(isInSafeTriangle({ x: 340, y: 195 }, apex, right)).toBeTrue();
    expect(isInSafeTriangle({ x: 340, y: 74 }, apex, right)).toBeTrue();
  });

  it('a la izquierda: igual, espejado', () => {
    expect(isInSafeTriangle({ x: 150, y: 110 }, apex, left)).toBeTrue();
    expect(isInSafeTriangle({ x: 250, y: 110 }, apex, left)).toBeFalse();
  });

  it('bajar derecho o alejarse queda afuera', () => {
    expect(isInSafeTriangle({ x: 200, y: 136 }, apex, right)).toBeFalse();
    expect(isInSafeTriangle({ x: 200, y: 136 }, apex, left)).toBeFalse();
    expect(isInSafeTriangle({ x: 150, y: 100 }, apex, right)).toBeFalse();
  });
});
