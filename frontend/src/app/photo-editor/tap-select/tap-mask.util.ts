/**
 * De las máscaras del modelo (256 × 256) a una pieza en píxeles de la foto, con
 * el borde refinado según los colores de la foto original.
 */
import { Drawable } from '../photo-composition.util';
import type { PieceMask, Point, StrokeMode } from '../photo-corrections.util';
import { createCanvas } from '../photo-files.util';
import { TapMasks } from './tap-selector';

/** Una máscara más grande gana si su puntaje queda así de cerca del mejor. */
const SCORE_MARGIN = 0.05;
/** Las piezas más grandes se refinan achicadas. */
const MAX_PIXELS = 900_000;
/** Distancia RGB entre pieza y fondo a partir de la cual manda el color. */
const CONTRAST = 60;
/** Cuánto se empareja el borde, en celdas del modelo. */
const SMOOTHING = 0.6;
/** Parte del marco de la foto desde la que una máscara cuenta como fondo. */
const BACKGROUND_FRAME = 0.35;
/** Al recuperar, solo se limpia alrededor lo que es casi igual al fondo. */
const BACKGROUND_NEAR = 30;

/** La parte de la máscara elegida que toca el punto, en celdas del modelo. */
export interface CoarsePiece {
  readonly index: number;
  /** 1 = parte de la pieza. */
  readonly cells: Uint8Array;
  readonly left: number;
  readonly top: number;
  readonly right: number;
  readonly bottom: number;
}

/** Celdas del modelo que ocupa la foto (el resto es relleno). */
function validArea(masks: TapMasks, size: { width: number; height: number }) {
  return {
    columns: Math.min(masks.side, Math.ceil(size.width * masks.scale)),
    rows: Math.min(masks.side, Math.ceil(size.height * masks.scale)),
  };
}

/** La de mejor puntaje, salvo que una más grande esté casi igual de bien. */
export function chooseMask(
  masks: TapMasks,
  size: { width: number; height: number },
): number {
  const { columns, rows } = validArea(masks, size);
  const areas = masks.scores.map((_, k) => {
    const offset = k * masks.side * masks.side;
    let area = 0;
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        if (masks.data[offset + y * masks.side + x] > 0) area++;
      }
    }
    return area;
  });
  const best = Math.max(...masks.scores);
  let chosen = masks.scores.indexOf(best);
  masks.scores.forEach((score, k) => {
    if (best - score <= SCORE_MARGIN && areas[k] > areas[chosen]) chosen = k;
  });
  return chosen;
}

/** Ocupa buena parte del marco de la foto: es el fondo, no una pieza. */
export function isBackground(
  piece: CoarsePiece,
  masks: TapMasks,
  size: { width: number; height: number },
): boolean {
  const { columns, rows } = validArea(masks, size);
  const at = (x: number, y: number) => piece.cells[y * masks.side + x];
  let touched = 0;
  for (let x = 0; x < columns; x++) touched += at(x, 0) + at(x, rows - 1);
  for (let y = 0; y < rows; y++) touched += at(0, y) + at(columns - 1, y);
  return touched >= 2 * (columns + rows) * BACKGROUND_FRAME;
}

/** Solo lo unido al punto tocado; `null` si ahí no hay pieza. */
export function coarsePiece(
  masks: TapMasks,
  size: { width: number; height: number },
  point: Point,
): CoarsePiece | null {
  const index = chooseMask(masks, size);
  const { columns, rows } = validArea(masks, size);
  const offset = index * masks.side * masks.side;
  const on = (x: number, y: number) =>
    masks.data[offset + y * masks.side + x] > 0;
  const start = nearest(
    Math.floor(point.x * masks.scale),
    Math.floor(point.y * masks.scale),
    columns,
    rows,
    on,
  );
  if (start === null) return null;

  const cells = new Uint8Array(masks.side * masks.side);
  let [left, right, top, bottom] = [masks.side, 0, masks.side, 0];
  const queue = [start];
  cells[start[1] * masks.side + start[0]] = 1;
  for (let next = 0; next < queue.length; next++) {
    const [x, y] = queue[next];
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
    for (let ny = Math.max(0, y - 1); ny <= Math.min(rows - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(columns - 1, x + 1); nx++) {
        if (cells[ny * masks.side + nx] || !on(nx, ny)) continue;
        cells[ny * masks.side + nx] = 1;
        queue.push([nx, ny]);
      }
    }
  }
  return { index, cells, left, top, right, bottom };
}

