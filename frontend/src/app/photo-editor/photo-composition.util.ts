/**
 * Geometría y armado de la foto. La vista previa y la exportación usan estas
 * mismas funciones: solo cambia el tamaño.
 */
import {
  LOGO_SCALE,
  MAX_SIDE,
  PhotoSettings,
  photoSize,
  CropId,
} from './photo-settings';
import { paintBackground } from './photo-backgrounds';
import type { ShadowLayer } from './photo-shadow.util';
import { Bounds, imageRect, productRect } from './photo-products.util';
import { STORY_MARGIN, drawTexts } from './photo-text.util';

export interface Size {
  width: number;
  height: number;
}

export interface Rect extends Size {
  x: number;
  y: number;
}

export type Drawable = ImageBitmap | HTMLCanvasElement | HTMLImageElement;

const FRAME_DARK = '#0d7aaa';
const FRAME_LIGHT = '#00aae4';
const FRAME_THIN = '#0f172a';

export function outputSize(source: Size, crop: CropId): Size {
  if (crop !== 'none') {
    const { width, height } = photoSize(crop);
    return { width, height };
  }
  const factor = Math.min(1, MAX_SIDE / Math.max(source.width, source.height));
  return {
    width: Math.max(1, Math.round(source.width * factor)),
    height: Math.max(1, Math.round(source.height * factor)),
  };
}

/** La caja más grande con la proporción de `shape` que entra en `space`. */
export function fitInside(shape: Size, space: Size): Size {
  const factor = Math.min(space.width / shape.width, space.height / shape.height);
  return { width: shape.width * factor, height: shape.height * factor };
}

function drawnSize(box: Size, source: Size, scale: number, contain: boolean): Size {
  const pick = contain ? Math.min : Math.max;
  const factor =
    (pick(box.width / source.width, box.height / source.height) * scale) / 100;
  return { width: source.width * factor, height: source.height * factor };
}

/** La foto nunca sale del todo: queda al menos un 10 % a la vista. */
export function clampOffset(
  box: Size,
  source: Size,
  settings: Pick<PhotoSettings, 'scale' | 'offsetX' | 'offsetY'>,
  contain: boolean,
): { offsetX: number; offsetY: number } {
  const drawn = drawnSize(box, source, settings.scale, contain);
  const limit = (outer: number, inner: number) =>
    ((outer + inner) / 2 - 0.1 * Math.min(outer, inner)) / outer;
  const clamp = (value: number, max: number) =>
    Math.max(-max, Math.min(max, value));
  return {
    offsetX: clamp(settings.offsetX, limit(box.width, drawn.width)),
    offsetY: clamp(settings.offsetY, limit(box.height, drawn.height)),
  };
}

/** `contain` cuando el fondo está borrado (la foto entra completa); si no, cubre. */
export function photoRect(
  box: Size,
  source: Size,
  settings: Pick<PhotoSettings, 'scale' | 'offsetX' | 'offsetY'>,
  contain: boolean,
): Rect {
  const drawn = drawnSize(box, source, settings.scale, contain);
  const { offsetX, offsetY } = clampOffset(box, source, settings, contain);
  return {
    x: (box.width - drawn.width) / 2 + offsetX * box.width,
    y: (box.height - drawn.height) / 2 + offsetY * box.height,
    ...drawn,
  };
}

export function logoRect(
  box: Size,
  logo: Size,
  settings: NonNullable<PhotoSettings['logo']>,
  framed: boolean,
  crop: CropId = 'none',
): Rect {
  const min = Math.min(box.width, box.height);
  const factor = (min * LOGO_SCALE[settings.size]) / Math.max(logo.width, logo.height);
  const width = logo.width * factor;
  const height = logo.height * factor;
  // Con marco, el logo se corre hacia adentro para no pisarlo.
  const margin = min * (framed ? 0.09 : 0.04);
  const top =
    settings.safe && crop === 'historia' ? Math.max(margin, box.height * STORY_MARGIN) : margin;
  const along = (step: number, outer: number, inner: number, edge: number) =>
    [edge, (outer - inner) / 2, outer - inner - edge][step];
  return {
    x: along(settings.position % 3, box.width, width, margin),
    y: along(Math.floor(settings.position / 3), box.height, height, top),
    width,
    height,
  };
}

