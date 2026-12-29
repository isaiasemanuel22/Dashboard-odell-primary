/**
 * Pincel «Seguir el borde»: de lo que abarca el trazo toma solo lo que tiene el
 * color de su centro y está unido a él. Determinista: mismo trazo, misma máscara.
 */
import { Drawable } from './photo-composition.util';
import type { Point, Stroke } from './photo-corrections.util';
import { createCanvas } from './photo-files.util';

/** Distancia de color (Lab) que todavía es «el mismo color». Más alto agarra más. */
const TOLERANCE = 14;
/** La luz pesa menos que el tono: las sombras del producto siguen contando. */
const LIGHT_WEIGHT = 0.5;
/** Parte central del pincel de donde se toman los colores. */
const CORE = 0.12;
/** Un color del centro cuenta si ocupa al menos esto (un roce al fondo no). */
const MIN_SHARE = 0.02;
const MAX_COLORS = 48;
/** Un hueco encerrado de hasta este lado (fracción del radio) se rellena. */
const HOLE = 0.3;
/** Las áreas más grandes se calculan achicadas. */
const MAX_PIXELS = 600_000;

export interface SmartMask {
  /** Rectángulo del trazo, en píxeles de la foto. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Tamaño en el que se calculó `alpha`. */
  readonly columns: number;
  readonly rows: number;
  readonly alpha: Uint8ClampedArray;
}

const cache = new WeakMap<Stroke, SmartMask | null>();
let scratch: HTMLCanvasElement | null = null;

/** La máscara del trazo terminado; `null` si cae fuera de la foto. */
export function smartMask(source: Drawable, stroke: Stroke): SmartMask | null {
  let mask = cache.get(stroke);
  if (mask === undefined) {
    mask = computeMask(source, stroke);
    cache.set(stroke, mask);
  }
  return mask;
}

function computeMask(
  source: Drawable,
  { mode, radius, points }: Stroke,
): SmartMask | null {
  const size = source as { width: number; height: number };
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const reach = radius + 3;
  const x = Math.max(
    0,
    Math.floor(xs.reduce((a, b) => Math.min(a, b)) - reach),
  );
  const y = Math.max(
    0,
    Math.floor(ys.reduce((a, b) => Math.min(a, b)) - reach),
  );
  const width =
    Math.min(
      size.width,
      Math.ceil(xs.reduce((a, b) => Math.max(a, b)) + reach),
    ) - x;
  const height =
    Math.min(
      size.height,
      Math.ceil(ys.reduce((a, b) => Math.max(a, b)) + reach),
    ) - y;
  if (width <= 0 || height <= 0) return null;

  const shrink = Math.min(1, Math.sqrt(MAX_PIXELS / (width * height)));
  const columns = Math.max(1, Math.round(width * shrink));
  const rows = Math.max(1, Math.round(height * shrink));
  scratch ??= createCanvas({ width: 1, height: 1 });
  scratch.width = columns;
  scratch.height = rows;
  const ctx = scratch.getContext('2d', { willReadFrequently: true })!;

  ctx.drawImage(source, x, y, width, height, 0, 0, columns, rows);
  const pixels = ctx.getImageData(0, 0, columns, rows).data;
  const footprint = (lineRadius: number): Uint8ClampedArray => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, columns, rows);
    const sx = columns / width;
    const sy = rows / height;
    ctx.setTransform(sx, 0, 0, sy, -x * sx, -y * sy);
    drawPath(ctx, points, lineRadius);
    return ctx.getImageData(0, 0, columns, rows).data;
  };
  const brush = footprint(radius);
  const core = footprint(Math.max(1.5 / shrink, radius * CORE));

  const total = columns * rows;
  const inside = new Uint8Array(total);
  const seeds: number[] = [];
  for (let i = 0; i < total; i++) {
    if (brush[i * 4 + 3] < 128) continue;
    inside[i] = 1;
    if (core[i * 4 + 3] >= 128 && pixels[i * 4 + 3] >= 8) seeds.push(i);
  }

  const selected = select(pixels, inside, seeds, columns, rows);
  const closed = close(selected, inside, columns, rows);
  fillHoles(
    closed,
    inside,
    columns,
    rows,
    Math.max(16, (radius * shrink * HOLE) ** 2),
  );
  scratch.width = 0;
  scratch.height = 0;
  // Al conservar el borde entra apenas (sin fondo pegado); al borrar, sale apenas.
  const alpha =
    mode === 'keep'
      ? soften(closed, columns, rows, 0.3)
      : soften(closed, columns, rows, 0);
  return { x, y, width, height, columns, rows, alpha };
}

