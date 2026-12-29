import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideHttpClient } from '@angular/common/http';
import {
  HttpTestingController,
  provideHttpClientTesting,
} from '@angular/common/http/testing';
import { provideRouter } from '@angular/router';
import { ProductType } from '../../../core/models';
import { storeProviders } from '../../../store';
import { ProductFormComponent } from './product-form.component';

describe('ProductFormComponent: Estampado nuevo con característica (§31)', () => {
  let fixture: ComponentFixture<ProductFormComponent>;
  let el: HTMLElement;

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

  async function settle(): Promise<void> {
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  async function open(): Promise<void> {
    fixture = TestBed.createComponent(ProductFormComponent);
    el = fixture.nativeElement;
    fixture.detectChanges();
    TestBed.inject(HttpTestingController)
      .match((request) => request.url.endsWith('/characteristics'))
      .forEach((request) =>
        request.flush([
          {
            id: 'talle',
            name: 'Talle',
            options: [{ id: 'm', label: 'M' }],
            forSupplies: true,
            forProducts: true,
            chosenOnSale: true,
            createdAt: '',
            usedOptionIds: [],
            suppliesCount: 0,
            productsCount: 0,
          },
        ]),
      );
    await settle();
    fixture.componentInstance.facade.form.controls.type.setValue(
      ProductType.ESTAMPADO,
    );
    fixture.componentInstance.onBasicFieldsChange(
      fixture.componentInstance.facade.basicFieldsValue,
    );
    await settle();
  }

  async function click(text: string): Promise<void> {
    const button = [...el.querySelectorAll('button')].find(
      (item) => item.textContent?.trim() === text,
    );
    expect(button).withContext(text).toBeTruthy();
    button!.click();
    await settle();
  }

  async function type(control: string, value: number): Promise<void> {
    const input = el.querySelector(
      `app-order-quote-estampado-prints .line-table__row [data-control="${control}"] input, app-order-quote-estampado-prints .line-table__row input[data-control="${control}"]`,
    ) as HTMLInputElement;
    input.value = String(value);
    input.dispatchEvent(new Event('input'));
    await settle();
  }

  function expectMeasured(): void {
    const form = fixture.componentInstance.facade.form;
    expect(form.controls.prints.value[0]?.widthCm).toBe(20);
    expect(form.controls.prints.value[0]?.lengthCm).toBe(20);
    expect(
      el.querySelector('app-order-quote-estampado-prints summary')?.textContent,
    ).not.toContain('Sin impresos');
    expect(fixture.componentInstance.missingFields).not.toContain(
      'medida del impreso',
    );
  }

  it('medida primero y característica después', async () => {
    await open();
    await type('widthCm', 20);
    await type('lengthCm', 20);
    await click('+ Agregar característica');
    await click('Talle');
    expectMeasured();
  });

  it('característica primero y medida después', async () => {
    await open();
    await click('+ Agregar característica');
    await click('Talle');
    await type('widthCm', 20);
    await type('lengthCm', 20);
    expectMeasured();
  });
});
