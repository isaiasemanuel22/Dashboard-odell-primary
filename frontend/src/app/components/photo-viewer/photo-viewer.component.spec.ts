import { BrowserPlatformLocation, PlatformLocation } from '@angular/common';
import { OverlayContainer } from '@angular/cdk/overlay';
import { TestBed } from '@angular/core/testing';
import { PHOTO_VIEWER_STATE, PhotoViewerService } from './photo-viewer.service';

const PIXEL =
  'data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACH5BAEAAAAALAAAAAABAAEAAAICRAEAOw==';
const urls = [`${PIXEL}#1`, `${PIXEL}#2`, `${PIXEL}#3`];

const tick = () => new Promise((resolve) => setTimeout(resolve, 20));

describe('Visor de fotos', () => {
  let viewer: PhotoViewerService;
  let root: HTMLElement;

  beforeEach(() => {
    // Los tests traen un historial simulado; acá hace falta el del navegador.
    TestBed.configureTestingModule({
      providers: [
        { provide: PlatformLocation, useClass: BrowserPlatformLocation },
      ],
    });
    viewer = TestBed.inject(PhotoViewerService);
    root = TestBed.inject(OverlayContainer).getContainerElement();
  });

  afterEach(async () => {
    viewer.close();
    await tick();
  });

  const query = <T extends Element = HTMLElement>(selector: string) =>
    root.querySelector<T & HTMLElement>(selector);
  const src = () => query<HTMLImageElement>('.pv__img')?.getAttribute('src');
  const counter = () => query('.pv__counter')?.textContent?.trim();
  const press = async (key: string) => {
    query('.pv__close')!.dispatchEvent(
      // El CDK mira `keyCode` para Esc.
      new KeyboardEvent('keydown', {
        key,
        keyCode: key === 'Escape' ? 27 : 0,
        bubbles: true,
      }),
    );
    await tick();
  };
  const open = async (list: string[], index = 0) => {
    await viewer.open(list, index, 'Taza');
    await tick();
  };

  /** La mayoría no necesita volver de verdad en el historial. */
  const fakeBack = () => spyOn(history, 'back');

  it('abre en la foto pedida y navega con botones, teclado y dedo', async () => {
    fakeBack();
    await open(urls, 1);
    expect(src()).toBe(urls[1]);
    expect(counter()).toBe('2 / 3');

    query('.pv__next')!.click();
    await tick();
    expect(counter()).toBe('3 / 3');
    await press('ArrowRight');
    expect(counter()).toBe('1 / 3');
    await press('ArrowLeft');
    expect(counter()).toBe('3 / 3');
    query('.pv__prev')!.click();
    await tick();
    expect(counter()).toBe('2 / 3');

    const host = query('app-photo-viewer')!;
    const swipe = async (from: number, to: number) => {
      const touch = (clientX: number) =>
        new Touch({ identifier: 1, target: host, clientX, clientY: 10 });
      host.dispatchEvent(
        new TouchEvent('touchstart', { touches: [touch(from)] }),
      );
      host.dispatchEvent(
        new TouchEvent('touchend', { changedTouches: [touch(to)] }),
      );
      await tick();
    };
    await swipe(200, 100);
    expect(counter()).toBe('3 / 3');
    await swipe(100, 200);
    expect(counter()).toBe('2 / 3');
  });

  it('con una sola foto no hay flechas ni contador', async () => {
    fakeBack();
    await open([urls[0]]);
    expect(query('.pv__prev')).toBeNull();
    expect(query('.pv__next')).toBeNull();
    expect(query('.pv__counter')).toBeNull();
    await press('ArrowRight');
    expect(src()).toBe(urls[0]);
  });

  it('cierra con el botón, el fondo y Esc, pero no al tocar la foto', async () => {
    const back = fakeBack();
    await open(urls);
    query('.pv__img')!.click();
    await tick();
    expect(query('app-photo-viewer')).not.toBeNull();

    for (const closeIt of [
      async () => query('.pv__stage')!.click(),
      async () => query('.pv__close')!.click(),
      () => press('Escape'),
    ]) {
      if (!query('app-photo-viewer')) await open(urls);
      await closeIt();
      await tick();
      expect(query('app-photo-viewer')).toBeNull();
    }
    expect(back).toHaveBeenCalledTimes(3);
  });

  it('avisa si la foto no carga', async () => {
    fakeBack();
    await open(['data:image/png;base64,AAAA', urls[0]]);
    await tick();
    expect(root.textContent).toContain('No se pudo cargar la foto.');
    query('.pv__next')!.click();
    await tick();
    expect(src()).toBe(urls[0]);
  });

  it('«Atrás» cierra el visor y se queda en la misma pantalla', async () => {
    // Los tests anteriores no volvieron: la entrada actual puede estar marcada.
    history.replaceState({ ...history.state, [PHOTO_VIEWER_STATE]: false }, '');
    const url = location.href;
    await open(urls);
    expect(history.state[PHOTO_VIEWER_STATE]).toBeTrue();

    const popped = new Promise((resolve) =>
      window.addEventListener('popstate', resolve, { once: true }),
    );
    history.back();
    await popped;
    await tick();

    expect(query('app-photo-viewer')).toBeNull();
    expect(location.href).toBe(url);
    expect(history.state?.[PHOTO_VIEWER_STATE]).toBeFalsy();
  });

  it('si se cierra antes de que termine de abrir, no aparece', async () => {
    const opening = viewer.open(urls, 0, 'Taza');
    viewer.close();
    await opening;
    await tick();
    expect(query('app-photo-viewer')).toBeNull();
  });
});
