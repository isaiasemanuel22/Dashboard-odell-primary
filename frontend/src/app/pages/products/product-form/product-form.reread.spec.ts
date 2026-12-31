import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { strToU8, zipSync } from 'fflate';
import { of } from 'rxjs';
import { environment } from '../../../../environments/environment';
import { FilamentType, ProductType } from '../../../core/models';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { storeProviders } from '../../../store';
import { ProductFormComponent } from './product-form.component';
import {
  ProductForm3mfImportComponent,
  REREAD_ERROR,
} from './sections/product-form-3mf-import/product-form-3mf-import.component';

const STORED_URL =
  'https://firebasestorage.googleapis.com/v0/b/x/o/pieza.3mf?alt=media';

/** Un .3mf sliceado con las placas pedidas. */
function model(plates: number): ArrayBuffer {
  const xml = Array.from(
    { length: plates },
    (_, i) =>
      `<plate><metadata key="index" value="${i + 1}"/>` +
      '<metadata key="prediction" value="3600"/><metadata key="weight" value="10"/>' +
      '<filament id="1" type="PLA" color="#111111" used_g="10"/></plate>',
  ).join('');
  return zipSync({
    'Metadata/slice_info.config': strToU8(`<config>${xml}</config>`),
  }).slice().buffer as ArrayBuffer;
}

describe('Formulario de producto: «Volver a leer» un .3mf guardado', () => {
  let fixture: ComponentFixture<ProductFormComponent>;
  let form: ProductFormComponent;
  let importer: ProductForm3mfImportComponent;
  let http: HttpTestingController;
  let attached: jasmine.Spy;
  let applied: jasmine.Spy;

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
      ],
    });
    spyOn(TestBed.inject(FormDialogService), 'openConfirm').and.returnValue(
      of(true),
    );
    fixture = TestBed.createComponent(ProductFormComponent);
    form = fixture.componentInstance;
    fixture.detectChanges();
    form.selectMobileType(ProductType.FDM);
    form.facade.form.patchValue({
      attachments: [
        {
          id: '1',
          name: 'pieza.3mf',
          url: STORED_URL,
          mimeType: 'model/3mf',
          size: 1,
        },
      ],
    });
    fixture.detectChanges();
    http = TestBed.inject(HttpTestingController);
    importer = fixture.debugElement.query(
      By.directive(ProductForm3mfImportComponent),
    ).componentInstance as ProductForm3mfImportComponent;
    attached = spyOn(form.facade, 'uploadProductAttachment').and.callFake(
      async (file: File) => ({
        url: 'https://x/' + file.name,
        name: file.name,
        mimeType: 'model/3mf',
        size: file.size,
      }),
    );
    applied = spyOn(importer.applied, 'emit').and.callThrough();
  });

  const request = () =>
    http.expectOne((r) => r.url === `${environment.apiUrl}/upload/model`);

  async function reread(plates: number): Promise<void> {
    const done = importer.onReread();
    const req = request();
    expect(req.request.params.get('url')).toBe(STORED_URL);
    expect(req.request.responseType).toBe('blob');
    req.flush(new Blob([model(plates)]));
    await done;
    fixture.detectChanges();
  }

  const chooseFile = async (plates: number) => {
    const input = document.createElement('input');
    input.type = 'file';
    const transfer = new DataTransfer();
    transfer.items.add(new File([model(plates)], 'otra.3mf'));
    input.files = transfer.files;
    const before = applied.calls.count();
    importer.onFileInput({ target: input } as unknown as Event);
    for (let i = 0; i < 100 && applied.calls.count() === before; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    fixture.detectChanges();
  };

  it('lee por la API, avisa que ya está guardado y no lo adjunta de nuevo', async () => {
    await reread(1);

    expect(applied).toHaveBeenCalledOnceWith(
      jasmine.objectContaining({ alreadyStored: true }),
    );
    expect(attached).not.toHaveBeenCalled();
  });

  it('releer uno sin laminar conserva gramos, horas y purga, sin preguntar', async () => {
    const controls = form.facade.form.controls;
    form.facade.form.patchValue({
      filamentLines: [
        { id: 'l1', filamentType: FilamentType.PLA, grams: 30, colorId: 'c' },
      ],
      grams: 30,
      printTimeHours: 2,
      purgeGrams: 4,
    });
    fixture.detectChanges();
    const done = importer.onReread();
    request().flush(
      new Blob([
        zipSync({
          'Metadata/project_settings.config': strToU8(
            JSON.stringify({ filament_colour: ['#111111'] }),
          ),
          'Metadata/model_settings.config': strToU8('<config/>'),
        }).slice().buffer as ArrayBuffer,
      ]),
    );
    await done;
    fixture.detectChanges();

    expect(TestBed.inject(FormDialogService).openConfirm).not.toHaveBeenCalled();
    expect(controls.grams.value).toBe(30);
    expect(controls.printTimeHours.value).toBe(2);
    expect(controls.purgeGrams.value).toBe(4);
    expect(attached).not.toHaveBeenCalled();
  });

  it('con varias placas tampoco adjunta al elegir o cambiar de placa', async () => {
    await reread(2);
    importer.onSelectPlate(importer.platesResult!.plates[0]!);
    importer.onSelectPlate(importer.platesResult!.plates[1]!);

    expect(applied).toHaveBeenCalledTimes(2);
    expect(applied.calls.mostRecent().args[0].alreadyStored).toBeTrue();
    expect(attached).not.toHaveBeenCalled();
  });

  it('elegir otro archivo después de releer sí lo adjunta', async () => {
    await reread(1);
    await chooseFile(1);

    expect(applied.calls.mostRecent().args[0].alreadyStored).toBeFalse();
    expect(attached).toHaveBeenCalledTimes(1);
  });

  it('si la API falla lo dice y el botón sigue', async () => {
    const done = importer.onReread();
    void importer.onReread(); // doble clic: un solo pedido
    request().flush(new Blob(), { status: 404, statusText: 'Not Found' });
    await done;
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain(REREAD_ERROR);
    expect(fixture.nativeElement.textContent).toContain('Volver a leer');
    expect(importer.reading).toBeFalse();
    expect(applied).not.toHaveBeenCalled();
  });
});
