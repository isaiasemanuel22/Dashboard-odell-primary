import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BackgroundRemovalError, BackgroundRemover } from './background-remover';
import { composePhoto, outputSize } from './photo-composition.util';
import { PhotoEditorComponent } from './photo-editor.component';
import { PhotoEditorSession, EditorPhoto } from './photo-editor.session';
import { createCanvas } from './photo-files.util';
import { PART_SIDE } from './photo-looks';
import { placeBeside, productRect, restack, stackOf, visibleBounds } from './photo-products.util';
import { DEFAULT_SETTINGS, ExtraItem, MAX_EXTRAS, PhotoSettings } from './photo-settings';
import { PHOTO_TEMPLATES, templatePatch } from './photo-templates';

/** Un cuadrado del color dado sobre transparente, en el centro. */
function product(color: string, size = 400): HTMLCanvasElement {
  const canvas = createCanvas({ width: size, height: size });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  ctx.fillRect(size / 4, size / 4, size / 2, size / 2);
  return canvas;
}

const item = (patch: Partial<ExtraItem> = {}): ExtraItem => ({
  id: 'a',
  x: 0.5,
  y: 0.5,
  size: 0.4,
  keepBg: false,
  ...patch,
});

describe('geometría de varios productos', () => {
  it('mide lo visible y le da el tamaño pedido sin importar la foto', () => {
    const bounds = visibleBounds(product('#f00'));
    expect(bounds).toEqual({ x: 0.25, y: 0.25, width: 0.5, height: 0.5 });
    const rect = productRect({ width: 1000, height: 2000 }, { width: 400, height: 400 }, bounds, item());
    expect(rect).toEqual({ x: 300, y: 800, width: 400, height: 400 });
  });

  it('entra al lado del principal, apoyado en su base y dentro de la foto', () => {
    const box = { width: 1000, height: 1000 };
    const main = { x: 200, y: 200, width: 600, height: 600 };
    const bounds = { x: 0, y: 0, width: 1, height: 1 };
    const right = placeBeside(box, main, bounds, { width: 10, height: 10 }, 0);
    const left = placeBeside(box, main, bounds, { width: 10, height: 10 }, 1);
    expect(right.x).toBeGreaterThan(0.5);
    expect(left.x).toBeLessThan(0.5);
    expect(right.size).toBeLessThan(0.6);
    expect(right.y + right.size / 2).toBeCloseTo(0.8);
    expect(right.x + right.size / 2).toBeLessThanOrEqual(1);
  });

  it('trae adelante y manda atrás, también respecto del principal', () => {
    let settings: PhotoSettings = {
      ...DEFAULT_SETTINGS,
      extras: [item(), item({ id: 'b' })],
    };
    const order = () => stackOf(settings).map((entry) => entry?.id ?? 'principal');
    expect(order()).toEqual(['principal', 'a', 'b']);
    settings = { ...settings, ...restack(settings, 'a', -1) };
    expect(order()).toEqual(['a', 'principal', 'b']);
    settings = { ...settings, ...restack(settings, 'a', -1) };
    expect(order()).toEqual(['a', 'principal', 'b']);
    settings = { ...settings, ...restack(settings, 'a', 1) };
    expect(order()).toEqual(['principal', 'a', 'b']);
  });
});

class CopyRemover extends BackgroundRemover {
  fail = false;
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    if (this.fail) throw new BackgroundRemovalError('No se encontró un producto');
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    return canvas;
  }
}

