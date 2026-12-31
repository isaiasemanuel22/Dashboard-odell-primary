import { provideHttpClient } from '@angular/common/http';
import { TestBed } from '@angular/core/testing';
import { BackgroundRemover } from './background-remover';
import { composePhoto } from './photo-composition.util';
import { PhotoEditorComponent } from './photo-editor.component';
import { PhotoEditorSession } from './photo-editor.session';
import { NEUTRAL_LEVELS, applyTone, autoLevels, buildTone } from './photo-enhance.util';
import { createCanvas, exportPhoto } from './photo-files.util';
import { PREVIEW_SIDE } from './photo-looks';
import { DEFAULT_SETTINGS, NO_ENHANCE, EnhanceSettings, sameSettings } from './photo-settings';
import { ShadowLayer, buildShadow } from './photo-shadow.util';

const enhance = (patch: Partial<EnhanceSettings>): EnhanceSettings => ({
  ...NO_ENHANCE,
  ...patch,
});

/** Lienzo transparente con rectángulos opacos `[x, y, ancho, alto]`. */
function shapes(width: number, height: number, rects: number[][], color = '#c03030') {
  const canvas = createCanvas({ width, height });
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = color;
  for (const [x, y, w, h] of rects) ctx.fillRect(x, y, w, h);
  return canvas;
}

const toned = (rgb: number[], settings: EnhanceSettings) => {
  const data = new Uint8ClampedArray([...rgb, 255]);
  applyTone(data, data, buildTone(settings, NEUTRAL_LEVELS));
  return Array.from(data.slice(0, 3));
};

/** Opacidad de la sombra en un punto medido en píxeles de la foto. */
function shadowAt(layer: ShadowLayer, photo: HTMLCanvasElement, x: number, y: number) {
  const column = Math.floor(((x / photo.width - layer.x) / layer.width) * layer.image.width);
  const row = Math.floor(((y / photo.height - layer.y) / layer.height) * layer.image.height);
  return layer.image.getContext('2d')!.getImageData(column, row, 1, 1).data[3];
}

describe('mejorar', () => {
  it('sin cambios deja los píxeles igual', () => {
    for (const rgb of [[0, 0, 0], [200, 40, 90], [255, 255, 255]]) {
      expect(toned(rgb, NO_ENHANCE)).toEqual(rgb);
    }
  });

  it('el brillo no quema el blanco ni cambia el tono del producto', () => {
    expect(toned([255, 255, 255], enhance({ brightness: 100 }))).toEqual([255, 255, 255]);
    const [r, g, b] = toned([200, 100, 50], enhance({ brightness: 60 }));
    expect(r).toBeGreaterThan(200);
    expect(g / r).toBeCloseTo(0.5, 1);
    expect(b / r).toBeCloseTo(0.25, 1);
  });

  it('el color en -100 deja la foto en grises', () => {
    const [r, g, b] = toned([200, 100, 50], enhance({ color: -100 }));
    expect(r).toBe(g);
    expect(g).toBe(b);
  });

  it('el automático mira solo lo visible y no baja los claros', () => {
    expect(autoLevels(createCanvas({ width: 20, height: 20 }))).toEqual(NEUTRAL_LEVELS);
    // El blanco transparente no cuenta: el producto oscuro sube con tope.
    const dark = autoLevels(shapes(100, 100, [[40, 40, 20, 20]], '#646464'));
    expect(dark.gain).toBeGreaterThan(1.1);
    expect(dark.gain).toBeLessThanOrEqual(1.2);
    const white = autoLevels(shapes(100, 100, [[0, 0, 100, 100]], '#ffffff'));
    const [r] = [(255 - white.black) * white.gain];
    expect(Math.round(r)).toBeGreaterThanOrEqual(255);
  });
});

describe('sombra', () => {
  const contact = { type: 'contact', strength: 'medium' } as const;

  it('no hay sombra sin silueta', () => {
    expect(buildShadow(createCanvas({ width: 50, height: 50 }), contact)).toBeNull();
  });

  it('apoyado toca la base real de la silueta, no el borde de la imagen', () => {
    const photo = shapes(200, 200, [[50, 30, 100, 90]]);
    const layer = buildShadow(photo, contact)!;
    expect(shadowAt(layer, photo, 100, 121)).toBeGreaterThan(60);
    expect(shadowAt(layer, photo, 100, 196)).toBe(0);
  });

  it('cada parte suelta apoya en su propia base', () => {
    const photo = shapes(300, 200, [
      [20, 40, 80, 100],
      [200, 40, 60, 120],
    ]);
    const layer = buildShadow(photo, contact)!;
    expect(shadowAt(layer, photo, 60, 141)).toBeGreaterThan(60);
    expect(shadowAt(layer, photo, 230, 161)).toBeGreaterThan(60);
  });

  it('flotando cae más abajo y separada del objeto', () => {
    const photo = shapes(200, 200, [[50, 30, 100, 100]]);
    const float = buildShadow(photo, { type: 'float', strength: 'medium' })!;
    const floor = buildShadow(photo, contact)!;
    expect(shadowAt(float, photo, 100, 148)).toBeGreaterThan(shadowAt(floor, photo, 100, 148));
  });

  it('más intensidad, más opaca', () => {
    const photo = shapes(200, 200, [[50, 30, 100, 90]]);
    const [soft, strong] = (['soft', 'strong'] as const).map((strength) =>
      shadowAt(buildShadow(photo, { type: 'contact', strength })!, photo, 100, 121),
    );
    expect(strong).toBeGreaterThan(soft);
  });
});

class ShapeRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const { width, height } = source;
    return shapes(width, height, [[width / 4, height / 4, width / 2, height / 2]], '#808080');
  }
}

describe('mejorar y sombra en la sesión', () => {
  async function open(width = 400, height = 400) {
    const session = new PhotoEditorSession(new ShapeRemover());
    const source = await createImageBitmap(shapes(width, height, [[0, 0, width, height]], '#808080'));
    return { session, photo: session.add('a.jpg', source) };
  }

  it('la sombra va entre el fondo y la foto, y sale en el PNG transparente', async () => {
    const { session, photo } = await open();
    session.update({ removeBg: true, shadow: { type: 'contact', strength: 'strong' } });
    await session.ensureCutout(photo);
    const layers = session.layers(photo, null);
    expect(layers.shadow).not.toBeNull();

    const out = createCanvas({ width: 400, height: 400 });
    composePhoto(out.getContext('2d')!, out, layers);
    const under = out.getContext('2d')!.getImageData(200, 303, 1, 1).data;
    expect(under[3]).toBeGreaterThan(60);
    expect((await exportPhoto(layers, 'jpg')).format).toBe('png');
    session.dispose();
  });

  it('sin fondo borrado no hay sombra', async () => {
    const { session, photo } = await open();
    session.update({ shadow: { type: 'float', strength: 'soft' } });
    expect(session.layers(photo, null).shadow).toBeNull();
    session.dispose();
  });

  it('reusa lo calculado hasta que se corrige el borrado', async () => {
    const { session, photo } = await open();
    session.update({ removeBg: true, shadow: { type: 'contact', strength: 'medium' } });
    await session.ensureCutout(photo);
    session.update({ enhance: enhance({ brightness: 40 }) });
    const first = session.layers(photo, null, true);
    const again = session.layers(photo, null, true);
    expect(again.shadow).toBe(first.shadow);
    expect(again.photo).toBe(first.photo);

    session.beginStroke('erase', 30, { x: 200, y: 290 });
    session.extendStroke([{ x: 220, y: 290 }]);
    session.endStroke();
    expect(session.layers(photo, null, true).shadow).not.toBe(first.shadow);
    session.dispose();
  });

  it('la vista previa se calcula en chico y la exportación en la medida real', async () => {
    const { session, photo } = await open(PREVIEW_SIDE * 2, PREVIEW_SIDE);
    session.update({ enhance: enhance({ brightness: 50 }) });
    const preview = session.layers(photo, null, true);
    expect(preview.photo.width).toBe(PREVIEW_SIDE);
    const full = session.layers(photo, null);
    expect(full.photo.width).toBe(PREVIEW_SIDE * 2);
    const at = (layers: typeof full) =>
      (layers.photo as HTMLCanvasElement).getContext('2d')!.getImageData(10, 10, 1, 1).data[0];
    expect(at(full)).toBe(at(preview));
    expect(at(full)).toBeGreaterThan(128);
    full.release!();
    expect(full.photo.width).toBe(0);
    session.dispose();
  });

  it('compara los ajustes nuevos, los aplica a todas y deshace un arrastre de una', async () => {
    const { session, photo } = await open();
    const other = session.add('b.jpg', await createImageBitmap(createCanvas({ width: 10, height: 10 })));
    session.setApplyAll(true);
    session.update({ enhance: enhance({ auto: true }) });
    session.update({ enhance: enhance({ auto: true, contrast: 10 }) }, 'enhance-contrast-0');
    session.update({ enhance: enhance({ auto: true, contrast: 30 }) }, 'enhance-contrast-0');
    expect(other.settings.enhance).toBe(photo.settings.enhance);
    expect(session.isEdited(other)).toBeTrue();
    session.undo();
    expect(photo.settings.enhance!.contrast).toBe(0);
    expect(
      sameSettings(DEFAULT_SETTINGS, { ...DEFAULT_SETTINGS, shadow: { type: 'float', strength: 'soft' } }),
    ).toBeFalse();
    session.dispose();
  });

  it('desde los botones: «Sombra» borra el fondo y los controles de «Mejorar» suman un paso', async () => {
    const { session, photo } = await open();
    TestBed.configureTestingModule({ providers: [provideHttpClient()] });
    const fixture = TestBed.createComponent(PhotoEditorComponent);
    fixture.componentRef.setInput('session', session);
    const host: HTMLElement = fixture.nativeElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    const click = (selector: string) => {
      host.querySelector<HTMLElement>(selector)!.click();
      fixture.detectChanges();
    };

    click('[data-action="shadow"]');
    expect(photo.settings.removeBg).toBeTrue();
    expect(photo.settings.shadow).toEqual({ type: 'contact', strength: 'medium' });

    click('[data-action="enhance"]');
    const slider = host.querySelector<HTMLInputElement>('db-enhance-menu input')!;
    for (const value of ['10', '45']) {
      slider.value = value;
      slider.dispatchEvent(new Event('input'));
    }
    fixture.detectChanges();
    expect(photo.settings.enhance!.brightness).toBe(45);
    expect(host.querySelector('.ed-panel')!.textContent).toContain('Brillo +45');
    session.undo();
    expect(photo.settings.enhance).toBeNull();

    slider.value = '20';
    slider.dispatchEvent(new Event('input'));
    slider.dispatchEvent(new MouseEvent('dblclick'));
    expect(photo.settings.enhance).toBeNull();

    click('[data-action="shadow"]');
    expect(photo.settings.shadow).toBeNull();
    fixture.destroy();
    host.remove();
    session.dispose();
  });
});
