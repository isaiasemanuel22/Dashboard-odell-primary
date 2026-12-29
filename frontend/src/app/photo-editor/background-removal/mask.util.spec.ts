import { cleanMask } from './mask.util';

const SIDE = 200;

/** Máscara con rectángulos [x, y, lado, valor] sobre fondo 0. */
function mask(...squares: [number, number, number, number][]): Float32Array {
  const raw = new Float32Array(SIDE * SIDE);
  for (const [x, y, side, value] of squares) {
    for (let row = y; row < y + side; row++) {
      raw.fill(value, row * SIDE + x, row * SIDE + x + side);
    }
  }
  return raw;
}

const at = (alpha: Uint8ClampedArray, x: number, y: number) => alpha[y * SIDE + x];

describe('limpieza de la máscara', () => {
  it('normaliza y aplica la curva entre 0,2 y 0,8', () => {
    const { alpha, empty } = cleanMask(
      mask([0, 0, 40, 0.9], [50, 0, 40, 0.45], [100, 0, 40, 0.1]),
      SIDE,
      SIDE,
    );
    expect(empty).toBeFalse();
    expect(at(alpha, 10, 10)).toBe(255);
    expect(at(alpha, 60, 10)).toBeGreaterThan(110);
    expect(at(alpha, 60, 10)).toBeLessThan(145);
    expect(at(alpha, 110, 10)).toBe(0);
    expect(at(alpha, 180, 180)).toBe(0);
  });

  it('borra manchitas sueltas y conserva las piezas chicas', () => {
    // Área 40 000: el umbral es 8 píxeles.
    const { alpha } = cleanMask(
      mask([10, 10, 60, 1], [150, 150, 2, 1], [120, 20, 6, 1], [70, 70, 1, 1]),
      SIDE,
      SIDE,
    );
    expect(at(alpha, 150, 150)).toBe(0);
    expect(at(alpha, 122, 22)).toBe(255);
    expect(at(alpha, 20, 20)).toBe(255);
    // Pegada en diagonal a la pieza grande: es parte de ella.
    expect(at(alpha, 70, 70)).toBe(255);
  });

  it('avisa cuando no queda casi nada', () => {
    expect(cleanMask(mask(), SIDE, SIDE).empty).toBeTrue();
    expect(cleanMask(mask([0, 0, 3, 1]), SIDE, SIDE).empty).toBeTrue();
  });
});
