import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { environment } from '../../../../../environments/environment';
import { TiendanubePriceRow } from '../../../../core/services/tiendanube.service';
import { TiendanubeCardComponent } from './tiendanube-card.component';
import { BehaviorSubject, of } from 'rxjs';
import { UserAccessService } from '../../../../core/services/user-access.service';
import { FormDialogService } from '../../../../modals/public-api';
import { CatalogFacade } from '../../../../store/catalog/catalog.facade';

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

  let admin: BehaviorSubject<boolean>;
  let openConfirm: jasmine.Spy;
  let catalog: jasmine.SpyObj<CatalogFacade>;

  const nothingMissing = {
    missing: [],
    toLink: [],
    waitingSizes: [],
    notImportable: [],
  };

  const items = (count: number) =>
    Array.from({ length: count }, (_, i) => ({
      storeProductId: i + 1,
      name: `Cuadro ${i + 1}`,
    }));

  const text = (): string =>
    fixture.nativeElement.textContent.replace(/\s+/g, ' ');

  const button = (label: string): HTMLButtonElement =>
    Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    ).find((b) => b.textContent!.trim().startsWith(label))!;

  const flushMissing = (patch: object = {}): void => {
    http
      .expectOne(`${base}/products/missing`)
      .flush({ ...nothingMissing, ...patch });
    fixture.detectChanges();
  };

  const flushStatus = (
    body: { connected: boolean; [key: string]: unknown },
    patch?: object,
  ): void => {
    http.expectOne(`${base}/status`).flush(body);
    fixture.detectChanges();
    if (body.connected) flushMissing(patch);
  };

  beforeEach(() => {
    admin = new BehaviorSubject(true);
    openConfirm = jasmine.createSpy('openConfirm').and.returnValue(of(true));
    catalog = jasmine.createSpyObj<CatalogFacade>('CatalogFacade', [
      'load',
      'loadProducts',
      'loadAllProducts',
    ]);
    TestBed.configureTestingModule({
      imports: [TiendanubeCardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UserAccessService, useValue: { adminAccess$: admin } },
        { provide: FormDialogService, useValue: { openConfirm } },
        { provide: CatalogFacade, useValue: catalog },
      ],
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
    expect(text()).toContain('todavía no está conectada');
    expect(text()).toContain('TIENDANUBE_ACCESS_TOKEN y TIENDANUBE_STORE_ID');
    http.expectNone(`${base}/products/missing`);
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

  it('cuenta los faltantes, en espera y no importables', () => {
    flushStatus(connected, {
      missing: items(3),
      waitingSizes: items(2),
      notImportable: [{ storeProductId: 9, name: 'Raro', message: 'Sin nombre' }],
    });
    expect(text()).toContain('3 productos de la tienda no están en el dashboard');
    expect(text()).toContain('2 productos esperan los talles');
    expect(text()).toContain('1 producto no se puede traer');
    expect(text()).toContain('Raro: Sin nombre');
    expect(button('Actualizar')).toBeDefined();
  });

  it('usa el singular con un solo faltante', () => {
    flushStatus(connected, { missing: items(1) });
    expect(text()).toContain('1 producto de la tienda no está en el dashboard');
  });

  it('sin faltantes lo dice y no ofrece actualizar', () => {
    flushStatus(connected);
    expect(text()).toContain('Todos los productos de la tienda están en el dashboard');
    expect(button('Actualizar')).toBeUndefined();
  });

  it('con talles en espera no dice que están todos', () => {
    flushStatus(connected, { waitingSizes: items(1) });
    expect(text()).not.toContain('Todos los productos');
    expect(text()).toContain('1 producto espera los talles');
  });

  it('si solo quedan los de talles, el resto está al día', () => {
    flushStatus(connected, { waitingSizes: items(2) });
    expect(text()).toContain('Los demás productos de la tienda ya están en el dashboard');
    expect(text()).toContain('el dashboard no maneja talles');
    expect(button('Actualizar')).toBeUndefined();
  });

  it('con faltantes y por vincular nombra ambos', () => {
    flushStatus(connected, {
      missing: items(2),
      toLink: [{ storeProductId: 7, productId: 'p7', name: 'Mate' }],
    });
    expect(text()).toContain('2 productos de la tienda no están en el dashboard');
    expect(text()).toContain('1 producto ya está en el dashboard y falta vincularlo');
    expect(text()).not.toContain('Los demás productos');
    button('Actualizar').click();
    expect(openConfirm.calls.mostRecent().args[0].message).toContain(
      'vincular 1 producto que ya está en el dashboard',
    );
    http.expectOne(`${base}/products/import`).flush({
      importedAt: '2026-12-28T00:00:00Z',
      created: [],
      linked: [],
      skipped: [],
    });
    flushMissing();
  });

  it('solo para vincular: lo explica y deja actualizar', () => {
    flushStatus(connected, {
      toLink: items(2).map((i) => ({ ...i, productId: 'p' + i.storeProductId })),
    });
    expect(text()).toContain('2 productos ya están en el dashboard y falta vincularlos');
    expect(button('Actualizar')).toBeDefined();
  });

  it('a quien no es administrador no le ofrece el botón', () => {
    admin.next(false);
    flushStatus(connected, { missing: items(2) });
    expect(button('Actualizar')).toBeUndefined();
    expect(text()).toContain('Solo un administrador');
  });

  it('si no se confirma no importa', () => {
    openConfirm.and.returnValue(of(false));
    flushStatus(connected, { missing: items(2) });
    button('Actualizar').click();
    expect(openConfirm.calls.mostRecent().args[0].message).toContain(
      'Se van a crear 2 productos en el dashboard',
    );
    http.expectNone(`${base}/products/import`);
  });

  it('importa, resume el resultado parcial y refresca', () => {
    flushStatus(connected, { missing: items(2) });
    button('Actualizar').click();
    fixture.detectChanges();
    expect(button('Actualizando').disabled).toBeTrue();

    const req = http.expectOne(`${base}/products/import`);
    expect(req.request.method).toBe('POST');
    req.flush({
      importedAt: '2026-12-28T00:00:00Z',
      created: [{ productId: 'prod-1', name: 'Cuadro 1' }],
      linked: [],
      skipped: [
        { storeProductId: 2, name: 'Cuadro 2', reason: 'error', message: 'Falló' },
      ],
    });
    fixture.detectChanges();
    flushMissing({ missing: items(1) });

    expect(text()).toContain('Creados: 1 · Vinculados: 0 · No traídos: 1');
    expect(text()).toContain('Cuadro 2: Falló');
    expect(catalog.loadProducts).toHaveBeenCalledWith({ all: true, refresh: true });
    expect(catalog.loadAllProducts).toHaveBeenCalledWith(true);
  });

  it('un corte no se muestra como éxito y permite reintentar', () => {
    flushStatus(connected, { missing: items(2) });
    button('Actualizar').click();
    http
      .expectOne(`${base}/products/import`)
      .error(new ProgressEvent('error'));
    fixture.detectChanges();
    flushMissing({ missing: items(2) });

    expect(text()).not.toContain('Resultado de la actualización');
    expect(text()).toContain('Puede que una parte se haya creado');
    button('Reintentar').click();
    expect(openConfirm).toHaveBeenCalledTimes(2);
    http.expectOne(`${base}/products/import`).flush(
      { message: 'Solo administrador' },
      { status: 403, statusText: 'Forbidden' },
    );
    fixture.detectChanges();
    flushMissing({ missing: items(2) });
    expect(text()).toContain('Solo administrador');
  });
});

describe('TiendanubeCardComponent: categorías', () => {
  const base = `${environment.apiUrl}/tiendanube`;
  const load = jasmine.createSpy('load');
  const openConfirm = jasmine.createSpy('openConfirm').and.returnValue(of(true));

  it('con solo categorías por copiar deja actualizar y las cuenta', () => {
    TestBed.configureTestingModule({
      imports: [TiendanubeCardComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        { provide: UserAccessService, useValue: { adminAccess$: of(true) } },
        { provide: FormDialogService, useValue: { openConfirm } },
        {
          provide: CatalogFacade,
          useValue: { load, loadProducts() {}, loadAllProducts() {} },
        },
      ],
    });
    const fixture = TestBed.createComponent(TiendanubeCardComponent);
    const http = TestBed.inject(HttpTestingController);
    const text = (): string =>
      fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    const flushMissing = (patch: object): void => {
      http.expectOne(`${base}/products/missing`).flush({
        missing: [],
        toLink: [],
        waitingSizes: [],
        notImportable: [],
        ...patch,
      });
      fixture.detectChanges();
    };
    fixture.detectChanges();
    http.expectOne(`${base}/status`).flush({ connected: true });
    fixture.detectChanges();
    flushMissing({ categoriesToCopy: ['Cocina', 'Deco'] });
    expect(text()).toContain('2 categorías de la tienda se van a copiar');
    expect(text()).toContain('Cocina');

    Array.from<HTMLButtonElement>(
      fixture.nativeElement.querySelectorAll('button'),
    )
      .find((b) => b.textContent!.trim() === 'Actualizar')!
      .click();
    expect(openConfirm.calls.mostRecent().args[0].message).toContain(
      'Se van a copiar 2 categorías',
    );
    http.expectOne(`${base}/products/import`).flush({
      importedAt: '2026-12-28T00:00:00Z',
      created: [],
      linked: [],
      skipped: [],
      categoriesCreated: ['Cocina', 'Deco'],
      categorized: [{ productId: 'p1', name: 'Mate' }],
    });
    fixture.detectChanges();
    flushMissing({});
    expect(text()).toContain('Categorías copiadas: 2');
    expect(load).toHaveBeenCalledWith(true);
    http.verify();
  });
});
