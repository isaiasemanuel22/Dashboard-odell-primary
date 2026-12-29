import { BackgroundRemover } from './background-remover';
import { spacedPoints } from './photo-corrections.util';
import { PhotoEditorSession, EditorPhoto } from './photo-editor.session';
import { createCanvas } from './photo-files.util';

/** Recorte automático simulado: deja solo la mitad izquierda. */
class HalfRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    canvas.getContext('2d')!.clearRect(source.width / 2, 0, source.width / 2, source.height);
    return canvas;
  }
}

async function photoBitmap(alpha = 1): Promise<ImageBitmap> {
  const canvas = createCanvas({ width: 100, height: 100 });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = `rgba(255, 0, 0, ${alpha})`;
  ctx.fillRect(0, 0, 100, 100);
  return createImageBitmap(canvas);
}

describe('correcciones a mano del recorte', () => {
  let session: PhotoEditorSession;

  async function add(name: string, alpha = 1): Promise<EditorPhoto> {
    const photo = session.add(name, await photoBitmap(alpha));
    session.select(photo.id);
    session.update({ removeBg: true });
    await session.ensureCutout(photo);
    return photo;
  }

  const rgba = (photo: EditorPhoto, x: number, y: number) =>
    Array.from(
      (session.layers(photo, null).photo as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(x, y, 1, 1).data,
    );
  const alpha = (photo: EditorPhoto, x: number, y = 50) => rgba(photo, x, y)[3];

  const stroke = (mode: 'keep' | 'erase', x: number) => {
    session.beginStroke(mode, 8, { x, y: 30 });
    session.extendStroke([{ x, y: 70 }]);
    session.endStroke();
  };

  beforeEach(() => (session = new PhotoEditorSession(new HalfRemover())));
  afterEach(() => session.dispose());

  it('«Conservar» recupera la original y «Borrar» quita, sin tocar el recorte automático', async () => {
    const photo = await add('a');
    stroke('keep', 75);
    stroke('erase', 25);
    expect(rgba(photo, 75, 50)).toEqual([255, 0, 0, 255]);
    expect(alpha(photo, 25)).toBe(0);
    expect(alpha(photo, 45)).toBe(255);
    expect(alpha(photo, 95)).toBe(0);
    expect(photo.cutout!.getContext('2d')!.getImageData(25, 50, 1, 1).data[3]).toBe(255);
  });

  it('pintar dos veces no ensucia ni supera la opacidad de la original', async () => {
    const photo = await add('a', 0.5);
    stroke('keep', 75);
    stroke('keep', 75);
    stroke('keep', 25);
    for (const x of [25, 75]) {
      expect(alpha(photo, x)).toBeGreaterThanOrEqual(126);
      expect(alpha(photo, x)).toBeLessThanOrEqual(129);
      expect(rgba(photo, x, 50)[0]).toBeGreaterThan(250);
    }
    stroke('erase', 75);
    stroke('erase', 75);
    expect(alpha(photo, 75)).toBe(0);
  });

  it('cada trazo es un paso de deshacer y al rehacer queda igual que al pintar', async () => {
    const photo = await add('a');
    stroke('keep', 75);
    const data = () =>
      photo.corrected!.getContext('2d')!.getImageData(0, 0, 100, 100).data.join();
    const first = data();
    stroke('erase', 25);
    session.undo();
    expect(photo.strokes.length).toBe(1);
    expect(data()).toBe(first);
    session.undo();
    expect(photo.strokes.length).toBe(0);
    expect(photo.corrected).toBeNull();
    expect(alpha(photo, 75)).toBe(0);
  });

  it('cancelar un trazo empezado no deja rastro ni paso', async () => {
    const photo = await add('a');
    session.beginStroke('erase', 8, { x: 25, y: 50 });
    session.cancelStroke();
    expect(photo.strokes.length).toBe(0);
    expect(alpha(photo, 25)).toBe(255);
    session.undo();
    expect(photo.settings.removeBg).toBeFalse();
  });

  it('se conservan al apagar y prender «Borrar fondo»', async () => {
    const photo = await add('a');
    stroke('keep', 75);
    session.update({ removeBg: false });
    expect(session.layers(photo, null).cutout).toBeFalse();
    session.update({ removeBg: true });
    expect(alpha(photo, 75)).toBe(255);
  });

  it('«aplicar a todas» no copia las correcciones', async () => {
    const first = await add('a');
    const second = await add('b');
    session.select(first.id);
    stroke('keep', 75);
    session.setApplyAll(true);
    session.update({ logo: { position: 8, size: 'm' } });
    expect(second.settings).toBe(first.settings);
    expect(second.strokes.length).toBe(0);
    expect(alpha(second, 75)).toBe(0);
  });

  it('corregir después de descargar vuelve a marcar la foto como sin guardar', async () => {
    const photo = await add('a');
    session.markDelivered(photo);
    expect(session.hasUnsaved).toBeFalse();
    stroke('keep', 75);
    expect(session.hasUnsaved).toBeTrue();
    session.undo();
    expect(session.hasUnsaved).toBeFalse();
  });

  it('«Volver al automático» saca todo y se puede deshacer', async () => {
    const photo = await add('a');
    stroke('keep', 75);
    stroke('erase', 25);
    session.resetCorrections();
    expect(photo.strokes.length).toBe(0);
    expect([alpha(photo, 25), alpha(photo, 75)]).toEqual([255, 0]);
    session.undo();
    expect([alpha(photo, 25), alpha(photo, 75)]).toEqual([0, 255]);
  });

  it('descarta puntos demasiado juntos', () => {
    const points = [1, 2, 5, 6, 11].map((x) => ({ x, y: 0 }));
    expect(spacedPoints({ x: 0, y: 0 }, points, 4).map((p) => p.x)).toEqual([5, 11]);
  });
});
