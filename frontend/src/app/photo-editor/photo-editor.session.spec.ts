import { BackgroundRemovalError, BackgroundRemover } from './background-remover';
import { PhotoEditorSession } from './photo-editor.session';
import { createCanvas } from './photo-files.util';

const bitmap = () => createImageBitmap(createCanvas({ width: 10, height: 10 }));

describe('sesión del editor de fotos', () => {
  let removed = 0;
  let failure: Error | null = null;
  class FakeRemover extends BackgroundRemover {
    async remove(): Promise<HTMLCanvasElement> {
      if (failure) throw failure;
      removed++;
      return createCanvas({ width: 10, height: 10 });
    }
  }
  const remover = new FakeRemover();

  beforeEach(() => {
    removed = 0;
    failure = null;
  });

  it('combina ajustes y deshace de a un paso, con un arrastre como uno solo', async () => {
    const session = new PhotoEditorSession(remover);
    const photo = session.add('a.jpg', await bitmap());
    expect(session.isEdited(photo)).toBeFalse();

    session.update({ logo: { position: 8, size: 'm' } });
    session.update({ crop: 'instagram' });
    session.update({ offsetX: 0.1 }, 'drag-1');
    session.update({ offsetX: 0.2 }, 'drag-1');
    expect(photo.settings.logo).not.toBeNull();

    session.undo();
    expect(photo.settings.offsetX).toBe(0);
    expect(photo.settings.crop).toBe('instagram');
    session.undo();
    session.undo();
    expect(session.isEdited(photo)).toBeFalse();
    expect(session.canUndo).toBeFalse();
    session.dispose();
  });

  it('guarda hasta 30 pasos', async () => {
    const session = new PhotoEditorSession(remover);
    session.add('a.jpg', await bitmap());
    for (let i = 1; i <= 40; i++) session.update({ scale: 100 + i });
    let steps = 0;
    while (session.canUndo) {
      session.undo();
      steps++;
    }
    expect(steps).toBe(30);
    session.dispose();
  });

  it('aplica lo mismo a todas y quita el fondo una vez por foto', async () => {
    const session = new PhotoEditorSession(remover);
    const first = session.add('a.jpg', await bitmap());
    const second = session.add('b.jpg', await bitmap());
    session.setApplyAll(true);
    session.update({ removeBg: true });
    await session.ensureCutout(first);
    await session.ensureCutout(second);
    session.update({ removeBg: false });
    session.update({ removeBg: true });
    expect(removed).toBe(2);
    expect(second.settings).toBe(first.settings);
    expect(session.layers(second, null).cutout).toBeTrue();

    expect(session.hasUnsaved).toBeTrue();
    session.markDelivered(first);
    session.markDelivered(second);
    expect(session.hasUnsaved).toBeFalse();
    session.dispose();
  });

  it('si no se puede borrar el fondo avisa y queda apagado', async () => {
    failure = new BackgroundRemovalError('No se encontró un producto');
    const session = new PhotoEditorSession(remover);
    const photo = session.add('a.jpg', await bitmap());
    session.update({ removeBg: true });
    await session.ensureCutout(photo);
    expect(photo.bgError).toBe('No se encontró un producto');
    expect(session.effective(photo).removeBg).toBeFalse();
    session.dispose();
  });

  it('si falló por la red se puede volver a intentar', async () => {
    failure = new BackgroundRemovalError('Sin conexión', true);
    const session = new PhotoEditorSession(remover);
    const photo = session.add('a.jpg', await bitmap());
    session.update({ removeBg: true });
    await session.ensureCutout(photo);
    expect(photo.bgStatus).toBe('error');

    failure = null;
    session.update({ removeBg: true });
    await session.ensureCutout(photo);
    expect(photo.bgStatus).toBe('done');
    expect(session.effective(photo).removeBg).toBeTrue();
    session.dispose();
  });
});
