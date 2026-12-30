/**
 * «Mejorar»: brillo, contraste y color calculados píxel por píxel (sin
 * `ctx.filter`, que Safari no soporta). La luz se cambia escalando los tres
 * canales por igual, así el producto no cambia de color.
 */
import { Drawable } from './photo-composition.util';
import { createCanvas } from './photo-files.util';
import { EnhanceSettings } from './photo-settings';

/** Corrección automática: punto negro, ganancia y medios tonos. */
export interface Levels {
  readonly black: number;
  readonly gain: number;
  readonly gamma: number;
}

/** Curva lista para aplicar: por cada luminosidad, cuánto escalar y sumar. */
export interface Tone {
  readonly scale: Float32Array;
  readonly shift: Float32Array;
  readonly saturation: number;
}

export const NEUTRAL_LEVELS: Levels = { black: 0, gain: 1, gamma: 1 };

const SAMPLE_SIDE = 256;
/** Escalar más que esto amplifica el ruido de las sombras: el resto se suma. */
const MAX_RATIO = 1.6;
/** Filas por tanda al procesar la foto entera. */
const BAND = 256;

const luma = (r: number, g: number, b: number) => (r * 77 + g * 150 + b * 29) >> 8;

/** Se calcula sobre una muestra chica y solo con los píxeles visibles. */
export function autoLevels(image: Drawable): Levels {
  const factor = Math.min(1, SAMPLE_SIDE / Math.max(image.width, image.height));
  const sample = createCanvas({ width: image.width * factor, height: image.height * factor });
  const ctx = sample.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0, sample.width, sample.height);
  const { data } = ctx.getImageData(0, 0, sample.width, sample.height);
  const histogram = new Uint32Array(256);
  let total = 0;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3] < 128) continue;
    histogram[luma(data[i], data[i + 1], data[i + 2])]++;
    total++;
  }
  if (!total) return NEUTRAL_LEVELS;
  const percentile = (fraction: number) => {
    let seen = 0;
    for (let value = 0; value < 256; value++) {
      seen += histogram[value];
      if (seen >= total * fraction) return value;
    }
    return 255;
  };
  const low = percentile(0.005);
  const high = percentile(0.995);
  const median = percentile(0.5);
  const black = Math.min(low, 24) * 0.6;
  const span = Math.max(1, high - black);
  // Sube los claros hasta un 15 %, sin pasar de 245, y nunca los baja.
  const target = Math.max(high, Math.min(245, black + span * 1.15));
  const gain = Math.min(1.2, target / span);
  const gamma = high < 220 && (median - black) * gain < 100 ? 0.9 : 1;
  return { black, gain, gamma };
}

export function buildTone(enhance: EnhanceSettings, levels: Levels): Tone {
  const { auto, brightness, contrast, color } = enhance;
  const scale = new Float32Array(256);
  const shift = new Float32Array(256);
  const exponent = 2 ** (-brightness / 110);
  const slope = 1 + (contrast / 100) * (contrast > 0 ? 0.6 : 0.5);
  const clamp = (value: number) => Math.max(0, Math.min(255, value));
  for (let y = 0; y < 256; y++) {
    let value = y;
    if (auto) {
      value = clamp((value - levels.black) * levels.gain);
      value = 255 * (value / 255) ** levels.gamma;
    }
    value = 255 * (value / 255) ** exponent;
    value = clamp(128 + (value - 128) * slope);
    const ratio = y ? Math.min(MAX_RATIO, value / y) : 1;
    scale[y] = ratio;
    shift[y] = value - y * ratio;
  }
  const saturation = 1 + (color / 100) * (color > 0 ? 0.6 : 1);
  return { scale, shift, saturation };
}

/** `from` y `to` pueden ser el mismo arreglo. */
export function applyTone(from: Uint8ClampedArray, to: Uint8ClampedArray, tone: Tone): void {
  const { scale, shift, saturation } = tone;
  for (let i = 0; i < from.length; i += 4) {
    let r = from[i];
    let g = from[i + 1];
    let b = from[i + 2];
    const y = luma(r, g, b);
    let ratio = scale[y];
    const add = shift[y];
    const top = r > g ? (r > b ? r : b) : g > b ? g : b;
    // Sin quemar: ningún canal pasa de 255, y los tres se escalan igual.
    if (top * ratio + add > 255) ratio = (255 - add) / top;
    r = r * ratio + add;
    g = g * ratio + add;
    b = b * ratio + add;
    if (saturation !== 1) {
      const gray = (r * 77 + g * 150 + b * 29) / 256;
      r = gray + (r - gray) * saturation;
      g = gray + (g - gray) * saturation;
      b = gray + (b - gray) * saturation;
    }
    to[i] = r;
    to[i + 1] = g;
    to[i + 2] = b;
    to[i + 3] = from[i + 3];
  }
}

/** La foto entera mejorada, en su medida; por tandas para no duplicarla en memoria. */
export function enhanceImage(image: Drawable, enhance: EnhanceSettings): HTMLCanvasElement {
  const canvas = createCanvas(image);
  const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
  ctx.drawImage(image, 0, 0);
  const tone = buildTone(enhance, enhance.auto ? autoLevels(image) : NEUTRAL_LEVELS);
  for (let top = 0; top < canvas.height; top += BAND) {
    const band = ctx.getImageData(0, top, canvas.width, Math.min(BAND, canvas.height - top));
    applyTone(band.data, band.data, tone);
    ctx.putImageData(band, 0, top);
  }
  return canvas;
}
