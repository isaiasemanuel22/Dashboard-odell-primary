/**
 * Correcciones a mano sobre el recorte automático: trazos en coordenadas de la
 * foto original. «Recuperar» (`keep`) repone la original; «Borrar» quita.
 */
import { Drawable } from './photo-composition.util';
import { smartMask } from './smart-brush.util';

export type StrokeMode = 'keep' | 'erase';

export interface Point {
  readonly x: number;
  readonly y: number;
}

/** Una pieza tocada: su forma, en un rectángulo de la foto. */
export interface PieceMask {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Tamaño en el que se calculó `alpha`. */
  readonly columns: number;
  readonly rows: number;
  readonly alpha: Uint8ClampedArray;
  /** Fondo que quedó pegado alrededor y se limpia al recuperar. */
  readonly clear: Uint8ClampedArray | null;
}

export interface Stroke {
  readonly mode: StrokeMode;
  readonly radius: number;
  readonly points: readonly Point[];
  /** «Seguir el borde»: se aplica entero, al terminar el trazo. */
  readonly smart?: boolean;
  /** Pieza tocada: reemplaza al recorrido (`points` guarda el toque). */
  readonly piece?: PieceMask;
}

/** Ancho del borde suave, como fracción del radio. */
const FEATHER = 0.3;

const mask = document.createElement('canvas');
const patch = document.createElement('canvas');

/**
 * Pinta los tramos del trazo desde el punto `from`. Al pintar en vivo y al
 * reconstruir se recorren los mismos tramos: el resultado es idéntico.
 */
export function paintStroke(
  target: CanvasRenderingContext2D,
  source: Drawable,
  stroke: Stroke,
  from = 0,
): void {
  if (stroke.piece) {
    paintPiece(target, source, stroke.mode, stroke.piece);
    return;
  }
  if (stroke.smart) {
    paintSmart(target, source, stroke);
    return;
  }
  for (let i = from; i < stroke.points.length; i++) {
    const end = stroke.points[i];
    paintSegment(target, source, stroke, stroke.points[i - 1] ?? end, end);
  }
}

/** Cuánto marca la pieza ese punto de la foto (0–255). */
export function pieceAlphaAt(piece: PieceMask, { x, y }: Point): number {
  const column = Math.floor(((x - piece.x) * piece.columns) / piece.width);
  const row = Math.floor(((y - piece.y) * piece.rows) / piece.height);
  if (column < 0 || row < 0 || column >= piece.columns || row >= piece.rows) return 0;
  return piece.alpha[row * piece.columns + column];
}

/** Rehace la foto corregida a partir del recorte automático. */
export function applyStrokes(
  target: HTMLCanvasElement,
  cutout: Drawable,
  source: Drawable,
  strokes: readonly Stroke[],
): void {
  const ctx = target.getContext('2d')!;
  ctx.clearRect(0, 0, target.width, target.height);
  ctx.drawImage(cutout, 0, 0);
  for (const stroke of strokes) paintStroke(ctx, source, stroke);
}

/** Descarta puntos demasiado juntos para no pasar mil veces por el borde. */
export function spacedPoints(
  last: Point,
  points: readonly Point[],
  minDistance: number,
): Point[] {
  const kept: Point[] = [];
  let previous = last;
  for (const point of points) {
    if (Math.hypot(point.x - previous.x, point.y - previous.y) < minDistance) continue;
    kept.push(point);
    previous = point;
  }
  return kept;
}

function paintSegment(
  target: CanvasRenderingContext2D,
  source: Drawable,
  { mode, radius }: Stroke,
  a: Point,
  b: Point,
): void {
  const feather = Math.max(1, radius * FEATHER);
  const reach = radius + feather;
  const x = Math.max(0, Math.floor(Math.min(a.x, b.x) - reach));
  const y = Math.max(0, Math.floor(Math.min(a.y, b.y) - reach));
  const width = Math.min(target.canvas.width, Math.ceil(Math.max(a.x, b.x) + reach)) - x;
  const height = Math.min(target.canvas.height, Math.ceil(Math.max(a.y, b.y) + reach)) - y;
  if (width <= 0 || height <= 0) return;

  // Borde suave con la sombra (`ctx.filter` no existe en Safari): la forma se
  // dibuja fuera del lienzo y solo cae adentro su sombra.
  mask.width = width;
  mask.height = height;
  const ctx = mask.getContext('2d')!;
  const away = width + reach * 2 + Math.abs(b.x - a.x);
  ctx.shadowColor = '#000';
  ctx.shadowBlur = feather;
  ctx.shadowOffsetX = away;
  ctx.translate(-x - away, -y);
  const core = Math.max(0.5, radius - feather / 2);
  ctx.beginPath();
  if (a.x === b.x && a.y === b.y) {
    ctx.arc(a.x, a.y, core, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.lineCap = 'round';
    ctx.lineWidth = core * 2;
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
    ctx.stroke();
  }

  composite(target, source, mode, x, y, width, height);
}

function paintSmart(
  target: CanvasRenderingContext2D,
  source: Drawable,
  stroke: Stroke,
): void {
  const found = smartMask(source, stroke);
  if (!found) return;
  loadMask(found.alpha, found.columns, found.rows);
  composite(target, source, stroke.mode, found.x, found.y, found.width, found.height);
}

function paintPiece(
  target: CanvasRenderingContext2D,
  source: Drawable,
  mode: StrokeMode,
  { x, y, width, height, columns, rows, alpha, clear }: PieceMask,
): void {
  if (clear) {
    loadMask(clear, columns, rows);
    composite(target, source, 'erase', x, y, width, height);
  }
  loadMask(alpha, columns, rows);
  composite(target, source, mode, x, y, width, height);
}

function loadMask(alpha: Uint8ClampedArray, columns: number, rows: number): void {
  mask.width = columns;
  mask.height = rows;
  const image = new ImageData(columns, rows);
  for (let i = 0; i < alpha.length; i++) image.data[i * 4 + 3] = alpha[i];
  mask.getContext('2d')!.putImageData(image, 0, 0);
}

/** Aplica `mask`, estirada al rectángulo, sobre la foto corregida. */
function composite(
  target: CanvasRenderingContext2D,
  source: Drawable,
  mode: StrokeMode,
  x: number,
  y: number,
  width: number,
  height: number,
): void {
  target.save();
  target.globalCompositeOperation = 'destination-out';
  target.drawImage(mask, x, y, width, height);
  if (mode === 'keep') {
    patch.width = width;
    patch.height = height;
    const patchCtx = patch.getContext('2d')!;
    patchCtx.drawImage(source, x, y, width, height, 0, 0, width, height);
    patchCtx.globalCompositeOperation = 'destination-in';
    patchCtx.drawImage(mask, 0, 0, width, height);
    // Sumado a lo que quedó: mezcla exacta, nunca más opaco que la original.
    target.globalCompositeOperation = 'lighter';
    target.drawImage(patch, x, y);
  }
  target.restore();
}
