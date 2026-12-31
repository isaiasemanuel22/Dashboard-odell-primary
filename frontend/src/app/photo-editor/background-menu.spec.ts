import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { environment } from '../../environments/environment';
import { FormDialogService } from '../modals/form-dialog.service';
import { BackgroundMenuComponent } from './background-menu.component';
import { BackgroundRemover } from './background-remover';
import { READY_BACKGROUNDS, paintBackground } from './photo-backgrounds';
import { composePhoto } from './photo-composition.util';
import { DELETE_BACKGROUND_MESSAGE, PhotoEditorComponent } from './photo-editor.component';
import { EditorPhoto, PhotoEditorSession } from './photo-editor.session';
import { backgroundFile, createCanvas } from './photo-files.util';
import { DEFAULT_SETTINGS } from './photo-settings';

class CopyRemover extends BackgroundRemover {
  async remove(source: ImageBitmap): Promise<HTMLCanvasElement> {
    const canvas = createCanvas(source);
    canvas.getContext('2d')!.drawImage(source, 0, 0);
    return canvas;
  }
}

const LIST = `${environment.apiUrl}/photo-backgrounds`;
const UPLOAD = `${environment.apiUrl}/upload`;
const saved = (id: string, name = id) => ({
  id,
  name,
  url: `https://x/${id}.jpg`,
  createdAt: '2026-12-30T00:00:00Z',
});

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  fail('No se llegó al estado esperado');
}

