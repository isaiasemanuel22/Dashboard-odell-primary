import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ProductType } from '../../../core/models';
import { GCODE_READ_ONLY_HINT } from '../../../shared/utils/gcode-file.util';
import { storeProviders } from '../../../store';
import { ProductFormComponent } from './product-form.component';
import { ProductForm3mfApplyPayload } from './sections/product-form-3mf-import/product-form-3mf-import.component';

describe('Formulario de producto: el .gcode solo se lee (§30.1)', () => {
  let fixture: ComponentFixture<ProductFormComponent>;
  let form: ProductFormComponent;
  let attached: jasmine.Spy;

  const read = (name: string, alreadyStored = false) => {
    form.on3mfApplied({
      file: new File(['x'], name),
      result: { sliced: true, printHours: 1 },
      filaments: [],
      printTimeHours: 1,
      purgeGrams: null,
      colorChanges: null,
      alreadyStored,
    } as unknown as ProductForm3mfApplyPayload);
    fixture.detectChanges();
  };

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
    fixture = TestBed.createComponent(ProductFormComponent);
    form = fixture.componentInstance;
    fixture.detectChanges();
    attached = spyOn(form.facade, 'uploadProductAttachment').and.callFake(
      async (file: File) => ({
        url: 'https://x/' + file.name,
        name: file.name,
        mimeType: 'model/3mf',
        size: file.size,
      }),
    );
  });

  it('un .gcode.3mf completa datos, no se adjunta y lo dice', () => {
    read('pieza.GCODE.3mf');
    expect(attached).not.toHaveBeenCalled();
    expect(form.footer3mfHint).toBe(GCODE_READ_ONLY_HINT);
    expect(fixture.nativeElement.textContent).toContain(GCODE_READ_ONLY_HINT);
  });

  it('un .3mf común se adjunta y lo dice', () => {
    read('pieza.3mf');
    expect(attached).toHaveBeenCalledTimes(1);
    expect(form.footer3mfHint).toContain('queda adjunto');
  });

  it('volver a leer un .gcode.3mf ya guardado no dice que no se guarda', () => {
    form.facade.form.patchValue({
      attachments: [
        { id: '1', name: 'viejo.gcode.3mf', url: 'u', mimeType: 'model/3mf', size: 1 },
      ],
    });
    read('viejo.gcode.3mf', true);
    expect(attached).not.toHaveBeenCalled();
    expect(form.footer3mfHint).toContain('queda adjunto');
  });

  it('la ayuda de adjuntos cambia con el tipo', () => {
    const cases: Array<[ProductType, string]> = [
      [ProductType.FDM, '3MF, STL o referencias'],
      [ProductType.RESINA, 'STL, archivo de resina o referencias'],
      [ProductType.ESTAMPADO, 'PNG, Corel, PDF o referencias'],
      [ProductType.COMBO, 'STL, 3MF, PDF o referencias'],
    ];
    for (const [type, hint] of cases) {
      form.selectMobileType(type);
      fixture.detectChanges();
      expect(fixture.nativeElement.textContent).withContext(type).toContain(hint);
    }
  });
});
