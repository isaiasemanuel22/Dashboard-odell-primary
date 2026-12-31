import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { FormDialogService } from '../modals/form-dialog.service';
import { BackgroundRemover } from './background-remover';
import { composePhoto, logoRect, outputSize } from './photo-composition.util';
import { PhotoEditorComponent } from './photo-editor.component';
import { PhotoEditorSession, EditorPhoto } from './photo-editor.session';
import { createCanvas } from './photo-files.util';
import {
  CropId,
  DEFAULT_SETTINGS,
  MAX_TEXTS,
  PHOTO_SIZES,
  TextItem,
  newText,
  pendingMarkers,
  sameSettings,
} from './photo-settings';
import { PHOTO_TEMPLATES, silhouette, templatePatch, templateThumb } from './photo-templates';
import { STORY_MARGIN, layoutText, textBox } from './photo-text.util';

const text = (patch: Partial<TextItem> = {}) =>
  newText({ text: 'Hola', x: 0.5, y: 0.5, size: 0.08, ...patch });

const sizeOf = (crop: CropId) => outputSize({ width: 900, height: 700 }, crop);

describe('textos sobre la foto', () => {
  it('se miden relativos a la foto: igual en la vista chica que en la exportación', () => {
    const item = text({ text: 'Un texto bastante largo que necesita más de una línea' });
    const big = { width: 2160, height: 2700 };
    const small = { width: 216, height: 270 };
    expect(layoutText(small, item, 'instagram').lines).toEqual(layoutText(big, item, 'instagram').lines);
    const a = textBox(small, item, 'instagram');
    const b = textBox(big, item, 'instagram');
    expect(a.x).toBeCloseTo(b.x, 6);
    expect(a.height).toBeCloseTo(b.height, 6);
  });

  it('nunca sale de la foto, ni con textos largos ni arrastrado afuera', () => {
    const long = 'Supercalifragilisticoespialidoso '.repeat(6).trim();
    for (const { id } of PHOTO_SIZES) {
      for (const [x, y] of [[-3, -3], [4, 4]]) {
        const at = textBox(sizeOf(id), text({ text: long, x, y, size: 0.2, style: 'card' }), id);
        expect(at.x).toBeGreaterThanOrEqual(0);
        expect(at.y).toBeGreaterThanOrEqual(0);
        expect(at.x + at.width).toBeLessThanOrEqual(1.0001);
        expect(at.y + at.height).toBeLessThanOrEqual(1.0001);
      }
    }
  });

  it('en una historia deja libres arriba y abajo, también el logo de la plantilla', () => {
    const box = sizeOf('historia');
    const top = textBox(box, text({ y: 0 }), 'historia');
    const bottom = textBox(box, text({ y: 1 }), 'historia');
    expect(top.y).toBeCloseTo(STORY_MARGIN);
    expect(bottom.y + bottom.height).toBeCloseTo(1 - STORY_MARGIN);
    const mark = logoRect(box, { width: 10, height: 10 }, { position: 1, size: 's', safe: true }, false, 'historia');
    expect(mark.y).toBeCloseTo(box.height * STORY_MARGIN);
  });

  it('se dibuja encima de todo y solo si tiene algo escrito', () => {
    const photo = createCanvas({ width: 100, height: 100 });
    const paint = (texts: TextItem[]) => {
      const out = createCanvas({ width: 200, height: 200 });
      composePhoto(out.getContext('2d')!, out, {
        photo,
        cutout: false,
        logo: null,
        settings: { ...DEFAULT_SETTINGS, texts },
      });
      return out.getContext('2d')!.getImageData(0, 0, 200, 200).data.filter((v, i) => i % 4 === 3 && v > 0).length;
    };
    expect(paint([text({ style: 'card' })])).toBeGreaterThan(200);
    expect(paint([text({ text: '   ', style: 'card' })])).toBe(0);
  });

  it('las plantillas traen marcadores, ningún precio y textos dentro de su medida', () => {
    for (const template of PHOTO_TEMPLATES) {
      const patch = templatePatch(template, DEFAULT_SETTINGS);
      expect(patch.removeBg).toBeTrue();
      expect(patch.texts!.length).toBeGreaterThan(0);
      expect(patch.texts!.map((item) => item.text).join(' ')).not.toMatch(/\d/);
      expect(templateThumb(template, silhouette(), DEFAULT_SETTINGS, null)).toContain('data:image/png');
    }
    const offer = templatePatch(PHOTO_TEMPLATES[0], DEFAULT_SETTINGS);
    expect(pendingMarkers(offer.texts!)).toEqual(['Tu oferta', '$ precio']);
    expect(pendingMarkers([{ ...offer.texts![1], text: '$ 4.500' }])).toEqual([]);
  });
});

class CopyRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    return canvas;
  }
}

