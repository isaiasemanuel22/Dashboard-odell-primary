/** Fondos listos: dibujados por código, en medidas relativas a la foto. */
import type { PhotoSettings } from './photo-settings';
import { BACKGROUND_COLORS } from './photo-settings';

/** Colores de la marca (`shared/styles/_variables.scss`). */
const BRAND_VIVID = '#00aae4';
const BRAND_DEEP = '#0d7aaa';
const BRAND_PALE = '#d9f1fb';
const DARK = '#0c1520';

type Paint = (ctx: CanvasRenderingContext2D, width: number, height: number) => void;
type Stops = readonly (readonly [number, string])[];

function fill(
  ctx: CanvasRenderingContext2D,
  gradient: CanvasGradient,
  stops: Stops,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  for (const [at, color] of stops) gradient.addColorStop(at, color);
  ctx.fillStyle = gradient;
  ctx.fillRect(x, y, width, height);
}

const diagonal =
  (stops: Stops): Paint =>
  (ctx, w, h) =>
    fill(ctx, ctx.createLinearGradient(0, 0, w, h), stops, 0, 0, w, h);

/** Luz de estudio: más clara un poco arriba del centro. */
const spot =
  (stops: Stops): Paint =>
  (ctx, w, h) =>
    fill(
      ctx,
      ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.hypot(w, h) * 0.6),
      stops,
      0,
      0,
      w,
      h,
    );

/** Pared arriba y piso abajo. */
const room =
  (wall: Stops, floor: Stops): Paint =>
  (ctx, w, h) => {
    const line = Math.round(h * 0.66);
    fill(ctx, ctx.createLinearGradient(0, 0, 0, line), wall, 0, 0, w, line);
    fill(ctx, ctx.createLinearGradient(0, line, 0, h), floor, 0, line, w, h - line);
  };

export interface ReadyBackground {
  readonly id: string;
  readonly name: string;
  readonly value: NonNullable<PhotoSettings['background']>;
}

const DRAWN: readonly { id: string; name: string; paint: Paint }[] = [
  { id: 'warm', name: 'Arena', paint: diagonal([[0, '#fffaf3'], [1, '#e9dccb']]) },
  { id: 'mist', name: 'Niebla', paint: diagonal([[0, '#fdfdfd'], [1, '#cfd9e2']]) },
  { id: 'studio', name: 'Estudio', paint: spot([[0, '#ffffff'], [1, '#c5ced8']]) },
  { id: 'studio-dark', name: 'Estudio oscuro', paint: spot([[0, '#566272'], [1, '#111827']]) },
  {
    id: 'room',
    name: 'Piso y pared',
    paint: room(
      [[0, '#f4f6f8'], [1, '#e4e8ec']],
      [[0, '#cbd2da'], [0.12, '#d9dfe5'], [1, '#eceff2']],
    ),
  },
  {
    id: 'room-wood',
    name: 'Mesa clara',
    paint: room(
      [[0, '#f7f4ef'], [1, '#ece6dd']],
      [[0, '#c3ab88'], [0.12, '#d3bd9c'], [1, '#e2d0b4']],
    ),
  },
  { id: 'odell', name: 'Odell claro', paint: spot([[0, '#ffffff'], [0.55, BRAND_PALE], [1, BRAND_VIVID]]) },
  { id: 'odell-dark', name: 'Odell oscuro', paint: spot([[0, BRAND_DEEP], [1, DARK]]) },
];

export const READY_BACKGROUNDS: readonly ReadyBackground[] = [
  { id: 'white', name: 'Blanco', value: { kind: 'white' } },
  { id: 'sky', name: 'Celeste', value: { kind: 'sky' } },
  { id: 'gray', name: 'Gris', value: { kind: 'gray' } },
  ...DRAWN.map(({ id, name }) => ({ id, name, value: { kind: 'preset' as const, preset: id } })),
];

export function paintBackground(
  ctx: CanvasRenderingContext2D,
  background: NonNullable<PhotoSettings['background']>,
  width: number,
  height: number,
): void {
  const { kind, image } = background;
  if (kind === 'preset') {
    DRAWN.find((item) => item.id === background.preset)?.paint(ctx, width, height);
  } else if (kind !== 'image') {
    ctx.fillStyle = BACKGROUND_COLORS[kind];
    ctx.fillRect(0, 0, width, height);
  } else if (image) {
    // Cubre toda la caja, centrada.
    const factor = Math.max(width / image.width, height / image.height);
    const w = image.width * factor;
    const h = image.height * factor;
    ctx.drawImage(image, (width - w) / 2, (height - h) / 2, w, h);
  }
}

export function backgroundName(background: NonNullable<PhotoSettings['background']>): string {
  if (background.kind === 'image') return background.name || 'Imagen cargada';
  const id = background.kind === 'preset' ? background.preset : background.kind;
  return READY_BACKGROUNDS.find((item) => item.id === id)?.name ?? '';
}

const thumbs = new WeakMap<object, string>();
const readyThumbs = new Map<string, string>();

/** Miniatura con el mismo dibujo que la foto. */
export function backgroundThumb(background: NonNullable<PhotoSettings['background']>): string {
  const image = background.kind === 'image' ? background.image : undefined;
  const key = background.preset ?? background.kind;
  const known = image ? thumbs.get(image) : readyThumbs.get(key);
  if (known) return known;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 112;
  paintBackground(canvas.getContext('2d')!, background, 112, 112);
  const url = canvas.toDataURL('image/png');
  if (image) thumbs.set(image, url);
  else if (background.kind !== 'image') readyThumbs.set(key, url);
  return url;
}
