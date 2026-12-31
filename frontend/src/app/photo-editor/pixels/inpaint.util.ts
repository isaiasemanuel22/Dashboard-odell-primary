/**
 * Rellena un hueco según lo que lo rodea. Sobre algo liso o un degradé, se
 * interpola desde el borde y se le pone el grano de al lado. Sobre textura se
 * copian parches reales (Criminisi), solo de colores que estén en el borde.
 * Sin modelo ni dependencias: corre en un worker.
 */

export interface InpaintInput {
  width: number;
  height: number;
  /** RGBA. */
  data: Uint8ClampedArray;
  /** 1 = rellenar. */
  hole: Uint8Array;
  /** 1 = se puede copiar de ahí. */
  allowed: Uint8Array;
}

/** Radio del parche (9 × 9). */
const RADIUS = 4;
/** Candidatos que se prueban por paso, antes de afinar alrededor del mejor. */
const CANDIDATES = 8000;
/** Cuánto se puede correr el tono de un parche para seguir un degradé. */
const MAX_SHIFT = 14;
/** Lo que pesa la distancia contra el parecido. */
const FAR = 500;

/** Ancho del anillo que se mira alrededor del hueco. */
const RING = 10;
/** Con textura y un hueco más grande, se rellena en chico. */
const MAX_PATCH_HOLE = 45_000;

/** Devuelve una copia de `data` con el hueco relleno. */
export function inpaint(input: InpaintInput): Uint8ClampedArray {
  const ring = ringAround(input);
  if (ring.length < 12) return patches(input, null);
  const surface = fitSurface(input, ring);
  if (isSmooth(input, surface)) return smoothFill(input, surface);
  let holes = 0;
  for (let i = 0; i < input.hole.length; i++) holes += input.hole[i];
  const colors = ringColors(input, ring);
  if (holes <= MAX_PATCH_HOLE) return patches(input, colors);
  return shrunk(input, Math.sqrt(MAX_PATCH_HOLE / holes), colors);
}

/** Lo que se puede mirar a menos de `RING` píxeles del hueco. */
function ringAround({ width, height, hole, allowed }: InpaintInput): number[] {
  const seen = hole.slice();
  let edge: number[] = [];
  for (let i = 0; i < hole.length; i++) if (hole[i]) edge.push(i);
  const ring: number[] = [];
  for (let step = 0; step < RING; step++) {
    const next: number[] = [];
    for (const i of edge) {
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= width * height || seen[j]) continue;
        seen[j] = 1;
        next.push(j);
        if (allowed[j]) ring.push(j);
      }
    }
    edge = next;
  }
  return ring;
}

interface Surface {
  /** 6 coeficientes por canal. */
  terms: number[][];
  /** Los del anillo que siguen la superficie (1) y los ajenos (0). */
  clean: Uint8Array;
  ring: readonly number[];
  value(i: number, channel: number): number;
}

