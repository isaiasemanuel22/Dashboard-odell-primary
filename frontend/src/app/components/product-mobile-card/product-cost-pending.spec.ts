import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Product, ProductType } from '../../core/models';
import { ProductCardComponent } from '../product-card/product-card.component';
import { ProductMobileCardComponent } from './product-mobile-card.component';

describe('Etiqueta «Falta completar costo» (§29.6)', () => {
  const product = (costPending: boolean) =>
    ({
      id: 'prod-1',
      name: 'Cuadro',
      type: ProductType.ESTAMPADO,
      categoryIds: [],
      images: [],
      components: [],
      prints: [],
      price: 5000,
      cost: costPending ? 0 : 1000,
      profit: 0,
      stock: 0,
      costPending,
      updatedAt: '2026-12-28T00:00:00Z',
    }) as unknown as Product;

  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
  });

  for (const [name, component] of [
    ['escritorio', ProductCardComponent],
    ['mobile', ProductMobileCardComponent],
  ] as const) {
    const render = (costPending: boolean): HTMLElement => {
      const fixture = TestBed.createComponent<object>(component);
      fixture.componentRef.setInput('product', product(costPending));
      fixture.componentRef.setInput('categories', []);
      fixture.detectChanges();
      return fixture.nativeElement;
    };

    it(`${name}: con costo pendiente avisa y no muestra margen`, () => {
      const el = render(true);
      expect(el.textContent).toContain('Falta completar costo');
      expect(el.querySelector('[role="meter"]')).toBeNull();
    });

    it(`${name}: con costo cargado no avisa`, () => {
      const el = render(false);
      expect(el.textContent).not.toContain('Falta completar costo');
      expect(el.querySelector('[role="meter"]')).not.toBeNull();
    });
  }
});
