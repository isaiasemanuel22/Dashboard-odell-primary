import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { environment } from '../../../../../environments/environment';
import { TiendanubePriceRow } from '../../../../core/services/tiendanube.service';
import { TiendanubeCardComponent } from './tiendanube-card.component';

describe('TiendanubeCardComponent', () => {
  let fixture: ComponentFixture<TiendanubeCardComponent>;
  let http: HttpTestingController;
  const base = `${environment.apiUrl}/tiendanube`;

  const connected = {
    connected: true,
    tokenConfigured: true,
    storeIdConfigured: true,
    storeId: '1',
    storeName: 'Tienda QA',
    currency: 'ARS',
    error: null,
  };

  const row = (patch: Partial<TiendanubePriceRow>): TiendanubePriceRow => ({
    status: 'different',
    name: 'Taza',
    odellProductId: 'prod-1',
    storeProductId: 10,
    odellPrice: 1000,
    storePriceMin: 800,
    storePriceMax: 900,
    storePublished: true,
    difference: 200,
    ...patch,
  });

  const text = (): string => fixture.nativeElement.textContent;

  const button = (label: string): HTMLButtonElement =>
    Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent!.trim().startsWith(label))!;

  const flushStatus = (body: object): void => {
    http.expectOne(`${base}/status`).flush(body);
    fixture.detectChanges();
  };

  beforeEach(() => {
    TestBed.configureTestingModule({
      imports: [TiendanubeCardComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    });
    fixture = TestBed.createComponent(TiendanubeCardComponent);
    http = TestBed.inject(HttpTestingController);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('sin configurar indica qué falta y no deja comparar', () => {
    flushStatus({
      ...connected,
      connected: false,
      tokenConfigured: false,
      storeIdConfigured: false,
      storeName: null,
    });
    expect(text()).toContain('Sin conectar');
    expect(text()).toContain('TIENDANUBE_ACCESS_TOKEN y TIENDANUBE_STORE_ID');
    expect(button('Comparar precios').disabled).toBeTrue();
  });

  it('conectada muestra la tienda y no compara sola', () => {
    flushStatus(connected);
    expect(text()).toContain('Conectada');
    expect(text()).toContain('Tienda QA');
    expect(button('Comparar precios').disabled).toBeFalse();
    http.expectNone(`${base}/price-comparison`);
  });

  it('si falla el estado muestra el error y permite reintentar', () => {
    http
      .expectOne(`${base}/status`)
      .flush(
        { message: 'Tiendanube no responde' },
        { status: 502, statusText: 'Bad Gateway' },
      );
    fixture.detectChanges();
    expect(text()).toContain('Tiendanube no responde');

    button('Reintentar').click();
    flushStatus(connected);
    expect(text()).toContain('Conectada');
  });

  it('la comparación abre en Distintos y filtra por estado', () => {
    flushStatus(connected);
    button('Comparar precios').click();
    http.expectOne(`${base}/price-comparison`).flush({
      comparedAt: '2026-12-28T00:00:00Z',
      summary: {
        matched: 1,
        different: 1,
        onlyInOdell: 0,
        onlyInStore: 0,
        ambiguous: 0,
      },
      rows: [row({}), row({ status: 'equal', name: 'Maceta' })],
    });
    fixture.detectChanges();
    expect(text()).toContain('Taza');
    expect(text()).not.toContain('Maceta');

    button('Coinciden (1)').click();
    fixture.detectChanges();
    expect(text()).toContain('Maceta');
    expect(text()).not.toContain('Taza');
  });
});
