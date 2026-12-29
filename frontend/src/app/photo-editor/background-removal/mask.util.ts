/** Limpieza de la máscara que devuelve el modelo (1 = producto, 0 = fondo). */

const LOW = 0.2;
const HIGH = 0.8;
/** Manchas sueltas más chicas que esta fracción del área se borran. */
const MIN_PIECE_AREA = 0.0002;
/** Si queda menos que esto a la vista, no hay producto. */
const MIN_VISIBLE_AREA = 0.001;

export interface CleanedMask {
  /** Transparencia por píxel, 0–255. */
  alpha: Uint8ClampedArray;
  /** No quedó casi nada visible. */
  empty: boolean;
}

export function cleanMask(
  raw: ArrayLike<number>,
  width: number,
  height: number,
): CleanedMask {
  const size = width * height;
  let low = Infinity;
  let high = -Infinity;
  for (let i = 0; i < size; i++) {
    if (raw[i] < low) low = raw[i];
    if (raw[i] > high) high = raw[i];
  }
  const alpha = new Uint8ClampedArray(size);
  if (!(high - low > 1e-6)) return { alpha, empty: true };

  for (let i = 0; i < size; i++) {
    const normalized = (raw[i] - low) / (high - low);
    const t = Math.max(0, Math.min(1, (normalized - LOW) / (HIGH - LOW)));
    alpha[i] = 255 * t * t * (3 - 2 * t);
  }
  removeSpecks(alpha, width, height, size * MIN_PIECE_AREA);

  let visible = 0;
  for (let i = 0; i < size; i++) if (alpha[i] >= 128) visible++;
  return { alpha, empty: visible < size * MIN_VISIBLE_AREA };
}

/** Borra los componentes conectados (8 vecinos) con menos de `minArea` píxeles. */
function removeSpecks(
  alpha: Uint8ClampedArray,
  width: number,
  height: number,
  minArea: number,
): void {
  const seen = new Uint8Array(alpha.length);
  // Cada píxel entra una sola vez: sirve de cola y de lista del componente.
  const queue = new Int32Array(alpha.length);
  for (let start = 0; start < alpha.length; start++) {
    if (!alpha[start] || seen[start]) continue;
    seen[start] = 1;
    queue[0] = start;
    let length = 1;
    for (let next = 0; next < length; next++) {
      const x = queue[next] % width;
      const y = (queue[next] - x) / width;
      for (let ny = Math.max(0, y - 1); ny <= Math.min(height - 1, y + 1); ny++) {
        for (let nx = Math.max(0, x - 1); nx <= Math.min(width - 1, x + 1); nx++) {
          const at = ny * width + nx;
          if (!alpha[at] || seen[at]) continue;
          seen[at] = 1;
          queue[length++] = at;
        }
      }
    }
    if (length < minArea) {
      for (let i = 0; i < length; i++) alpha[queue[i]] = 0;
    }
  }
}
