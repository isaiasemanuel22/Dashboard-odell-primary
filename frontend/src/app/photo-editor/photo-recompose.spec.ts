import { BackgroundRemover } from './background-remover';
import { Rect, outputSize } from './photo-composition.util';
import { PhotoEditorSession } from './photo-editor.session';
import { createCanvas } from './photo-files.util';
import { productRect, visibleBounds } from './photo-products.util';
import { PHOTO_TEMPLATES, templatePatch } from './photo-templates';
import { textBox } from './photo-text.util';

function product(): HTMLCanvasElement {
  const canvas = createCanvas({ width: 400, height: 400 });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = '#f00';
  ctx.fillRect(100, 100, 200, 200);
  return canvas;
}

class CopyRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    return canvas;
  }
}

describe('plantillas y recortes con productos sumados', () => {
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

  /** Lo visible de cada producto, en píxeles de la medida final. */
  function shown(): { box: { width: number; height: number }; rects: Rect[] } {
    const photo = session.active!;
    const box = outputSize(photo.source, photo.settings.crop);
    const layers = session.layers(photo, null, true);
    const { scale, offsetX, offsetY } = photo.settings;
    const side = Math.min(box.width / 400, box.height / 400) * (scale / 100) * 400;
    const bounds = visibleBounds(layers.photo);
    const main = {
      x: (box.width - side) / 2 + offsetX * box.width + bounds.x * side,
      y: (box.height - side) / 2 + offsetY * box.height + bounds.y * side,
      width: bounds.width * side,
      height: bounds.height * side,
    };
    const extras = layers.extras!.map((item) =>
      productRect(box, item.image, item.bounds, item),
    );
    return { box, rects: [main, ...extras] };
  }

  const overlap = (a: Rect, b: Rect) =>
    Math.max(0, Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x)) *
    Math.max(0, Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y));

  function expectTidy(): void {
    const { box, rects } = shown();
    const { texts, crop } = session.active!.settings;
    const blocks = texts.map((text) => {
      const at = textBox(box, text, crop);
      return {
        x: at.x * box.width,
        y: at.y * box.height,
        width: at.width * box.width,
        height: at.height * box.height,
      };
    });
    rects.forEach((rect, i) => {
      expect(rect.x).toBeGreaterThanOrEqual(-1);
      expect(rect.y).toBeGreaterThanOrEqual(-1);
      expect(rect.x + rect.width).toBeLessThanOrEqual(box.width + 1);
      expect(rect.y + rect.height).toBeLessThanOrEqual(box.height + 1);
      for (const other of rects.slice(i + 1)) {
        expect(overlap(rect, other)).toBeLessThan(0.1 * rect.width * rect.height);
      }
      for (const block of blocks) expect(overlap(rect, block)).toBeLessThan(1);
    });
  }

  for (const count of [1, 2]) {
    for (const template of PHOTO_TEMPLATES) {
      it(`${template.name} con ${count + 1} productos ya movidos los acomoda, en un paso`, async () => {
        for (let i = 0; i < count; i++) await add();
        const [first, ...rest] = session.active!.settings.extras;
        session.update({ extras: [{ ...first, x: 0.5, y: 0.8 }, ...rest], manual: true });
        const before = session.active!.settings;
        session.applyTemplate(templatePatch(template, before));
        await ready();
        expectTidy();
        session.undo();
        expect(session.active!.settings).toEqual(before);
      });
    }
  }

  it('plantilla primero y producto después da el mismo resultado', async () => {
    const combo = PHOTO_TEMPLATES.find((item) => item.id === 'combo')!;
    session.applyTemplate(templatePatch(combo, session.active!.settings));
    await ready();
    await add();
    expectTidy();
  });

  it('cambiar de medida sin haber movido reacomoda', async () => {
    await add();
    session.setCrop('historia');
    expectTidy();
    session.setCrop('tiendanube');
    expectTidy();
  });

  it('con productos movidos a mano, cambiar de medida no los saca de la imagen', async () => {
    await add();
    const [item] = session.active!.settings.extras;
    session.update({ extras: [{ ...item, x: 0.95, y: 0.5, size: 0.9 }], manual: true });
    const before = session.active!.settings;
    session.setCrop('historia');
    const { box, rects } = shown();
    for (const rect of rects) {
      expect(rect.x).toBeGreaterThanOrEqual(-1);
      expect(rect.x + rect.width).toBeLessThanOrEqual(box.width + 1);
      expect(rect.y + rect.height).toBeLessThanOrEqual(box.height + 1);
    }
    expect(session.active!.settings.manual).toBeTrue();
    session.undo();
    expect(session.active!.settings).toEqual(before);
  });

  it('la miniatura muestra los acomodados sin tocar la foto', async () => {
    await add();
    const before = session.active!.settings;
    const layers = session.previewLayers(templatePatch(PHOTO_TEMPLATES[5], before), null);
    expect(layers.extras!.length).toBe(1);
    expect(layers.settings.crop).toBe('instagram');
    expect(session.active!.settings).toBe(before);
  });
});
