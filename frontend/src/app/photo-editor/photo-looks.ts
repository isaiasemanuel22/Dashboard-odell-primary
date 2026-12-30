/**
 * Lo calculado para dibujar la foto en curso: copias chicas, contornos, mejora y
 * sombras, una vez por imagen. Al mover algo no se vuelve a calcular lo que no
 * cambió, y al pasar a otra foto se suelta todo.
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
import { Bounds, visibleBounds } from './photo-products.util';
import { ShadowLayer, buildShadow } from './photo-shadow.util';
import { EnhanceSettings, ShadowSettings } from './photo-settings';

/** Lado mayor de la foto mejorada en la vista previa. */
export const PREVIEW_SIDE = 1600;
/** Lado mayor de la copia de cada producto sumado. */
export const PART_SIDE = 1280;

interface Entry {
  /** Cambia cuando se repinta la misma imagen (correcciones). */
  revision: number;
  small?: HTMLCanvasElement;
  bounds?: Bounds;
  tone?: {
    base: ImageData;
    canvas: HTMLCanvasElement;
    levels: Levels | null;
    key: string;
  };
  shadow?: { key: string; layer: ShadowLayer | null };
}

function shrink(image: Drawable, side: number): HTMLCanvasElement {
  const factor = Math.min(1, side / Math.max(image.width, image.height));
  const canvas = createCanvas({ width: image.width * factor, height: image.height * factor });
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  return canvas;
}

export class PhotoLooks {
  private readonly entries = new Map<Drawable, Entry>();

  /** Copia reducida para la vista previa. */
  small(image: Drawable, revision: number): HTMLCanvasElement {
    return (this.entry(image, revision).small ??= shrink(image, PART_SIDE));
  }

  bounds(image: Drawable, revision: number): Bounds {
    return (this.entry(image, revision).bounds ??= visibleBounds(image));
  }

  preview(image: Drawable, revision: number, enhance: EnhanceSettings): HTMLCanvasElement {
    const entry = this.entry(image, revision);
    if (!entry.tone) {
      const factor = Math.min(1, PREVIEW_SIDE / Math.max(image.width, image.height));
      const canvas = createCanvas({ width: image.width * factor, height: image.height * factor });
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      const base = ctx.getImageData(0, 0, canvas.width, canvas.height);
      entry.tone = { base, canvas, levels: null, key: '' };
    }
    const tone = entry.tone;
    const { auto, brightness, contrast, color } = enhance;
    const key = `${auto}|${brightness}|${contrast}|${color}`;
    if (tone.key !== key) {
      if (auto) tone.levels ??= autoLevels(image);
      const { width, height } = tone.canvas;
      const out = new ImageData(width, height);
      applyTone(tone.base.data, out.data, buildTone(enhance, tone.levels ?? NEUTRAL_LEVELS));
      tone.canvas.getContext('2d')!.putImageData(out, 0, 0);
      tone.key = key;
    }
    return tone.canvas;
  }

  shadow(image: Drawable, revision: number, settings: ShadowSettings): ShadowLayer | null {
    const entry = this.entry(image, revision);
    const key = `${settings.type}|${settings.strength}`;
    if (entry.shadow?.key !== key) {
      entry.shadow = { key, layer: buildShadow(image, settings) };
    }
    return entry.shadow.layer;
  }

  release(): void {
    for (const entry of this.entries.values()) this.drop(entry);
    this.entries.clear();
  }

  private entry(image: Drawable, revision: number): Entry {
    let entry = this.entries.get(image);
    if (entry?.revision !== revision) {
      if (entry) this.drop(entry);
      entry = { revision };
      this.entries.set(image, entry);
    }
    return entry;
  }

  /** Las sombras no se vacían: una exportación puede estar dibujándolas. */
  private drop({ small, tone }: Entry): void {
    for (const canvas of [small, tone?.canvas]) {
      if (canvas) canvas.width = canvas.height = 0;
    }
  }
}
