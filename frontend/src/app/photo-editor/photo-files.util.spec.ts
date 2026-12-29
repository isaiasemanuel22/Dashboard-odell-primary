import { CompositionLayers } from './photo-composition.util';
import { createCanvas, exportFile, exportPhoto } from './photo-files.util';
import { DEFAULT_SETTINGS, PhotoSettings } from './photo-settings';

function source(): HTMLCanvasElement {
  const canvas = createCanvas({ width: 40, height: 20 });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#ff0000';
  ctx.fillRect(0, 0, 40, 20);
  return canvas;
}

const layers = (patch: Partial<PhotoSettings> = {}, cutout = false): CompositionLayers => ({
  photo: source(),
  cutout,
  settings: { ...DEFAULT_SETTINGS, ...patch },
  logo: null,
});

async function pixelAt(blob: Blob, x: number, y: number): Promise<number[]> {
  const bitmap = await createImageBitmap(blob);
  const canvas = createCanvas(bitmap);
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(bitmap, 0, 0);
  bitmap.close();
  return Array.from(ctx.getImageData(x, y, 1, 1).data);
}

describe('exportación de fotos', () => {
  it('exporta a la medida exacta del recorte', async () => {
    const result = await exportPhoto(layers({ crop: 'cuadrada' }), 'jpg');
    const bitmap = await createImageBitmap(result.blob);
    expect([bitmap.width, bitmap.height]).toEqual([1080, 1080]);
    bitmap.close();
    expect(exportFile('taza.png', result).name).toBe('taza-1080x1080.jpg');
    const [r, g, b] = await pixelAt(result.blob, 540, 540);
    expect(r).toBeGreaterThan(245);
    expect(g + b).toBeLessThan(20);
  });

  it('en JPG pinta de blanco lo que queda vacío', async () => {
    const result = await exportPhoto(layers({ scale: 50 }), 'jpg');
    expect([result.width, result.height]).toEqual([40, 20]);
    const [r, g, b] = await pixelAt(result.blob, 1, 1);
    expect(Math.min(r, g, b)).toBeGreaterThan(245);
  });

  it('en PNG lo vacío queda transparente, y sin fondo se fuerza PNG', async () => {
    const result = await exportPhoto(layers({ removeBg: true, scale: 50 }, true), 'jpg');
    expect(result.format).toBe('png');
    expect((await pixelAt(result.blob, 1, 1))[3]).toBe(0);
    expect((await pixelAt(result.blob, 20, 10))).toEqual([255, 0, 0, 255]);
  });

  it('achica hasta entrar en el peso máximo', async () => {
    const big = await exportPhoto(layers({ crop: 'cuadrada' }), 'png');
    const small = await exportPhoto(layers({ crop: 'cuadrada' }), 'png', big.blob.size - 1);
    expect(small.blob.size).toBeLessThan(big.blob.size);
    expect(small.width).toBeLessThan(1080);
  });
});
