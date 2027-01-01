import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Store } from '@ngrx/store';
import { of } from 'rxjs';
import { Product, ProductType, Supply } from '../../../core/models';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { storeProviders } from '../../../store';
import { SuppliesActions } from '../../../store/supplies/supplies.actions';
import { ProductEditorComponent } from '../product-editor/product-editor.component';

const PREFIX = 'odell.draft.v1.';
const keys = () =>
  Object.keys(localStorage).filter((key) => key.startsWith(PREFIX));
const clear = () => keys().forEach((key) => localStorage.removeItem(key));

describe('Borrador del producto (§33)', () => {
  let fixture: ComponentFixture<ProductEditorComponent>;

  const product = {
    id: 'prod-1',
    name: 'Taza guardada',
    type: ProductType.ESTAMPADO,
    price: 5000,
    cost: 3000,
    stock: 10,
    images: [],
    categoryIds: ['cat-1'],
    prints: [],
    pressCycles: [],
    supplies: [{ id: 'l1', supplyId: 'sup-1', quantity: 1 }],
    updatedAt: '2027-01-01T10:00:00.000Z',
  } as unknown as Product;

  const supply = (id: string) =>
    ({ id, name: `Insumo ${id}`, category: 'estampado', quantity: 5, unit: 'unidad', unitPrice: 100 }) as unknown as Supply;

  const controls = () => fixture.componentInstance.form!.facade.form.controls;
  const pricing = () =>
    fixture.componentInstance.form!.facade['pricing'] as unknown as {
      fixedPriceMode: boolean;
      manualUnitPrice: number | null;
      applyManualUnitPrice(price: number): void;
    };
  const banner = (): HTMLElement | null =>
    fixture.nativeElement.querySelector('app-draft-banner');

  async function settle(): Promise<void> {
    fixture.changeDetectorRef.markForCheck();
    fixture.detectChanges();
    await new Promise((resolve) => setTimeout(resolve, 60));
    fixture.detectChanges();
  }

  async function open(editing: Product | null = null, supplies = ['sup-1', 'sup-2']) {
    fixture = TestBed.createComponent(ProductEditorComponent);
    fixture.componentRef.setInput('product', editing);
    TestBed.inject(Store).dispatch(
      SuppliesActions.loadSuccess({ supplies: supplies.map(supply) }),
    );
    await settle();
  }

  /** El usuario toca el formulario y cambia estos campos. */
  async function edit(values: Record<string, unknown>) {
    fixture.componentInstance.form!.onFormFieldEdit();
    fixture.componentInstance.form!.facade.form.patchValue(values);
    fixture.componentInstance.form!['syncBasicFields']();
    await settle();
  }

  /** Recargar o un corte: se guarda al ocultarse y nadie limpia. */
  async function crash() {
    window.dispatchEvent(new Event('pagehide'));
    const left = keys().map((key) => [key, localStorage.getItem(key)!]);
    fixture.destroy();
    left.forEach(([key, value]) => localStorage.setItem(key, value));
    // El navegador suelta el borrador de la página que se fue.
    await new Promise((resolve) => setTimeout(resolve, 60));
  }

  async function recover() {
    const button = [...banner()!.querySelectorAll('button')].find((item) =>
      item.textContent!.includes('Recuperar'),
    )!;
    button.click();
    await settle();
  }

  beforeEach(() => {
    clear();
    TestBed.configureTestingModule({
      imports: [ProductEditorComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        ...storeProviders,
        { provide: BreakpointService, useValue: { isMobile: () => false } },
        { provide: FormDialogService, useValue: { openConfirm: () => of(true) } },
      ],
    });
  });
  afterEach(clear);

  it('sin tocar nada no deja borrador', async () => {
    await open(product);
    await crash();
    expect(keys()).toEqual([]);
  });

  it('un producto nuevo vuelve con sus datos, talles e insumos', async () => {
    const characteristics = [{ characteristicId: 'talle', optionIds: ['s', 'm'] }];
    await open();
    await edit({ type: ProductType.ESTAMPADO });
    await edit({
      name: 'Remera',
      categoryIds: ['cat-9'],
      characteristics,
      supplyLines: [{ id: 'l1', supplyId: 'sup-2', quantity: 2, fixed: true }],
    });
    await crash();

    await open();
    expect(banner()!.textContent).toContain('«Remera»');
    expect(controls().name.value).toBe('');
    await recover();

    expect(banner()).toBeNull();
    expect(controls().type.value).toBe(ProductType.ESTAMPADO);
    expect(controls().name.value).toBe('Remera');
    expect(controls().categoryIds.value).toEqual(['cat-9']);
    expect(controls().characteristics.value).toEqual(characteristics as never);
    expect(controls().supplyLines.value[0]).toEqual(
      jasmine.objectContaining({ supplyId: 'sup-2', quantity: 2, fixed: true }),
    );
    expect(fixture.componentInstance.hasUnsavedChanges()).toBeTrue();
  });

  it('el precio fijo no vuelve a «Calculado»', async () => {
    await open(product);
    fixture.componentInstance.form!.onFormFieldEdit();
    pricing().applyManualUnitPrice(25_000);
    const process = controls().suggestedPrice.value;
    expect(process).toBeGreaterThan(0);
    await crash();

    await open(product);
    await recover();
    expect(pricing().fixedPriceMode).toBeTrue();
    expect(controls().suggestedPrice.value).toBe(process);
    expect(pricing().manualUnitPrice).toBe(25_000);
  });

  it('un combo conserva sus piezas', async () => {
    const components = [{ productId: 'prod-7', quantity: 3 }];
    await open();
    await edit({ type: ProductType.COMBO, includesPieces: true });
    await edit({ name: 'Combo', components });
    await crash();

    await open();
    await recover();
    expect(controls().type.value).toBe(ProductType.COMBO);
    expect(controls().components.value).toEqual([
      jasmine.objectContaining(components[0]),
    ]);
  });

  it('si el producto cambió, avisa y no pisa lo que no se había tocado', async () => {
    await open(product);
    await edit({ name: 'Taza nueva' });
    await crash();

    const today = {
      ...product,
      stock: 4,
      updatedAt: '2027-01-01T12:00:00.000Z',
    } as Product;
    await open(today);
    expect(banner()!.textContent).toContain('El producto cambió después');
    await recover();
    expect(controls().name.value).toBe('Taza nueva');
    expect(controls().finishedStock.value).toBe(4);
  });

  it('un insumo eliminado se vacía y se nombra', async () => {
    await open(product);
    await edit({ supplyLines: [{ id: 'l1', supplyId: 'sup-2', quantity: 1 }] });
    await crash();

    await open(product, ['sup-1']);
    await recover();
    expect(controls().supplyLines.value[0].supplyId).toBe('');
    expect(fixture.nativeElement.textContent).toContain(
      'Ya no existe en Insumos: Insumo sup-2',
    );
  });

  it('el borrador de un producto no se ofrece en otro', async () => {
    await open(product);
    await edit({ name: 'Taza nueva' });
    await crash();
    await open();
    expect(banner()).toBeNull();
  });

  it('salir por la app lo borra; descartar el ofrecido, también', async () => {
    await open();
    await edit({ name: 'Remera' });
    window.dispatchEvent(new Event('pagehide'));
    expect(keys().length).toBe(1);
    fixture.destroy();
    expect(keys()).toEqual([]);

    await open();
    await edit({ name: 'Remera' });
    await crash();
    await open();
    [...banner()!.querySelectorAll('button')]
      .find((item) => item.textContent!.includes('Descartar'))!
      .click();
    await settle();
    expect(banner()).toBeNull();
    expect(keys()).toEqual([]);
  });

  it('lo recuperado se sigue guardando en el mismo borrador', async () => {
    await open();
    await edit({ name: 'Remera' });
    await crash();
    const before = keys();
    await open();
    await recover();
    await edit({ name: 'Remera azul' });
    window.dispatchEvent(new Event('pagehide'));
    expect(keys()).toEqual(before);
    expect(localStorage.getItem(before[0])).toContain('Remera azul');
  });
});
