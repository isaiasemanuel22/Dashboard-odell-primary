/**
 * Textos sobre la foto. Se miden en una caja de referencia (lado menor = 1000),
 * así las líneas se cortan igual en la vista previa y en la exportación.
 */
import type { Rect, Size } from './photo-composition.util';
import type { CropId, TextItem } from './photo-settings';

const REFERENCE = 1000;
const FAMILY = "Inter, 'Segoe UI', sans-serif";
/** Aire alrededor, como parte del lado menor. */
const MARGIN = 40;
/** En una historia, Instagram tapa arriba y abajo con sus botones. */
export const STORY_MARGIN = 0.13;
const LINE = 1.2;
const MIN_PX = 16;

export interface TextLayout {
  readonly lines: readonly string[];
  /** Las medidas van en la caja de referencia; `scale` las lleva a la foto. */
  readonly scale: number;
  readonly px: number;
  readonly padX: number;
  readonly padY: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

let measurer: CanvasRenderingContext2D | null = null;

function fontOf(item: TextItem, px: number): string {
  return `${item.bold ? 700 : 400} ${px}px ${FAMILY}`;
}

/** Espera las letras de Inter que hagan falta para esos textos. */
export async function loadTextFonts(texts: readonly TextItem[] = []): Promise<void> {
  const sample = texts.map((item) => item.text).join('') || 'Aa$';
  try {
    await Promise.all(
      [400, 700].map((weight) => document.fonts.load(`${weight} 32px Inter`, sample)),
    );
  } catch {
    // Sin conexión se dibuja con la fuente del sistema.
  }
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  max: number,
): { lines: string[]; cut: boolean } {
  const lines: string[] = [];
  let cut = false;
  for (const paragraph of text.split('\n')) {
    let line = '';
    for (let word of paragraph.split(' ')) {
      const joined = line ? `${line} ${word}` : word;
      if (ctx.measureText(joined).width <= max) {
        line = joined;
        continue;
      }
      if (line) lines.push(line);
      // Una palabra más larga que la línea se parte.
      while (word.length > 1 && ctx.measureText(word).width > max) {
        let end = word.length - 1;
        while (end > 1 && ctx.measureText(word.slice(0, end)).width > max) end--;
        lines.push(word.slice(0, end));
        word = word.slice(end);
        cut = true;
      }
      line = word;
    }
    lines.push(line);
  }
  return { lines, cut };
}

/** Corta en líneas, achica lo que no entra y deja el texto dentro de la foto. */
export function layoutText(box: Size, item: TextItem, crop: CropId): TextLayout {
  measurer ??= document.createElement('canvas').getContext('2d')!;
  const scale = Math.min(box.width, box.height) / REFERENCE;
  const width = box.width / scale;
  const height = box.height / scale;
  const top = crop === 'historia' ? height * STORY_MARGIN : MARGIN;
  const room = Math.min(height - top * 2, height * 0.5);
  const wanted = item.size * REFERENCE;
  let px = wanted;
  for (;;) {
    const card = item.style === 'card';
    const padX = card ? px * 0.45 : 0;
    const padY = card ? px * 0.22 : 0;
    measurer.font = fontOf(item, px);
    const { lines, cut } = wrap(measurer, item.text, width - (MARGIN + padX) * 2);
    const tall = lines.length * px * LINE + padY * 2;
    // Antes de partir una palabra se prueba achicando hasta la mitad.
    if ((tall > room || (cut && px > wanted / 2)) && px > MIN_PX) {
      px *= 0.92;
      continue;
    }
    const inner = Math.max(px, ...lines.map((line) => measurer!.measureText(line).width));
    const wide = inner + padX * 2;
    const clamp = (value: number, min: number, max: number) =>
      Math.max(min, Math.min(max, value));
    return {
      lines,
      scale,
      px,
      padX,
      padY,
      x: clamp(item.x * width - wide / 2, MARGIN, width - MARGIN - wide),
      y: clamp(item.y * height - tall / 2, top, height - top - tall),
      width: wide,
      height: tall,
    };
  }
}

/** Dónde queda el texto, como fracciones de la foto. */
export function textBox(box: Size, item: TextItem, crop: CropId): Rect {
  const at = layoutText(box, item, crop);
  const x = at.scale / box.width;
  const y = at.scale / box.height;
  return { x: at.x * x, y: at.y * y, width: at.width * x, height: at.height * y };
}

export function drawTexts(
  ctx: CanvasRenderingContext2D,
  box: Size,
  texts: readonly TextItem[],
  crop: CropId,
): void {
  for (const item of texts) {
    if (!item.text.trim()) continue;
    const at = layoutText(box, item, crop);
    ctx.save();
    ctx.scale(at.scale, at.scale);
    if (item.style === 'card') {
      ctx.fillStyle = item.cardColor;
      ctx.beginPath();
      ctx.roundRect(at.x, at.y, at.width, at.height, at.px * 0.22);
      ctx.fill();
    }
    ctx.fillStyle = item.color;
    ctx.font = fontOf(item, at.px);
    ctx.textAlign = item.align;
    ctx.textBaseline = 'middle';
    const inner = at.width - at.padX * 2;
    const shift = { left: 0, center: inner / 2, right: inner }[item.align];
    at.lines.forEach((line, i) => {
      ctx.fillText(line, at.x + at.padX + shift, at.y + at.padY + at.px * LINE * (i + 0.5));
    });
    ctx.restore();
  }
}
