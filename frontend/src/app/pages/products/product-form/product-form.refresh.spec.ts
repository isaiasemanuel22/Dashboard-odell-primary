import { ComponentFixture, TestBed, fakeAsync, tick } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Subject, debounceTime, filter } from 'rxjs';
import { RealtimeScope } from '../../../core/models/realtime.model';
import { RealtimeService } from '../../../core/services/realtime.service';
import { storeProviders } from '../../../store';
import { SuppliesFacade } from '../../../store/supplies/supplies.facade';
import { ProductFormComponent } from './product-form.component';

describe('Formulario de producto: datos cambiados en otra ventana (§25.5.6)', () => {
  let fixture: ComponentFixture<ProductFormComponent>;
  let form: ProductFormComponent;
  let http: HttpTestingController;
  let scopes: Subject<RealtimeScope>;
  let supplyNames: string[];

  const supply = (id: string) => ({
    id,
    name: id,
    category: 'OTROS',
    quantity: 5,
    unit: 'unidad',
    updatedAt: '2027-01-01T00:00:00.000Z',
  });

  /** Responde lo pendiente de una URL y devuelve cuántos pedidos había. */
  const answer = (path: string, body: object): number => {
    const pending = http
      .match((r) => r.method === 'GET' && r.url.endsWith(path))
      .filter((request) => !request.cancelled);
    pending.forEach((request) => request.flush(body));
    return pending.length;
  };

  const answerAll = (supplies: object[]) => ({
    supplies: answer('/supplies', supplies),
    settings: answer('/settings/general', {
      colors: [],
      profitMargins: {},
      filamentPrices: [],
      resinPrices: [],
      filamentTypeAverages: {},
      resinTypeAverages: {},
      filamentTypes: [],
      resinTypes: [],
      machineProfiles: [],
      machineCosts: [],
      powerConsumptions: [],
      paperPricesPerSqm: { dtf: 0, dtfUv: 0, sublimacion: 0 },
    }),
    impresos: answer('/impresos', []),
    characteristics: answer('/characteristics', []),
    catalog: answer('/reference-data', {
      products: [],
      customers: [],
      categories: [],
    }),
    products: answer('/products', []),
  });

  const button = (): HTMLButtonElement =>
    fixture.nativeElement.querySelector('app-product-form-refresh button');
  const status = (): string =>
    fixture.nativeElement.querySelector('.refresh__status').textContent.trim();

  beforeEach(fakeAsync(() => {
    scopes = new Subject();
    TestBed.configureTestingModule({
      imports: [ProductFormComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
        {
          provide: RealtimeService,
          useValue: {
            bindReload: (_: unknown, scope: string, reload: () => void) =>
              scopes
                .pipe(
                  filter((item) => item === scope || item === 'all'),
                  debounceTime(250),
                )
                .subscribe(reload),
          },
        },
      ],
    });
    fixture = TestBed.createComponent(ProductFormComponent);
    form = fixture.componentInstance;
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
    answerAll([supply('sup-1')]);
    tick(2_000);
    TestBed.inject(SuppliesFacade)
      .supplies()
      .subscribe((items) => (supplyNames = items.map((item) => item.name)));
    form.facade.form.controls.name.setValue('Remera a medio cargar');
    fixture.detectChanges();
  }));

  it('«Actualizar datos» trae el insumo nuevo y no toca lo cargado', fakeAsync(() => {
    button().click();
    fixture.detectChanges();
    expect(button().disabled).toBeTrue();

    const asked = answerAll([supply('sup-1'), supply('sup-2')]);
    expect(Object.values(asked).every((count) => count >= 1)).toBeTrue();
    tick(2_000);
    fixture.detectChanges();

    expect(supplyNames).toEqual(['sup-1', 'sup-2']);
    expect(form.facade.form.controls.name.value).toBe('Remera a medio cargar');
    expect(status()).toBe('Datos actualizados');
    expect(button().disabled).toBeFalse();
  }));

  it('si fallan los insumos reintenta, avisa y conserva todo', fakeAsync(() => {
    button().click();
    for (let attempt = 0; attempt < 3; attempt++) {
      const request = http.expectOne((r) => r.url.endsWith('/supplies'));
      request.flush('caído', { status: 503, statusText: 'Unavailable' });
      tick(3_000);
    }
    answerAll([]);
    tick(2_000);
    fixture.detectChanges();

    expect(status()).toContain('No se pudieron actualizar los datos');
    expect(supplyNames).toEqual(['sup-1']);
    expect(form.facade.form.controls.name.value).toBe('Remera a medio cargar');
  }));

  it('un cambio en Ajustes desde otra ventana recarga colores y talles', fakeAsync(() => {
    scopes.next('settings');
    tick(250);
    const asked = answerAll([]);
    expect(asked.settings).toBe(1);
    expect(asked.characteristics).toBe(1);
    expect(asked.supplies).toBe(0);
    tick(2_000);
    expect(form.facade.form.controls.name.value).toBe('Remera a medio cargar');
  }));

  it('una categoría nueva desde otra ventana se pide sola', fakeAsync(() => {
    scopes.next('products');
    tick(250);
    expect(answerAll([]).catalog).toBe(1);
    tick(2_000);
  }));
});
