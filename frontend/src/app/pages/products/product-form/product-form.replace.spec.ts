import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { strToU8, zipSync } from 'fflate';
import { of } from 'rxjs';
import {
  FilamentType,
  Product,
  ProductAttachment,
  ProductType,
  UpdateProductPayload,
} from '../../../core/models';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { storeProviders } from '../../../store';
import { ProductFormComponent } from './product-form.component';
import {
  KEPT_DATA_NOTICE,
  ProductForm3mfImportComponent,
} from './sections/product-form-3mf-import/product-form-3mf-import.component';

const stored = (name: string): ProductAttachment => ({
  id: name,
  name,
  url: 'https://x/' + name,
  mimeType: 'model/3mf',
  size: 1,
});

function model(name: string, plates = 1): File {
  const xml = Array.from(
    { length: plates },
    (_, i) =>
      `<plate><metadata key="index" value="${i + 1}"/>` +
      '<metadata key="prediction" value="3600"/><metadata key="weight" value="10"/>' +
      '<filament id="1" type="PLA" color="#111111" used_g="10"/></plate>',
  ).join('');
  const zip = zipSync({
    'Metadata/slice_info.config': strToU8(`<config>${xml}</config>`),
  });
  return new File([zip.slice().buffer as ArrayBuffer], name);
}

/** Un .3mf sin laminar: solo los colores del proyecto. */
function unsliced(name: string): File {
  const zip = zipSync({
    'Metadata/project_settings.config': strToU8(
      JSON.stringify({
        filament_type: ['PLA'],
        filament_colour: ['#111111'],
      }),
    ),
    'Metadata/model_settings.config': strToU8('<config/>'),
  });
  return new File([zip.slice().buffer as ArrayBuffer], name);
}

interface Upload {
  file: File;
  done: () => void;
  fail: () => void;
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 10));

