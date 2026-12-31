import { EventEmitter } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Product } from '../../core/models';
import { TiendanubeAction } from '../../core/services/tiendanube-publication.service';
import { ProductCardComponent } from './product-card.component';

describe('ProductCardComponent', () => {
  function render(
    partial: Partial<Product>,
    inputs: Partial<ProductCardComponent> = {},
  ) {
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    const fixture = TestBed.createComponent(ProductCardComponent);
    fixture.componentInstance.product = {
      id: 'p1',
      name: 'Taza',
      type: 'FDM',
      images: [],
      categoryIds: [],
      price: 9000,
      cost: 5670,
      updatedAt: new Date().toISOString(),
      ...partial,
    } as unknown as Product;
    fixture.componentInstance.categories = [];
    Object.assign(fixture.componentInstance, inputs);
    fixture.detectChanges();
    return fixture.nativeElement as HTMLElement;
  }

  it('muestra el margen total sobre el costo total', () => {
    const el = render({});
    expect(el.querySelector('.product-card__margin-label')?.textContent).toContain('Margen total');
    const value = el.querySelector('.product-card__margin-value');
    expect(value?.textContent?.trim()).toBe('59%');
    expect(value?.classList).toContain('product-card__margin-value--ok');
  });

  it('marca en rojo el margen total negativo', () => {
    const el = render({ price: 4000 });
    const value = el.querySelector('.product-card__margin-value');
    expect(value?.textContent?.trim()).toBe('-29%');
    expect(value?.classList).toContain('product-card__margin-value--low');
  });

  it('deja neutro el margen total en 0', () => {
    const el = render({ price: 5670 });
    const value = el.querySelector('.product-card__margin-value');
    expect(value?.classList).not.toContain('product-card__margin-value--ok');
    expect(value?.classList).not.toContain('product-card__margin-value--low');
  });

  const menuButtons = (el: HTMLElement) =>
    Array.from(
      el.querySelectorAll<HTMLButtonElement>('.row-menu__panel button'),
    );

  it('sin Tiendanube no muestra etiqueta ni acciones de la tienda', () => {
    const el = render({});
    expect(el.querySelector('app-tiendanube-tag')).toBeNull();
    expect(el.textContent).not.toContain('Tiendanube');
  });

  it('marca como oculto el producto oculto en la tienda', () => {
    const el = render({}, { tiendanubePublished: false });
    expect(el.querySelector('app-tiendanube-tag')?.textContent?.trim()).toBe(
      'Tiendanube · oculto',
    );
  });

  it('emite la acción de Tiendanube desde el menú', () => {
    const emitted: string[] = [];
    const tiendanubeAction = new EventEmitter<TiendanubeAction>();
    tiendanubeAction.subscribe((action) => emitted.push(action));
    const el = render(
      {},
      {
        tiendanubeActions: [
          { action: 'unpublish', label: 'Despublicar de Tiendanube' },
        ],
        tiendanubeAction,
        menuOpen: true,
      },
    );
    const button = menuButtons(el).find((b) =>
      b.textContent?.includes('Despublicar de Tiendanube'),
    );
    button!.click();
    expect(emitted).toEqual(['unpublish']);
  });

  it('deshabilita las acciones y muestra el progreso mientras corre', () => {
    const el = render(
      {},
      {
        tiendanubeActions: [
          { action: 'update', label: 'Actualizar en Tiendanube' },
        ],
        tiendanubeBusy: {
          productId: 'p1',
          action: 'update',
          label: 'Actualizando…',
        },
        menuOpen: true,
      },
    );
    const button = menuButtons(el).find((b) =>
      b.textContent?.includes('Actualizando…'),
    );
    expect(button?.disabled).toBeTrue();
  });
});
