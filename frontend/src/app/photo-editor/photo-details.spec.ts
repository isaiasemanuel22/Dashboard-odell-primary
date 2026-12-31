import { BackgroundRemover } from './background-remover';
import { PhotoEditorSession } from './photo-editor.session';
import { createCanvas } from './photo-files.util';
import { inpaint } from './pixels/inpaint.util';
import { resample, sharpen } from './pixels/resample.util';

/** Gris parejo con una mancha negra en el medio. */
function stained(side = 200): HTMLCanvasElement {
  const canvas = createCanvas({ width: side, height: side });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'rgb(128, 128, 128)';
  ctx.fillRect(0, 0, side, side);
  ctx.fillStyle = '#000';
  ctx.fillRect(side / 2 - 5, side / 2 - 5, 10, 10);
  return canvas;
}

/** El recorte deja solo la mitad izquierda. */
class HalfRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    canvas.getContext('2d')!.clearRect(source.width / 2 + 20, 0, source.width, source.height);
    return canvas;
  }
}

const pixel = (image: ImageBitmap | HTMLCanvasElement, x: number, y: number) => {
  const canvas = createCanvas({ width: 1, height: 1 });
  const ctx = canvas.getContext('2d')!;
  ctx.drawImage(image, x, y, 1, 1, 0, 0, 1, 1);
  return Array.from(ctx.getImageData(0, 0, 1, 1).data);
};

