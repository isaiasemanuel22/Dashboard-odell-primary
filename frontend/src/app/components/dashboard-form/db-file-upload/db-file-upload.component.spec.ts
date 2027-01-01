import { TestBed } from '@angular/core/testing';
import { PhotoViewerService } from '../../photo-viewer/photo-viewer.service';
import { DbFileUploadComponent } from './db-file-upload.component';

const png = (name: string) => new File([name], `${name}.png`, { type: 'image/png' });

describe('db-file-upload: foto editada', () => {
  function create(editable: boolean) {
    const fixture = TestBed.createComponent(DbFileUploadComponent);
    const component = fixture.componentInstance;
    const emitted: string[][] = [];
    component.registerOnChange((value) => emitted.push(value));
    component.uploadFn = async (file) => `https://x/${file.name}`;
    fixture.componentRef.setInput('editable', editable);
    component.writeValue(['https://x/a.png', 'https://x/b.png', 'https://x/c.png']);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    return { fixture, component, emitted, host };
  }

  const saved = (key: string) => ({ kind: 'saved' as const, key, source: key });

  it('sin editable no muestra «Editar» ni «Portada»', () => {
    const { host } = create(false);
    expect(host.querySelector('.db-file-upload__edit')).toBeNull();
    expect(host.querySelector('.db-file-upload__cover')).toBeNull();
    const item = host.querySelector('.db-file-upload__item')!;
    expect(getComputedStyle(item).display).toBe('contents');
  });

  it('con editable marca la primera como portada y pide editar esa foto', () => {
    const { host, component } = create(true);
    const keys: string[] = [];
    component.editRequested.subscribe((target) => keys.push(target.key));
    expect(host.querySelectorAll('.db-file-upload__cover').length).toBe(1);
    const buttons = host.querySelectorAll<HTMLButtonElement>('.db-file-upload__edit');
    expect(buttons.length).toBe(3);
    buttons[1].click();
    expect(keys).toEqual(['https://x/b.png']);
  });

  it('reemplaza en la misma posición', async () => {
    const { component, emitted } = create(true);
    await component.replaceEdited(saved('https://x/b.png'), png('nueva'));
    expect(emitted.at(-1)).toEqual(['https://x/a.png', 'https://x/nueva.png', 'https://x/c.png']);
  });

  it('agrega la copia justo después de la original', async () => {
    const { component } = create(true);
    await component.addEditedCopy(saved('https://x/a.png'), png('copia'));
    expect(component.files).toEqual(['https://x/a.png', 'https://x/copia.png', 'https://x/b.png', 'https://x/c.png']);
  });

  it('en una foto pendiente cambia el archivo sin subir', async () => {
    const { component, emitted } = create(true);
    component.addFiles([png('uno'), png('dos')]);
    const target = { kind: 'pending' as const, key: component.staged[0].id, source: component.staged[0].file };
    await component.replaceEdited(target, png('editada'));
    await component.addEditedCopy(target, png('copia'));
    expect(component.staged.map((item) => item.file.name)).toEqual(['editada.png', 'copia.png', 'dos.png']);
    expect(component.editedPending).toBeTrue();
    expect(emitted.length).toBe(0);
    component.clearStaged(false);
  });
});

describe('db-file-upload: tarjetas', () => {
  it('la imagen abre el visor con todas en orden y «Editar» abre el editor', () => {
    const open = spyOn(TestBed.inject(PhotoViewerService), 'open');
    const fixture = TestBed.createComponent(DbFileUploadComponent);
    const component = fixture.componentInstance;
    component.uploadFn = async (file) => `https://x/${file.name}`;
    fixture.componentRef.setInput('variant', 'cards');
    fixture.componentRef.setInput('editable', true);
    fixture.componentRef.setInput('thumbAlt', 'Taza');
    component.writeValue(['https://x/a.png']);
    component.addFiles([png('b')]);
    fixture.detectChanges();
    const host = fixture.nativeElement as HTMLElement;
    const edited: string[] = [];
    component.editRequested.subscribe((target) => edited.push(target.key));
    const images = () =>
      host.querySelectorAll<HTMLButtonElement>('.db-file-upload__card-img');
    expect(images()[1].getAttribute('aria-label')).toBe(
      'Ver la foto 2 en grande',
    );

    images()[1].click();
    expect(open).toHaveBeenCalledOnceWith(
      ['https://x/a.png', component.staged[0].previewUrl],
      1,
      'Taza',
    );
    expect(edited).toEqual([]);

    host
      .querySelector<HTMLButtonElement>('.db-file-upload__card-edit')!
      .click();
    expect(edited).toEqual(['https://x/a.png']);
    expect(open).toHaveBeenCalledTimes(1);

    component.setDisabledState(true);
    fixture.detectChanges();
    images()[0].click();
    expect(open).toHaveBeenCalledTimes(2);
    component.clearStaged(false);
  });
});
