/**
 * «Sombra»: se arma desde la silueta del recorte, en chico y difuminada. Sus
 * medidas son fracciones de la foto, así vista previa y exportación coinciden.
 */
import { Drawable } from './photo-composition.util';
import { createCanvas } from './photo-files.util';
import { ShadowSettings, ShadowStrength } from './photo-settings';

/** Imagen de la sombra y dónde va, respecto del rectángulo de la foto. */
export interface ShadowLayer {
  readonly image: HTMLCanvasElement;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const MASK_SIDE = 384;
const OPACITY: Record<ShadowStrength, number> = { soft: 0.3, medium: 0.5, strong: 0.72 };
const INK = [12, 20, 30] as const;

/** Parte suelta de la silueta. */
interface Part {
  readonly id: number;
  area: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** `null` si no hay silueta. */
export function buildShadow(cutout: Drawable, settings: ShadowSettings): ShadowLayer | null {
  const factor = Math.min(1, MASK_SIDE / Math.max(cutout.width, cutout.height));
  const sample = createCanvas({ width: cutout.width * factor, height: cutout.height * factor });
  const { width, height } = sample;
  const ctx = sample.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(cutout, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  const { labels, parts } = findParts(data, width, height);
  if (!parts.length) return null;

  const side = Math.max(width, height);
  const padX = Math.ceil(side * 0.25);
  const padTop = Math.ceil(side * 0.06);
  const padBottom = Math.ceil(side * 0.55);
  const plane: Plane = {
    width: width + padX * 2,
    height: height + padTop + padBottom,
    padX,
    padTop,
  };
  const alpha =
    settings.type === 'contact'
      ? contactAlpha(labels, width, parts, plane)
      : floatingAlpha(labels, width, parts, plane);

  const image = createCanvas(plane);
  const paint = image.getContext('2d')!;
  const pixels = paint.createImageData(image.width, image.height);
  const opacity = OPACITY[settings.strength] * 255;
  for (let i = 0; i < alpha.length; i++) {
    pixels.data.set(INK, i * 4);
    pixels.data[i * 4 + 3] = alpha[i] * opacity;
  }
  paint.putImageData(pixels, 0, 0);
  return {
    image,
    x: -padX / width,
    y: -padTop / height,
    width: plane.width / width,
    height: plane.height / height,
  };
}

interface Plane {
  readonly width: number;
  readonly height: number;
  readonly padX: number;
  readonly padTop: number;
}

/** Partes de la silueta, sin las motas. */
export function findParts(data: Uint8ClampedArray, width: number, height: number) {
  const labels = new Int32Array(width * height);
  const found: Part[] = [];
  const stack: number[] = [];
  let total = 0;
  const solid = (i: number) => data[i * 4 + 3] >= 128;
  for (let start = 0; start < labels.length; start++) {
    if (labels[start] || !solid(start)) continue;
    const part: Part = {
      id: found.length + 1,
      area: 0,
      left: width,
      right: 0,
      top: height,
      bottom: 0,
    };
    labels[start] = part.id;
    stack.push(start);
    while (stack.length) {
      const at = stack.pop()!;
      const x = at % width;
      const y = (at - x) / width;
      part.area++;
      part.left = Math.min(part.left, x);
      part.right = Math.max(part.right, x);
      part.top = Math.min(part.top, y);
      part.bottom = Math.max(part.bottom, y);
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const next = ny * width + nx;
          if (labels[next] || !solid(next)) continue;
          labels[next] = part.id;
          stack.push(next);
        }
      }
    }
    total += part.area;
    found.push(part);
  }
  return { labels, parts: found.filter((part) => part.area >= Math.max(4, total * 0.01)) };
}

/**
 * «Apoyado»: un contacto oscuro que sigue la base real de cada parte, más un
 * halo suave del ancho del objeto para que una base angosta no quede en el aire.
 */
function contactAlpha(
  labels: Int32Array,
  maskWidth: number,
  parts: readonly Part[],
  plane: Plane,
): Float32Array {
  const contact = new Float32Array(plane.width * plane.height);
  const halo = new Float32Array(contact.length);
  let thickness = 2;
  let spread = 2;
  for (const part of parts) {
    // Lo que está arriba de otra parte apoya en ella, no en el piso.
    const rests = parts.some(
      (other) =>
        other.bottom > part.bottom + (part.bottom - part.top) * 0.25 &&
        other.left <= part.right &&
        other.right >= part.left,
    );
    if (rests) continue;
    const tall = part.bottom - part.top + 1;
    const wide = part.right - part.left + 1;
    const depth = Math.max(2, Math.round(Math.max(tall, wide) * 0.022));
    const band = Math.max(3, tall * 0.09);
    let first = part.right;
    let last = part.left;
    for (let x = part.left; x <= part.right; x++) {
      let y = part.bottom;
      while (y >= part.top && labels[y * maskWidth + x] !== part.id) y--;
      if (y < part.top) continue;
      const weight = Math.exp(-(((part.bottom - y) / band) ** 2));
      if (weight < 0.05) continue;
      if (weight > 0.5) {
        first = Math.min(first, x);
        last = Math.max(last, x);
      }
      for (let dy = -depth; dy <= depth; dy++) {
        const at = (y + dy + plane.padTop) * plane.width + x + plane.padX;
        contact[at] = Math.max(contact[at], weight);
      }
    }
    // Entre la base y el ancho del objeto, sin salirse de sus costados.
    const from = first - (first - part.left) * 0.6;
    const to = last + (part.right - last) * 0.6;
    const rx = (to - from) / 2 + depth * 2;
    const ry = Math.max(depth * 2, rx * 0.17);
    ellipse(halo, plane, (from + to) / 2 + plane.padX, part.bottom + plane.padTop, rx, ry, 0.6);
    thickness = Math.max(thickness, depth);
    spread = Math.max(spread, Math.round(ry * 0.6));
  }
  blur(contact, plane, thickness);
  blur(halo, plane, spread);
  for (let i = 0; i < contact.length; i++) {
    contact[i] = 1 - (1 - contact[i]) * (1 - halo[i]);
  }
  return contact;
}

/** «Flotando»: la silueta aplastada, separada del objeto y muy difusa. */
function floatingAlpha(
  labels: Int32Array,
  maskWidth: number,
  parts: readonly Part[],
  plane: Plane,
): Float32Array {
  const alpha = new Float32Array(plane.width * plane.height);
  const kept = new Set(parts.map((part) => part.id));
  const left = Math.min(...parts.map((part) => part.left));
  const right = Math.max(...parts.map((part) => part.right));
  const top = Math.min(...parts.map((part) => part.top));
  const floor = Math.max(...parts.map((part) => part.bottom));
  const tall = floor - top + 1;
  const ry = Math.max(3, Math.min(tall * 0.2, (right - left + 1) * 0.11));
  const center = floor + Math.max(tall * 0.09, ry * 1.5);
  const squash = (ry * 2) / tall;
  const middle = (top + floor) / 2;
  for (let i = 0; i < labels.length; i++) {
    if (!kept.has(labels[i])) continue;
    const x = i % maskWidth;
    const y = Math.round(center + ((i - x) / maskWidth - middle) * squash);
    alpha[(y + plane.padTop) * plane.width + x + plane.padX] = 1;
  }
  blur(alpha, plane, Math.max(3, Math.round(ry * 0.7)));
  return alpha;
}

function ellipse(
  target: Float32Array,
  plane: Plane,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  value: number,
): void {
  const fromY = Math.max(0, Math.floor(cy - ry));
  const toY = Math.min(plane.height - 1, Math.ceil(cy + ry));
  const fromX = Math.max(0, Math.floor(cx - rx));
  const toX = Math.min(plane.width - 1, Math.ceil(cx + rx));
  for (let y = fromY; y <= toY; y++) {
    for (let x = fromX; x <= toX; x++) {
      if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 > 1) continue;
      const at = y * plane.width + x;
      target[at] = Math.max(target[at], value);
    }
  }
}

/** Tres pasadas de promedio por fila y columna: casi un difuminado gaussiano. */
function blur(values: Float32Array, { width, height }: Plane, radius: number): void {
  const line = new Float32Array(Math.max(width, height));
  const pass = (start: number, step: number, length: number) => {
    for (let i = 0; i < length; i++) line[i] = values[start + i * step];
    let sum = 0;
    for (let i = 0; i <= radius && i < length; i++) sum += line[i];
    for (let i = 0; i < length; i++) {
      values[start + i * step] = sum / (radius * 2 + 1);
      if (i + radius + 1 < length) sum += line[i + radius + 1];
      if (i >= radius) sum -= line[i - radius];
    }
  };
  for (let round = 0; round < 3; round++) {
    for (let y = 0; y < height; y++) pass(y * width, 1, width);
    for (let x = 0; x < width; x++) pass(x, width, height);
  }
}