describe('borrar un detalle y agrandar', () => {
  it('rellena con la textura de alrededor', () => {
    const side = 80;
    const data = new Uint8ClampedArray(side * side * 4);
    const hole = new Uint8Array(side * side);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const value = Math.floor(x / 4) % 2 ? 200 : 50;
        const inside = Math.hypot(x - 40, y - 40) < 8;
        hole[y * side + x] = inside ? 1 : 0;
        data.set(inside ? [255, 0, 0, 255] : [value, value, value, 255], (y * side + x) * 4);
      }
    }
    const out = inpaint({
      width: side,
      height: side,
      data,
      hole,
      allowed: new Uint8Array(side * side).fill(1),
    });
    let error = 0;
    let count = 0;
    for (let i = 0; i < hole.length; i++) {
      if (!hole[i]) continue;
      error += Math.abs(out[i * 4] - (Math.floor((i % side) / 4) % 2 ? 200 : 50));
      expect(Math.abs(out[i * 4] - out[i * 4 + 1])).toBeLessThan(2);
      count++;
    }
    expect(error / count).toBeLessThan(25);
  });

  /** Degradé celeste, un objeto rojo cerca y una marca blanca a borrar. */
  function skyWithRed(noise: number, loose = 0, edge = 100) {
    const side = 140;
    const data = new Uint8ClampedArray(side * side * 4);
    const hole = new Uint8Array(side * side);
    const clean = (x: number, y: number) => [80 + x * 0.4 + y * 0.2, 180 + y * 0.3, 215 + x * 0.1];
    let state = 7;
    const random = () => ((state = (state * 16807) % 2147483647) / 2147483647) * 2 - 1;
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const i = y * side + x;
        const grain = noise * random();
        let color = clean(x, y).map((value) => value + grain);
        if (x > edge) color = [230, 30, 20];
        // La marca, un poco más ancha que el trazo: quedan píxeles ajenos al lado.
        const far = Math.hypot(x - 60, y - 70);
        if (far < 30 + loose && (far < 30 || (x + y) % 9 === 0)) color = [255, 255, 255];
        hole[i] = far < 31 ? 1 : 0;
        data.set([...color, 255], i * 4);
      }
    }
    const out = inpaint({ width: side, height: side, data, hole, allowed: new Uint8Array(side * side).fill(1) });
    let error = 0;
    let worst = 0;
    let count = 0;
    let spread = 0;
    for (let i = 0; i < hole.length; i++) {
      if (!hole[i]) continue;
      // Lo mordido del objeto tiene que seguir siendo del objeto.
      if (i % side > edge) {
        // Donde la marca lo tapaba puede quedar cualquiera de los dos.
        if (data[i * 4 + 1] === 30) expect(out[i * 4]).toBeGreaterThan(200);
        continue;
      }
      const expected = clean(i % side, Math.floor(i / side));
      const off = [0, 1, 2].map((c) => out[i * 4 + c] - expected[c]);
      error += off.reduce((sum, value) => sum + Math.abs(value), 0) / 3;
      worst = Math.max(worst, ...off.map(Math.abs));
      spread += off[1] * off[1];
      count++;
    }
    return { error: error / count, worst, grain: Math.sqrt(spread / count) };
  }

  it('sobre un degradé sigue el degradé y no trae el rojo de al lado', () => {
    const { error, worst } = skyWithRed(0);
    expect(error).toBeLessThan(2);
    expect(worst).toBeLessThan(8);
  });

  it('si el trazo muerde el objeto de al lado, no lo desparrama ni lo borra', () => {
    const { error, worst } = skyWithRed(0, 0, 86);
    expect(error).toBeLessThan(3);
    expect(worst).toBeLessThan(25);
  });

  it('con grano lo conserva, aunque queden píxeles ajenos en el borde', () => {
    const { error, worst, grain } = skyWithRed(5, 3);
    expect(error).toBeLessThan(5);
    expect(worst).toBeLessThan(20);
    expect(grain).toBeGreaterThan(1.5);
  });

  it('sobre textura no trae colores que no estén alrededor', () => {
    const side = 120;
    const data = new Uint8ClampedArray(side * side * 4);
    const hole = new Uint8Array(side * side);
    for (let y = 0; y < side; y++) {
      for (let x = 0; x < side; x++) {
        const i = y * side + x;
        const wood = Math.floor((x + y / 4) / 5) % 2 ? [190, 150, 100] : [120, 85, 50];
        const inside = Math.hypot(x - 50, y - 60) < 14;
        hole[i] = inside ? 1 : 0;
        data.set([...(x > 95 ? [20, 40, 230] : inside ? [0, 255, 0] : wood), 255], i * 4);
      }
    }
    const out = inpaint({ width: side, height: side, data, hole, allowed: new Uint8Array(side * side).fill(1) });
    let contrast = 0;
    for (let i = 0; i < hole.length; i++) {
      if (!hole[i]) continue;
      expect(out[i * 4]).toBeGreaterThan(100);
      expect(out[i * 4 + 2]).toBeLessThan(125);
      contrast = Math.max(contrast, out[i * 4]);
    }
    expect(contrast).toBeGreaterThan(175);
  });

  it('agranda sin halos en un borde', () => {
    const data = new Uint8ClampedArray(8 * 8 * 4);
    for (let i = 0; i < 64; i++) {
      const value = i % 8 < 4 ? 50 : 200;
      data.set([value, value, value, 255], i * 4);
    }
    const out = resample(data, 8, 8, 32, 32);
    sharpen(out, 32, 32);
    for (let i = 0; i < out.length; i += 4) {
      expect(out[i]).toBeGreaterThanOrEqual(49);
      expect(out[i]).toBeLessThanOrEqual(201);
    }
  });

  describe('en la sesión', () => {
    let session: PhotoEditorSession;

    beforeEach(async () => {
      session = new PhotoEditorSession(new HalfRemover());
      session.add('a.jpg', await createImageBitmap(stained()));
    });
    afterEach(() => session.dispose());

    it('cada trazo es un paso y el recorte se conserva', async () => {
      const photo = session.active!;
      session.update({ removeBg: true });
      await session.ensureCutout(photo);
      expect(await session.eraseDetail([{ x: 100, y: 100 }], 12)).toBe('done');
      expect(pixel(session.cutoutResult(photo)!, 100, 100)[0]).toBeCloseTo(128, -1);
      expect(pixel(session.sourceOf(photo), 100, 100)[0]).toBeCloseTo(128, -1);
      // Lo que no estaba recortado sigue igual.
      expect(pixel(session.cutoutResult(photo)!, 180, 100)[3]).toBe(0);
      expect(pixel(photo.source, 100, 100)[0]).toBe(0);
      expect(session.isDirty(photo)).toBeTrue();

      session.undo();
      expect(photo.details.length).toBe(0);
      expect(pixel(session.cutoutResult(photo)!, 100, 100)[0]).toBe(0);
    });

    it('no rellena lo demasiado grande', async () => {
      const result = await session.eraseDetail([{ x: 20, y: 100 }, { x: 180, y: 100 }], 30);
      expect(result).toBe('too-big');
      expect(session.canUndo).toBeFalse();
    });

    it('«Agrandar» sale al doble al exportar y no pisa los detalles', async () => {
      const photo = session.active!;
      session.update({ upscale: 2 });
      const layers = await session.exportLayers(photo, null);
      expect(layers.photo.width).toBe(400);
      layers.release?.();
      expect(layers.photo.width).toBe(0);
    });
  });
});