/** La celda marcada más cercana al toque, a lo sumo dos celdas al lado. */
function nearest(
  x: number,
  y: number,
  columns: number,
  rows: number,
  on: (x: number, y: number) => boolean,
): [number, number] | null {
  for (let reach = 0; reach <= 2; reach++) {
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const [cx, cy] = [x + dx, y + dy];
        if (cx >= 0 && cy >= 0 && cx < columns && cy < rows && on(cx, cy)) {
          return [cx, cy];
        }
      }
    }
  }
  return null;
}

/** La pieza en píxeles de la foto, lista para recuperar o quitar. */
export function pieceAt(
  source: Drawable,
  masks: TapMasks,
  point: Point,
  mode: StrokeMode,
): PieceMask | null {
  const size = source as { width: number; height: number };
  const coarse = coarsePiece(masks, size, point);
  if (!coarse) return null;

  /** Píxeles de foto por celda del modelo. */
  const cell = 1 / masks.scale;
  const pad = Math.ceil(cell * 3) + 4;
  const x = Math.max(0, Math.floor(coarse.left * cell) - pad);
  const y = Math.max(0, Math.floor(coarse.top * cell) - pad);
  const width = Math.min(size.width, Math.ceil((coarse.right + 1) * cell) + pad) - x;
  const height = Math.min(size.height, Math.ceil((coarse.bottom + 1) * cell) + pad) - y;
  if (width <= 0 || height <= 0) return null;

  const shrink = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
  const columns = Math.max(1, Math.round(width * shrink));
  const rows = Math.max(1, Math.round(height * shrink));
  const canvas = createCanvas({ width: columns, height: rows });
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, x, y, width, height, 0, 0, columns, rows);
  const pixels = ctx.getImageData(0, 0, columns, rows).data;
  canvas.width = canvas.height = 0;

  const { prob, near } = upsample(masks, coarse, x, y, width / columns, height / rows, columns, rows);
  // Franja dudosa: algo más de una celda a cada lado del borde.
  const band = Math.max(2, Math.round(cell * shrink * 1.25));
  const { alpha, clear } = refine(
    pixels,
    prob,
    near,
    columns,
    rows,
    band,
    Math.max(1, Math.round(cell * shrink * SMOOTHING)),
  );
  const tap = {
    x: Math.round((point.x - x) * (columns / width)),
    y: Math.round((point.y - y) * (rows / height)),
  };
  if (!keepConnected(alpha, columns, rows, tap, band * 2)) return null;

  return {
    x,
    y,
    width,
    height,
    columns,
    rows,
    // Al quitar sale apenas de más, para que no quede un reborde.
    alpha:
      mode === 'erase'
        ? dilate(alpha, columns, rows, Math.max(1, Math.round(cell * shrink * 0.6)))
        : alpha,
    clear: mode === 'keep' ? aroundOnly(clear, alpha, columns, rows, band) : null,
  };
}

/** Máscara del modelo ampliada: probabilidad y si cae cerca de la pieza tocada. */
function upsample(
  masks: TapMasks,
  { index, cells }: CoarsePiece,
  x: number,
  y: number,
  stepX: number,
  stepY: number,
  columns: number,
  rows: number,
): { prob: Float32Array; near: Uint8Array } {
  const { side, scale, data } = masks;
  const offset = index * side * side;
  const prob = new Float32Array(columns * rows);
  const near = new Uint8Array(columns * rows);
  const clamp = (v: number) => Math.max(0, Math.min(side - 1.001, v));
  // Dos celdas de margen: el borde real puede caer fuera de la máscara.
  const around = grow(cells, side, 2);
  for (let j = 0; j < rows; j++) {
    const v = clamp((y + (j + 0.5) * stepY) * scale - 0.5);
    const b = Math.floor(v);
    const q = v - b;
    for (let i = 0; i < columns; i++) {
      const u = clamp((x + (i + 0.5) * stepX) * scale - 0.5);
      const a = Math.floor(u);
      const s = u - a;
      const at = offset + b * side + a;
      const logit =
        (data[at] * (1 - s) + data[at + 1] * s) * (1 - q) +
        (data[at + side] * (1 - s) + data[at + side + 1] * s) * q;
      const n = j * columns + i;
      // Lo que no está unido al toque se descarta antes de refinar.
      const close = around[Math.round(v) * side + Math.round(u)];
      near[n] = close;
      prob[n] = close ? 1 / (1 + Math.exp(-logit)) : 0;
    }
  }
  return { prob, near };
}

