import { provideHttpClient } from '@angular/common/http';
import { provideHttpClientTesting } from '@angular/common/http/testing';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { provideStore } from '@ngrx/store';
import { of, throwError } from 'rxjs';
import { CreateOrderPaymentPayload, Order } from '../core/models';
import { OrdersService } from '../core/services/orders.service';
import { OrderFormComponent } from '../pages/orders/order-form/order-form.component';
import { FormDialogService } from './form-dialog.service';
import { OrderFormDialogComponent } from './order-form-dialog.component';

describe('OrderFormDialogComponent: seña al crear un pedido', () => {
  const created = { id: 'o1', total: 10000 } as unknown as Order;
  const deposit = { amount: 15000, deposit: true } as CreateOrderPaymentPayload;
  let component: OrderFormDialogComponent;
  let orders: jasmine.SpyObj<OrdersService>;
  let dialogs: jasmine.SpyObj<FormDialogService>;
  let dialogRef: jasmine.SpyObj<DialogRef<Order>>;

  beforeEach(() => {
    orders = jasmine.createSpyObj<OrdersService>('OrdersService', [
      'createOrder',
      'addPayment',
    ]);
    dialogs = jasmine.createSpyObj<FormDialogService>('FormDialogService', [
      'openConfirm',
    ]);
    dialogs.openConfirm.and.returnValue(of(true));
    dialogRef = jasmine.createSpyObj<DialogRef<Order>>('DialogRef', ['close']);
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideStore({}),
        { provide: OrdersService, useValue: orders },
        { provide: FormDialogService, useValue: dialogs },
        { provide: DialogRef, useValue: dialogRef },
        { provide: DIALOG_DATA, useValue: { order: null } },
      ],
    });
    component = TestBed.createComponent(
      OrderFormDialogComponent,
    ).componentInstance;
    component.form = {
      getInitialDeposit: () => deposit,
    } as unknown as OrderFormComponent;
    orders.createOrder.and.returnValue(of(created));
  });

  it('si el backend rechaza la seña, avisa con el motivo', () => {
    orders.addPayment.and.returnValue(
      throwError(() => ({
        error: { message: 'El monto supera el saldo pendiente' },
      })),
    );

    component.save({} as never);

    expect(dialogRef.close).toHaveBeenCalledWith(created);
    expect(dialogs.openConfirm).toHaveBeenCalledWith(
      jasmine.objectContaining({
        title: 'Pedido creado, pero la seña no se registró',
        message: 'El monto supera el saldo pendiente',
        alertOnly: true,
      }),
    );
  });

  it('con la seña registrada no avisa nada', () => {
    orders.addPayment.and.returnValue(of(created));

    component.save({} as never);

    expect(orders.addPayment).toHaveBeenCalledWith('o1', deposit);
    expect(dialogRef.close).toHaveBeenCalledWith(created);
    expect(dialogs.openConfirm).not.toHaveBeenCalled();
  });
});

describe('OrderFormComponent: seña mayor al total', () => {
  let form: OrderFormComponent;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([]),
        provideStore({}),
      ],
    });
    form = TestBed.createComponent(OrderFormComponent).componentInstance;
    spyOnProperty(form, 'total').and.returnValue(10000);
  });

  it('no deja crear el pedido con una seña mayor al total', () => {
    form.onDepositAmountChange(15000);
    expect(form.submitMissing.some((m) => m.startsWith('una seña'))).toBeTrue();
  });

  it('una seña igual al total es válida', () => {
    form.onDepositAmountChange(10000);
    expect(form.submitMissing.some((m) => m.startsWith('una seña'))).toBeFalse();
  });
});
