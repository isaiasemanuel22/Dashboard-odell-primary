/**
 * Varios productos en una foto. Cada producto sumado se mide por lo que se ve de
 * él (no por los bordes de su foto), así entra a un tamaño parejo.
 */
import type { Drawable, Rect, Size } from './photo-composition.util';
import { createCanvas } from './photo-files.util';
import { findParts } from './photo-shadow.util';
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
  // Sin las motas que deja el recorte: agrandarían el recuadro.
  const { parts } = findParts(data, width, height);
  if (!parts.length) return WHOLE;
  const left = Math.min(...parts.map((part) => part.left));
  const right = Math.max(...parts.map((part) => part.right));
  const top = Math.min(...parts.map((part) => part.top));
  const bottom = Math.max(...parts.map((part) => part.bottom));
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

/** Aire a los costados, piso de apoyo y alto máximo al acomodar. */
const SIDE_MARGIN = 0.05;
const BASELINE = 0.9;
const MAX_HEIGHT = 0.72;
const GAP = 0.025;
const OVERLAP = 0.06;

/** Franja libre de la caja, en fracciones del alto (entre los textos). */
export interface FreeBand {
  top: number;
  bottom: number;
}

export function freeBand(texts: readonly Rect[]): FreeBand {
  let top = 1 - BASELINE;
  let bottom = BASELINE;
  for (const text of texts) {
    if (text.y + text.height / 2 < 0.5) top = Math.max(top, text.y + text.height + 0.02);
    else bottom = Math.min(bottom, text.y - 0.02);
  }
  return { top, bottom: Math.max(top + 0.2, bottom) };
}

/** Tamaño parejo: la misma superficie para todos (los muy finos, con tope). */
function unit(aspect: number): { width: number; height: number } {
  const height = 1 / Math.sqrt(Math.max(0.45, aspect));
  return { width: height * aspect, height };
}

/**
 * Todos en fila, apoyados en la misma línea y centrados. `aspects` (ancho/alto de
 * lo visible) va de izquierda a derecha.
 */
export function arrangeRow(box: Size, aspects: readonly number[], band: FreeBand): Rect[] {
  const units = aspects.map(unit);
  const available = box.width * (1 - SIDE_MARGIN * 2);
  const total = units.reduce((sum, item) => sum + item.width, 0);
  const narrow = Math.min(...units.map((item) => item.width));
  const joints = units.length - 1;
  const tallest =
    Math.min(box.height * MAX_HEIGHT, (band.bottom - band.top) * box.height) /
    Math.max(...units.map((item) => item.height));
  let height = Math.min(tallest, (available - box.width * GAP * joints) / total);
  let gap = box.width * GAP;
  if (height < tallest) {
    // No entran sueltos: se permite una superposición leve.
    height = Math.min(tallest, available / (total - OVERLAP * narrow * joints));
    gap = -OVERLAP * narrow * height;
  }
  let x = (box.width - (total * height + gap * joints)) / 2;
  // Con productos chicos la línea de apoyo sube: no quedan pegados al piso.
  const floor = Math.min(
    band.bottom * box.height,
    ((band.top + band.bottom) / 2) * box.height +
      0.65 * height * Math.max(...units.map((item) => item.height)),
  );
  return units.map((item) => {
    const rect = {
      x,
      y: floor - item.height * height,
      width: item.width * height,
      height: item.height * height,
    };
    x += rect.width + gap;
    return rect;
  });
}

/** Donde menos tape a los demás, apoyado en la línea y de tamaño parecido. */
export function freeSpot(
  box: Size,
  aspect: number,
  others: readonly Rect[],
  band: FreeBand,
): Rect {
  const item = unit(aspect);
  const usual =
    others.reduce((sum, other) => sum + Math.max(other.width, other.height), 0) /
      Math.max(1, others.length) || box.height * 0.4;
  const covered = (a: Rect) =>
    others.reduce(
      (sum, b) =>
        sum +
        Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
          Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y)),
      0,
    ) /
    (a.width * a.height);
  let best: { rect: Rect; cost: number } | null = null;
  for (const shrink of [1, 0.8, 0.62, 0.48]) {
    const longest = Math.min(usual * shrink, box.width * 0.6, (band.bottom - band.top) * box.height);
    const factor = longest / Math.max(item.width, item.height);
    const width = item.width * factor;
    const height = item.height * factor;
    const left = box.width * SIDE_MARGIN;
    const room = box.width - left * 2 - width;
    const floor = band.bottom * box.height - height;
    const ceiling = band.top * box.height;
    for (let i = 0; i <= 20; i++) {
      for (const [row, y] of [floor, (floor + ceiling) / 2, ceiling].entries()) {
        const rect = { x: left + (room * i) / 20, y, width, height };
        const cost = covered(rect) + (1 - shrink) * 0.3 + row * 0.08;
        if (!best || cost < best.cost) best = { rect, cost };
      }
    }
  }
  return best!.rect;
}

/** De un rectángulo visible a la posición de un producto sumado. */
export function itemAt(box: Size, rect: Rect): Pick<ExtraItem, 'x' | 'y' | 'size'> {
  return {
    x: (rect.x + rect.width / 2) / box.width,
    y: (rect.y + rect.height / 2) / box.height,
    size: Math.max(rect.width, rect.height) / Math.min(box.width, box.height),
  };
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
