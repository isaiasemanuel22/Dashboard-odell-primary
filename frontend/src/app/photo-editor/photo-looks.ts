/**
 * Lo calculado para «Mejorar» y «Sombra». Guarda solo la última foto: al mover
 * un control no se vuelve a leer ni a calcular lo que no cambió.
 */
import { Drawable } from './photo-composition.util';
import {
  Levels,
  NEUTRAL_LEVELS,
  applyTone,
  autoLevels,
  buildTone,
} from './photo-enhance.util';
import { createCanvas } from './photo-files.util';
import { ShadowLayer, buildShadow } from './photo-shadow.util';
import { EnhanceSettings, ShadowSettings } from './photo-settings';

/** Lado mayor de la foto mejorada en la vista previa. */
export const PREVIEW_SIDE = 1600;

interface ToneCache {
  image: Drawable;
  revision: number;
  base: ImageData;
  canvas: HTMLCanvasElement;
  levels: Levels | null;
  key: string;
}

export class PhotoLooks {
  private tone: ToneCache | null = null;
  private cast: {
    image: Drawable;
    revision: number;
    key: string;
    layer: ShadowLayer | null;
  } | null = null;

  /** `revision` cambia cuando se repinta la misma imagen (correcciones). */
  preview(image: Drawable, revision: number, enhance: EnhanceSettings): HTMLCanvasElement {
    let cache = this.tone;
    if (cache?.image !== image || cache.revision !== revision) {
      const factor = Math.min(1, PREVIEW_SIDE / Math.max(image.width, image.height));
      const canvas = createCanvas({ width: image.width * factor, height: image.height * factor });
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const base = ctx.getImageData(0, 0, canvas.width, canvas.height);
      cache = this.tone = { image, revision, base, canvas, levels: null, key: '' };
    }
    const { auto, brightness, contrast, color } = enhance;
    const key = `${auto}|${brightness}|${contrast}|${color}`;
    if (cache.key !== key) {
      if (auto) cache.levels ??= autoLevels(image);
      const { width, height } = cache.canvas;
      const out = new ImageData(width, height);
      applyTone(cache.base.data, out.data, buildTone(enhance, cache.levels ?? NEUTRAL_LEVELS));
      cache.canvas.getContext('2d')!.putImageData(out, 0, 0);
      cache.key = key;
    }
    return cache.canvas;
  }

  shadow(image: Drawable, revision: number, settings: ShadowSettings): ShadowLayer | null {
    const key = `${settings.type}|${settings.strength}`;
    const cache = this.cast;
    if (cache?.image === image && cache.revision === revision && cache.key === key) {
      return cache.layer;
    }
    const layer = buildShadow(image, settings);
    this.cast = { image, revision, key, layer };
    return layer;
  }

  release(): void {
    if (this.tone) this.tone.canvas.width = this.tone.canvas.height = 0;
    this.tone = null;
    this.cast = null;
  }
}
