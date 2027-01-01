import { CompositionLayers } from './photo-composition.util';
import { createCanvas, exportFile, exportPhoto, uploadablePhoto } from './photo-files.util';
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

describe('foto lista para subir', () => {
  /** Ruido: un PNG así casi no se comprime. */
  async function noise(name: string, transparent = false): Promise<File> {
    const canvas = createCanvas({ width: 300, height: 200 });
    const ctx = canvas.getContext('2d')!;
    const image = ctx.createImageData(300, 200);
    for (let i = 0; i < image.data.length; i += 4) {
      for (let c = 0; c < 3; c++) image.data[i + c] = Math.random() * 256;
      image.data[i + 3] = transparent && i < image.data.length / 2 ? 0 : 255;
    }
    ctx.putImageData(image, 0, 0);
    const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, 'image/png'));
    return new File([blob!], name, { type: 'image/png' });
  }

  it('no toca la que entra en el límite', async () => {
    const file = await noise('remera.png');
    expect(await uploadablePhoto(file, file.size)).toBe(file);
  });

  it('achica la pesada y la pasa a JPG', async () => {
    const file = await noise('remera.png');
    const limit = Math.round(file.size / 4);
    const result = await uploadablePhoto(file, limit);
    expect(result.size).toBeLessThanOrEqual(limit);
    expect([result.name, result.type]).toEqual(['remera.jpg', 'image/jpeg']);
  });

  it('conserva la transparencia', async () => {
    const file = await noise('logo.png', true);
    const limit = Math.round(file.size / 2);
    const result = await uploadablePhoto(file, limit);
    expect(result.size).toBeLessThanOrEqual(limit);
    expect([result.name, result.type]).toEqual(['logo.png', 'image/png']);
    expect((await pixelAt(result, 1, 1))[3]).toBe(0);
  });

  it('deja como están un GIF y lo que no se puede abrir', async () => {
    const gif = new File(['123456'], 'baile.gif', { type: 'image/gif' });
    const broken = new File(['123456'], 'rota.png', { type: 'image/png' });
    expect(await uploadablePhoto(gif, 1)).toBe(gif);
    expect(await uploadablePhoto(broken, 1)).toBe(broken);
  });
});
