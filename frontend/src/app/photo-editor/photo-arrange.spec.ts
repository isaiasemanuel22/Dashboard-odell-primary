import { BackgroundRemover } from './background-remover';
import { PhotoEditorSession } from './photo-editor.session';
import { createCanvas } from './photo-files.util';
import { arrangeRow, freeSpot, visibleBounds } from './photo-products.util';
import { upscaleChoices } from './photo-upscale.util';
import { DEFAULT_SETTINGS } from './photo-settings';

/** Producto rojo en el medio de una foto, con una mota suelta en un rincón. */
function product(speck = false): HTMLCanvasElement {
  const canvas = createCanvas({ width: 400, height: 400 });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f00';
  ctx.fillRect(100, 100, 200, 200);
  if (speck) ctx.fillRect(390, 5, 4, 4);
  return canvas;
}

/** El «recorte» es la foto tal cual: lo transparente es el fondo. */
class CopyRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    return canvas;
  }
}

describe('acomodar varios productos', () => {
  const box = { width: 1000, height: 1000 };
  const band = { top: 0.1, bottom: 0.9 };

  it('mide lo visible sin contar las motas', () => {
    const bounds = visibleBounds(product(true));
    expect(bounds.width).toBeCloseTo(0.5, 1);
    expect(bounds.x).toBeCloseTo(0.25, 1);
  });

  it('en fila: parejos, sobre la misma línea, centrados y dentro', () => {
    for (const aspects of [[1, 1], [0.5, 1, 2], [2, 2, 2, 2, 2]]) {
      const rects = arrangeRow(box, aspects, band);
      for (const rect of rects) {
        expect(rect.y + rect.height).toBeCloseTo(rects[0].y + rects[0].height);
        expect(rect.y).toBeGreaterThanOrEqual(99.5);
        expect(rect.y + rect.height).toBeLessThanOrEqual(900.5);
        expect(rect.x).toBeGreaterThanOrEqual(0);
        expect(rect.x + rect.width).toBeLessThanOrEqual(1000.5);
      }
      const last = rects[rects.length - 1];
      expect(rects[0].x).toBeCloseTo(1000 - last.x - last.width);
      for (let i = 1; i < rects.length; i++) {
        const overlap = rects[i - 1].x + rects[i - 1].width - rects[i].x;
        expect(overlap).toBeLessThan(0.1 * Math.min(rects[i - 1].width, rects[i].width));
      }
    }
  });

  it('el lugar libre no tapa al que ya está', () => {
    const taken = { x: 50, y: 300, width: 450, height: 600 };
    const spot = freeSpot(box, 1, [taken], band);
    expect(spot.x).toBeGreaterThanOrEqual(taken.x + taken.width - 1);
  });

  describe('en la sesión', () => {
    let session: PhotoEditorSession;
    const ready = () => new Promise((resolve) => setTimeout(resolve, 20));
    const add = async () => {
      session.addProduct(session.addPart('otro', await createImageBitmap(product())));
      await ready();
    };

    beforeEach(async () => {
      session = new PhotoEditorSession(new CopyRemover());
      session.add('a.jpg', await createImageBitmap(product()));
    });
    afterEach(() => session.dispose());

    it('sumar prende «Borrar fondo», acomoda y es un solo paso', async () => {
      await add();
      const { removeBg, scale, offsetX, extras } = session.active!.settings;
      expect(removeBg).toBeTrue();
      expect(offsetX).toBeLessThan(0);
      expect(extras[0].x).toBeGreaterThan(0.5);
      // Lo visible de los dos mide lo mismo (el visible del principal es la mitad de su foto).
      expect(extras[0].size).toBeCloseTo((0.5 * scale) / 100, 1);
      session.undo();
      expect(session.active!.settings).toEqual(DEFAULT_SETTINGS);
      expect(session.canUndo).toBeFalse();
    });

    it('si ya se movió algo, solo ubica el nuevo; «Acomodar» reordena todo', async () => {
      await add();
      const [first] = session.active!.settings.extras;
      const moved = { ...first, x: 0.8, y: 0.3 };
      session.update({ extras: [moved], manual: true });
      const { scale, offsetX } = session.active!.settings;
      await add();
      expect(session.active!.settings.extras[0]).toEqual(moved);
      expect(session.active!.settings.scale).toBe(scale);
      expect(session.active!.settings.offsetX).toBe(offsetX);

      session.arrange();
      expect(session.active!.settings.manual).toBeFalse();
      expect(session.active!.settings.extras[0].x).not.toBe(0.8);
      session.undo();
      expect(session.active!.settings.extras[0]).toEqual(moved);
    });
  });

  it('«Agrandar» ofrece solo lo que entra en el máximo', () => {
    const factors = (side: number) =>
      upscaleChoices({ width: side, height: side }, DEFAULT_SETTINGS, false).options.map(
        (option) => option.factor,
      );
    expect(factors(800)).toEqual([2, 4]);
    expect(factors(2000)).toEqual([2]);
    expect(factors(3000)).toEqual([]);
  });
});
