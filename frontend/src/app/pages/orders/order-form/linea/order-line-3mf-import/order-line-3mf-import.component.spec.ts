import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideStore } from '@ngrx/store';
import { strToU8, zipSync } from 'fflate';
import { of } from 'rxjs';
import {
  FilamentType,
  OrderLineDraft,
  Product,
  ServiceType,
} from '../../../../../core/models';
import { FormDialogService } from '../../../../../modals/form-dialog.service';
import { Bambu3mfPlate } from '../../../../../shared/utils/bambu-3mf.parser';
import { OrderFormLineComponent } from '../order-form-line.component';
import { catalogReducer } from '../../../../../store/catalog/catalog.reducer';
import { impresosReducer } from '../../../../../store/impresos/impresos.reducer';
import { settingsReducer } from '../../../../../store/settings/settings.reducer';
import { suppliesReducer } from '../../../../../store/supplies/supplies.reducer';
import { platesToOrderLineData } from './order-line-3mf.util';

const plate = (partial: Partial<Bambu3mfPlate>): Bambu3mfPlate => ({
  plate: 1,
  name: null,
  sliced: true,
  printHours: 1,
  totalGrams: null,
  filaments: [],
  colorChanges: null,
  purgeGrams: null,
  ...partial,
});
const filament = (color: string, grams: number) => ({
  index: 1,
  type: 'PLA',
  color,
  grams,
});

describe('platesToOrderLineData (§30.1)', () => {
  it('reparte la purga en proporción a los gramos', () => {
    const data = platesToOrderLineData(
      [plate({ filaments: [filament('#111111', 30), filament('#FF0000', 10)], purgeGrams: 8 })],
      [],
    );

    expect(data.filaments.map((row) => row.grams)).toEqual([36, 12]);
    expect(data.purgeGrams).toBe(8);
  });

  it('suma placas: horas, y una sola fila por material y color', () => {
    const data = platesToOrderLineData(
      [
        plate({ printHours: 1.5, filaments: [filament('#111111', 10)] }),
        plate({
          plate: 2,
          printHours: 2,
          filaments: [filament('#111111', 5), filament('#FF0000', 3)],
        }),
      ],
      [],
    );

    expect(data.filaments.map((row) => row.grams)).toEqual([15, 3]);
    expect(data.printTimeHours).toBe(3.5);
  });
});

