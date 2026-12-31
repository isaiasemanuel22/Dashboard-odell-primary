import { provideHttpClient } from '@angular/common/http';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BackgroundRemover } from './background-remover';
import {
  NOT_FOUND_MESSAGE,
  PhotoCorrectorComponent,
  RECOVERED_MESSAGE,
  REMOVED_MESSAGE,
} from './photo-corrector.component';
import { Point } from './photo-corrections.util';
import { TapMasks, TapSelector } from './tap-select/tap-selector';
import { WorkerTapSelector } from './tap-select/worker-tap-selector';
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

/**
 * Modelo simulado: la pieza es el cuadrado de 100 px donde cae el toque (la
 * máscara es de 256 celdas para una foto de 800 px).
 */
class FakeSelector extends TapSelector {
  prepared: string[] = [];
  asked: Point[] = [];
  fail = false;
  empty = false;
  /** Con `hold`, la preparación queda esperando a `finish()`. */
  hold = false;
  finish: () => void = () => {};

  prepare(key: string): Promise<void> {
    this.prepared.push(key);
    if (this.fail) return Promise.reject(new Error('sin red'));
    if (!this.hold) return Promise.resolve();
    return new Promise((resolve) => (this.finish = resolve));
  }

  async select(_key: string, point: Point): Promise<TapMasks> {
    this.asked.push(point);
    const side = 256;
    const scale = side / 800;
    const data = new Float32Array(3 * side * side).fill(-10);
    const x0 = Math.floor(point.x / 100) * 100;
    const y0 = Math.floor(point.y / 100) * 100;
    for (let y = 0; y < side && !this.empty; y++) {
      for (let x = 0; x < side; x++) {
        const [px, py] = [(x + 0.5) / scale, (y + 0.5) / scale];
        if (px >= x0 && px < x0 + 100 && py >= y0 && py < y0 + 100) {
          data[y * side + x] = 10;
        }
      }
    }
    return { data, scores: [0.9, 0.2, 0.1], side, scale };
  }
}

