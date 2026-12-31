import type { Bambu3mfFilament, Bambu3mfPlatesResult } from './bambu-3mf.parser';

export const GCODE_NO_GRAMS_ERROR =
  'El .gcode no dice cuánto filamento usa: completá gramos y horas a mano';

export const GCODE_NO_TIME_WARNING =
  'El archivo no trae el tiempo de impresión: completalo a mano.';

export const GCODE_ESTIMATED_GRAMS_WARNING =
  'El archivo trae los metros de filamento, no los gramos: los calculamos con la densidad del material. Revisalos.';

export const GCODE_CHECK_PURGE_WARNING =
  'Revisá los gramos: puede que el archivo no cuente la purga de los cambios de color.';

/** Los datos están en comentarios al principio o al final; el resto son movimientos. */
const EDGE_BYTES = 1024 * 1024;

const DEFAULT_DIAMETER_MM = 1.75;
const DEFAULT_DENSITY = 1.24;
const DENSITY_BY_TYPE: ReadonlyArray<[RegExp, number]> = [
  [/PETG/i, 1.27],
  [/TPU/i, 1.21],
  [/ABS/i, 1.04],
  [/ASA/i, 1.07],
  [/\bPA|NYLON/i, 1.14],
];

export async function parseGcodeFile(file: Blob): Promise<Bambu3mfPlatesResult> {
  if (file.size <= EDGE_BYTES * 2) return parseGcodeText(await file.text());
  const [head, tail] = await Promise.all([
    file.slice(0, EDGE_BYTES).text(),
    file.slice(file.size - EDGE_BYTES).text(),
  ]);
  return parseGcodeText(`${head}\n${tail}`);
}

/**
 * Lee gramos, horas, material y color de los comentarios que deja el laminador
 * (Orca y derivados como Snapmaker Orca y Creality Print, PrusaSlicer, Cura y
 * Luban). Devuelve una sola placa, con el mismo formato que el .3mf.
 */
export function parseGcodeText(text: string): Bambu3mfPlatesResult {
  const comments = readComments(text);
  const types = list(comments.get('filament_type'));
  const colors = list(
    comments.get('filament_colour') ?? comments.get('extruder_colour'),
  );
  const warnings: string[] = [];

  const used = readUsedGrams(comments, types);
  const grams = used.grams;
  if (!grams.some((value) => value > 0)) throw new Error(GCODE_NO_GRAMS_ERROR);
  if (used.estimated) warnings.push(GCODE_ESTIMATED_GRAMS_WARNING);

  const filaments: Bambu3mfFilament[] = grams
    .map((value, i) => ({
      index: i + 1,
      type: types[i] || types[0] || 'PLA',
      color: toHex(colors[i]),
      grams: value,
    }))
    .filter((row) => row.grams > 0);

  const seconds = readSeconds(comments);
  if (seconds == null) warnings.push(GCODE_NO_TIME_WARNING);

  // Los gramos del laminador ya cuentan la torre de purga. Con un cabezal por
  // color no hay otra; con un solo pico y varios colores no es seguro.
  const singleNozzle = numbers(comments.get('nozzle_diameter')).length <= 1;
  const purgeUnknown = filaments.length > 1 && singleNozzle;
  if (purgeUnknown) warnings.push(GCODE_CHECK_PURGE_WARNING);

  const changes = Number(comments.get('total filament change') || NaN);
  return {
    slicer: 'otro',
    plateCount: 1,
    plates: [
      {
        plate: 1,
        name: null,
        sliced: true,
        printHours: seconds == null ? null : seconds / 3600,
        totalGrams: round2(filaments.reduce((sum, f) => sum + (f.grams ?? 0), 0)),
        filaments,
        colorChanges: Number.isFinite(changes)
          ? changes
          : filaments.length === 1
            ? 0
            : null,
        purgeGrams: purgeUnknown ? null : 0,
      },
    ],
    warnings,
  };
}