describe('Cargar un .3mf en la línea del pedido (§30.1)', () => {
  let fixture: ComponentFixture<OrderFormLineComponent>;
  let line: OrderLineDraft;
  let dialogs: jasmine.SpyObj<FormDialogService>;
  let attach: jasmine.Spy;

  const plateXml = (n: number, seconds: number, grams: number) => `
    <plate>
      <metadata key="index" value="${n}"/>
      <metadata key="prediction" value="${seconds}"/>
      <filament id="1" type="PLA" color="#111111" used_g="${grams}"/>
    </plate>`;

  function file(plates: string, name = 'pieza.gcode.3mf'): File {
    const bytes = zipSync({
      'Metadata/slice_info.config': strToU8(`<config>${plates}</config>`),
      'Metadata/project_settings.config': strToU8('{"filament_type":["PLA"]}'),
    });
    return new File([bytes as BlobPart], name);
  }

  const host = () => fixture.nativeElement as HTMLElement;

  async function load(source: File): Promise<void> {
    const input = host().querySelector<HTMLInputElement>('app-order-line-3mf-import input[type="file"]')!;
    const transfer = new DataTransfer();
    transfer.items.add(source);
    input.files = transfer.files;
    input.dispatchEvent(new Event('change'));
    await waitFor(() => !host().textContent!.includes('Leyendo…'));
  }

  async function waitFor(done: () => boolean): Promise<void> {
    for (let i = 0; i < 100; i++) {
      await new Promise((resolve) => setTimeout(resolve, 10));
      fixture.detectChanges();
      if (done()) return;
    }
    fail('No terminó de leer el archivo');
  }

  function create(partial: Partial<OrderLineDraft> = {}): void {
    line = {
      serviceType: ServiceType.IMPRESION_3D,
      printProcess: 'fdm',
      quantity: 1,
      unitPrice: 0,
      ...partial,
    } as OrderLineDraft;
    fixture = TestBed.createComponent(OrderFormLineComponent);
    fixture.componentRef.setInput('line', line);
    fixture.componentRef.setInput('lineIndex', 0);
    fixture.componentRef.setInput('attach3mf', attach);
    fixture.detectChanges();
  }

  beforeEach(() => {
    attach = jasmine.createSpy('attach3mf').and.resolveTo(null);
    dialogs = jasmine.createSpyObj<FormDialogService>('FormDialogService', ['openConfirm']);
    dialogs.openConfirm.and.returnValue(of(false));
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideStore({
          catalog: catalogReducer,
          impresos: impresosReducer,
          settings: settingsReducer,
          supplies: suppliesReducer,
        }),
        { provide: FormDialogService, useValue: dialogs },
      ],
    });
  });

  it('una placa: completa la línea y manda el archivo a Adjuntos', async () => {
    create();
    const source = file(plateXml(1, 7200, 40));
    await load(source);

    expect(line.grams).toBe(40);
    expect(line.printTimeHours).toBe(2);
    expect(line.filamentType).toBe(FilamentType.PLA);
    expect(attach).toHaveBeenCalledOnceWith(source);
    expect(host().querySelector('app-order-quote-filaments')!.textContent).toContain('40 g');
  });

  it('avisa que el .gcode.3mf no se guarda, y con un .3mf común no', async () => {
    create();
    await load(file(plateXml(1, 3600, 10)));
    expect(host().textContent).toContain('no se guarda');

    dialogs.openConfirm.and.returnValue(of(true));
    await load(file(plateXml(1, 3600, 10), 'pieza.3mf'));
    expect(host().textContent).not.toContain('no se guarda');
  });

  it('varias placas: espera la elección y permite una o todas sumadas', async () => {
    create();
    await load(file(plateXml(1, 3600, 10) + plateXml(2, 7200, 20)));
    expect(line.grams ?? 0).toBe(0);

    const options = host().querySelectorAll<HTMLButtonElement>('.mf3-plate');
    expect(options.length).toBe(3);
    options[0].click();
    expect([line.grams, line.printTimeHours]).toEqual([30, 3]);
    fixture.detectChanges();
    expect(host().querySelector('.order-line__composition--collapsed')).toBeNull();
    options[2].click();
    expect([line.grams, line.printTimeHours]).toEqual([20, 2]);
  });

  it('si ya hay datos y se cancela, no los pisa ni adjunta', async () => {
    create({ grams: 55, printTimeHours: 4 });
    await load(file(plateXml(1, 3600, 10)));

    expect(dialogs.openConfirm).toHaveBeenCalled();
    expect([line.grams, line.printTimeHours]).toEqual([55, 4]);
    expect(attach).not.toHaveBeenCalled();
  });

  it('lee un .gcode de otra marca y muestra lo que falta revisar (§30.3)', async () => {
    create();
    const gcode = '; filament used [g] = 10, 5\n; filament_type = PLA;PLA\n; nozzle_diameter = 0.4\n';
    await load(new File([gcode], 'pieza.gcode'));

    expect(line.grams).toBe(15);
    expect(host().querySelector('.mf3-error')).toBeNull();
    expect(host().querySelector('.mf3-note--warn')!.textContent).toContain('tiempo de impresión');
    expect(host().textContent).toContain('no se guarda');
  });

  it('un archivo que no es .3mf avisa y no cambia la línea', async () => {
    create();
    await load(new File(['x'], 'pieza.stl'));

    expect(host().querySelector('.mf3-error')!.textContent).toContain('No pudimos leer');
    expect(line.grams ?? 0).toBe(0);
  });

  it('no aparece en resina ni con un producto del catálogo', () => {
    create({ printProcess: 'resina' });
    expect(host().querySelector('app-order-line-3mf-import')).toBeNull();

    create({ productId: 'p1' } as Partial<OrderLineDraft>);
    fixture.componentRef.setInput('products', [{ id: 'p1', name: 'P' } as Product]);
    expect(host().querySelector('app-order-line-3mf-import')).toBeNull();
  });
});