describe('Formulario de producto: reemplazar y quitar el .3mf', () => {
  let fixture: ComponentFixture<ProductFormComponent>;
  let form: ProductFormComponent;
  let uploads: Upload[];
  let confirm: jasmine.Spy;

  function setup(names: string[]): void {
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
      ],
    });
    confirm = spyOn(
      TestBed.inject(FormDialogService),
      'openConfirm',
    ).and.returnValue(of(true));
    fixture = TestBed.createComponent(ProductFormComponent);
    form = fixture.componentInstance;
    fixture.componentRef.setInput('product', {
      id: 'p1',
      name: 'Pieza',
      type: ProductType.FDM,
      categoryIds: ['c1'],
      images: [],
      attachments: names.map(stored),
      price: 100,
      cost: 50,
      profit: 50,
      size: '',
      stock: 0,
      published: true,
    } as unknown as Product);
    uploads = [];
    spyOn(form.facade, 'uploadProductAttachment').and.callFake(
      (file: File) =>
        new Promise((resolve, reject) => {
          uploads.push({
            file,
            done: () =>
              resolve({
                url: 'https://x/' + file.name,
                name: file.name,
                mimeType: 'model/3mf',
                size: file.size,
              }),
            fail: () => reject({ error: { message: 'Se cortó la subida' } }),
          });
        }),
    );
    fixture.detectChanges();
  }

  const importer = () =>
    fixture.debugElement.query(By.directive(ProductForm3mfImportComponent))
      .componentInstance as ProductForm3mfImportComponent;
  const names = () =>
    form.facade.form.controls.attachments.value.map((item) => item.name);
  const card = (): string =>
    fixture.nativeElement.querySelector('app-product-form-3mf-import')
      .textContent;
  const listNames = (): string[] =>
    Array.from<Element>(
      fixture.nativeElement.querySelectorAll('.db-attachment-upload__name'),
    ).map((el) => el.textContent!.trim());
  const cardButton = (label: string): HTMLButtonElement | undefined =>
    Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('.mf3-card__actions button'),
    ).find((button) => button.textContent!.trim() === label);
  const trash = (name: string) => {
    const items = Array.from<HTMLElement>(
      fixture.nativeElement.querySelectorAll('.db-attachment-upload__item'),
    );
    items
      .find((item) => item.textContent!.includes(name))!
      .querySelector('button')!
      .click();
    fixture.detectChanges();
  };
  const settle = async () => {
    await tick();
    fixture.detectChanges();
  };

  async function choose(file: File, drop = false): Promise<void> {
    const transfer = new DataTransfer();
    transfer.items.add(file);
    if (drop) {
      importer().onDrop(new DragEvent('drop', { dataTransfer: transfer }));
    } else {
      const input = document.createElement('input');
      input.type = 'file';
      input.files = transfer.files;
      importer().onFileInput({ target: input } as unknown as Event);
    }
    for (let i = 0; i < 100 && importer().fileName !== file.name; i++) {
      await tick();
    }
    await settle();
  }

  it('reemplaza el de la tarjeta recién cuando termina la subida', async () => {
    setup(['viejo.3mf', 'pieza.stl', 'otro.3mf']);
    await choose(model('nuevo.3mf'), true);
    expect(names()).toEqual(['viejo.3mf', 'pieza.stl', 'otro.3mf']);
    expect(card()).toContain('Subiendo el archivo');
    expect(cardButton('Quitar')).toBeUndefined();

    uploads[0].done();
    await settle();

    expect(names()).toEqual(['nuevo.3mf', 'pieza.stl', 'otro.3mf']);
    expect(listNames()).toEqual(['nuevo.3mf', 'pieza.stl', 'otro.3mf']);
    expect(card()).toContain('nuevo.3mf');
    expect(form.hasUnsavedChanges()).toBeTrue();
  });

  it('si la subida falla queda el viejo, se ve el error y la placa reintenta', async () => {
    setup(['viejo.3mf']);
    await choose(model('nuevo.3mf'));
    uploads[0].fail();
    await settle();

    expect(names()).toEqual(['viejo.3mf']);
    expect(card()).toContain('Se cortó la subida');
  });

  it('con varias placas sube y reemplaza una sola vez', async () => {
    setup(['viejo.3mf']);
    await choose(model('nuevo.3mf', 2));
    expect(uploads.length).toBe(0);
    expect(cardButton('Quitar')).toBeUndefined();
    importer().onSelectPlate(importer().platesResult!.plates[0]!);
    uploads[0].done();
    await settle();
    importer().onSelectPlate(importer().platesResult!.plates[1]!);

    expect(uploads.length).toBe(1);
    expect(names()).toEqual(['nuevo.3mf']);
  });

  it('cancelar «Reemplazar datos de impresión» no cambia nada', async () => {
    setup(['viejo.3mf']);
    form.facade.form.controls.printTimeHours.setValue(2);
    confirm.and.returnValue(of(false));
    fixture.detectChanges();
    importer().onFileInput({
      target: { files: [model('nuevo.3mf')] },
    } as unknown as Event);
    for (let i = 0; i < 100 && !confirm.calls.count(); i++) await tick();
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(uploads.length).toBe(0);
    expect(names()).toEqual(['viejo.3mf']);
    expect(card()).toContain('viejo.3mf');
  });

  const loadData = () => {
    const controls = form.facade.form.controls;
    form.facade.form.patchValue({
      filamentLines: [
        {
          id: 'l1',
          filamentType: FilamentType.PLA,
          grams: 30,
          colorId: 'c-black',
        },
      ],
      grams: 30,
      printTimeHours: 2,
      purgeGrams: 4,
    });
    fixture.detectChanges();
    return () => [
      controls.grams.value,
      controls.printTimeHours.value,
      controls.purgeGrams.value,
    ];
  };

  it('sin laminar: no pregunta, conserva los datos, lo avisa y lo sube', async () => {
    setup(['viejo.3mf']);
    const data = loadData();

    await choose(unsliced('crudo.3mf'));
    uploads[0].done();
    await settle();

    expect(confirm).not.toHaveBeenCalled();
    expect(data()).toEqual([30, 2, 4]);
    expect(card()).toContain(KEPT_DATA_NOTICE);
    expect(card()).toContain('seguís con');
    expect(names()).toEqual(['crudo.3mf']);
    expect(importer().reading).toBeFalse();
  });

  it('sin laminar en un producto vacío carga los colores', async () => {
    setup([]);
    await choose(unsliced('crudo.3mf'));

    expect(confirm).not.toHaveBeenCalled();
    expect(form.facade.form.controls.filamentLines.value.length).toBe(1);
    expect(card()).not.toContain(KEPT_DATA_NOTICE);
  });

  it('laminado con datos cargados pregunta y reemplaza', async () => {
    setup(['viejo.3mf']);
    const data = loadData();

    await choose(model('nuevo.3mf'));

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(data().slice(0, 2)).toEqual([10, 1]);
  });

  it('varias placas laminadas: pregunta una vez y cancelar no muestra placas', async () => {
    setup(['viejo.3mf']);
    const data = loadData();
    confirm.and.returnValue(of(false));

    importer().onFileInput({
      target: { files: [model('nuevo.3mf', 2)] },
    } as unknown as Event);
    for (let i = 0; i < 100 && !confirm.calls.count(); i++) await tick();
    await settle();

    expect(confirm).toHaveBeenCalledTimes(1);
    expect(importer().platesResult).toBeNull();
    expect(importer().reading).toBeFalse();
    expect(uploads.length).toBe(0);
    expect(data()).toEqual([30, 2, 4]);
  });

  it('A, B y después C: queda solo C, también si B seguía subiendo', async () => {
    setup(['a.3mf']);
    await choose(model('b.3mf'));
    await choose(model('c.3mf'));
    uploads[1].done();
    uploads[0].done();
    await settle();

    expect(names()).toEqual(['c.3mf']);
  });

  it('un .gcode no toca el .3mf guardado y sigue en la tarjeta al quitarlo', async () => {
    setup(['viejo.3mf']);
    await choose(new File(['; estimated printing time = 1h\n; filament used [g] = 3\n'], 'x.gcode'));
    expect(uploads.length).toBe(0);
    expect(names()).toEqual(['viejo.3mf']);
    expect(cardButton('Quitar')).toBeUndefined();

    trash('viejo.3mf');

    expect(names()).toEqual([]);
    expect(card()).toContain('x.gcode');
  });

  it('«Quitar» saca el adjunto, no borra los datos y cuenta como cambio', () => {
    setup(['viejo.3mf', 'pieza.stl', 'otro.3mf']);
    form.facade.form.controls.printTimeHours.setValue(2);
    fixture.detectChanges();
    expect(form.hasUnsavedChanges()).toBeFalse();

    cardButton('Quitar')!.click();
    fixture.detectChanges();

    expect(names()).toEqual(['pieza.stl', 'otro.3mf']);
    expect(listNames()).toEqual(['pieza.stl', 'otro.3mf']);
    expect(card()).toContain('otro.3mf');
    expect(form.facade.form.controls.printTimeHours.value).toBe(2);
    expect(form.hasUnsavedChanges()).toBeTrue();

    cardButton('Quitar')!.click();
    fixture.detectChanges();
    expect(card()).toContain('Elegir archivo laminado');
  });

  it('quitar con la papelera cuenta como cambio sin guardar', () => {
    setup(['viejo.3mf']);
    trash('viejo.3mf');

    expect(form.hasUnsavedChanges()).toBeTrue();
    expect(card()).toContain('Elegir archivo laminado');
  });

  it('quitar el recién subido vacía la tarjeta', async () => {
    setup(['viejo.3mf']);
    await choose(model('nuevo.3mf'));
    uploads[0].done();
    await settle();

    trash('nuevo.3mf');
    await settle();

    expect(names()).toEqual([]);
    expect(card()).toContain('Elegir archivo laminado');
    expect(form.footer3mfHint).toBe('');
  });

  it('guardar manda la lista sin el adjunto quitado', async () => {
    setup(['viejo.3mf', 'pieza.stl']);
    spyOnProperty(form, 'canSave', 'get').and.returnValue(true);
    spyOnProperty(form.facade, 'printedMaterialError', 'get').and.returnValue('');
    const save = spyOn(form.save, 'emit');

    trash('viejo.3mf');
    await form.onSubmit();

    const payload = save.calls.mostRecent().args[0] as UpdateProductPayload;
    expect(payload.attachments!.map((item) => item.name)).toEqual(['pieza.stl']);
  });

  it('guardar durante la subida la espera y manda el archivo nuevo', async () => {
    setup(['viejo.3mf']);
    spyOnProperty(form, 'canSave', 'get').and.returnValue(true);
    spyOnProperty(form.facade, 'printedMaterialError', 'get').and.returnValue('');
    const save = spyOn(form.save, 'emit');
    await choose(model('nuevo.3mf'));

    const submitted = form.onSubmit();
    expect(save).not.toHaveBeenCalled();
    uploads[0].done();
    await submitted;

    const payload = save.calls.mostRecent().args[0] as UpdateProductPayload;
    expect(payload.attachments!.map((item) => item.name)).toEqual(['nuevo.3mf']);
  });
});