function grow(cells: Uint8Array, side: number, r: number): Uint8Array {
  const out = new Uint8Array(cells.length);
  for (let i = 0; i < cells.length; i++) {
    if (!cells[i]) continue;
    const x = i % side;
    const y = (i - x) / side;
    for (let ny = Math.max(0, y - r); ny <= Math.min(side - 1, y + r); ny++) {
      out.fill(1, ny * side + Math.max(0, x - r), ny * side + Math.min(side - 1, x + r) + 1);
    }
  }
  return out;
}

/**
 * En la franja del borde cada píxel va con lo que se le parece: el color medio de
 * la pieza o el del fondo que tiene cerca.
 */
function refine(
  pixels: Uint8ClampedArray,
  prob: Float32Array,
  near: Uint8Array,
  columns: number,
  rows: number,
  band: number,
  smoothing: number,
): { alpha: Uint8ClampedArray; clear: Uint8ClampedArray } {
  const total = columns * rows;
  const inside = integral(columns, rows, 1, (i, out) => (out[0] = prob[i] > 0.5 ? 1 : 0));
  const full = (2 * band + 1) ** 2;
  const sure = new Int8Array(total);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const box = window(x, y, band, columns, rows);
      const count = sum(inside, box, columns, 1, 0);
      const area = (box.x1 - box.x0) * (box.y1 - box.y0);
      if (count === area && area > full / 4) sure[y * columns + x] = 1;
      else if (count === 0) sure[y * columns + x] = -1;
    }
  }
  const means = (kind: 1 | -1) =>
    integral(columns, rows, 4, (i, out) => {
      const use = sure[i] === kind && pixels[i * 4 + 3] >= 8 ? 1 : 0;
      out[0] = use;
      out[1] = use * pixels[i * 4];
      out[2] = use * pixels[i * 4 + 1];
      out[3] = use * pixels[i * 4 + 2];
    });
  const front = means(1);
  const back = means(-1);
  const reach = band * 3 + 2;

  const alpha = new Uint8ClampedArray(total);
  const clear = new Uint8ClampedArray(total);
  const edge = new Float32Array(total);
  const toBacks = new Float32Array(total).fill(Infinity);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const i = y * columns + x;
      if (sure[i] === 1) {
        edge[i] = 1;
        continue;
      }
      const box = window(x, y, reach, columns, rows);
      const nb = sum(back, box, columns, 4, 0);
      const nf = sum(front, box, columns, 4, 0);
      let value = prob[i];
      let toBack = Infinity;
      if (nb) {
        const distance = (sums: Float64Array, count: number) =>
          Math.hypot(
            pixels[i * 4] - sum(sums, box, columns, 4, 1) / count,
            pixels[i * 4 + 1] - sum(sums, box, columns, 4, 2) / count,
            pixels[i * 4 + 2] - sum(sums, box, columns, 4, 3) / count,
          );
        toBack = distance(back, nb);
        if (nf && sure[i] === 0 && near[i]) {
          const toFront = distance(front, nf);
          const contrast = Math.hypot(
            ...[1, 2, 3].map(
              (c) => sum(front, box, columns, 4, c) / nf - sum(back, box, columns, 4, c) / nb,
            ),
          );
          const weight = Math.min(1, contrast / CONTRAST);
          value = weight * (toBack / (toFront + toBack || 1)) + (1 - weight) * value;
        }
      }
      if (sure[i] === 0) edge[i] = value;
      toBacks[i] = toBack;
    }
  }
  // Emparejado: el borde sale como una línea, sin mordiscos ni puntitas.
  const smooth = blur(blur(edge, columns, rows, smoothing), columns, rows, smoothing);
  for (let i = 0; i < total; i++) {
    const t = Math.max(0, Math.min(1, (smooth[i] - 0.42) / 0.26));
    alpha[i] = 255 * t * t * (3 - 2 * t);
    if (alpha[i] < 128 && toBacks[i] < BACKGROUND_NEAR) clear[i] = 255;
  }
  return { alpha, clear };
}

/** Promedio en un cuadrado de radio `r`; cerca del borde de la foto, solo lo que hay. */
export function blur(
  values: Float32Array,
  columns: number,
  rows: number,
  r: number,
): Float32Array {
  const table = integral(columns, rows, 1, (i, out) => (out[0] = values[i]));
  const out = new Float32Array(values.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      const box = window(x, y, r, columns, rows);
      const area = (box.x1 - box.x0) * (box.y1 - box.y0);
      out[y * columns + x] = sum(table, box, columns, 1, 0) / area;
    }
  }
  return out;
}