describe('modo corrección', () => {
  let session: PhotoEditorSession;
  let photo: EditorPhoto;
  let fixture: ComponentFixture<PhotoEditorComponent>;
  let host: HTMLElement;
  let selector: FakeSelector;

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
    const canvas = createCanvas({ width: 800, height: 600 });
    canvas.getContext('2d')!.fillStyle = '#c00';
    canvas.getContext('2d')!.fillRect(0, 0, 800, 600);
    const source = await createImageBitmap(canvas);
    photo = session.add('a', source);
    session.update({ removeBg: true, crop: 'cuadrada' });
    await session.ensureCutout(photo);
    selector = new FakeSelector();
    TestBed.configureTestingModule({
      providers: [provideHttpClient(), { provide: WorkerTapSelector, useValue: selector }],
    });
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

  const brush = () => {
    button('Retocar con pincel')!.click();
    fixture.detectChanges();
  };

  it('pinta un trazo en coordenadas de la foto, con el pincel más chico al acercar', () => {
    brush();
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
    brush();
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

  const alphaAt = (x: number, y: number) =>
    session.cutoutResult(photo)!.getContext('2d')!.getImageData(x, y, 1, 1).data[3];
  const tap = async (x: number, y: number) => {
    await corrector().tap({ x, y });
    fixture.detectChanges();
  };
  const status = () => host.querySelector('.fix-status')!.textContent!.trim();
  /** Posición en la vista de un punto de la foto. */
  const onScreen = (x: number, y: number) => {
    const box = host.querySelector('canvas')!.getBoundingClientRect();
    const scale = corrector().scale;
    return [box.width / 2 + (x - 400) * scale, box.height / 2 + (y - 300) * scale] as const;
  };

  it('arranca preparando la foto y el pincel queda plegado', () => {
    expect(selector.prepared).toEqual([photo.id]);
    expect(host.textContent).toContain('Tocá lo que falta o lo que sobra');
    expect(button('Retocar con pincel')!.getAttribute('aria-expanded')).toBe('false');
    expect(button('Recuperar')).toBeUndefined();
  });

  it('tocar lo visible lo quita y tocar de nuevo vuelve atrás', async () => {
    await tap(150, 150);
    expect(alphaAt(150, 150)).toBe(0);
    expect(alphaAt(350, 150)).toBe(255);
    expect(status()).toBe(REMOVED_MESSAGE);
    expect(photo.strokes[0].mode).toBe('erase');

    await tap(150, 150);
    expect(alphaAt(150, 150)).toBe(255);
    expect(photo.strokes.length).toBe(0);
    expect(status()).toBe(RECOVERED_MESSAGE);
  });

  it('tocar algo borrado lo recupera desde la original', async () => {
    photo.cutout!.getContext('2d')!.clearRect(0, 0, 800, 600);
    await tap(450, 250);
    expect(photo.strokes[0].mode).toBe('keep');
    expect(alphaAt(450, 250)).toBe(255);
    expect(alphaAt(250, 250)).toBe(0);
    expect(status()).toBe(RECOVERED_MESSAGE);
  });

  it('cada toque es un paso de deshacer y respeta el orden con el pincel', async () => {
    await tap(150, 150);
    session.beginStroke('keep', 30, { x: 150, y: 150 });
    session.endStroke();
    expect(alphaAt(150, 150)).toBe(255);
    session.undo();
    expect(alphaAt(150, 150)).toBe(0);
    session.undo();
    expect(alphaAt(150, 150)).toBe(255);

    await tap(150, 150);
    button('Volver al automático')!.click();
    expect(photo.strokes.length).toBe(0);
  });

  it('avisa cuando en el punto no hay una pieza', async () => {
    selector.empty = true;
    await tap(150, 150);
    expect(photo.strokes.length).toBe(0);
    expect(status()).toBe(NOT_FOUND_MESSAGE);
  });

  it('un toque en la pantalla elige la pieza; un arrastre solo mueve', async () => {
    const [x, y] = onScreen(150, 150);
    corrector().zoomIn();
    corrector().seeWhole();
    pointer('pointerdown', 1, x, y);
    pointer('pointermove', 1, x + 40, y);
    pointer('pointerup', 1, x + 40, y);
    pointer('pointerdown', 2, x, y);
    pointer('pointermove', 2, x + 3, y);
    pointer('pointerup', 2, x + 3, y);
    await corrector().tap({ x: -1, y: -1 });
    expect(selector.asked.length).toBe(1);
    expect(photo.strokes.length).toBe(1);
  });

  it('el teclado mueve una cruz y Enter toca', async () => {
    const press = (key: string) =>
      host.querySelector('.fix-stage')!.dispatchEvent(
        new KeyboardEvent('keydown', { key, bubbles: true }),
      );
    press('ArrowRight');
    fixture.detectChanges();
    expect(host.querySelector('.fix-cross')).toBeTruthy();
    press('Enter');
    await corrector().tap({ x: -1, y: -1 });
    expect(photo.strokes.length).toBe(1);
    expect(photo.strokes[0].points[0].x).toBeGreaterThan(400);
  });

  describe('mientras prepara o si falla', () => {
    /** Vuelve a entrar a corregir con el selector ya ajustado. */
    const reopen = () => {
      button('Listo')!.click();
      fixture.detectChanges();
      button('Corregir')!.click();
      fixture.detectChanges();
    };

    it('el toque hecho antes se atiende al terminar', async () => {
      selector.hold = true;
      reopen();
      expect(status()).toContain('Preparando la foto…');
      const pending = corrector().tap({ x: 150, y: 150 });
      await Promise.resolve();
      expect(selector.asked.length).toBe(0);
      selector.finish();
      await pending;
      expect(photo.strokes.length).toBe(1);
    });

    it('avisa, deja el pincel y se puede reintentar', async () => {
      selector.fail = true;
      reopen();
      await corrector().tap({ x: 150, y: 150 });
      fixture.detectChanges();
      expect(host.querySelector('.fix-error')).toBeTruthy();
      expect(button('Recuperar')).toBeTruthy();

      selector.fail = false;
      button('Reintentar')!.click();
      await tap(150, 150);
      expect(host.querySelector('.fix-error')).toBeNull();
      expect(photo.strokes.length).toBe(1);
    });
  });
});
