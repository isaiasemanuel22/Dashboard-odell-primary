/**
 * Varios productos en una foto. Cada producto sumado se mide por lo que se ve de
 * él (no por los bordes de su foto), así entra a un tamaño parejo.
 */
import type { Drawable, Rect, Size } from './photo-composition.util';
import { createCanvas } from './photo-files.util';
import type { ExtraItem, PhotoSettings } from './photo-settings';

/** Dónde está lo visible dentro de una imagen, en fracciones. */
export type Bounds = Rect;

export const WHOLE: Bounds = { x: 0, y: 0, width: 1, height: 1 };

export const MIN_EXTRA_SIZE = 0.1;
export const MAX_EXTRA_SIZE = 1.2;

const SAMPLE_SIDE = 256;

export function visibleBounds(image: Drawable): Bounds {
  const factor = Math.min(1, SAMPLE_SIDE / Math.max(image.width, image.height));
  const sample = createCanvas({ width: image.width * factor, height: image.height * factor });
  const { width, height } = sample;
  const ctx = sample.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, width, height);
  const { data } = ctx.getImageData(0, 0, width, height);
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 128) continue;
    const x = ((i - 3) / 4) % width;
    const y = Math.floor((i - 3) / 4 / width);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (right < 0) return WHOLE;
  return {
    x: left / width,
    y: top / height,
    width: (right - left + 1) / width,
    height: (bottom - top + 1) / height,
  };
}

/** Rectángulo de lo visible del producto, en píxeles de la caja. */
export function productRect(
  box: Size,
  image: Size,
  bounds: Bounds,
  item: Pick<ExtraItem, 'x' | 'y' | 'size'>,
): Rect {
  const wide = bounds.width * image.width;
  const tall = bounds.height * image.height;
  const factor = (item.size * Math.min(box.width, box.height)) / Math.max(wide, tall);
  const width = wide * factor;
  const height = tall * factor;
  return {
    x: item.x * box.width - width / 2,
    y: item.y * box.height - height / 2,
    width,
    height,
  };
}

/** Dónde va la imagen entera para que lo visible caiga en `visible`. */
export function imageRect(visible: Rect, bounds: Bounds): Rect {
  const width = visible.width / bounds.width;
  const height = visible.height / bounds.height;
  return { x: visible.x - bounds.x * width, y: visible.y - bounds.y * height, width, height };
}

/**
 * Lugar de entrada: al lado del principal, apoyado en su misma base y algo más
 * chico. Se alternan derecha e izquierda.
 */
export function placeBeside(
  box: Size,
  main: Rect,
  bounds: Bounds,
  image: Size,
  count: number,
): Pick<ExtraItem, 'x' | 'y' | 'size'> {
  const side = Math.min(box.width, box.height);
  const size = Math.max(0.22, Math.min(0.55, (Math.max(main.width, main.height) / side) * 0.65));
  const { width, height } = productRect(box, image, bounds, { x: 0, y: 0, size });
  const right = count % 2 === 0;
  const clamp = (value: number, half: number, limit: number) =>
    Math.max(half + limit * 0.02, Math.min(limit - half - limit * 0.02, value));
  const x = right ? main.x + main.width : main.x;
  // Del tercero en adelante, un poco más abajo para que no queden tapados.
  const y = main.y + main.height - height / 2 + Math.floor(count / 2) * side * 0.08;
  return {
    x: clamp(x, width / 2, box.width) / box.width,
    y: clamp(y, height / 2, box.height) / box.height,
    size,
  };
}

/** De atrás hacia adelante; `null` es el producto principal. */
export function stackOf({ extras, mainAt }: PhotoSettings): (ExtraItem | null)[] {
  return [...extras.slice(0, mainAt), null, ...extras.slice(mainAt)];
}

/** Mueve un producto un lugar; `1` lo trae adelante. */
export function restack(
  settings: PhotoSettings,
  id: string,
  step: 1 | -1,
): Pick<PhotoSettings, 'extras' | 'mainAt'> {
  const stack = stackOf(settings);
  const from = stack.findIndex((item) => item?.id === id);
  const to = from + step;
  if (from >= 0 && to >= 0 && to < stack.length) {
    [stack[from], stack[to]] = [stack[to], stack[from]];
  }
  return {
    extras: stack.filter((item): item is ExtraItem => !!item),
    mainAt: stack.indexOf(null),
  };
}
