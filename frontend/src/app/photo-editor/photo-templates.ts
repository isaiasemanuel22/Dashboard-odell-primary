/**
 * Plantillas fijas: fondo, sombra, logo, medida y textos ya acomodados. Los
 * datos que cambian van como marcadores; nunca se inventan.
 */
import { Drawable, composePhoto, outputSize } from './photo-composition.util';
import { createCanvas } from './photo-files.util';
import {
  CropId,
  DEFAULT_SETTINGS,
  LogoSize,
  PhotoSettings,
  ShadowSettings,
  TextItem,
  newText,
} from './photo-settings';
import { buildShadow } from './photo-shadow.util';

const NAVY = '#0f172a';
const BLUE = '#0d7aaa';
const WHITE = '#ffffff';

type TextSeed = Partial<TextItem> & Pick<TextItem, 'text' | 'x' | 'y' | 'size'>;

interface Recipe {
  crop: CropId;
  background: NonNullable<PhotoSettings['background']>;
  shadow: ShadowSettings;
  logo: { position: number; size: LogoSize; safe?: boolean };
  scale: number;
  offsetY: number;
  texts: TextSeed[];
}

export interface PhotoTemplate {
  readonly id: string;
  readonly name: string;
  readonly recipe: Readonly<Recipe>;
}

const contact: ShadowSettings = { type: 'contact', strength: 'medium' };
const preset = (id: string) => ({ kind: 'preset' as const, preset: id });

/** Texto que hay que completar: avisa mientras siga sin cambiar. */
const blank = (text: string, seed: Omit<TextSeed, 'text'>): TextSeed => ({
  ...seed,
  text,
  marker: text,
});

export const PHOTO_TEMPLATES: readonly PhotoTemplate[] = [
  {
    id: 'offer',
    name: 'Oferta',
    recipe: {
      crop: 'cuadrada',
      background: preset('studio'),
      shadow: contact,
      logo: { position: 6, size: 's' },
      scale: 68,
      offsetY: 0,
      texts: [
        blank('Tu oferta', { x: 0.5, y: 0.1, size: 0.085, bold: true, style: 'card', color: WHITE, cardColor: BLUE }),
        blank('$ precio', { x: 0.5, y: 0.9, size: 0.095, bold: true }),
      ],
    },
  },
  {
    id: 'price',
    name: 'Precio',
    recipe: {
      crop: 'tiendanube',
      background: { kind: 'white' },
      shadow: contact,
      logo: { position: 0, size: 's' },
      scale: 80,
      offsetY: -0.05,
      texts: [
        blank('$ precio', { x: 0.5, y: 0.9, size: 0.085, bold: true, style: 'card', color: WHITE, cardColor: NAVY }),
      ],
    },
  },
  {
    id: 'new',
    name: 'Nuevo',
    recipe: {
      crop: 'instagram',
      background: { kind: 'sky' },
      shadow: contact,
      logo: { position: 2, size: 's' },
      scale: 74,
      offsetY: 0,
      texts: [
        { text: 'NUEVO', x: 0, y: 0.07, size: 0.065, bold: true, style: 'card', color: WHITE, cardColor: BLUE },
        blank('Nombre del producto', { x: 0.5, y: 0.93, size: 0.058, bold: true }),
      ],
    },
  },
  {
    id: 'to-order',
    name: 'Hecho a pedido',
    recipe: {
      crop: 'cuadrada',
      background: preset('warm'),
      shadow: contact,
      logo: { position: 8, size: 's' },
      scale: 64,
      offsetY: 0.05,
      texts: [
        { text: 'Hecho a pedido', x: 0.5, y: 0.1, size: 0.08, bold: true },
        blank('Tu detalle', { x: 0.5, y: 0.2, size: 0.05, color: BLUE }),
      ],
    },
  },
  {
    id: 'story',
    name: 'Historia de Instagram',
    recipe: {
      crop: 'historia',
      background: preset('odell'),
      shadow: { type: 'float', strength: 'medium' },
      logo: { position: 1, size: 's', safe: true },
      scale: 74,
      offsetY: 0,
      texts: [
        blank('Tu título', { x: 0.5, y: 0.25, size: 0.095, bold: true }),
        blank('$ precio', { x: 0.5, y: 0.8, size: 0.09, bold: true, style: 'card', color: NAVY, cardColor: WHITE }),
      ],
    },
  },
  {
    id: 'combo',
    name: 'Combo',
    recipe: {
      crop: 'instagram',
      background: preset('mist'),
      shadow: contact,
      logo: { position: 2, size: 's' },
      scale: 74,
      offsetY: -0.04,
      texts: [
        { text: 'COMBO', x: 0, y: 0.07, size: 0.07, bold: true, style: 'card', color: WHITE, cardColor: NAVY },
        blank('Qué incluye', { x: 0.5, y: 0.83, size: 0.048 }),
        blank('$ precio', { x: 0.5, y: 0.93, size: 0.065, bold: true, style: 'card', color: WHITE, cardColor: BLUE }),
      ],
    },
  },
];

/**
 * Lo que la plantilla cambia. El borrado, sus correcciones, «Mejorar» y el marco
 * quedan como están, y también el logo que se haya subido.
 */
export function templatePatch(
  { recipe }: PhotoTemplate,
  current: PhotoSettings,
): Partial<PhotoSettings> {
  const image = current.logo?.image;
  return {
    removeBg: true,
    crop: recipe.crop,
    background: recipe.background,
    shadow: { ...recipe.shadow },
    logo: { ...recipe.logo, ...(image ? { image } : {}) },
    texts: recipe.texts.map((seed) => newText(seed)),
    scale: recipe.scale,
    offsetX: 0,
    offsetY: recipe.offsetY,
    manual: false,
  };
}

/** Figura de relleno mientras no hay recorte. */
export function silhouette(): HTMLCanvasElement {
  const canvas = createCanvas({ width: 300, height: 300 });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#7d8da0';
  ctx.beginPath();
  ctx.roundRect(60, 90, 180, 170, 34);
  ctx.arc(150, 80, 52, 0, Math.PI * 2);
  ctx.fill();
  return canvas;
}

/** Miniatura armada con la misma composición que la foto. */
export function templateThumb(
  template: PhotoTemplate,
  photo: Drawable,
  current: PhotoSettings,
  logo: Drawable | null,
): string {
  const settings: PhotoSettings = {
    ...DEFAULT_SETTINGS,
    ...templatePatch(template, current),
  };
  const full = outputSize(photo, settings.crop);
  const factor = 240 / Math.max(full.width, full.height);
  const canvas = createCanvas({ width: full.width * factor, height: full.height * factor });
  composePhoto(canvas.getContext('2d')!, canvas, {
    photo,
    cutout: true,
    settings,
    logo,
    shadow: buildShadow(photo, settings.shadow!),
  });
  return canvas.toDataURL('image/png');
}