/** Superficie de segundo grado sobre el anillo, sin dejarse arrastrar por lo ajeno. */
function fitSurface({ width, height, data }: InpaintInput, ring: readonly number[]): Surface {
  const basis = (i: number) => {
    const x = ((i % width) / width) * 2 - 1;
    const y = (Math.floor(i / width) / height) * 2 - 1;
    return [1, x, y, x * x, x * y, y * y];
  };
  const clean = new Uint8Array(ring.length).fill(1);
  const surface: Surface = {
    terms: [[], [], []],
    clean,
    ring,
    value(i, channel) {
      const b = basis(i);
      const t = this.terms[channel];
      return t[0] + t[1] * b[1] + t[2] * b[2] + t[3] * b[3] + t[4] * b[4] + t[5] * b[5];
    },
  };
  // El primer ajuste parte del color más común: lo ajeno no lo tuerce.
  const median = [0, 1, 2].map((c) => middle(ring.map((i) => data[i * 4 + c])));
  surface.terms = median.map((value) => [value, 0, 0, 0, 0, 0]);
  for (let round = 0; round < 5; round++) {
    const off = ring.map((i) =>
      Math.max(
        Math.abs(data[i * 4] - surface.value(i, 0)),
        Math.abs(data[i * 4 + 1] - surface.value(i, 1)),
        Math.abs(data[i * 4 + 2] - surface.value(i, 2)),
      ),
    );
    const limit = Math.max(round < 2 ? 40 : 16, 3.5 * middle(off));
    for (let n = 0; n < ring.length; n++) clean[n] = off[n] <= limit ? 1 : 0;
    surface.terms = [0, 1, 2].map((c) => {
      const sums = Array.from({ length: 6 }, () => new Array<number>(7).fill(0));
      ring.forEach((i, n) => {
        if (!clean[n]) return;
        const b = basis(i);
        for (let row = 0; row < 6; row++) {
          for (let col = 0; col < 6; col++) sums[row][col] += b[row] * b[col];
          sums[row][6] += b[row] * data[i * 4 + c];
        }
      });
      // Un poco de freno a la curvatura: un anillo angosto no la define.
      for (let row = 1; row < 6; row++) sums[row][row] += row < 3 ? 1e-3 : 0.5;
      return solve(sums);
    });
  }
  return surface;
}

function middle(values: number[]): number {
  if (!values.length) return 0;
  const sorted = Float32Array.from(values).sort();
  return sorted[sorted.length >> 1];
}

function solve(rows: number[][]): number[] {
  const n = rows.length;
  for (let col = 0; col < n; col++) {
    let pivot = col;
    for (let row = col + 1; row < n; row++) {
      if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
    }
    [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
    const lead = rows[col][col] || 1e-9;
    for (let row = 0; row < n; row++) {
      if (row === col) continue;
      const factor = rows[row][col] / lead;
      for (let k = col; k <= n; k++) rows[row][k] -= factor * rows[col][k];
    }
  }
  return rows.map((row, i) => row[n] / (row[i] || 1e-9));
}

const light = (data: Uint8ClampedArray, i: number) =>
  data[i * 4] * 0.299 + data[i * 4 + 1] * 0.587 + data[i * 4 + 2] * 0.114;

/**
 * Liso o degradé: el anillo sigue la superficie y entre vecinos cambia poco
 * (grano). Puede haber unos píxeles ajenos, o un objeto que llega por uno o dos
 * lados; un estampado, que asoma por muchos, no es liso.
 */
function isSmooth(input: InpaintInput, { ring, clean }: Surface): boolean {
  const { width, data } = input;
  const inside = new Set<number>();
  const outside = new Set<number>();
  ring.forEach((i, n) => (clean[n] ? inside : outside).add(i));
  const share = inside.size / ring.length;
  if (share < 0.6 || (share < 0.92 && clusters(outside, width) > 2)) return false;
  const rough: number[] = [];
  for (const i of inside) {
    for (const j of [i + 1, i + width]) {
      if (inside.has(j)) rough.push(Math.abs(light(data, i) - light(data, j)));
    }
  }
  rough.sort((a, b) => a - b);
  return rough.length > 0 && rough[rough.length >> 1] <= 6 && rough[Math.floor(rough.length * 0.9)] <= 14;
}

/** Cuántas manchas separadas (de cierto tamaño) forman esos píxeles. */
function clusters(pixels: ReadonlySet<number>, width: number): number {
  const left = new Set(pixels);
  let found = 0;
  for (const start of left) {
    left.delete(start);
    const stack = [start];
    let size = 0;
    while (stack.length) {
      const at = stack.pop()!;
      size++;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          const next = at + dy * width + dx;
          if (left.delete(next)) stack.push(next);
        }
      }
    }
    if (size >= 12) found++;
  }
  return found;
}

/** Hasta dónde se respeta un objeto vecino que el trazo mordió. */
const BITE = 16;

/**
 * Lo del hueco que es continuación de algo ajeno de afuera (el borde de un
 * producto rozado con el pincel): queda como estaba.
 */