/** El recorrido del pincel, con puntas redondas; un solo punto es un círculo. */
export function drawPath(
  ctx: CanvasRenderingContext2D,
  points: readonly Point[],
  radius: number,
): void {
  if (points.every((p) => p.x === points[0].x && p.y === points[0].y)) {
    ctx.beginPath();
    ctx.arc(points[0].x, points[0].y, radius, 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.lineWidth = radius * 2;
  ctx.beginPath();
  ctx.moveTo(points[0].x, points[0].y);
  for (const point of points) ctx.lineTo(point.x, point.y);
  ctx.stroke();
}

/** Lo que tiene un color del centro y está unido a él. */
function select(
  pixels: Uint8ClampedArray,
  inside: Uint8Array,
  seeds: readonly number[],
  columns: number,
  rows: number,
): Uint8Array {
  const palette = paletteOf(pixels, seeds);
  // Una vez por color (6 bits por canal): 0 sin mirar, 1 entra, 2 no entra.
  const known = new Uint8Array(1 << 18);
  const matches = (i: number): boolean => {
    const o = i * 4;
    if (pixels[o + 3] < 8) return false;
    const key =
      ((pixels[o] >> 2) << 12) |
      ((pixels[o + 1] >> 2) << 6) |
      (pixels[o + 2] >> 2);
    if (!known[key]) {
      const color = toLab(pixels[o], pixels[o + 1], pixels[o + 2]);
      known[key] = palette.some((p) => distance(p, color) <= TOLERANCE) ? 1 : 2;
    }
    return known[key] === 1;
  };

  const selected = new Uint8Array(columns * rows);
  const queue: number[] = [];
  const visit = (i: number) => {
    if (selected[i] || !inside[i] || !matches(i)) return;
    selected[i] = 1;
    queue.push(i);
  };
  seeds.forEach(visit);
  while (queue.length) eachNeighbour(queue.pop()!, columns, rows, visit);
  return selected;
}

type Lab = readonly [number, number, number];

/** Los colores del centro del trazo, de más a menos presentes. */
function paletteOf(pixels: Uint8ClampedArray, seeds: readonly number[]): Lab[] {
  const groups: { color: Lab; count: number }[] = [];
  for (const i of seeds) {
    const color = toLab(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]);
    const group = groups.find((g) => distance(g.color, color) < TOLERANCE / 3);
    if (group) group.count++;
    else if (groups.length < MAX_COLORS * 4) groups.push({ color, count: 1 });
  }
  groups.sort((a, b) => b.count - a.count);
  const min = Math.min(groups[0]?.count ?? 0, seeds.length * MIN_SHARE);
  return groups
    .filter((g) => g.count >= min)
    .slice(0, MAX_COLORS)
    .map((g) => g.color);
}

const LINEAR = Array.from({ length: 256 }, (_, v) => {
  const n = v / 255;
  return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
});

function toLab(red: number, green: number, blue: number): Lab {
  const r = LINEAR[red];
  const g = LINEAR[green];
  const b = LINEAR[blue];
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  const x = f((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047);
  const y = f(0.2126 * r + 0.7152 * g + 0.0722 * b);
  const z = f((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}

function distance(a: Lab, b: Lab): number {
  return Math.hypot((a[0] - b[0]) * LIGHT_WEIGHT, a[1] - b[1], a[2] - b[2]);
}

function eachNeighbour(
  i: number,
  columns: number,
  rows: number,
  visit: (n: number) => void,
): void {
  const x = i % columns;
  if (x > 0) visit(i - 1);
  if (x < columns - 1) visit(i + 1);
  if (i >= columns) visit(i - columns);
  if (i < columns * (rows - 1)) visit(i + columns);
}

/** Máximo o mínimo de cada bloque de 3×3. */
function spread(
  mask: Uint8Array,
  columns: number,
  rows: number,
  grow: boolean,
): Uint8Array {
  const out = new Uint8Array(mask.length);
  const wanted = grow ? 1 : 0;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      let value = 1 - wanted;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(rows - 1, y + 1); ny++) {
        for (
          let nx = Math.max(0, x - 1);
          nx <= Math.min(columns - 1, x + 1);
          nx++
        ) {
          if (mask[ny * columns + nx] === wanted) value = wanted;
        }
      }
      out[y * columns + x] = value;
    }
  }
  return out;
}

/** Cierra rendijas de 1 o 2 píxeles (líneas de capa). */
function close(
  mask: Uint8Array,
  inside: Uint8Array,
  columns: number,
  rows: number,
): Uint8Array {
  const out = spread(spread(mask, columns, rows, true), columns, rows, false);
  for (let i = 0; i < out.length; i++) out[i] &= inside[i];
  return out;
}

/** Rellena los huecos chicos encerrados en lo elegido (brillos). */
function fillHoles(
  mask: Uint8Array,
  inside: Uint8Array,
  columns: number,
  rows: number,
  maxArea: number,
): void {
  const seen = new Uint8Array(mask.length);
  for (let start = 0; start < mask.length; start++) {
    if (seen[start] || mask[start] || !inside[start]) continue;
    seen[start] = 1;
    const hole = [start];
    let open = false;
    for (let next = 0; next < hole.length; next++) {
      eachNeighbour(hole[next], columns, rows, (n) => {
        // Si llega al borde del pincel, no está encerrado.
        if (!inside[n]) open = true;
        else if (!seen[n] && !mask[n]) {
          seen[n] = 1;
          hole.push(n);
        }
      });
    }
    if (!open && hole.length <= maxArea) for (const i of hole) mask[i] = 1;
  }
}

/** Borde suave de 1 píxel; `inset` lo corre hacia adentro. */
function soften(
  mask: Uint8Array,
  columns: number,
  rows: number,
  inset: number,
): Uint8ClampedArray {
  const alpha = new Uint8ClampedArray(mask.length);
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < columns; x++) {
      let sum = 0;
      for (let dy = -1; dy <= 1; dy++) {
        const row = Math.max(0, Math.min(rows - 1, y + dy)) * columns;
        for (let dx = -1; dx <= 1; dx++) {
          sum += mask[row + Math.max(0, Math.min(columns - 1, x + dx))];
        }
      }
      alpha[y * columns + x] = ((sum / 9 - inset) / 0.6) * 255;
    }
  }
  return alpha;
}