function window(x: number, y: number, r: number, columns: number, rows: number) {
  return {
    x0: Math.max(0, x - r),
    y0: Math.max(0, y - r),
    x1: Math.min(columns, x + r + 1),
    y1: Math.min(rows, y + r + 1),
  };
}

/** Sumas acumuladas de `channels` valores por píxel. */
function integral(
  columns: number,
  rows: number,
  channels: number,
  value: (i: number, out: number[]) => void,
): Float64Array {
  const stride = (columns + 1) * channels;
  const out = new Float64Array(stride * (rows + 1));
  const current = new Array<number>(channels).fill(0);
  const row = new Array<number>(channels);
  for (let y = 0; y < rows; y++) {
    row.fill(0);
    for (let x = 0; x < columns; x++) {
      value(y * columns + x, current);
      const at = (y + 1) * stride + (x + 1) * channels;
      for (let c = 0; c < channels; c++) {
        row[c] += current[c];
        out[at + c] = out[at - stride + c] + row[c];
      }
    }
  }
  return out;
}

function sum(
  table: Float64Array,
  { x0, y0, x1, y1 }: { x0: number; y0: number; x1: number; y1: number },
  columns: number,
  channels: number,
  c: number,
): number {
  const stride = (columns + 1) * channels;
  return (
    table[y1 * stride + x1 * channels + c] -
    table[y0 * stride + x1 * channels + c] -
    table[y1 * stride + x0 * channels + c] +
    table[y0 * stride + x0 * channels + c]
  );
}

/** Deja solo lo unido al toque (y su borde suave). `false` si no queda nada. */
export function keepConnected(
  alpha: Uint8ClampedArray,
  columns: number,
  rows: number,
  tap: Point,
  reach: number,
): boolean {
  let start = -1;
  let closest = Infinity;
  for (let y = Math.max(0, tap.y - reach); y <= Math.min(rows - 1, tap.y + reach); y++) {
    for (let x = Math.max(0, tap.x - reach); x <= Math.min(columns - 1, tap.x + reach); x++) {
      const d = (x - tap.x) ** 2 + (y - tap.y) ** 2;
      if (d < closest && alpha[y * columns + x] >= 128) {
        closest = d;
        start = y * columns + x;
      }
    }
  }
  if (start < 0) return false;

  const seen = new Uint8Array(alpha.length);
  const queue = [start];
  seen[start] = 1;
  for (let next = 0; next < queue.length; next++) {
    const x = queue[next] % columns;
    const y = (queue[next] - x) / columns;
    for (let ny = Math.max(0, y - 1); ny <= Math.min(rows - 1, y + 1); ny++) {
      for (let nx = Math.max(0, x - 1); nx <= Math.min(columns - 1, x + 1); nx++) {
        const n = ny * columns + nx;
        if (seen[n] || !alpha[n]) continue;
        // El borde suave entra, pero no sirve de puente.
        seen[n] = alpha[n] >= 128 ? 1 : 2;
        if (seen[n] === 1) queue.push(n);
      }
    }
  }
  for (let i = 0; i < alpha.length; i++) if (!seen[i]) alpha[i] = 0;
  return true;
}

/** Máximo en un cuadrado de radio `r`. */
function dilate(
  mask: Uint8ClampedArray,
  columns: number,
  rows: number,
  r: number,
): Uint8ClampedArray {
  const pass = (input: Uint8ClampedArray, horizontal: boolean) => {
    const out = new Uint8ClampedArray(input.length);
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < columns; x++) {
        let best = 0;
        for (let d = -r; d <= r; d++) {
          const nx = horizontal ? x + d : x;
          const ny = horizontal ? y : y + d;
          if (nx < 0 || ny < 0 || nx >= columns || ny >= rows) continue;
          best = Math.max(best, input[ny * columns + nx]);
        }
        out[y * columns + x] = best;
      }
    }
    return out;
  };
  return pass(pass(mask, true), false);
}

/** El fondo a limpiar, solo pegado a la pieza. */
function aroundOnly(
  clear: Uint8ClampedArray,
  alpha: Uint8ClampedArray,
  columns: number,
  rows: number,
  band: number,
): Uint8ClampedArray {
  const ring = dilate(alpha, columns, rows, band);
  for (let i = 0; i < clear.length; i++) if (ring[i] < 128) clear[i] = 0;
  return clear;
}