function bitten({ width, data, hole }: InpaintInput, surface: Surface): Set<number> {
  const kept = new Set<number>();
  let edge = surface.ring.filter((_, n) => !surface.clean[n]);
  const ring = new Set(edge);
  for (let step = 0; step < RING + BITE && edge.length; step++) {
    const next: number[] = [];
    for (const i of edge) {
      for (const j of [i - 1, i + 1, i - width, i + width]) {
        if (j < 0 || j >= hole.length || !hole[j] || kept.has(j) || ring.has(j)) continue;
        let change = 0;
        let off = 0;
        for (let c = 0; c < 3; c++) {
          change = Math.max(change, Math.abs(data[j * 4 + c] - data[i * 4 + c]));
          off = Math.max(off, Math.abs(data[j * 4 + c] - surface.value(j, c)));
        }
        if (change > 40 || off < 40) continue;
        kept.add(j);
        next.push(j);
      }
    }
    edge = next;
  }
  return kept;
}

/**
 * La superficie, más la diferencia del borde repartida hacia adentro (empalma sin
 * costura), más el grano del anillo.
 */
function smoothFill(input: InpaintInput, surface: Surface): Uint8ClampedArray {
  const { width, height, data, hole } = input;
  const { ring, clean } = surface;
  const inside = new Set<number>();
  ring.forEach((i, n) => clean[n] && inside.add(i));

  /** Promedio de los limpios de alrededor: el borde no arrastra el grano. */
  const around = (i: number, reach: number, channel: number) => {
    let sum = 0;
    let count = 0;
    for (let dy = -reach; dy <= reach; dy++) {
      for (let dx = -reach; dx <= reach; dx++) {
        const j = i + dy * width + dx;
        if (!inside.has(j)) continue;
        sum += data[j * 4 + channel];
        count++;
      }
    }
    return count ? sum / count : data[i * 4 + channel];
  };

  const offset: Field = {
    width,
    height,
    values: new Float32Array(width * height * 3),
    free: hole,
    known: new Uint8Array(width * height),
  };
  for (const i of inside) {
    const x = i % width;
    if (!(hole[i - 1] && x > 0) && !(hole[i + 1] && x < width - 1) && !hole[i - width] && !hole[i + width]) {
      continue;
    }
    offset.known[i] = 1;
    for (let c = 0; c < 3; c++) offset.values[i * 3 + c] = around(i, 3, c) - surface.value(i, c);
  }
  spreadInward(offset);

  // Grano: cuánto se aparta cada limpio de su promedio, en bloques para no
  // romper el dibujo que forma.
  const grain = new Float32Array(width * height * 3);
  const usable: number[] = [];
  for (const i of inside) {
    for (let c = 0; c < 3; c++) grain[i * 3 + c] = data[i * 4 + c] - around(i, 2, c);
    usable.push(i);
  }
  const BLOCK = 6;
  const random = seeded(width * 31 + height);
  const blocks = usable.filter((i) => {
    for (let dy = 0; dy < BLOCK; dy++) {
      for (let dx = 0; dx < BLOCK; dx++) if (!inside.has(i + dy * width + dx)) return false;
    }
    return (i % width) + BLOCK <= width;
  });
  const picks = new Map<number, number>();

  const kept = bitten(input, surface);
  const out = data.slice();
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i] || kept.has(i)) continue;
    const x = i % width;
    const y = (i - x) / width;
    let from: number;
    if (blocks.length) {
      const key = Math.floor(y / BLOCK) * width + Math.floor(x / BLOCK);
      let start = picks.get(key);
      if (start === undefined) {
        picks.set(key, (start = blocks[Math.floor(random() * blocks.length)]));
      }
      from = start + (y % BLOCK) * width + (x % BLOCK);
    } else from = usable[Math.floor(random() * usable.length)];
    for (let c = 0; c < 3; c++) {
      out[i * 4 + c] = surface.value(i, c) + offset.values[i * 3 + c] + grain[from * 3 + c] * 1.05;
    }
  }
  return out;
}