/** Comentarios «; clave = valor» o «;clave: valor»; vale la primera aparición. */
function readComments(text: string): Map<string, string> {
  const out = new Map<string, string>();
  for (const match of text.matchAll(/^;[ \t]*([^=:\r\n]{1,80}?)[ \t]*[=:][ \t]*([^\r\n]*)/gm)) {
    const key = match[1].toLowerCase();
    if (!out.has(key)) out.set(key, match[2].trim());
  }
  return out;
}

function readUsedGrams(
  comments: Map<string, string>,
  types: string[],
): { grams: number[]; estimated: boolean } {
  const first = (...keys: string[]): number[] => {
    for (const key of keys) {
      const values = numbers(comments.get(key));
      if (values.some((value) => value > 0)) return values;
    }
    return [];
  };

  const direct = first(
    'filament used [g]',
    'total filament used [g]',
    'total filament weight [g]',
    // Luban lo escribe así, con el error de tipeo.
    'matierial_weight',
    'material_weight',
  );
  if (direct.length) return { grams: direct.map(round2), estimated: false };

  const densities = numbers(comments.get('filament_density'));
  const diameters = numbers(comments.get('filament_diameter'));
  const density = (i: number): number =>
    densities[i] || densities[0] || densityOf(types[i] || types[0] || '');

  const cm3 = first('filament used [cm3]', 'total filament volume [cm^3]');
  if (cm3.length) {
    return { grams: cm3.map((v, i) => round2(v * density(i))), estimated: true };
  }

  // Cura («3.2m, 0.5m») y Luban informan metros; Orca y Prusa, milímetros.
  const meters = first('filament used', 'matierial_length', 'material_length');
  const mm = meters.length
    ? meters.map((value) => value * 1000)
    : first('filament used [mm]', 'total filament length [mm]');
  return {
    grams: mm.map((length, i) => {
      const radius = (diameters[i] || diameters[0] || DEFAULT_DIAMETER_MM) / 2;
      return round2((Math.PI * radius * radius * length * density(i)) / 1000);
    }),
    estimated: true,
  };
}

function readSeconds(comments: Map<string, string>): number | null {
  // Bambu y Orca nuevos: «; model printing time: 1h; total estimated time: 1h 5m».
  const total = comments
    .get('model printing time')
    ?.match(/total estimated time:\s*([^;]+)/i)?.[1];
  const duration =
    comments.get('estimated printing time (normal mode)') ??
    comments.get('total estimated time') ??
    total ??
    comments.get('model printing time');
  const parsed = duration ? parseDuration(duration) : null;
  if (parsed) return parsed;
  const raw = Number.parseFloat(
    comments.get('time') ?? comments.get('estimated_time(s)') ?? '',
  );
  return raw > 0 ? raw : null;
}

/** «1d 2h 3m 4s» en segundos. */
function parseDuration(value: string): number | null {
  const units: Record<string, number> = { d: 86400, h: 3600, m: 60, s: 1 };
  let total = 0;
  for (const match of value.matchAll(/(\d+(?:\.\d+)?)\s*([dhms])/gi)) {
    total += Number(match[1]) * units[match[2].toLowerCase()];
  }
  return total > 0 ? total : null;
}

function list(value: string | undefined): string[] {
  if (!value) return [];
  return value.split(/[;,]/).map((item) => item.trim().replace(/^"|"$/g, ''));
}

function numbers(value: string | undefined): number[] {
  return list(value).map((item) => Number.parseFloat(item) || 0);
}

function densityOf(type: string): number {
  return DENSITY_BY_TYPE.find(([re]) => re.test(type))?.[1] ?? DEFAULT_DENSITY;
}

/** Sin color en el archivo queda vacío: el formulario usa «Indistinto». */
function toHex(value: string | undefined): string {
  const hex = value?.match(/^#([0-9a-f]{6})/i)?.[1];
  return hex ? `#${hex.toUpperCase()}` : '';
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}
