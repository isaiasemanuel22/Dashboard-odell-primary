import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Product, ProductType } from '../../../core/models';
import { buildProductDuplicatePayload } from '../../../shared/utils/product-duplicate.util';
import { storeProviders } from '../../../store';
import { ProductFormComponent } from './product-form.component';

const variants = {
  characteristics: [
    { characteristicId: 'talle', optionIds: ['s', 'm'], separatesStock: true },
  ],
  variantStock: [
    { options: [{ characteristicId: 'talle', optionId: 'm' }], quantity: 2 },
  ],
  variantPrices: [
    {
      options: [{ characteristicId: 'talle', optionIds: ['m'] }],
      price: 6000,
    },
  ],
};

const product = {
  id: 'prod-1',
  name: 'Remera',
  type: ProductType.FDM,
  price: 5000,
  cost: 1000,
  profit: 4000,
  stock: 2,
  size: '',
  images: [],
  attachments: [],
  categoryIds: ['cat-1'],
  published: true,
  components: [],
  grams: 10,
  printTimeHours: 1,
  workTimeHours: 0,
  filamentType: 'PLA',
  ...variants,
} as unknown as Product;

describe('ProductFormComponent con características (§31)', () => {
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
  });

  function open() {
    const fixture = TestBed.createComponent(ProductFormComponent);
    fixture.componentRef.setInput('product', product);
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .match((request) => request.url.endsWith('/characteristics'))
      .forEach((request) =>
        request.flush([
          {
            id: 'talle',
            name: 'Talle',
            options: [
              { id: 's', label: 'S' },
              { id: 'm', label: 'M' },
            ],
            forSupplies: true,
            forProducts: true,
            chosenOnSale: true,
            createdAt: '',
            usedOptionIds: [],
            suppliesCount: 0,
            productsCount: 1,
          },
        ]),
      );
    fixture.detectChanges();
    return { fixture, form: fixture.componentInstance };
  }

  it('al editar conserva todo y no cuenta como cambio', async () => {
    const { form, fixture } = open();
    let saved: Record<string, unknown> | undefined;
    form.save.subscribe((payload) => (saved = payload as never));

    expect(form.hasUnsavedChanges()).toBeFalse();
    expect(fixture.nativeElement.textContent).toContain('Se suma de las opciones');
    expect(fixture.nativeElement.textContent).toContain(
      'Precio unitario (los demás)',
    );
    await form.onSubmit();

    expect(saved?.['characteristics']).toEqual(variants.characteristics);
    expect(saved?.['variantStock']).toEqual(variants.variantStock);
    expect(saved?.['variantPrices']).toEqual(variants.variantPrices);
    expect(saved?.['stock']).toBe(2);
  });

  it('un cambio en las características avisa que falta guardar', () => {
    const { form } = open();
    form.facade.form.controls.variantPrices.setValue([]);
    expect(form.hasUnsavedChanges()).toBeTrue();
  });

  it('una característica sin opciones queda como faltante', () => {
    const { form } = open();
    form.facade.form.controls.characteristics.setValue([
      { characteristicId: 'color', optionIds: [], separatesStock: true },
    ]);
    expect(form.missingFields).toContain('opciones de color');
  });

  it('al duplicar copia opciones y precios, sin stock', () => {
    const copy = buildProductDuplicatePayload(product);
    expect(copy.characteristics).toEqual(variants.characteristics);
    expect(copy.variantPrices).toEqual(variants.variantPrices);
    expect(copy.variantStock).toEqual([]);
    expect(copy.stock).toBe(0);
  });
});