function seeded(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    return (state >>> 0) / 4294967296;
  };
}

interface Field {
  width: number;
  height: number;
  values: Float32Array;
  /** 1 = a calcular. */
  free: Uint8Array;
  /** 1 = dato del borde. */
  known: Uint8Array;
}

/** Reparte los valores del borde dentro del hueco (membrana, de grueso a fino). */
function spreadInward(field: Field): void {
  const { width, height, values, free, known } = field;
  if (Math.min(width, height) > 8) {
    const small = halve(field);
    spreadInward(small);
    for (let i = 0; i < free.length; i++) {
      if (!free[i]) continue;
      const x = i % width;
      const from = ((((i - x) / width) >> 1) * small.width + (x >> 1)) * 3;
      for (let c = 0; c < 3; c++) values[i * 3 + c] = small.values[from + c];
    }
  }
  const total = [0, 0, 0];
  for (let round = 0; round < 12; round++) {
    for (let i = 0; i < free.length; i++) {
      if (!free[i]) continue;
      const x = i % width;
      let n = 0;
      total[0] = total[1] = total[2] = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j < 0 || j >= free.length || (!free[j] && !known[j])) continue;
        n++;
        for (let c = 0; c < 3; c++) total[c] += values[j * 3 + c];
      }
      if (n) for (let c = 0; c < 3; c++) values[i * 3 + c] = total[c] / n;
    }
  }
}

/** Mitad de tamaño; el borde promedia solo sus datos. */
function halve({ width, height, values, free, known }: Field): Field {
  const w = Math.ceil(width / 2);
  const h = Math.ceil(height / 2);
  const small: Field = {
    width: w,
    height: h,
    values: new Float32Array(w * h * 3),
    free: new Uint8Array(w * h),
    known: new Uint8Array(w * h),
  };
  const count = new Uint8Array(w * h);
  for (let i = 0; i < free.length; i++) {
    const x = i % width;
    const to = (((i - x) / width) >> 1) * w + (x >> 1);
    if (known[i]) {
      count[to]++;
      for (let c = 0; c < 3; c++) small.values[to * 3 + c] += values[i * 3 + c];
    } else if (free[i]) small.free[to] = 1;
  }
  for (let to = 0; to < count.length; to++) {
    if (!count[to]) continue;
    small.known[to] = 1;
    small.free[to] = 0;
    for (let c = 0; c < 3; c++) small.values[to * 3 + c] /= count[to];
  }
  return small;
}

/** Colores que tiene el anillo (cubos de 32 niveles y sus vecinos). */
function ringColors({ data }: InpaintInput, ring: readonly number[]): Uint8Array {
  const counts = new Uint32Array(512);
  for (const i of ring) counts[bin(data, i)]++;
  const present = new Uint8Array(512);
  // Unos pocos píxeles ajenos no habilitan su color.
  const enough = Math.max(3, ring.length * 0.015);
  for (let n = 0; n < 512; n++) {
    if (counts[n] < enough) continue;
    const r = n >> 6;
    const g = (n >> 3) & 7;
    const b = n & 7;
    for (let dr = -1; dr <= 1; dr++) {
      for (let dg = -1; dg <= 1; dg++) {
        for (let db = -1; db <= 1; db++) {
          const [x, y, z] = [r + dr, g + dg, b + db];
          if (x >= 0 && x < 8 && y >= 0 && y < 8 && z >= 0 && z < 8) present[(x << 6) | (y << 3) | z] = 1;
        }
      }
    }
  }
  return present;
}

function bin(data: Uint8ClampedArray, i: number): number {
  return ((data[i * 4] >> 5) << 6) | ((data[i * 4 + 1] >> 5) << 3) | (data[i * 4 + 2] >> 5);
}

