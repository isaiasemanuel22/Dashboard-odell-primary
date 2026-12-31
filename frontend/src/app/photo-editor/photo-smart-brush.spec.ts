import { BackgroundRemover } from './background-remover';
import { PhotoEditorSession, EditorPhoto } from './photo-editor.session';
import { createCanvas } from './photo-files.util';

/** Recorte automático simulado: borra todo o no borra nada. */
class FixedRemover extends BackgroundRemover {
  keepAll = false;
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    if (this.keepAll) canvas.getContext('2d')!.drawImage(source, 0, 0);
    return canvas;
  }
}

/**
 * Fondo verde, una barra roja (x 50–100) con un brillo blanco de 4×4 y otra
 * barra roja suelta (x 130–150).
 */
async function photoBitmap(alpha = 1): Promise<ImageBitmap> {
  const canvas = createCanvas({ width: 200, height: 200 });
  const ctx = canvas.getContext('2d')!;
  ctx.globalAlpha = alpha;
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(0, 0, 200, 200);
  ctx.globalCompositeOperation = 'copy';
  ctx.fillStyle = '#00ff00';
  ctx.fillRect(0, 0, 200, 200);
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = 1;
  const block = (x: number, y: number, w: number, h: number, color: string) => {
    ctx.clearRect(x, y, w, h);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
  };
  block(50, 20, 50, 160, '#ff0000');
  block(130, 20, 20, 160, '#ff0000');
  block(85, 98, 4, 4, '#ffffff');
  return createImageBitmap(canvas);
}

describe('pincel «Seguir el borde»', () => {
  let remover: FixedRemover;
  let session: PhotoEditorSession;

  async function add(alpha = 1): Promise<EditorPhoto> {
    const photo = session.add('a', await photoBitmap(alpha));
    session.update({ removeBg: true });
    await session.ensureCutout(photo);
    return photo;
  }

  const pixel = (photo: EditorPhoto, x: number, y = 100) =>
    Array.from(
      (session.layers(photo, null).photo as HTMLCanvasElement)
        .getContext('2d')!
        .getImageData(x, y, 1, 1).data,
    );
  const alphas = (photo: EditorPhoto, ...xs: number[]) =>
    xs.map((x) => pixel(photo, x)[3]);
  const data = (photo: EditorPhoto) =>
    photo.corrected!.getContext('2d')!.getImageData(0, 0, 200, 200).data.join();

  /** Vertical por el centro de la barra; el pincel llega hasta la barra suelta. */
  const stroke = (mode: 'keep' | 'erase', smart = true) => {
    session.beginStroke(mode, 80, { x: 70, y: 60 }, smart);
    session.extendStroke([{ x: 70, y: 140 }]);
    session.endStroke();
  };

  beforeEach(() => {
    remover = new FixedRemover();
    session = new PhotoEditorSession(remover);
  });
  afterEach(() => session.dispose());

  it('«Conservar» recupera solo el color del centro y solo lo unido a él', async () => {
    const photo = await add();
    stroke('keep');
    expect(pixel(photo, 70)).toEqual([255, 0, 0, 255]);
    // Borde de la barra, fondo al lado, fondo del otro lado y barra suelta.
    expect(alphas(photo, 52, 97, 105, 45, 140)).toEqual([255, 255, 0, 0, 0]);
  });

  it('rellena un hueco chico dentro de lo recuperado', async () => {
    const photo = await add();
    stroke('keep');
    expect(pixel(photo, 87)).toEqual([255, 255, 255, 255]);
  });

  it('«Borrar» quita solo el color del centro', async () => {
    remover.keepAll = true;
    const photo = await add();
    stroke('erase');
    expect(alphas(photo, 52, 70, 97, 105, 45, 140)).toEqual([
      0, 0, 0, 255, 255, 255,
    ]);
  });

  it('apagado es el pincel de siempre: copia todo lo que toca', async () => {
    const photo = await add();
    stroke('keep', false);
    // El fondo de al lado entra entero y la barra suelta, con el borde suave.
    expect(alphas(photo, 70, 105)).toEqual([255, 255]);
    expect(alphas(photo, 135)[0]).toBeGreaterThan(100);
  });

  it('un toque sin arrastrar también agarra', async () => {
    const photo = await add();
    session.beginStroke('keep', 40, { x: 70, y: 100 }, true);
    session.endStroke();
    expect(alphas(photo, 70, 105)).toEqual([255, 0]);
  });

  it('se aplica al soltar y al cancelar no queda nada', async () => {
    const photo = await add();
    session.beginStroke('keep', 80, { x: 70, y: 60 }, true);
    session.extendStroke([{ x: 70, y: 140 }]);
    expect(alphas(photo, 70)).toEqual([0]);
    session.cancelStroke();
    expect(photo.strokes.length).toBe(0);
    expect(photo.corrected).toBeNull();
  });

  it('cada trazo es un paso de deshacer y se rehace igual', async () => {
    remover.keepAll = true;
    const photo = await add();
    stroke('erase');
    const erased = data(photo);
    stroke('keep');
    const kept = data(photo);
    stroke('erase');
    session.undo();
    expect(data(photo)).toBe(kept);
    session.undo();
    expect(data(photo)).toBe(erased);
    session.undo();
    expect(photo.corrected).toBeNull();
  });

  it('en una foto con transparencia no queda más opaco que la original', async () => {
    const photo = await add(0.5);
    stroke('keep');
    expect(alphas(photo, 70)[0]).toBeGreaterThanOrEqual(126);
    expect(alphas(photo, 70)[0]).toBeLessThanOrEqual(129);
  });
});