/** Un producto sumado, listo para dibujar. */
export interface ProductLayer {
  id: string;
  image: Drawable;
  bounds: Bounds;
  x: number;
  y: number;
  size: number;
  shadow: ShadowLayer | null;
}

export interface CompositionLayers {
  photo: Drawable;
  /** `photo` es la versión sin fondo. */
  cutout: boolean;
  settings: PhotoSettings;
  /** Logo de la marca; lo reemplaza el que suba el usuario. */
  logo: Drawable | null;
  /** Sombra de la silueta, entre el fondo y la foto. */
  shadow?: ShadowLayer | null;
  /** Productos sumados, de atrás hacia adelante; `mainAt` van detrás del principal. */
  extras?: readonly ProductLayer[];
  mainAt?: number;
  /** Libera lo armado solo para exportar. */
  release?: () => void;
}

/** Orden fijo: fondo, productos (cada uno sobre su sombra), marco, logo, textos. `base` rellena lo que quede vacío (JPG). */
export function composePhoto(
  ctx: CanvasRenderingContext2D,
  box: Size,
  { photo, cutout, settings, logo, shadow, extras = [], mainAt = 0 }: CompositionLayers,
  base?: string,
): void {
  const { width, height } = box;
  ctx.clearRect(0, 0, width, height);
  ctx.imageSmoothingQuality = 'high';
  if (base) {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, width, height);
  }

  if (settings.background) paintBackground(ctx, settings.background, width, height);

  const paint = (image: Drawable, rect: Rect, cast?: ShadowLayer | null) => {
    if (cast) {
      ctx.drawImage(
        cast.image,
        rect.x + cast.x * rect.width,
        rect.y + cast.y * rect.height,
        cast.width * rect.width,
        cast.height * rect.height,
      );
    }
    ctx.drawImage(image, rect.x, rect.y, rect.width, rect.height);
  };
  const product = (item: ProductLayer) =>
    paint(
      item.image,
      imageRect(productRect(box, item.image, item.bounds, item), item.bounds),
      item.shadow,
    );
  extras.slice(0, mainAt).forEach(product);
  paint(photo, photoRect(box, photo, settings, cutout), shadow);
  extras.slice(mainAt).forEach(product);

  if (settings.frame) drawFrame(ctx, box, settings.frame);

  const mark = settings.logo?.image ?? logo;
  if (settings.logo && mark) {
    const at = logoRect(box, mark, settings.logo, !!settings.frame, settings.crop);
    ctx.drawImage(mark, at.x, at.y, at.width, at.height);
  }

  drawTexts(ctx, box, settings.texts, settings.crop);
}

function drawFrame(
  ctx: CanvasRenderingContext2D,
  { width, height }: Size,
  frame: NonNullable<PhotoSettings['frame']>,
): void {
  if (frame.kind === 'upload') {
    if (frame.image) ctx.drawImage(frame.image, 0, 0, width, height);
    return;
  }
  const min = Math.min(width, height);
  const stroke = (inset: number, line: number, color: string) => {
    ctx.strokeStyle = color;
    ctx.lineWidth = line;
    ctx.strokeRect(inset, inset, width - inset * 2, height - inset * 2);
  };
  ctx.save();
  if (frame.kind === 'thin') {
    stroke(min * 0.03, Math.max(1, min * 0.005), FRAME_THIN);
  } else {
    stroke(min * 0.0125, min * 0.025, FRAME_DARK);
    const inner = min * 0.0375;
    stroke(inner, Math.max(1, min * 0.005), FRAME_LIGHT);
    ctx.fillStyle = FRAME_LIGHT;
    for (const x of [inner, width - inner]) {
      for (const y of [inner, height - inner]) {
        ctx.beginPath();
        ctx.arc(x, y, min * 0.015, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  ctx.restore();
}
