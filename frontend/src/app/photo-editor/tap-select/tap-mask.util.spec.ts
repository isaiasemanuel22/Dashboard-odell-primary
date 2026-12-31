import { createCanvas } from '../photo-files.util';
import { pieceAlphaAt } from '../photo-corrections.util';
import { chooseMask, coarsePiece, isBackground, pieceAt } from './tap-mask.util';
import { TapMasks } from './tap-selector';

const SIDE = 256;
const SIZE = { width: 256, height: 256 };

type Box = [x0: number, y0: number, x1: number, y1: number];

/** Tres máscaras hechas de rectángulos, en celdas (una celda = un píxel). */
function masks(boxes: Box[][], scores = [0.9, 0.5, 0.4]): TapMasks {
  const data = new Float32Array(3 * SIDE * SIDE).fill(-10);
  boxes.forEach((list, k) => {
    for (const [x0, y0, x1, y1] of list) {
      for (let y = y0; y < y1; y++) {
        data.fill(10, k * SIDE * SIDE + y * SIDE + x0, k * SIDE * SIDE + y * SIDE + x1);
      }
    }
  });
  return { data, scores, side: SIDE, scale: 1 };
}

describe('pieza tocada', () => {
  const small: Box = [10, 10, 20, 20];
  const big: Box = [10, 10, 60, 60];

  it('elige el mejor puntaje, salvo una más grande a 0,05 o menos', () => {
    expect(chooseMask(masks([[small], [big]], [0.9, 0.86, 0.1]), SIZE)).toBe(1);
    expect(chooseMask(masks([[small], [big]], [0.9, 0.84, 0.1]), SIZE)).toBe(0);
    expect(chooseMask(masks([[big], [small]], [0.86, 0.9, 0.1]), SIZE)).toBe(0);
  });

  it('se queda solo con lo unido al punto tocado', () => {
    const found = coarsePiece(masks([[small, [100, 100, 110, 110]]]), SIZE, { x: 15, y: 15 })!;
    expect(found.cells[15 * SIDE + 15]).toBe(1);
    expect(found.cells[105 * SIDE + 105]).toBe(0);
    expect([found.right, found.bottom]).toEqual([19, 19]);
  });

  it('distingue el fondo de una pieza cortada por el borde', () => {
    const check = (box: Box) => {
      const all = masks([[box]]);
      const point = { x: box[0] + 1, y: box[1] + 1 };
      return isBackground(coarsePiece(all, SIZE, point)!, all, SIZE);
    };
    expect(check([0, 100, 256, 256])).toBeTrue();
    expect(check([150, 150, 256, 200])).toBeFalse();
    expect(check(big)).toBeFalse();
  });

  it('empareja los mordiscos del borde', () => {
    const canvas = photo();
    const ctx = canvas.getContext('2d')!;
    // Un mordisco de 2 px del color del fondo en el borde de abajo.
    ctx.fillStyle = '#ddd';
    ctx.fillRect(70, 98, 2, 2);
    const piece = pieceAt(canvas, masks([[[40, 40, 100, 100]]]), { x: 60, y: 60 }, 'keep')!;
    expect(pieceAlphaAt(piece, { x: 70, y: 97 })).toBeGreaterThan(200);
    expect(pieceAlphaAt(piece, { x: 70, y: 104 })).toBe(0);
  });

  it('sin máscara en el punto no hay pieza', () => {
    expect(coarsePiece(masks([[small]]), SIZE, { x: 200, y: 200 })).toBeNull();
    expect(coarsePiece(masks([[]]), SIZE, { x: 15, y: 15 })).toBeNull();
  });

  /** Fondo gris claro y un cuadrado verde de 40 a 100. */
  function photo(): HTMLCanvasElement {
    const canvas = createCanvas(SIZE);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#ddd';
    ctx.fillRect(0, 0, 256, 256);
    ctx.fillStyle = '#0a0';
    ctx.fillRect(40, 40, 60, 60);
    return canvas;
  }

  it('el borde sigue a la foto aunque la máscara venga corrida', () => {
    // La máscara se pasa 2 px hacia el fondo y le faltan 2 del otro lado.
    const piece = pieceAt(photo(), masks([[[38, 40, 98, 100]]]), { x: 60, y: 60 }, 'keep')!;
    expect(pieceAlphaAt(piece, { x: 38, y: 70 })).toBeLessThan(20);
    expect(pieceAlphaAt(piece, { x: 41, y: 70 })).toBeGreaterThan(235);
    expect(pieceAlphaAt(piece, { x: 99, y: 70 })).toBeGreaterThan(235);
    expect(pieceAlphaAt(piece, { x: 102, y: 70 })).toBeLessThan(20);
  });

  it('al quitar sale apenas de más, para no dejar reborde', () => {
    const piece = pieceAt(photo(), masks([[[40, 40, 100, 100]]]), { x: 60, y: 60 }, 'erase')!;
    expect(pieceAlphaAt(piece, { x: 39, y: 70 })).toBeGreaterThan(250);
    expect(pieceAlphaAt(piece, { x: 36, y: 70 })).toBe(0);
    expect(piece.clear).toBeNull();
  });
});