describe('pincel «Seguir el borde» y el fondo de la foto', () => {
  let session: PhotoEditorSession;
  let remover: FixedRemover;

  /** Fondo verde y una barra roja en el medio (x 50–150). */
  async function add(): Promise<EditorPhoto> {
    const canvas = createCanvas({ width: 200, height: 200 });
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = '#00ff00';
    ctx.fillRect(0, 0, 200, 200);
    ctx.fillStyle = '#ff0000';
    ctx.fillRect(50, 20, 100, 160);
    const photo = session.add('a', await createImageBitmap(canvas));
    session.update({ removeBg: true });
    await session.ensureCutout(photo);
    return photo;
  }
  const alpha = (photo: EditorPhoto, x: number) =>
    photo.corrected!.getContext('2d')!.getImageData(x, 100, 1, 1).data[3];
  const paint = (mode: 'keep' | 'erase', x: number, radius: number) => {
    session.beginStroke(mode, radius, { x, y: 60 }, true);
    session.extendStroke([{ x, y: 140 }]);
    session.endStroke();
  };

  beforeEach(() => {
    remover = new FixedRemover();
    session = new PhotoEditorSession(remover);
  });
  afterEach(() => session.dispose());

  it('recuperar rozando el fondo no lo trae', async () => {
    const photo = await add();
    // El centro del pincel pisa apenas el fondo (x 49).
    paint('keep', 52, 30);
    expect(alpha(photo, 70)).toBe(255);
    expect(alpha(photo, 35)).toBe(0);
    expect(alpha(photo, 46)).toBe(0);
  });

  it('empezar sobre el fondo y seguir por la pieza tampoco lo trae', async () => {
    const photo = await add();
    session.beginStroke('keep', 30, { x: 30, y: 100 }, true);
    session.extendStroke([{ x: 90, y: 100 }]);
    session.endStroke();
    expect(alpha(photo, 80)).toBe(255);
    expect(alpha(photo, 35)).toBe(0);
  });

  it('si todo el trazo es del color del fondo, lo recupera', async () => {
    const photo = await add();
    paint('keep', 25, 20);
    expect(alpha(photo, 25)).toBe(255);
  });

  it('borrar desde el fondo se lleva el reborde', async () => {
    remover.keepAll = true;
    const photo = await add();
    paint('erase', 40, 20);
    expect(alpha(photo, 40)).toBe(0);
    expect(alpha(photo, 50)).toBe(0);
    expect(alpha(photo, 56)).toBe(255);
  });
});
