import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { By } from '@angular/platform-browser';
import { of } from 'rxjs';
import { Product, ProductType } from '../../../core/models';
import { storeProviders } from '../../../store';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { createCanvas } from '../../../photo-editor/photo-files.util';
import { InlinePhotoEditorComponent } from '../../../photo-editor/inline-photo-editor.component';
import { DbFileUploadComponent } from '../../../components/dashboard-form/db-file-upload/db-file-upload.component';
import { PhotoViewerService } from '../../../components/photo-viewer/photo-viewer.service';
import { ProductFormComponent } from './product-form.component';
import {
  ProductFormPhotosUploadComponent,
  UNSAVED_PHOTO_MESSAGE,
} from './sections/product-form-photos-upload/product-form-photos-upload.component';

describe('Formulario de producto: editor de fotos en línea (§32)', () => {
  let fixture: ComponentFixture<ProductFormComponent>;
  let form: ProductFormComponent;
  /** Respuesta del usuario a «Descartar cambios». */
  let discard = false;
  let asked = 0;
  let urls: string[] = [];

  const photoUrl = (color: string) => {
    const canvas = createCanvas({ width: 20, height: 20 });
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = color;
    ctx.fillRect(0, 0, 20, 20);
    return canvas.toDataURL('image/png');
  };

  const host = () => fixture.nativeElement as HTMLElement;
  const all = <T extends HTMLElement>(selector: string) =>
    Array.from(host().querySelectorAll<T>(selector));
  const editButtons = () => all<HTMLButtonElement>('.db-file-upload__card-edit');
  const button = (label: string) =>
    all<HTMLButtonElement>('app-inline-photo-editor button').find(
      (b) => b.textContent!.trim() === label || b.getAttribute('aria-label') === label,
    )!;
  const editor = (): InlinePhotoEditorComponent | undefined =>
    fixture.debugElement.query(By.directive(InlinePhotoEditorComponent))?.componentInstance;
  const upload = (): DbFileUploadComponent =>
    fixture.debugElement.query(By.directive(DbFileUploadComponent)).componentInstance;
  const images = () => form.facade.form.controls.images.value;

  async function until(check: () => boolean): Promise<void> {
    for (let i = 0; i < 300; i++) {
      fixture.detectChanges();
      if (check()) return;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    fail('No se llegó al estado esperado');
  }

  const opened = () => until(() => !!editor()?.session.active);
  const closed = () => until(() => !editor());

  async function open(index: number): Promise<void> {
    editButtons()[index].click();
    await opened();
  }

  function change(): void {
    editor()!.session.update({ frame: { kind: 'thin' } });
    fixture.detectChanges();
  }

  beforeEach(async () => {
    discard = false;
    asked = 0;
    urls = ['https://x/a.png', 'https://x/b.png'];
    // Las fotos «subidas» salen de un lienzo, sin red.
    const realFetch = window.fetch.bind(window);
    const data: Record<string, string> = { [urls[0]]: photoUrl('red'), [urls[1]]: photoUrl('blue') };
    spyOn(window, 'fetch').and.callFake((input, init) =>
      realFetch(data[String(input)] ?? input, init),
    );
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
        {
          provide: FormDialogService,
          useValue: {
            openConfirm: () => {
              asked++;
              return of(discard);
            },
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    form = fixture.componentInstance;
    fixture.componentRef.setInput('product', {
      id: 'prod-1',
      name: 'Taza',
      type: ProductType.FDM,
      price: 5000,
      cost: 0,
      profit: 0,
      stock: 0,
      images: urls,
    } as unknown as Product);
    fixture.detectChanges();
    let uploads = 0;
    upload().uploadFn = async () => `https://x/nueva-${++uploads}.jpg`;
  });

  it('abre dentro del formulario, sin botones que lo envíen', async () => {
    expect(editor()).toBeUndefined();
    await open(1);

    expect(host().querySelector('form app-inline-photo-editor')).not.toBeNull();
    expect(host().textContent).toContain('Editando la foto 2');
    expect(editButtons()[1].getAttribute('aria-expanded')).toBe('true');
    expect(all('.db-file-upload__card.on').length).toBe(1);
    expect(all('app-inline-photo-editor button:not([type="button"])')).toEqual([]);
    expect(form.hasUnsavedChanges()).toBeFalse();
  });

  it('tocar la imagen la muestra en grande, sin abrir el editor', () => {
    const open = spyOn(TestBed.inject(PhotoViewerService), 'open');

    all<HTMLButtonElement>('.db-file-upload__card-img')[1].click();
    fixture.detectChanges();

    expect(open).toHaveBeenCalledOnceWith(urls, 1, 'Taza');
    expect(editor()).toBeUndefined();
    expect(form.hasUnsavedChanges()).toBeFalse();
  });

  it('«Editar» abre el editor y al cerrar el foco vuelve a ese botón', async () => {
    // En angosto el bloque de fotos arranca plegado.
    form.accMedia = true;
    document.body.appendChild(host());
    editButtons()[0].click();
    await opened();
    expect(host().textContent).toContain('Editando la foto 1 (portada)');

    button('Cerrar el editor').click();
    await closed();
    await until(() => document.activeElement === editButtons()[0]);
    host().remove();
  });

  it('sin cambios, otra foto se abre directo', async () => {
    await open(0);
    editButtons()[1].click();
    await until(() => !!editor()?.session.active && host().textContent!.includes('Editando la foto 2'));
    expect(asked).toBe(0);
  });

  it('con cambios, cambiar de foto, cerrar o eliminarla pide confirmar', async () => {
    await open(0);
    change();
    expect(form.hasUnsavedChanges()).toBeTrue();

    editButtons()[1].click();
    await until(() => asked === 1);
    expect(host().textContent).toContain('Editando la foto 1');

    button('Cerrar el editor').click();
    await until(() => asked === 2);
    expect(editor()).toBeDefined();

    all<HTMLButtonElement>('.db-file-upload__card-remove')[0].click();
    await until(() => asked === 3);
    expect(images()).toEqual(urls);

    discard = true;
    all<HTMLButtonElement>('.db-file-upload__card-remove')[0].click();
    await closed();
    expect(images()).toEqual([urls[1]]);
  });

  it('eliminar otra foto no toca la edición', async () => {
    await open(1);
    change();
    all<HTMLButtonElement>('.db-file-upload__card-remove')[0].click();
    fixture.detectChanges();
    expect(asked).toBe(0);
    expect(host().textContent).toContain('Editando la foto 1 (portada)');
    expect(editor()!.edited).toBeTrue();
  });

  it('no guarda el producto con una foto a medio editar y avisa', async () => {
    const saved = jasmine.createSpy('save');
    form.save.subscribe(saved);
    await open(0);
    change();

    await form.onSubmit();
    fixture.detectChanges();

    expect(saved).not.toHaveBeenCalled();
    expect(host().querySelector('[role="alert"]')!.textContent).toContain(UNSAVED_PHOTO_MESSAGE);
    expect(editor()!.edited).toBeTrue();
  });

  it('Escape y Enter dentro del editor no llegan al diálogo', async () => {
    await open(0);
    change();
    const outside = jasmine.createSpy('keydown');
    host().addEventListener('keydown', outside);
    const stage = host().querySelector('.ed-stage')!;
    for (const key of ['Escape', 'Enter']) {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      stage.dispatchEvent(event);
      expect(event.defaultPrevented).withContext(key).toBeTrue();
    }
    expect(outside).not.toHaveBeenCalled();
  });

  it('«Guardar en el producto» reemplaza la foto y cierra', async () => {
    await open(1);
    change();
    button('Guardar en el producto').click();
    await closed();
    expect(images()).toEqual([urls[0], 'https://x/nueva-1.jpg']);
  });

  it('«Guardar como copia» agrega la foto después de la original', async () => {
    await open(0);
    change();
    button('Guardar como copia').click();
    await closed();
    expect(images()).toEqual([urls[0], 'https://x/nueva-1.jpg', urls[1]]);
  });

  it('si la foto pendiente se sube con el editor abierto, sigue apuntando a ella', async () => {
    const blob = await (await fetch(urls[0])).blob();
    upload().addFiles([new File([blob], 'x.png', { type: 'image/png' })]);
    fixture.detectChanges();
    await open(2);
    change();

    await upload().uploadStaged();
    fixture.detectChanges();
    const photos: ProductFormPhotosUploadComponent = fixture.debugElement.query(
      By.directive(ProductFormPhotosUploadComponent),
    ).componentInstance;
    expect(photos.editing!.target).toEqual(
      jasmine.objectContaining({ kind: 'saved', key: 'https://x/nueva-1.jpg' }),
    );
    expect(editor()!.edited).toBeTrue();
  });
});
