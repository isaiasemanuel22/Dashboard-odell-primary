import { TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { Product, ProductType } from '../../../core/models';
import { storeProviders } from '../../../store';
import { ProductFormComponent } from './product-form.component';

describe('ProductFormComponent con un producto traído de la tienda (§29.6)', () => {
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

  // Sin categoría, material, gramos ni horas.
  const imported = (type: ProductType) =>
    ({
      id: 'prod-1',
      name: 'Traído',
      type,
      price: 5000,
      cost: 0,
      profit: 0,
      stock: 0,
      images: [],
      costPending: true,
    }) as unknown as Product;

  const missingFor = (type: ProductType): string[] => {
    const fixture = TestBed.createComponent(ProductFormComponent);
    fixture.componentRef.setInput('product', imported(type));
    fixture.detectChanges();
    return fixture.componentInstance.missingFields;
  };

  it('sin costo no muestra un «Calculado» y explica por qué no guarda', () => {
    const fixture = TestBed.createComponent(ProductFormComponent);
    fixture.componentRef.setInput('product', imported(ProductType.FDM));
    fixture.detectChanges();
    const content: string = fixture.nativeElement.textContent;

    expect(content).toContain('Sin precio calculado aún');
    expect(content).not.toMatch(/Calculado\s+\$/);
    expect(content).toContain('hay que completar el producto');
  });

  it('FDM abre y pide categoría y gramos', () => {
    const missing = missingFor(ProductType.FDM);
    expect(missing).toContain('categoría');
    expect(missing).toContain('gramos');
  });

  it('resina abre y pide material', () => {
    const missing = missingFor(ProductType.RESINA);
    expect(missing).toContain('mililitros de resina');
    expect(missing).toContain('tipo de resina');
  });

  it('estampado abre y pide lo que falta', () => {
    const missing = missingFor(ProductType.ESTAMPADO);
    expect(missing).toContain('categoría');
    expect(missing.length).toBeGreaterThan(1);
  });
});
