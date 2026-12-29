import { ChangeDetectionStrategy, Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Subject } from 'rxjs';
import { provideRouter } from '@angular/router';
import {
  CreateRetailSalePayload,
  LineCharacteristic,
  Product,
} from '../../../core/models';
import { BreakpointService } from '../../../core/services/breakpoint.service';
import { SaleCartService } from '../../../core/services/sale-cart.service';
import { SettingsService } from '../../../core/services/settings.service';
import { FormDialogService } from '../../../modals/form-dialog.service';
import { SaleFormComponent } from './sale-form.component';

describe('SaleFormComponent: comisión del cobro (E149)', () => {
  const product = {
    id: 'p1',
    name: 'Producto',
    price: 9000,
    published: true,
    stock: 5,
    images: [],
    components: [],
  } as unknown as Product;
  let fixture: ComponentFixture<SaleFormComponent>;
  let component: SaleFormComponent;
  let saved: CreateRetailSalePayload[];

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BreakpointService, useValue: { isMobile: () => false } },
        { provide: SettingsService, useValue: { peekGeneralSettings: () => null } },
        { provide: FormDialogService, useValue: {} },
      ],
    });
    TestBed.inject(SaleCartService).addProduct(product);
    fixture = TestBed.createComponent(SaleFormComponent);
    component = fixture.componentInstance;
    fixture.componentRef.setInput('products', [product]);
    fixture.componentRef.setInput('stockByProductId', {
      p1: { physical: 5, reserved: 0, available: 5 },
    });
    saved = [];
    component.save.subscribe((payload) => saved.push(payload));
    fixture.detectChanges();
  });

  it('el carrito muestra el stock cuando los productos llegan después', () => {
    fixture.componentRef.setInput('products', []);
    fixture.componentRef.setInput('stockByProductId', {});
    fixture.detectChanges();
    const text = (): string =>
      fixture.nativeElement.textContent.replace(/\s+/g, ' ');
    expect(text()).toContain('quedan 0');

    fixture.componentRef.setInput('products', [product]);
    fixture.componentRef.setInput('stockByProductId', {
      p1: { physical: 5, reserved: 0, available: 5 },
    });
    fixture.detectChanges();

    expect(text()).toContain('quedan 5');
    const plus = fixture.nativeElement.querySelector('[aria-label="Sumar uno"]');
    expect(plus.disabled).toBeFalse();
  });

  it('avisa y no deja cobrar si supera el total', () => {
    component.onFeeInput(99999);
    fixture.detectChanges();

    expect(component.canCloseSale).toBeFalse();
    expect(component.closeSaleMissingItems.map((item) => item.key)).toEqual(['fee']);
    expect((fixture.nativeElement as HTMLElement).textContent).toContain(
      'La comisión no puede superar el total de la venta',
    );
    component.closeSale();
    expect(saved).toEqual([]);
  });

  it('no acepta una comisión negativa', () => {
    component.onFeeInput(-1);

    expect(component.feeErrorMessage).toBe('La comisión no puede ser negativa');
    expect(component.canCloseSale).toBeFalse();
  });

  it('acepta una comisión igual al total', () => {
    component.onFeeInput(9000);

    expect(component.feeErrorMessage).toBe('');
    expect(component.canCloseSale).toBeTrue();
    component.closeSale();
    expect(saved.map((payload) => payload.fee)).toEqual([9000]);
  });
});

@Component({
  standalone: true,
  imports: [SaleFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: '<app-sale-form [products]="products" />',
})
class OnPushHostComponent {
  readonly products = [
    {
      id: 'v1',
      name: 'Remera',
      price: 9000,
      published: true,
      stock: 5,
      images: [],
      components: [],
      characteristics: [
        { characteristicId: 'talle', optionIds: ['m'], separatesStock: false },
      ],
    } as unknown as Product,
  ];
}

// «Nueva venta» es OnPush: nada de afuera avisa que el carrito cambió.
describe('SaleFormComponent: el carrito se repinta al elegir opciones', () => {
  it('muestra la línea agregada desde el diálogo', () => {
    const chosen = new Subject<LineCharacteristic[]>();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([]),
        { provide: BreakpointService, useValue: { isMobile: () => false } },
        { provide: SettingsService, useValue: { peekGeneralSettings: () => null } },
        { provide: FormDialogService, useValue: { openVariantChoose: () => chosen } },
      ],
    });
    TestBed.inject(SaleCartService).clear();
    const fixture = TestBed.createComponent(OnPushHostComponent);
    fixture.detectChanges();
    const form: SaleFormComponent =
      fixture.debugElement.children[0].componentInstance;
    const host = fixture.nativeElement as HTMLElement;

    form.addProductFromSearch(fixture.componentInstance.products[0]);
    chosen.next([{ characteristicId: 'talle', optionId: 'm', label: 'M' }]);
    fixture.detectChanges();

    expect(host.querySelector('.cart-line__text')?.textContent).toContain('M');
  });
});