describe('productos sumados en la sesión y el editor', () => {
  let remover: CopyRemover;
  let session: PhotoEditorSession;
  let photo: EditorPhoto;
  let fixture: ComponentFixture<PhotoEditorComponent> | null;

  const bitmap = (color: string, size = 400) => createImageBitmap(product(color, size));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 20));

  async function addPart(color = '#00f', patch: Partial<ExtraItem> = {}, size = 400) {
    const part = session.addPart('otro', await bitmap(color, size));
    await session.ensureCutout(part);
    const settings = session.active!.settings;
    session.update({ extras: [...settings.extras, item({ id: part.id, ...patch })] });
    return part;
  }

  const paint = () => {
    const out = createCanvas({ width: 400, height: 400 });
    composePhoto(out.getContext('2d')!, out, session.layers(session.active!, null));
    return (x: number, y: number) =>
      Array.from(out.getContext('2d')!.getImageData(x, y, 1, 1).data);
  };

  beforeEach(async () => {
    remover = new CopyRemover();
    session = new PhotoEditorSession(remover);
    photo = session.add('a.jpg', await bitmap('#f00'));
    fixture = null;
  });

  afterEach(() => {
    fixture?.nativeElement.remove();
    fixture?.destroy();
    session.dispose();
  });

  it('dibuja en orden y la sombra de cada uno', async () => {
    const part = await addPart('#00f', { x: 0.5, y: 0.5, size: 0.3 });
    expect(paint()(200, 200)).toEqual([0, 0, 255, 255]);
    session.update(restack(photo.settings, part.id, -1));
    expect(paint()(200, 200)).toEqual([255, 0, 0, 255]);

    session.update({ shadow: { type: 'contact', strength: 'strong' } });
    const layers = session.layers(photo, null);
    expect(layers.extras![0].shadow).not.toBeNull();
    // El principal conserva su fondo: no tiene sombra propia.
    expect(layers.shadow).toBeNull();
  });

  it('«Mejorar» vale para todos y la exportación trabaja al tamaño dibujado', async () => {
    await addPart('#404040', { size: 0.5 }, PART_SIDE * 2);
    session.update({ enhance: { auto: false, brightness: 60, contrast: 0, color: 0 } });
    const preview = session.layers(photo, null, true);
    const full = session.layers(photo, null);
    expect(preview.extras![0].image.width).toBeLessThanOrEqual(PART_SIDE);
    expect(full.extras![0].image.width).toBeLessThan(PART_SIDE);
    expect(paint()(200, 200)[0]).toBeGreaterThan(64);
    full.release!();
    expect(full.extras![0].image.width).toBe(0);
  });

  it('se quita, vuelve con «Deshacer» y se libera cuando ya nadie lo usa', async () => {
    const part = await addPart();
    session.update({ extras: [] });
    expect(session.part(part.id)).toBe(part);
    session.undo();
    expect(photo.settings.extras.length).toBe(1);
    session.undo();
    expect(photo.settings.extras).toEqual([]);
    // Ni la foto ni el historial lo nombran.
    expect(session.part(part.id)).toBeNull();
    expect(part.source.width).toBe(0);
  });

  it('«Aplicar lo mismo» no copia los productos y las plantillas los conservan', async () => {
    const other = session.add('b.jpg', await bitmap('#0f0'));
    session.setApplyAll(true);
    await addPart();
    session.update({ crop: 'cuadrada' });
    expect(other.settings.crop).toBe('cuadrada');
    expect(other.settings.extras).toEqual([]);
    expect(photo.settings.extras.length).toBe(1);
    const late = session.add('c.jpg', await bitmap('#0f0'));
    expect(late.settings.extras).toEqual([]);
    for (const template of PHOTO_TEMPLATES) {
      expect('extras' in templatePatch(template, photo.settings)).toBeFalse();
    }
  });

  it('si no se le puede borrar el fondo avisa antes de exportar; «Usar con fondo» sigue', async () => {
    remover.fail = true;
    const part = await addPart();
    expect(part.bgStatus).toBe('error');
    expect(session.layers(photo, null).extras).toEqual([]);
    await expectAsync(session.ensureReady(photo)).toBeRejectedWithError(/Usar con fondo/);
    session.update({ extras: [{ ...photo.settings.extras[0], keepBg: true }] });
    await session.ensureReady(photo);
    expect(session.layers(photo, null).extras!.length).toBe(1);
  });

  it('corrige el producto sumado sin tocar la foto, y cuenta como cambio', async () => {
    const part = await addPart();
    session.markDelivered(photo);
    expect(session.isDirty(photo)).toBeFalse();
    session.fixId = part.id;
    session.beginStroke('erase', 80, { x: 200, y: 200 });
    session.endStroke();
    expect(part.strokes.length).toBe(1);
    expect(photo.strokes.length).toBe(0);
    expect(session.isDirty(photo)).toBeTrue();
    session.undo();
    expect(part.strokes.length).toBe(0);
  });

  it('en el editor: se suma otra foto abierta, se toca, se mueve y Supr lo quita', async () => {
    session.add('b.jpg', await bitmap('#00f'));
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    fixture = TestBed.createComponent(PhotoEditorComponent);
    fixture.componentRef.setInput('session', session);
    const host: HTMLElement = fixture.nativeElement;
    document.body.appendChild(host);
    host.style.width = '900px';
    fixture.detectChanges();
    const click = (selector: string) => {
      host.querySelector<HTMLElement>(selector)!.click();
      fixture!.detectChanges();
    };

    click('[data-action="more"]');
    click('[data-action="parts"]');
    click('.prt-thumb');
    await settle();
    fixture.detectChanges();
    expect(photo.settings.extras.length).toBe(1);
    const part = photo.settings.extras[0];
    expect(part.x).toBeGreaterThan(0.5);
    await session.ensureCutout(session.part(part.id)!);
    fixture.componentInstance.draw();
    fixture.detectChanges();
    expect(host.querySelector('db-part-row')).not.toBeNull();
    expect(host.querySelector('.ed-selection')).not.toBeNull();

    const canvas = host.querySelector('canvas')!.getBoundingClientRect();
    const stage = host.querySelector('.ed-stage')!;
    const pointer = (name: string, x: number, y: number) =>
      stage.dispatchEvent(
        new PointerEvent(name, {
          pointerId: 1,
          button: 0,
          clientX: canvas.left + x * canvas.width,
          clientY: canvas.top + y * canvas.height,
          bubbles: true,
        }),
      );
    const { offsetX } = photo.settings;
    // Fuera de lo visible del sumado manda el principal.
    pointer('pointerdown', 0.02, 0.02);
    pointer('pointerup', 0.02, 0.02);
    expect(fixture.componentInstance.selectedId).toBeNull();
    pointer('pointerdown', part.x, part.y);
    expect(fixture.componentInstance.selectedId).toBe(part.id);
    // Tocar sobre la foto no la achica bajo el dedo.
    expect(fixture.componentInstance.rowEditing).toBeFalse();
    pointer('pointermove', part.x - 0.2, part.y - 0.1);
    pointer('pointerup', part.x - 0.2, part.y - 0.1);
    expect(photo.settings.extras[0].x).toBeCloseTo(part.x - 0.2, 2);
    expect(photo.settings.offsetX).toBe(offsetX);

    host.querySelector<HTMLInputElement>('db-part-row input')!.focus();
    expect(fixture.componentInstance.rowEditing).toBeTrue();

    stage.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete' }));
    expect(photo.settings.extras).toEqual([]);
  });

  it('no pasa de cuatro', async () => {
    for (let i = 0; i < MAX_EXTRAS; i++) await addPart();
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    fixture = TestBed.createComponent(PhotoEditorComponent);
    fixture.componentRef.setInput('session', session);
    document.body.appendChild(fixture.nativeElement);
    fixture.detectChanges();
    fixture.nativeElement.querySelector('[data-action="more"]').click();
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('[data-action="parts"]').disabled).toBeTrue();
    expect(outputSize(photo.source, 'none').width).toBe(400);
  });
});