/** Rellena con textura en chico y lo lleva al tamaño real. */
function shrunk(input: InpaintInput, scale: number, colors: Uint8Array): Uint8ClampedArray {
  const { width, height, data, hole, allowed } = input;
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const small: InpaintInput = {
    width: w,
    height: h,
    data: new Uint8ClampedArray(w * h * 4),
    hole: new Uint8Array(w * h),
    allowed: new Uint8Array(w * h).fill(1),
  };
  const sum = new Float64Array(w * h * 4);
  const count = new Uint32Array(w * h);
  for (let y = 0; y < height; y++) {
    const sy = Math.min(h - 1, Math.floor((y * h) / height));
    for (let x = 0; x < width; x++) {
      const to = sy * w + Math.min(w - 1, Math.floor((x * w) / width));
      const i = y * width + x;
      if (hole[i]) small.hole[to] = 1;
      else {
        if (!allowed[i]) small.allowed[to] = 0;
        for (let c = 0; c < 4; c++) sum[to * 4 + c] += data[i * 4 + c];
        count[to]++;
      }
    }
  }
  for (let i = 0; i < count.length; i++) {
    for (let c = 0; c < 4; c++) small.data[i * 4 + c] = count[i] ? sum[i * 4 + c] / count[i] : 0;
  }
  const filled = patches(small, colors);
  const out = data.slice();
  for (let i = 0; i < hole.length; i++) {
    if (!hole[i]) continue;
    const x = Math.max(0, Math.min(w - 1.001, ((i % width) + 0.5) * (w / width) - 0.5));
    const y = Math.max(0, Math.min(h - 1.001, (Math.floor(i / width) + 0.5) * (h / height) - 0.5));
    const [x0, y0] = [Math.floor(x), Math.floor(y)];
    const [fx, fy] = [x - x0, y - y0];
    const at = (dx: number, dy: number, c: number) =>
      filled[(Math.min(h - 1, y0 + dy) * w + Math.min(w - 1, x0 + dx)) * 4 + c];
    for (let c = 0; c < 3; c++) {
      out[i * 4 + c] =
        (at(0, 0, c) * (1 - fx) + at(1, 0, c) * fx) * (1 - fy) +
        (at(0, 1, c) * (1 - fx) + at(1, 1, c) * fx) * fy;
    }
  }
  return out;
}

