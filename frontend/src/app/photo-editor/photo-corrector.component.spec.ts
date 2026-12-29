import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BackgroundRemover } from './background-remover';
import { PhotoCorrectorComponent } from './photo-corrector.component';
import { PhotoEditorComponent } from './photo-editor.component';
import { PhotoEditorSession, EditorPhoto } from './photo-editor.session';
import { createCanvas } from './photo-files.util';

class CopyRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    return canvas;
  }
}

describe('modo corrección', () => {
  let session: PhotoEditorSession;
  let photo: EditorPhoto;
  let fixture: ComponentFixture<PhotoEditorComponent>;
  let host: HTMLElement;

  const button = (label: string) =>
    Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
      (item) => item.textContent!.trim() === label,
    );
  const corrector = () =>
    fixture.debugElement.query((el) => el.name === 'db-photo-corrector')
      ?.componentInstance as PhotoCorrectorComponent;
  const pointer = (type: string, pointerId: number, x: number, y: number) => {
    const stage = host.querySelector('.fix-stage')!;
    const box = stage.getBoundingClientRect();
    stage.dispatchEvent(
      new PointerEvent(type, {
        pointerId,
        button: 0,
        pointerType: 'touch',
        clientX: box.left + x,
        clientY: box.top + y,
        bubbles: true,
      }),
    );
  };

  beforeEach(async () => {
    session = new PhotoEditorSession(new CopyRemover());
    const source = await createImageBitmap(createCanvas({ width: 800, height: 600 }));
    photo = session.add('a', source);
    session.update({ removeBg: true, crop: 'cuadrada' });
    await session.ensureCutout(photo);
    fixture = TestBed.createComponent(PhotoEditorComponent);
    fixture.componentRef.setInput('session', session);
    host = fixture.nativeElement;
    document.body.appendChild(host);
    host.style.width = '800px';
    fixture.detectChanges();
    button('Corregir')!.click();
    fixture.detectChanges();
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
    session.dispose();
  });

  it('pinta un trazo en coordenadas de la foto, con el pincel más chico al acercar', () => {
    const box = host.querySelector('canvas')!;
    expect(box).toBeTruthy();
    pointer('pointerdown', 1, 200, 200);
    pointer('pointermove', 1, 300, 200);
    pointer('pointerup', 1, 300, 200);
    expect(photo.strokes.length).toBe(1);
    expect(photo.strokes[0].points.length).toBe(2);

    corrector().zoomIn();
    pointer('pointerdown', 2, 200, 200);
    pointer('pointerup', 2, 200, 200);
    expect(photo.strokes[1].radius).toBeCloseTo(photo.strokes[0].radius / 1.5);
  });

  it('el segundo dedo cancela el trazo y hace zoom', () => {
    pointer('pointerdown', 1, 200, 200);
    pointer('pointerdown', 2, 260, 200);
    pointer('pointermove', 2, 380, 200);
    pointer('pointerup', 2, 380, 200);
    pointer('pointermove', 1, 210, 210);
    pointer('pointerup', 1, 210, 210);
    expect(photo.strokes.length).toBe(0);
    expect(corrector().zoom).toBeCloseTo(3);
  });

  it('Esc sale del modo sin propagarse', () => {
    let reached = false;
    const listener = () => (reached = true);
    document.body.addEventListener('keydown', listener);
    host.querySelector('.fix-stage')!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }),
    );
    document.body.removeEventListener('keydown', listener);
    fixture.detectChanges();
    expect(reached).toBeFalse();
    expect(corrector()).toBeUndefined();
  });

  it('deshacer hasta antes del borrado sale del modo', () => {
    session.undo();
    fixture.detectChanges();
    expect(corrector()).toBeUndefined();
    expect(button('Corregir')).toBeUndefined();
  });
});
