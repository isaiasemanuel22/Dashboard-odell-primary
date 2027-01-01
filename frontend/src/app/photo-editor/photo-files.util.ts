/** Abrir fotos, exportarlas y descargarlas. */
import { CompositionLayers, composePhoto, outputSize, Size } from './photo-composition.util';
import { PhotoSettings } from './photo-settings';
import { loadTextFonts } from './photo-text.util';

/** Los formatos de imagen que acepta el backend (`upload.validation.ts`). */
export const ACCEPTED_IMAGES = '.jpg,.jpeg,.png,.gif,.webp,image/jpeg,image/png,image/gif,image/webp';
export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024;

export const OPEN_ERROR = 'No se pudo abrir la foto. Probá con JPG o PNG.';
export const URL_ERROR = 'No se pudo abrir esta foto. Descargala y volvé a subirla.';

export async function openPhotoFile(file: File): Promise<ImageBitmap> {
  const accepted =
    /^image\/(jpeg|png|gif|webp)$/.test(file.type) ||
    /\.(jpe?g|png|gif|webp)$/i.test(file.name);
  if (!accepted) throw new Error(OPEN_ERROR);
  try {
    return await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error(OPEN_ERROR);
  }
}

export async function openPhotoUrl(url: string): Promise<ImageBitmap> {
  try {
    // `no-store`: una copia en caché pedida sin CORS no sirve para el canvas.
    const response = await fetch(url, { mode: 'cors', cache: 'no-store' });
    if (!response.ok) throw new Error();
    return await photoFromBlob(await response.blob());
  } catch {
    throw new Error(URL_ERROR);
  }
}

export function photoFromBlob(blob: Blob): Promise<ImageBitmap> {
  return createImageBitmap(blob, { imageOrientation: 'from-image' });
}

export function createCanvas({ width, height }: Size): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

/** Lado mayor de un fondo guardado en la galería. */
export const BACKGROUND_MAX_SIDE = 2560;

/** La imagen lista para subir a la galería: achicada y dentro del límite. */
export async function backgroundFile(
  name: string,
  image: ImageBitmap,
  maxBytes = MAX_UPLOAD_BYTES,
): Promise<File> {
  const png = hasTransparency(image);
  const type = png ? 'image/png' : 'image/jpeg';
  let factor = Math.min(1, BACKGROUND_MAX_SIDE / Math.max(image.width, image.height));
  for (;;) {
    const canvas = createCanvas({ width: image.width * factor, height: image.height * factor });
    canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
    for (const quality of png ? [undefined] : [0.92, 0.85, 0.75]) {
      const blob = await toBlob(canvas, type, quality);
      if (blob.size <= maxBytes) {
        return new File([blob], `${name}.${png ? 'png' : 'jpg'}`, { type });
      }
    }
    if (Math.max(canvas.width, canvas.height) <= 64) {
      throw new Error('No se pudo achicar la imagen lo suficiente.');
    }
    factor *= 0.85;
  }
}

/**
 * La foto lista para subir: si pesa más de `maxBytes` se achica. Un GIF no se
 * toca (perdería la animación) y, si no se puede abrir, decide el servidor.
 */
export async function uploadablePhoto(
  file: File,
  maxBytes = MAX_UPLOAD_BYTES,
): Promise<File> {
  const gif = file.type === 'image/gif' || /\.gif$/i.test(file.name);
  if (file.size <= maxBytes || gif) return file;
  let image: ImageBitmap | undefined;
  try {
    image = await openPhotoFile(file);
    const name = file.name.replace(/\.[a-z0-9]{2,5}$/i, '') || 'foto';
    return await backgroundFile(name, image, maxBytes);
  } catch {
    return file;
  } finally {
    image?.close();
  }
}

/** Recorta el borde transparente (para el logo). */
export function trimTransparent(source: ImageBitmap): HTMLCanvasElement {
  const canvas = createCanvas(source);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0);
  const { data, width, height } = ctx.getImageData(0, 0, canvas.width, canvas.height);
  let left = width;
  let top = height;
  let right = -1;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] <= 8) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = y;
    }
  }
  if (right < 0) return canvas;
  const trimmed = createCanvas({ width: right - left + 1, height: bottom - top + 1 });
  trimmed.getContext('2d')!.drawImage(canvas, -left, -top);
  return trimmed;
}

export function hasTransparency(source: ImageBitmap): boolean {
  const canvas = createCanvas({ width: 64, height: 64 });
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(source, 0, 0, 64, 64);
  const { data } = ctx.getImageData(0, 0, 64, 64);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

let brandLogo: Promise<HTMLCanvasElement | null> | null = null;

export function loadBrandLogo(): Promise<HTMLCanvasElement | null> {
  brandLogo ??= openPhotoUrl('/logo.png')
    .then((bitmap) => {
      const logo = trimTransparent(bitmap);
      bitmap.close();
      return logo;
    })
    .catch(() => {
      brandLogo = null;
      return null;
    });
  return brandLogo;
}

/** Sin fondo detrás, la foto queda transparente: solo PNG la conserva. */
export function needsPng(settings: PhotoSettings): boolean {
  return settings.removeBg && !settings.background;
}

export interface ExportedPhoto {
  blob: Blob;
  width: number;
  height: number;
  format: 'jpg' | 'png';
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality?: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('No se pudo generar la foto.'))),
      type,
      quality,
    ),
  );
}

/**
 * Exporta a la medida exacta. Con `maxBytes` baja la calidad y después el
 * tamaño hasta entrar.
 */
export async function exportPhoto(
  layers: CompositionLayers,
  format: 'jpg' | 'png',
  maxBytes = Infinity,
): Promise<ExportedPhoto> {
  const finalFormat = needsPng(layers.settings) ? 'png' : format;
  const size = outputSize(layers.photo, layers.settings.crop);
  const type = finalFormat === 'png' ? 'image/png' : 'image/jpeg';
  const qualities = finalFormat === 'png' ? [undefined] : [0.92, 0.85, 0.75, 0.65];
  let factor = 1;
  try {
    if (layers.settings.texts.length) await loadTextFonts(layers.settings.texts);
    for (;;) {
      const canvas = createCanvas({
        width: size.width * factor,
        height: size.height * factor,
      });
      composePhoto(
        canvas.getContext('2d')!,
        canvas,
        layers,
        finalFormat === 'jpg' ? '#ffffff' : undefined,
      );
      for (const quality of qualities) {
        const blob = await toBlob(canvas, type, quality);
        if (blob.size <= maxBytes) {
          const { width, height } = canvas;
          return { blob, width, height, format: finalFormat };
        }
      }
      if (Math.max(canvas.width, canvas.height) <= 64) {
        throw new Error('No se pudo achicar la foto lo suficiente.');
      }
      factor *= 0.85;
    }
  } finally {
    layers.release?.();
  }
}

export function exportFile(original: string, result: ExportedPhoto): File {
  const base = original.replace(/\.[a-z0-9]{2,5}$/i, '') || 'foto';
  return new File(
    [result.blob],
    `${base}-${result.width}x${result.height}.${result.format}`,
    { type: result.blob.type },
  );
}

export function downloadFile(file: File): void {
  const url = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = url;
  link.download = file.name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Nombre de una foto a partir de su URL (Firebase codifica la ruta). */
export function nameFromUrl(url: string): string {
  try {
    const path = decodeURIComponent(new URL(url).pathname);
    return path.split('/').pop() || 'foto';
  } catch {
    return 'foto';
  }
}
