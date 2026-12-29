import {
  clampOffset,
  composePhoto,
  logoRect,
  outputSize,
  photoRect,
} from './photo-composition.util';
import { DEFAULT_SETTINGS, PhotoSettings } from './photo-settings';
import { createCanvas } from './photo-files.util';

const settings = (patch: Partial<PhotoSettings> = {}): PhotoSettings => ({
  ...DEFAULT_SETTINGS,
  ...patch,
});

function solid(width: number, height: number, color: string): HTMLCanvasElement {
  const canvas = createCanvas({ width, height });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(0, 0, width, height);
  return canvas;
}

const pixel = (canvas: HTMLCanvasElement, x: number, y: number) =>
  Array.from(canvas.getContext('2d')!.getImageData(x, y, 1, 1).data);

describe('composición de fotos', () => {
  const box = { width: 100, height: 100 };
  const wide = { width: 200, height: 100 };

  it('cubre la caja si conserva el fondo y entra completa si está borrado', () => {
    expect(photoRect(box, wide, settings(), false)).toEqual({ x: -50, y: 0, width: 200, height: 100 });
    expect(photoRect(box, wide, settings(), true)).toEqual({ x: 0, y: 25, width: 100, height: 50 });
  });

  it('no deja que la foto salga del todo de la caja', () => {
    const { offsetX, offsetY } = clampOffset(box, box, { scale: 100, offsetX: 5, offsetY: -5 }, false);
    expect(offsetX).toBeCloseTo(0.9);
    expect(offsetY).toBeCloseTo(-0.9);
    const rect = photoRect(box, box, settings({ offsetX: 5 }), false);
    expect(rect.x).toBeCloseTo(90);
  });

  it('ubica el logo abajo a la derecha con 19 % y 4 % de margen', () => {
    const size = { width: 1000, height: 2000 };
    const logo = { width: 50, height: 100 };
    const rect = logoRect(size, logo, { position: 8, size: 'm' }, false);
    expect(rect.height).toBeCloseTo(190);
    expect(rect.width).toBeCloseTo(95);
    expect(rect.x).toBeCloseTo(1000 - 95 - 40);
    expect(rect.y).toBeCloseTo(2000 - 190 - 40);
    const center = logoRect(size, logo, { position: 4, size: 's' }, false);
    expect(center.x + center.width / 2).toBeCloseTo(500);
    expect(center.y + center.height / 2).toBeCloseTo(1000);
  });

  it('usa la medida elegida o la original con tope de 4096', () => {
    expect(outputSize(wide, 'indumentaria')).toEqual({ width: 1280, height: 2250 });
    expect(outputSize(wide, 'none')).toEqual(wide);
    expect(outputSize({ width: 8000, height: 4000 }, 'none')).toEqual({ width: 4096, height: 2048 });
  });

  it('arma fondo, foto y logo en ese orden', () => {
    const canvas = createCanvas(box);
    composePhoto(canvas.getContext('2d')!, box, {
      photo: solid(20, 10, '#ff0000'),
      cutout: true,
      settings: settings({
        removeBg: true,
        background: { kind: 'gray' },
        logo: { position: 8, size: 'l' },
      }),
      logo: solid(10, 10, '#0000ff'),
    });
    expect(pixel(canvas, 50, 10)).toEqual([226, 232, 240, 255]);
    expect(pixel(canvas, 10, 50)).toEqual([255, 0, 0, 255]);
    expect(pixel(canvas, 85, 85)).toEqual([0, 0, 255, 255]);
  });
});