/** Criminisi: primero por donde llega un borde; solo parches de `colors`. */
function patches(
  { width, height, data, hole, allowed }: InpaintInput,
  colors: Uint8Array | null,
): Uint8ClampedArray {
  const out = data.slice();
  const size = width * height;
  const unknown = hole.slice();
  const confidence = new Float32Array(size);
  let left = 0;
  for (let i = 0; i < size; i++) {
    if (unknown[i]) left++;
    else confidence[i] = 1;
  }
  if (!left) return out;
  let sources = sourceCenters(width, height, hole, allowed);
  if (colors) sources = compatible(data, width, sources, colors);
  if (!sources.length) {
    flood(out, width, height, unknown);
    return out;
  }
  const valid = new Uint8Array(size);
  for (const source of sources) valid[source] = 1;
  const stride = Math.max(1, Math.ceil(sources.length / CANDIDATES));
  const light = new Float32Array(size);
  const shade = (i: number) => {
    light[i] = out[i * 4] * 0.299 + out[i * 4 + 1] * 0.587 + out[i * 4 + 2] * 0.114;
  };
  for (let i = 0; i < size; i++) if (!unknown[i]) shade(i);

  const front = new Set<number>();
  const touches = (i: number) => {
    const x = i % width;
    return (
      (x > 0 && !unknown[i - 1]) ||
      (x < width - 1 && !unknown[i + 1]) ||
      (i >= width && !unknown[i - width]) ||
      (i < size - width && !unknown[i + width])
    );
  };
  for (let i = 0; i < size; i++) if (unknown[i] && touches(i)) front.add(i);

  /** Lo que se sabe alrededor, por cuánto llega un borde perpendicular al frente. */
  const priority = (at: number): [number, number] => {
    const x = at % width;
    const y = (at - x) / width;
    let known = 0;
    let gx = 0;
    let gy = 0;
    let strong = 0;
    for (let ny = Math.max(1, y - RADIUS); ny <= Math.min(height - 2, y + RADIUS); ny++) {
      for (let nx = Math.max(1, x - RADIUS); nx <= Math.min(width - 2, x + RADIUS); nx++) {
        const i = ny * width + nx;
        if (unknown[i]) continue;
        known += confidence[i];
        if (unknown[i - 1] || unknown[i + 1] || unknown[i - width] || unknown[i + width]) continue;
        const dx = light[i + 1] - light[i - 1];
        const dy = light[i + width] - light[i - width];
        if (dx * dx + dy * dy > strong) {
          strong = dx * dx + dy * dy;
          gx = dx;
          gy = dy;
        }
      }
    }
    const sure = known / (RADIUS * 2 + 1) ** 2;
    const open = (i: number, inside: boolean) => (inside ? unknown[i] : 0);
    const normalX = open(at + 1, x < width - 1) - open(at - 1, x > 0);
    const normalY = open(at + width, y < height - 1) - open(at - width, y > 0);
    const length = Math.hypot(normalX, normalY) || 1;
    // La línea que llega corre perpendicular al gradiente.
    const edge = Math.abs(-gy * normalX + gx * normalY) / length / 255;
    return [sure * (edge + 0.03), sure];
  };

  const cache = new Map<number, [number, number]>();
  const offsets: number[] = [];
  const reach = Math.max(width, height);
  while (left > 0 && front.size) {
    let target = -1;
    let best = -1;
    let sure = 0;
    for (const at of front) {
      let found = cache.get(at);
      if (!found) cache.set(at, (found = priority(at)));
      if (found[0] > best) {
        [best, sure] = found;
        target = at;
      }
    }
    const tx = target % width;
    const ty = (target - tx) / width;
    offsets.length = 0;
    for (let dy = -RADIUS; dy <= RADIUS; dy++) {
      if (ty + dy < 0 || ty + dy >= height) continue;
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        if (tx + dx < 0 || tx + dx >= width) continue;
        const i = target + dy * width + dx;
        if (!unknown[i] && allowed[i]) offsets.push(dy * width + dx);
      }
    }

    let chosen = sources[0];
    let cost = Infinity;
    const attempt = (from: number) => {
      // A igual parecido gana el de más cerca.
      const away =
        Math.hypot((from % width) - tx, Math.floor(from / width) - ty) / reach;
      const limit = cost - away * FAR * offsets.length;
      let total = 0;
      for (let n = 0; n < offsets.length && total < limit; n++) {
        const a = (target + offsets[n]) * 4;
        const b = (from + offsets[n]) * 4;
        const r = out[a] - out[b];
        const g = out[a + 1] - out[b + 1];
        const l = out[a + 2] - out[b + 2];
        total += r * r + g * g + l * l;
      }
      if (total < limit) {
        cost = total + away * FAR * offsets.length;
        chosen = from;
      }
    };
    for (let n = 0; n < sources.length; n += stride) attempt(sources[n]);
    if (stride > 1) {
      const around = chosen;
      const span = Math.min(8, stride);
      for (let dy = -span; dy <= span; dy++) {
        for (let dx = -span; dx <= span; dx++) {
          const from = around + dy * width + dx;
          if (from >= 0 && from < size && valid[from]) attempt(from);
        }
      }
    }

    // El tono se ajusta a lo que rodea al hueco.
    const shift = [0, 0, 0];
    for (const offset of offsets) {
      for (let c = 0; c < 3; c++) {
        shift[c] += out[(target + offset) * 4 + c] - out[(chosen + offset) * 4 + c];
      }
    }
    for (let c = 0; c < 3; c++) {
      shift[c] = offsets.length
        ? Math.max(-MAX_SHIFT, Math.min(MAX_SHIFT, shift[c] / offsets.length))
        : 0;
    }

    const filled: number[] = [];
    for (let dy = -RADIUS; dy <= RADIUS; dy++) {
      if (ty + dy < 0 || ty + dy >= height) continue;
      for (let dx = -RADIUS; dx <= RADIUS; dx++) {
        if (tx + dx < 0 || tx + dx >= width) continue;
        const i = target + dy * width + dx;
        if (!unknown[i]) continue;
        const from = chosen + dy * width + dx;
        for (let c = 0; c < 3; c++) out[i * 4 + c] = out[from * 4 + c] + shift[c];
        unknown[i] = 0;
        confidence[i] = sure;
        front.delete(i);
        filled.push(i);
        left--;
      }
    }
    for (const i of filled) {
      shade(i);
      const x = i % width;
      for (const j of [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width]) {
        if (j >= 0 && j < size && unknown[j]) front.add(j);
      }
    }
    // Solo cambió la prioridad de lo que quedó cerca de lo pintado.
    for (const at of cache.keys()) {
      const x = at % width;
      const y = (at - x) / width;
      if (!unknown[at] || (Math.abs(x - tx) <= RADIUS * 2 + 1 && Math.abs(y - ty) <= RADIUS * 2 + 1)) {
        cache.delete(at);
      }
    }
  }
  return out;
}