describe('texto y plantillas en el editor', () => {
  let session: PhotoEditorSession;
  let photo: EditorPhoto;
  let fixture: ComponentFixture<PhotoEditorComponent>;
  let host: HTMLElement;
  let confirms = 0;
  let answer = true;

  const click = (selector: string) => {
    host.querySelector<HTMLElement>(selector)!.click();
    fixture.detectChanges();
  };
  const textarea = () => host.querySelector<HTMLTextAreaElement>('db-text-row textarea')!;
  const type = (value: string) => {
    textarea().value = value;
    textarea().dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const key = (name: string) =>
    host.querySelector('.ed-stage')!.dispatchEvent(new KeyboardEvent('keydown', { key: name }));
  const settle = () => new Promise((resolve) => setTimeout(resolve, 50));

  beforeEach(async () => {
    confirms = 0;
    answer = true;
    session = new PhotoEditorSession(new CopyRemover());
    const canvas = createCanvas({ width: 400, height: 400 });
    photo = session.add('a.jpg', await createImageBitmap(canvas));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        {
          provide: FormDialogService,
          useValue: { openConfirm: () => (confirms++, of(answer)) },
        },
      ],
    });
    fixture = TestBed.createComponent(PhotoEditorComponent);
    fixture.componentRef.setInput('session', session);
    host = fixture.nativeElement;
    document.body.appendChild(host);
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
    session.dispose();
  });

  it('agrega un texto listo para escribir y escribirlo es un solo paso', () => {
    click('[data-action="text"]');
    expect(photo.settings.texts.map((item) => item.text)).toEqual(['Tu texto']);
    expect(document.activeElement).toBe(textarea());
    expect(textarea().selectionEnd).toBe(8);
    expect(host.querySelector('.ed-selection')).not.toBeNull();
    expect(host.querySelector('.ed-missing')!.textContent).toContain('Falta cambiar: Tu texto');

    type('Ll');
    type('Llaveros\nde colores');
    expect(host.querySelector('.ed-missing')).toBeNull();
    session.undo();
    expect(photo.settings.texts[0].text).toBe('Tu texto');
    session.undo();
    expect(photo.settings.texts).toEqual([]);
  });

  it('el texto nuevo no tapa a los que ya están', () => {
    for (let i = 0; i < 3; i++) click('[data-action="text"]');
    const boxes = photo.settings.texts.map((item) => textBox(photo.source, item, 'none'));
    for (const [i, a] of boxes.entries()) {
      for (const b of boxes.slice(i + 1)) {
        expect(a.y >= b.y + b.height || b.y >= a.y + a.height).toBeTrue();
      }
    }
  });

  it('no pasa de seis textos', () => {
    for (let i = 0; i < MAX_TEXTS + 2; i++) click('[data-action="text"]');
    expect(photo.settings.texts.length).toBe(MAX_TEXTS);
    expect(host.querySelector<HTMLButtonElement>('[data-action="text"]')!.disabled).toBeTrue();
  });

  it('se mueve con las flechas y arrastrando; Supr lo quita', () => {
    click('[data-action="text"]');
    fixture.componentInstance.draw();
    const before = photo.settings.texts[0];
    key('ArrowDown');
    expect(photo.settings.texts[0].y).toBeGreaterThan(before.y);
    expect(photo.settings.offsetY).toBe(0);

    const canvas = host.querySelector('canvas')!.getBoundingClientRect();
    const item = photo.settings.texts[0];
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
    pointer('pointerdown', item.x, item.y);
    pointer('pointermove', item.x + 5, item.y + 0.2);
    pointer('pointerup', item.x + 5, item.y + 0.2);
    const moved = photo.settings.texts[0];
    expect(moved.y).toBeGreaterThan(item.y + 0.1);
    expect(moved.x).toBeLessThan(1);
    expect(photo.settings.offsetY).toBe(0);

    key('Delete');
    expect(photo.settings.texts).toEqual([]);
  });

  it('«Plantillas» se aplica en un paso y confirma antes de pisar lo escrito', async () => {
    session.update({ enhance: { auto: true, brightness: 0, contrast: 0, color: 0 } });
    click('[data-action="more"]');
    click('[data-action="templates"]');
    click('[data-template="offer"]');
    await settle();
    expect(confirms).toBe(0);
    expect(photo.settings.crop).toBe('cuadrada');
    expect(photo.settings.removeBg).toBeTrue();
    expect(photo.settings.enhance!.auto).toBeTrue();
    session.undo();
    expect(photo.settings.texts).toEqual([]);
    expect(photo.settings.crop).toBe('none');

    click('[data-action="text"]');
    type('Mío');
    answer = false;
    await fixture.componentInstance.applyTemplate(PHOTO_TEMPLATES[1]);
    expect(confirms).toBe(1);
    expect(photo.settings.texts[0].text).toBe('Mío');
    answer = true;
    await fixture.componentInstance.applyTemplate(PHOTO_TEMPLATES[1]);
    expect(photo.settings.texts.map((item) => item.text)).toEqual(['$ precio']);
  });

  it('«Aplicar lo mismo» copia los textos y «Ver original» los oculta', async () => {
    const other = session.add('b.jpg', await createImageBitmap(createCanvas({ width: 10, height: 10 })));
    session.setApplyAll(true);
    click('[data-action="text"]');
    expect(other.settings.texts).toBe(photo.settings.texts);
    expect(session.isEdited(other)).toBeTrue();
    expect(sameSettings(photo.settings, { ...photo.settings, texts: [] })).toBeFalse();
    session.showOriginal = true;
    expect(fixture.componentInstance.view.texts).toEqual([]);
    expect(fixture.componentInstance.selection).toBeNull();
  });
});