describe('Agregar fondo: desplegable y galería', () => {
  let session: PhotoEditorSession;
  let photo: EditorPhoto;
  let fixture: ComponentFixture<PhotoEditorComponent>;
  let host: HTMLElement;
  let http: HttpTestingController;
  let confirm: jasmine.Spy;

  const button = (label: string) =>
    Array.from(host.querySelectorAll<HTMLButtonElement>('button')).find(
      (b) => b.textContent!.trim() === label || b.getAttribute('aria-label') === label,
    )!;
  const menu = () => host.querySelector('db-background-menu');
  const click = (label: string) => {
    button(label).click();
    fixture.detectChanges();
  };
  const open = () => click('Agregar fondo ▾');

  async function upload(): Promise<void> {
    const canvas = createCanvas({ width: 40, height: 20 });
    canvas.getContext('2d')!.fillRect(0, 0, 40, 20);
    const blob = await new Promise<Blob>((resolve) => canvas.toBlob((b) => resolve(b!)));
    const transfer = new DataTransfer();
    transfer.items.add(new File([blob], 'mesa.png', { type: 'image/png' }));
    const input = host.querySelector<HTMLInputElement>('input[type=file]')!;
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
  }

  async function expect1(method: string, url: string) {
    let found: ReturnType<HttpTestingController['match']> = [];
    await until(() => (found = http.match({ method, url })).length > 0);
    return found[0];
  }

  beforeEach(async () => {
    confirm = jasmine.createSpy('openConfirm').and.returnValue(of(true));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: FormDialogService, useValue: { openConfirm: confirm } },
      ],
    });
    session = new PhotoEditorSession(new CopyRemover());
    photo = session.add('a', await createImageBitmap(createCanvas({ width: 80, height: 60 })));
    fixture = TestBed.createComponent(PhotoEditorComponent);
    fixture.componentRef.setInput('session', session);
    host = fixture.nativeElement;
    document.body.appendChild(host);
    fixture.detectChanges();
    http = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    fixture.destroy();
    host.remove();
    session.dispose();
  });

  it('abrirlo no cambia la foto, y Esc o un clic afuera lo cierran', () => {
    open();
    expect(menu()).toBeTruthy();
    expect(button('Agregar fondo ▾').getAttribute('aria-expanded')).toBe('true');
    expect(photo.settings).toEqual(DEFAULT_SETTINGS);
    expect(session.canUndo).toBeFalse();

    menu()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    fixture.detectChanges();
    expect(menu()).toBeNull();

    open();
    document.body.click();
    fixture.detectChanges();
    expect(menu()).toBeNull();
  });

  it('hay un solo desplegable abierto', () => {
    open();
    click('Recortar para ▾');
    expect(menu()).toBeNull();
    expect(host.querySelector('.ed-menu')).toBeTruthy();
    open();
    expect(host.querySelector('.ed-menu')).toBeNull();
  });

  it('un fondo listo se aplica, borra el fondo y cierra; después se puede quitar', () => {
    open();
    click('Fondo Estudio');
    expect(menu()).toBeNull();
    expect(photo.settings.background).toEqual({ kind: 'preset', preset: 'studio' });
    expect(photo.settings.removeBg).toBeTrue();
    expect(host.querySelector('.ed-thumb-name')!.textContent).toBe('Estudio');

    click('Cambiar');
    expect(button('Fondo Estudio').getAttribute('aria-pressed')).toBe('true');
    click('Quitar el fondo');
    expect(photo.settings.background).toBeNull();
    session.undo();
    expect(photo.settings.background?.preset).toBe('studio');
  });

  it('muestra cargando, vacío y error con reintento sin perder los listos', async () => {
    open();
    expect(menu()!.textContent).toContain('Cargando tus fondos…');
    http.expectOne(LIST).flush('', { status: 500, statusText: 'x' });
    fixture.detectChanges();
    expect(menu()!.textContent).toContain('No se pudieron traer tus fondos');
    expect(button('Fondo Blanco')).toBeTruthy();

    click('Reintentar');
    expect(menu()).toBeTruthy();
    http.expectOne(LIST).flush([]);
    fixture.detectChanges();
    expect(menu()!.textContent).toContain('Todavía no cargaste fondos');
  });

  it('cargar una imagen la aplica y la guarda; el reintento no la vuelve a subir', async () => {
    await upload();
    const first = await expect1('POST', UPLOAD);
    expect(photo.settings.background?.kind).toBe('image');
    expect(photo.settings.removeBg).toBeTrue();
    first.flush({ url: 'https://x/mesa.jpg' });
    (await expect1('POST', LIST)).flush('', { status: 500, statusText: 'x' });
    await until(() => !!fixture.componentInstance.failedSave);
    fixture.detectChanges();
    expect(host.textContent).toContain('Se aplicó, pero no se pudo guardar en la galería');
    expect(photo.settings.background?.name).toBe('mesa');

    click('Reintentar');
    const again = await expect1('POST', LIST);
    http.expectNone(UPLOAD);
    expect(again.request.body).toEqual({ name: 'mesa', url: 'https://x/mesa.jpg' });
    again.flush(saved('bg-1', 'mesa'));
    await until(() => !fixture.componentInstance.savingBackground);
    expect(fixture.componentInstance.currentSavedBackground).toBe('bg-1');
    expect(fixture.componentInstance.failedSave).toBeNull();
  });

  it('quitar de la galería pide confirmación y la foto conserva el fondo', async () => {
    session.update({ background: { kind: 'image', key: 'bg-1', name: 'Tela' }, removeBg: true });
    fixture.detectChanges();
    open();
    http.expectOne(LIST).flush([saved('bg-1', 'Tela')]);
    fixture.detectChanges();
    expect(button('Fondo Tela').getAttribute('aria-pressed')).toBe('true');

    confirm.and.returnValue(of(false));
    click('Quitar Tela de la galería');
    http.expectNone(`${LIST}/bg-1`);
    expect(confirm.calls.mostRecent().args[0].message).toBe(DELETE_BACKGROUND_MESSAGE);

    confirm.and.returnValue(of(true));
    open();
    http.expectOne(LIST).flush([saved('bg-1', 'Tela')]);
    fixture.detectChanges();
    click('Quitar Tela de la galería');
    (await expect1('DELETE', `${LIST}/bg-1`)).flush({ deleted: true });
    expect(photo.settings.background?.name).toBe('Tela');
  });

  it('los fondos dibujados se ven igual a cualquier medida', () => {
    for (const { id, value } of READY_BACKGROUNDS) {
      const pixel = (side: number) => {
        const canvas = createCanvas({ width: side, height: side });
        const ctx = canvas.getContext('2d')!;
        paintBackground(ctx, value, side, side);
        return Array.from(ctx.getImageData(side / 4, side / 4, 1, 1).data);
      };
      const small = pixel(112);
      pixel(1120).forEach((channel, i) =>
        expect(Math.abs(channel - small[i])).withContext(id).toBeLessThan(6),
      );
    }
    const canvas = createCanvas({ width: 100, height: 100 });
    const ctx = canvas.getContext('2d')!;
    composePhoto(ctx, canvas, {
      photo: createCanvas({ width: 10, height: 10 }),
      cutout: true,
      settings: { ...DEFAULT_SETTINGS, background: { kind: 'preset', preset: 'studio' } },
      logo: null,
    });
    expect(ctx.getImageData(2, 2, 1, 1).data[3]).toBe(255);
  });

  it('achica la imagen antes de subirla, con PNG solo si es transparente', async () => {
    const solid = createCanvas({ width: 4000, height: 2000 });
    solid.getContext('2d')!.fillRect(0, 0, 4000, 2000);
    const jpg = await backgroundFile('mesa', await createImageBitmap(solid));
    const opened = await createImageBitmap(jpg);
    expect([jpg.type, jpg.name, opened.width]).toEqual(['image/jpeg', 'mesa.jpg', 2560]);
    const clear = await backgroundFile(
      'tela',
      await createImageBitmap(createCanvas({ width: 30, height: 30 })),
    );
    expect(clear.type).toBe('image/png');
  });
});
