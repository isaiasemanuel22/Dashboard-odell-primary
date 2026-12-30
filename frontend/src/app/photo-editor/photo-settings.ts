/** Ajustes de una foto del editor. Inmutables: cada cambio crea un objeto nuevo. */

export type CropId =
  | 'none'
  | 'tiendanube'
  | 'indumentaria'
  | 'instagram'
  | 'cuadrada'
  | 'historia';

export interface PhotoSize {
  id: CropId;
  label: string;
  /** 0 = sin recortar (medida original). */
  width: number;
  height: number;
}

/** Medidas de «Recortar para». Único lugar donde se editan. */
export const PHOTO_SIZES: readonly PhotoSize[] = [
  { id: 'tiendanube', label: 'Tiendanube · producto', width: 1280, height: 1280 },
  { id: 'indumentaria', label: 'Tiendanube · indumentaria', width: 1280, height: 2250 },
  { id: 'instagram', label: 'Instagram · publicación', width: 1080, height: 1350 },
  { id: 'cuadrada', label: 'Instagram · cuadrada', width: 1080, height: 1080 },
  { id: 'historia', label: 'Historia o estado de WhatsApp', width: 1080, height: 1920 },
  { id: 'none', label: 'Sin recortar', width: 0, height: 0 },
];

/** Tope del lado mayor al exportar sin recorte. */
export const MAX_SIDE = 4096;
export const MIN_SCALE = 50;
export const MAX_SCALE = 300;

export const BACKGROUND_COLORS = {
  white: '#ffffff',
  sky: '#d9f1fb',
  gray: '#e2e8f0',
} as const;

export type BackgroundKind = keyof typeof BACKGROUND_COLORS | 'preset' | 'image';
export type LogoSize = 's' | 'm' | 'l';
export type FrameKind = 'odell' | 'thin' | 'upload';
export type ShadowType = 'contact' | 'float';
export type ShadowStrength = 'soft' | 'medium' | 'strong';

export interface ShadowSettings {
  type: ShadowType;
  strength: ShadowStrength;
}

export interface EnhanceSettings {
  /** «Mejorar solo»: se calcula para cada foto. */
  auto: boolean;
  /** Los tres van de -100 a 100; 0 no cambia nada. */
  brightness: number;
  contrast: number;
  color: number;
}

export const DEFAULT_SHADOW: Readonly<ShadowSettings> = Object.freeze({
  type: 'contact',
  strength: 'medium',
});

export const NO_ENHANCE: Readonly<EnhanceSettings> = Object.freeze({
  auto: false,
  brightness: 0,
  contrast: 0,
  color: 0,
});

/** Sin nada prendido no hay mejora: así la foto no cuenta como editada. */
export function enhanceOrNull(enhance: EnhanceSettings): EnhanceSettings | null {
  const { auto, brightness, contrast, color } = enhance;
  return auto || brightness || contrast || color ? enhance : null;
}

/** Lado mayor del logo, como fracción del lado menor de la foto. */
export const LOGO_SCALE: Record<LogoSize, number> = { s: 0.13, m: 0.19, l: 0.27 };

export interface PhotoSettings {
  removeBg: boolean;
  background: {
    kind: BackgroundKind;
    /** Cuál de los fondos dibujados (`kind: 'preset'`). */
    preset?: string;
    image?: HTMLCanvasElement | ImageBitmap;
    /** Nombre de la imagen y su clave en la galería (`kind: 'image'`). */
    name?: string;
    key?: string;
  } | null;
  /** `position` 0–8 en una grilla 3×3 (8 = abajo a la derecha). */
  logo: { position: number; size: LogoSize; image?: HTMLCanvasElement } | null;
  frame: { kind: FrameKind; image?: ImageBitmap } | null;
  /** Solo se ve con el fondo borrado. */
  shadow: ShadowSettings | null;
  /** Vale solo para la foto del producto. */
  enhance: EnhanceSettings | null;
  crop: CropId;
  scale: number;
  /** Desplazamiento desde el centro, como fracción de la caja. */
  offsetX: number;
  offsetY: number;
}

export const DEFAULT_SETTINGS: Readonly<PhotoSettings> = Object.freeze({
  removeBg: false,
  background: null,
  logo: null,
  frame: null,
  shadow: null,
  enhance: null,
  crop: 'none',
  scale: 100,
  offsetX: 0,
  offsetY: 0,
});

export const DEFAULT_LOGO = { position: 8, size: 'm' } as const;

export function photoSize(id: CropId): PhotoSize {
  return PHOTO_SIZES.find((size) => size.id === id)!;
}

export function sameSettings(a: PhotoSettings, b: PhotoSettings): boolean {
  return (
    a.removeBg === b.removeBg &&
    a.background?.kind === b.background?.kind &&
    a.background?.preset === b.background?.preset &&
    a.background?.image === b.background?.image &&
    a.logo?.position === b.logo?.position &&
    a.logo?.size === b.logo?.size &&
    a.logo?.image === b.logo?.image &&
    !a.logo === !b.logo &&
    a.frame?.kind === b.frame?.kind &&
    a.frame?.image === b.frame?.image &&
    a.shadow?.type === b.shadow?.type &&
    a.shadow?.strength === b.shadow?.strength &&
    a.enhance?.auto === b.enhance?.auto &&
    a.enhance?.brightness === b.enhance?.brightness &&
    a.enhance?.contrast === b.enhance?.contrast &&
    a.enhance?.color === b.enhance?.color &&
    a.crop === b.crop &&
    a.scale === b.scale &&
    a.offsetX === b.offsetX &&
    a.offsetY === b.offsetY
  );
}
