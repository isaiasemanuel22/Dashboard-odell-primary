import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { storeProviders } from '../../../../../store';
import {
  ProductForm3mfApplyPayload,
  ProductForm3mfImportComponent,
} from './product-form-3mf-import.component';

describe('Cargar un .gcode en el producto (§30.3)', () => {
  it('completa gramos, horas y colores, sin purga aparte', async () => {
    TestBed.configureTestingModule({
      imports: [ProductForm3mfImportComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
      ],
    });
    const fixture = TestBed.createComponent(ProductForm3mfImportComponent);
    fixture.detectChanges();
    const applied = new Promise<ProductForm3mfApplyPayload>((resolve) =>
      fixture.componentInstance.applied.subscribe(resolve),
    );

    const input = (fixture.nativeElement as HTMLElement).querySelector('input')!;
    const transfer = new DataTransfer();
    transfer.items.add(
      new File(
        [
          '; filament used [g] = 18.89, 30.08\n; estimated printing time (normal mode) = 1h 30m\n; nozzle_diameter = 0.4,0.4\n',
        ],
        'pieza.gcode',
      ),
    );
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));

    const payload = await applied;
    fixture.detectChanges();
    expect(payload.filaments.map((row) => row.grams)).toEqual([18.89, 30.08]);
    expect(payload.printTimeHours).toBe(1.5);
    expect(payload.purgeGrams).toBe(0);
    expect(fixture.nativeElement.textContent).toContain('ya incluyen la purga');
  });
});
