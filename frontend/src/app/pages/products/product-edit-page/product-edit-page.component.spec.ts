import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { By } from '@angular/platform-browser';
import { Route, Router, RouterOutlet, Routes, provideRouter } from '@angular/router';
import { of } from 'rxjs';
import { routes } from '../../../app.routes';
import { Product, ProductType } from '../../../core/models';
import { storeProviders } from '../../../store';
import { CatalogFacade } from '../../../store/catalog/catalog.facade';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { ProductEditorComponent } from '../product-editor/product-editor.component';
import { ProductEditPageComponent } from './product-edit-page.component';
import { productUnsavedGuard } from './product-unsaved.guard';

@Component({ standalone: true, template: 'listado' })
class StubComponent {}

@Component({ standalone: true, imports: [RouterOutlet], template: '<router-outlet />' })
class HostComponent {}

const productRoutes = (): Route[] =>
  routes.find((r) => r.children)!.children!.find((r) => r.path === 'productos')!.children!;

describe('Pantalla de producto (productos/nuevo y :id/editar)', () => {
  let discard = false;
  let asked = 0;

  const testRoutes = (): Routes => [
    {
      path: 'productos',
      children: productRoutes().map((route) =>
        route.path === 'nuevo' || route.path === ':id/editar'
          ? route
          : { path: route.path, component: StubComponent },
      ),
    },
    { path: 'dashboard', component: StubComponent },
  ];

  beforeEach(() => {
    discard = false;
    asked = 0;
    TestBed.configureTestingModule({
      imports: [HostComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter(testRoutes()),
        ...storeProviders,
        { provide: BreakpointService, useValue: { isMobile: () => false } },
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
  });

  async function open(url: string, state?: Record<string, unknown>) {
    const fixture = TestBed.createComponent(HostComponent);
    const router = TestBed.inject(Router);
    const settle = async () => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    await router.navigateByUrl(url, { state });
    await settle();
    const host = fixture.nativeElement as HTMLElement;
    const page = (): ProductEditPageComponent =>
      fixture.debugElement.query(By.directive(ProductEditPageComponent))?.componentInstance;
    const editor = (): ProductEditorComponent =>
      fixture.debugElement.query(By.directive(ProductEditorComponent))?.componentInstance;
    const type = async (name: string) => {
      const input = host.querySelector<HTMLInputElement>('[data-missing="name"] input')!;
      input.click();
      input.value = name;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      await settle();
    };
    return { fixture, host, router, page, editor, type, settle };
  }

  const product = {
    id: 'prod-1',
    name: 'Taza guardada',
    type: ProductType.FDM,
    price: 5000,
    cost: 3000,
    profit: 2000,
    stock: 0,
    images: [],
  } as unknown as Product;

  const request = () => TestBed.inject(HttpTestingController).expectOne((r) => r.url.endsWith('/products/prod-1'));

  it('las rutas existen antes que la ficha y avisan al salir', () => {
    const paths = productRoutes().map((r) => r.path);
    expect(paths).toEqual(['', 'nuevo', ':id/editar', ':id']);
    for (const path of ['nuevo', ':id/editar']) {
      expect(productRoutes().find((r) => r.path === path)!.canDeactivate).toEqual([productUnsavedGuard]);
    }
  });

  it('ordena tipo, datos, fotos y después lo propio del tipo', async () => {
    const { host } = await open('/productos/nuevo');
    expect(host.textContent).toContain('← Productos');
    expect(host.textContent).toContain('Nuevo producto');
    const order = [
      '.type-switch',
      '[data-missing="name"]',
      'app-product-form-media-section',
      'app-product-form-characteristics',
      'app-product-form-production-fields',
    ].map((selector) => host.querySelector(selector)!);
    for (let i = 1; i < order.length; i++) {
      expect(order[i - 1].compareDocumentPosition(order[i]) & Node.DOCUMENT_POSITION_FOLLOWING)
        .withContext(order[i].tagName)
        .toBeTruthy();
    }
  });

  it('entrando por URL carga el producto', async () => {
    const view = await open('/productos/prod-1/editar');
    expect(view.host.textContent).toContain('Cargando producto');
    request().flush(product);
    await view.settle();
    expect(view.host.textContent).toContain('Editar producto');
    expect(view.editor().form!.facade.form.controls.name.value).toBe('Taza guardada');
  });

  it('si no existe lo dice y ofrece volver', async () => {
    const view = await open('/productos/prod-1/editar');
    request().flush({}, { status: 404, statusText: 'Not Found' });
    await view.settle();
    expect(view.host.textContent).toContain('No encontramos ese producto');
    expect(view.host.querySelector('.product-page__state a')!.getAttribute('href')).toBe('/productos');
  });

  it('Cancelar sin cambios vuelve al listado sin preguntar', async () => {
    const view = await open('/productos/nuevo');
    view.editor().cancel();
    await view.settle();
    expect(view.router.url).toBe('/productos');
    expect(asked).toBe(0);
  });

  it('con cambios pregunta al salir y al recargar', async () => {
    const view = await open('/productos/nuevo');
    await view.type('Nueva');

    const unload = new Event('beforeunload', { cancelable: true });
    // Sin despacharlo en `window`: Karma lo toma como recarga real.
    view.page().onBeforeUnload(unload as BeforeUnloadEvent);
    expect(unload.defaultPrevented).toBeTrue();

    await view.router.navigateByUrl('/dashboard');
    await view.settle();
    expect(asked).toBe(1);
    expect(view.router.url).toBe('/productos/nuevo');

    discard = true;
    view.editor().cancel();
    await view.settle();
    expect(view.router.url).toBe('/productos');
  });

  it('al guardar actualiza el catálogo y vuelve a la ficha si vino de ahí', async () => {
    const catalog = TestBed.inject(CatalogFacade);
    const upsert = spyOn(catalog, 'upsertProduct');
    const view = await open('/productos/prod-1/editar', { returnTo: '/productos/prod-1' });
    request().flush(product);
    await view.settle();
    await view.type('Otra');

    view.editor().saved.emit(product);
    await view.settle();
    expect(upsert).toHaveBeenCalledWith(product);
    expect(view.router.url).toBe('/productos/prod-1');
    expect(asked).toBe(0);
  });

  it('el combo armado desde el archivo reemplaza el formulario', async () => {
    const view = await open('/productos/nuevo');
    const before = view.editor();
    before.comboRequested.emit({ type: ProductType.COMBO, name: 'Combo placas', categoryIds: [], components: [] });
    await view.settle();
    expect(view.editor()).not.toBe(before);
    expect(view.editor().form!.facade.form.controls.name.value).toBe('Combo placas');
    expect(view.editor().hasUnsavedChanges()).toBeTrue();
  });
});
