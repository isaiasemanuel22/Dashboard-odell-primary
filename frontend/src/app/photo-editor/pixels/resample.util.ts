/**
 * Agranda con Lanczos (sin los halos que deja en los bordes) y suma una nitidez
 * moderada. No inventa detalle. Corre en un worker.
 */
const LOBES = 3;

function lanczos(x: number): number {
  if (x === 0) return 1;
  if (Math.abs(x) >= LOBES) return 0;
  const px = Math.PI * x;
  return (LOBES * Math.sin(px) * Math.sin(px / LOBES)) / (px * px);
}

interface Axis {
  /** Primer píxel de origen de cada destino. */
  start: Int32Array;
  weights: Float32Array;
  taps: number;
  /** Los dos píxeles de origen más cercanos, para recortar el rebote. */
  near: Int32Array;
}

function axis(from: number, to: number): Axis {
  const step = from / to;
  const support = LOBES * Math.max(1, step);
  const taps = Math.ceil(support * 2) + 1;
  const start = new Int32Array(to);
  const near = new Int32Array(to);
  const weights = new Float32Array(to * taps);
  for (let i = 0; i < to; i++) {
    const center = (i + 0.5) * step - 0.5;
    start[i] = Math.ceil(center - support);
    near[i] = Math.floor(center);
    let total = 0;
    for (let t = 0; t < taps; t++) {
      const w = lanczos((start[i] + t - center) / Math.max(1, step));
      weights[i * taps + t] = w;
      total += w;
    }
    for (let t = 0; t < taps; t++) weights[i * taps + t] /= total;
  }
  return { start, weights, taps, near };
}

const clamp = (value: number, max: number) => (value < 0 ? 0 : value > max ? max : value);

/** RGBA sin premultiplicar de `width`×`height` a `outWidth`×`outHeight`. */
export function resample(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  outWidth: number,
  outHeight: number,
): Uint8ClampedArray {
  const across = axis(width, outWidth);
  const down = axis(height, outHeight);
  const out = new Uint8ClampedArray(outWidth * outHeight * 4);
  // Solo se guardan las filas de origen que la columna está usando.
  const rows = new Map<number, Float32Array>();
  const row = (y: number): Float32Array => {
    let found = rows.get(y);
    if (found) return found;
    found = new Float32Array(outWidth * 4);
    for (let x = 0; x < outWidth; x++) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let t = 0; t < across.taps; t++) {
        const w = across.weights[x * across.taps + t];
        if (!w) continue;
        const s = (y * width + clamp(across.start[x] + t, width - 1)) * 4;
        // Premultiplicado: lo transparente no tiñe los bordes.
        const alpha = data[s + 3] / 255;
        r += data[s] * alpha * w;
        g += data[s + 1] * alpha * w;
        b += data[s + 2] * alpha * w;
        a += data[s + 3] * w;
      }
      const first = (y * width + clamp(across.near[x], width - 1)) * 4;
      const second = (y * width + clamp(across.near[x] + 1, width - 1)) * 4;
      const values = [r, g, b, a];
      for (let c = 0; c < 4; c++) {
        const left = c === 3 ? data[first + 3] : (data[first + c] * data[first + 3]) / 255;
        const right = c === 3 ? data[second + 3] : (data[second + c] * data[second + 3]) / 255;
        found[x * 4 + c] = Math.max(Math.min(left, right), Math.min(Math.max(left, right), values[c]));
      }
    }
    rows.set(y, found);
    return found;
  };

  for (let y = 0; y < outHeight; y++) {
    const used: Float32Array[] = [];
    for (let t = 0; t < down.taps; t++) {
      used.push(row(clamp(down.start[y] + t, height - 1)));
    }
    const above = row(clamp(down.near[y], height - 1));
    const below = row(clamp(down.near[y] + 1, height - 1));
    for (let i = 0; i < outWidth * 4; i += 4) {
      const values = [0, 0, 0, 0];
      for (let t = 0; t < down.taps; t++) {
        const w = down.weights[y * down.taps + t];
        if (!w) continue;
        const source = used[t];
        for (let c = 0; c < 4; c++) values[c] += source[i + c] * w;
      }
      for (let c = 0; c < 4; c++) {
        const a = above[i + c];
        const b = below[i + c];
        values[c] = Math.max(Math.min(a, b), Math.min(Math.max(a, b), values[c]));
      }
      const at = y * outWidth * 4 + i;
      const alpha = values[3];
      const unit = alpha > 0 ? 255 / alpha : 0;
      out[at] = values[0] * unit;
      out[at + 1] = values[1] * unit;
      out[at + 2] = values[2] * unit;
      out[at + 3] = alpha;
    }
    for (const key of rows.keys()) if (key < down.start[y]) rows.delete(key);
  }
  return out;
}

/**
 * Nitidez moderada sobre la luminancia, sin pasar del más claro ni del más oscuro
 * de los vecinos: no deja halos. Cambia `data`.
 */
export function sharpen(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  amount = 0.6,
): void {
  const luma = (y: number) => {
    const line = new Float32Array(width);
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      line[x] = data[i] * 0.299 + data[i + 1] * 0.587 + data[i + 2] * 0.114;
    }
    return line;
  };
  // Las tres filas originales: se escribe sobre `data` a medida que avanza.
  let previous = luma(0);
  let current = previous;
  for (let y = 0; y < height; y++) {
    const next = y + 1 < height ? luma(y + 1) : current;
    for (let x = 0; x < width; x++) {
      const l = Math.max(0, x - 1);
      const r = Math.min(width - 1, x + 1);
      const value = current[x];
      const blur =
        (previous[l] + previous[r] + next[l] + next[r] +
          2 * (previous[x] + next[x] + current[l] + current[r]) +
          4 * value) /
        16;
      let low = value;
      let high = value;
      for (const line of [previous, current, next]) {
        for (const at of [l, x, r]) {
          if (line[at] < low) low = line[at];
          if (line[at] > high) high = line[at];
        }
      }
      const delta = Math.max(low, Math.min(high, value + amount * (value - blur) * 2)) - value;
      const i = (y * width + x) * 4;
      data[i] += delta;
      data[i + 1] += delta;
      data[i + 2] += delta;
    }
    previous = current;
    current = next;
  }
}