/** Los parches casi enteros de colores del anillo; si son muy pocos, se afloja. */
function compatible(
  data: Uint8ClampedArray,
  width: number,
  sources: number[],
  colors: Uint8Array,
): number[] {
  const share = sources.map((source) => {
    let good = 0;
    for (let dy = -RADIUS; dy <= RADIUS; dy++) {
      for (let dx = -RADIUS; dx <= RADIUS; dx++) good += colors[bin(data, source + dy * width + dx)];
    }
    return good / (RADIUS * 2 + 1) ** 2;
  });
  for (const least of [0.97, 0.9, 0.75]) {
    const kept = sources.filter((_, n) => share[n] >= least);
    if (kept.length >= 30) return kept;
  }
  return sources;
}

/** Centros de parche que se pueden copiar: enteros, sin hueco y permitidos. */
function sourceCenters(
  width: number,
  height: number,
  hole: Uint8Array,
  allowed: Uint8Array,
): number[] {
  const stride = width + 1;
  const sum = new Int32Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      row += hole[i] || !allowed[i] ? 1 : 0;
      sum[(y + 1) * stride + x + 1] = sum[y * stride + x + 1] + row;
    }
  }
  const out: number[] = [];
  for (let y = RADIUS; y < height - RADIUS; y++) {
    for (let x = RADIUS; x < width - RADIUS; x++) {
      const bad =
        sum[(y + RADIUS + 1) * stride + x + RADIUS + 1] -
        sum[(y - RADIUS) * stride + x + RADIUS + 1] -
        sum[(y + RADIUS + 1) * stride + x - RADIUS] +
        sum[(y - RADIUS) * stride + x - RADIUS];
      if (!bad) out.push(y * width + x);
    }
  }
  return out;
}

/** Sin un parche entero de dónde copiar: el hueco se llena desde el borde. */
function flood(data: Uint8ClampedArray, width: number, height: number, unknown: Uint8Array): void {
  let pending: number[] = [];
  for (let i = 0; i < unknown.length; i++) if (unknown[i]) pending.push(i);
  while (pending.length) {
    const next: number[] = [];
    const filled: number[] = [];
    for (const i of pending) {
      const x = i % width;
      const near = [x > 0 ? i - 1 : -1, x < width - 1 ? i + 1 : -1, i - width, i + width].filter(
        (j) => j >= 0 && j < width * height && !unknown[j],
      );
      if (!near.length) {
        next.push(i);
        continue;
      }
      for (let c = 0; c < 3; c++) {
        data[i * 4 + c] = near.reduce((sum, j) => sum + data[j * 4 + c], 0) / near.length;
      }
      filled.push(i);
    }
    if (!filled.length) return;
    for (const i of filled) unknown[i] = 0;
    pending = next;
  }
}
