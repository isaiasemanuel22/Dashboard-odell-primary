/**
 * «Borrar un detalle»: cada trazo deja un parche sobre la foto original. El
 * recorte y las correcciones no se tocan: el parche va encima de lo que haya.
 */
import type { Drawable, Size } from './photo-composition.util';
import type { Point } from './photo-corrections.util';
import { createCanvas } from './photo-files.util';
import type { PhotoPixels } from './pixels/photo-pixels';
import { drawPath } from './smart-brush.util';

/** Parche ya armado; `x`, `y`, `width` y `height` en píxeles de la foto. */
export interface Detail {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly canvas: HTMLCanvasElement;
}

/** Parte de la foto que se puede pintar de una vez. */
export const MAX_DETAIL_AREA = 0.12;
/**
 * Píxeles de trabajo: con más, se rellena en chico para no hacer esperar. Lo liso
 * es barato; con textura el relleno vuelve a achicar por su cuenta.
 */
const MAX_HOLE = 260_000;
const MAX_WINDOW = 1_200_000;
/** Borde que se funde con lo que había. */
const FEATHER = 3;

/** `'too-big'` si pintó demasiado; `null` si no hay nada que rellenar. */
export async function buildDetail(
  pixels: PhotoPixels,
  source: Drawable,
  cutout: Drawable | null,
  points: readonly Point[],
  radius: number,
): Promise<Detail | 'too-big' | null> {
  const margin = Math.max(64, Math.min(480, radius * 4));
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  const span = (values: number[], limit: number) => {
    const low = Math.max(0, Math.floor(Math.min(...values) - radius - margin));
    const high = Math.min(limit, Math.ceil(Math.max(...values) + radius + margin));
    return { at: low, length: high - low };
  };
  const across = span(xs, source.width);
  const down = span(ys, source.height);
  if (across.length < 1 || down.length < 1) return null;
  const area = { x: across.at, y: down.at, width: across.length, height: down.length };

  /** La ventana (o el trazo sobre ella) a la escala pedida. */
  const sample = (scale: number, draw: (ctx: CanvasRenderingContext2D) => void) => {
    const canvas = createCanvas({ width: area.width * scale, height: area.height * scale });
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    ctx.scale(canvas.width / area.width, canvas.height / area.height);
    ctx.translate(-area.x, -area.y);
    draw(ctx);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  };
  const stroke = (ctx: CanvasRenderingContext2D) => {
    ctx.fillStyle = ctx.strokeStyle = '#000';
    drawPath(ctx, points, radius);
  };

  const fits = Math.min(1, Math.sqrt(MAX_WINDOW / (area.width * area.height)));
  const marked = sample(fits, stroke);
  let painted = 0;
  for (let i = 3; i < marked.data.length; i += 4) if (marked.data[i] >= 96) painted++;
  const total = (painted * area.width * area.height) / (marked.width * marked.height);
  if (!painted) return null;
  if (total > MAX_DETAIL_AREA * source.width * source.height) return 'too-big';

  const scale = Math.min(fits, Math.sqrt(MAX_HOLE / total));
  const mask = scale === fits ? marked : sample(scale, stroke);
  const image = sample(scale, (ctx) => ctx.drawImage(source, 0, 0));
  const cut = cutout ? sample(scale, (ctx) => ctx.drawImage(cutout, 0, 0)) : null;
  const { width, height } = image;
  const size = width * height;

  // Distancia al trazo, hasta el borde fundido.
  const ring = new Uint8Array(size).fill(255);
  let edge: number[] = [];
  let onProduct = 0;
  let marks = 0;
  for (let i = 0; i < size; i++) {
    if (mask.data[i * 4 + 3] < 96) continue;
    ring[i] = 0;
    edge.push(i);
    marks++;
    if (cut && cut.data[i * 4 + 3] >= 128) onProduct++;
  }
  for (let step = 1; step <= FEATHER; step++) {
    const next: number[] = [];
    for (const i of edge) {
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= size || ring[j] !== 255) continue;
        ring[j] = step;
        next.push(j);
      }
    }
    edge = next;
  }

  /** Dentro del producto se copia solo de él, y no se pinta por fuera. */
  const inside = !!cut && onProduct * 2 > marks;
  const hole = new Uint8Array(size);
  const allowed = new Uint8Array(size);
  let holes = 0;
  for (let i = 0; i < size; i++) {
    const opacity = inside ? cut!.data[i * 4 + 3] : 255;
    allowed[i] = opacity >= 200 && image.data[i * 4 + 3] >= 200 ? 1 : 0;
    if (ring[i] !== 255 && opacity > 0) {
      hole[i] = 1;
      holes++;
    }
  }
  if (!holes) return null;

  const alpha = new Uint8ClampedArray(size);
  for (let i = 0; i < size; i++) {
    if (hole[i]) alpha[i] = Math.min(image.data[i * 4 + 3], 255 * (1 - ring[i] / (FEATHER + 1)));
  }
  const filled = await pixels.inpaint({ width, height, data: image.data, hole, allowed });
  for (let i = 0; i < size; i++) filled[i * 4 + 3] = alpha[i];
  const canvas = createCanvas({ width, height });
  canvas.getContext('2d')!.putImageData(new ImageData(filled, width, height), 0, 0);
  return { ...area, canvas };
}

/**
 * Copia de `base` con los parches encima. Con `keepAlpha` (el recorte) solo
 * cambia el color de lo que ya se ve.
 */
export function withDetails(
  base: Drawable,
  details: readonly Detail[],
  keepAlpha: boolean,
  target: HTMLCanvasElement = createCanvas(base as Size),
): HTMLCanvasElement {
  const ctx = target.getContext('2d')!;
  ctx.globalCompositeOperation = 'source-over';
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(base, 0, 0);
  ctx.globalCompositeOperation = keepAlpha ? 'source-atop' : 'source-over';
  for (const { canvas, x, y, width, height } of details) {
    ctx.drawImage(canvas, x, y, width, height);
  }
  ctx.globalCompositeOperation = 'source-over';
  return target;
}
