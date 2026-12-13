import {
  AfterViewInit,
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { catchError, filter, forkJoin, of, switchMap } from 'rxjs';
import {
  CreateOrderPayload,
  Customer,
  Order,
  Product,
  Quote,
  UpdateOrderPayload,
} from '../core/models';
import { BreakpointService } from '../core/services/breakpoint.service';
import { CustomerCatalogService } from '../core/services/customer-catalog.service';
import { OrdersService } from '../core/services/orders.service';
import { ProductCatalogService } from '../core/services/product-catalog.service';
import { FormDialogShellComponent } from './form-dialog-shell/form-dialog-shell.component';
import { MobileFormShellComponent } from '../components/mobile-form-shell/mobile-form-shell.component';
import { confirmMobileFormDiscard } from '../components/mobile-form-shell/confirm-mobile-form-discard';
import { extractApiErrorMessage } from '../shared/utils/api-error';
import {
  OrderFormComponent,
  OrderFormSavePayload,
} from '../pages/orders/order-form/order-form.component';
import { FormDialogService } from './form-dialog.service';
import { closeDialogOnNavigation } from './unsaved-dialog-guard';

export interface OrderFormDialogData {
  order: Order | null;
  presetCustomerId?: string;
  presetCartLines?: Array<{
    productId: string;
    quantity: number;
    unitPrice: number;
  }>;
  presetQuote?: Quote | null;
}

@Component({
  standalone: true,
  imports: [
    FormDialogShellComponent,
    MobileFormShellComponent,
    OrderFormComponent,
  ],
  template: `
    <app-form-dialog-shell
      [title]="dialogTitle"
      [subtitle]="dialogSubtitle"
      size="xl"
      [footerBar]="true"
      [stickyHeader]="true"
      (close)="cancel()"
    >
      @if (isMobile()) {
        <db-mobile-form-shell
          [title]="dialogTitle"
          [discardEntityLabel]="order ? 'los cambios' : 'el pedido'"
          [isDirty]="!!form?.hasUnsavedChanges()"
          (close)="forceClose()"
        >
          <app-order-form
            [order]="order"
            [presetQuote]="presetQuote"
            [customers]="customers"
            [products]="products"
            [presetCustomerId]="presetCustomerId"
            [presetCartLines]="presetCartLines"
            [loading]="loading"
            [error]="error"
            (save)="save($event)"
            (cancel)="cancel()"
            (customerCreated)="onCustomerCreated($event)"
            (uiMetaChange)="onFormUiMeta()"
          />
        </db-mobile-form-shell>
      } @else {
        <app-order-form
          [order]="order"
          [presetQuote]="presetQuote"
          [customers]="customers"
          [products]="products"
          [presetCustomerId]="presetCustomerId"
          [presetCartLines]="presetCartLines"
          [loading]="loading"
          [error]="error"
          (save)="save($event)"
          (cancel)="cancel()"
          (customerCreated)="onCustomerCreated($event)"
          (uiMetaChange)="onFormUiMeta()"
        />
      }
    </app-form-dialog-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderFormDialogComponent implements OnInit, AfterViewInit {
  private readonly ordersService = inject(OrdersService);
  private readonly customerCatalog = inject(CustomerCatalogService);
  private readonly productCatalog = inject(ProductCatalogService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly breakpoint = inject(BreakpointService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(DialogRef<Order>);
  private readonly data = inject<OrderFormDialogData>(DIALOG_DATA);

  @ViewChild(OrderFormComponent) form?: OrderFormComponent;
  @ViewChild(MobileFormShellComponent)
  private mobileShell?: MobileFormShellComponent;

  readonly isMobile = this.breakpoint.isMobile;

  order: Order | null = null;
  presetQuote: Quote | null = null;
  presetCustomerId = '';
  presetCartLines: NonNullable<OrderFormDialogData['presetCartLines']> = [];
  customers: Customer[] = [];
  products: Product[] = [];
  loading = false;
  error = '';
  formSubtitle = '';
  private closing = false;
  private confirmingDiscard = false;

  constructor() {
    closeDialogOnNavigation(
      () => !this.closing && !!this.form?.hasUnsavedChanges(),
      this.data.order ? 'los cambios' : 'el pedido',
      () => this.forceClose(),
    );
  }

  get dialogTitle(): string {
    if (this.presetQuote) return 'Generar pedido';
    return this.order ? 'Editar pedido' : 'Nuevo pedido';
  }

  get dialogSubtitle(): string {
    if (this.isMobile()) return '';
    return (
      this.formSubtitle ||
      this.form?.modalSubtitle ||
      'Podés mezclar servicios en el mismo pedido. Cada línea genera tareas en la cola de trabajo.'
    );
  }

  ngOnInit(): void {
    this.order = this.data.order;
    this.presetQuote = this.data.presetQuote ?? null;
    this.presetCustomerId = this.data.presetCustomerId ?? '';
    this.presetCartLines = this.data.presetCartLines ?? [];
    this.resetState();
    this.loadCatalogs();
    this.dialogRef.disableClose = true;
    this.dialogRef.backdropClick
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(() => this.cancel());
    this.dialogRef.keydownEvents
      .pipe(
        filter((event) => event.key === 'Escape'),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        event.preventDefault();
        this.cancel();
      });
  }

  ngAfterViewInit(): void {
    this.onFormUiMeta();
  }

  onFormUiMeta(): void {
    this.formSubtitle = this.form?.modalSubtitle ?? this.formSubtitle;
    this.cdr.markForCheck();
  }

  save(data: OrderFormSavePayload): void {
    this.loading = true;
    this.error = '';
    this.cdr.markForCheck();

    const isCreate = !this.order;
    const deposit = isCreate ? this.form?.getInitialDeposit() ?? null : null;
    let depositError = '';

    const request = this.order
      ? this.ordersService.updateOrder(
          this.order.id,
          data as UpdateOrderPayload,
        )
      : this.ordersService.createOrder(data as CreateOrderPayload).pipe(
          switchMap((created) => {
            if (!deposit) return of(created);
            return this.ordersService.addPayment(created.id, deposit).pipe(
              catchError((err) => {
                depositError = extractApiErrorMessage(
                  err,
                  'No se pudo registrar el pago',
                );
                return of(created);
              }),
            );
          }),
        );

    request.subscribe({
      next: (saved) => {
        this.loading = false;
        this.closing = true;
        this.dialogRef.close(saved);
        if (depositError) {
          this.formDialogs
            .openConfirm({
              title: 'Pedido creado, pero la seña no se registró',
              message: depositError,
              confirmLabel: 'Entendido',
              alertOnly: true,
            })
            .subscribe();
        }
      },
      error: (err) => {
        this.loading = false;
        this.error = extractApiErrorMessage(err, 'Error al guardar el pedido');
        this.cdr.markForCheck();
      },
    });
  }

  forceClose(): void {
    if (this.closing) return;
    this.closing = true;
    this.dialogRef.close();
  }

  cancel(): void {
    if (this.closing || this.confirmingDiscard) return;

    if (this.isMobile() && this.mobileShell) {
      this.mobileShell.requestClose();
      return;
    }

    this.confirmingDiscard = true;
    confirmMobileFormDiscard(this.formDialogs, {
      hasChanges: !!this.form?.hasUnsavedChanges(),
      entityLabel: this.order ? 'los cambios' : 'el pedido',
    }).subscribe((confirmed) => {
      this.confirmingDiscard = false;
      if (confirmed) this.forceClose();
    });
  }

  onCustomerCreated(customer: Customer): void {
    this.customerCatalog.upsert(customer);
    const exists = this.customers.some((item) => item.id === customer.id);
    this.customers = exists
      ? this.customers.map((item) =>
          item.id === customer.id ? customer : item,
        )
      : [...this.customers, customer].sort((a, b) =>
          a.name.localeCompare(b.name, 'es'),
        );
    this.cdr.markForCheck();
  }

  private loadCatalogs(): void {
    forkJoin({
      customers: this.customerCatalog.getCustomers(),
      // refresh: el stock reservado por otros pedidos cambia seguido.
      products: this.productCatalog.getAllProducts(true),
    }).subscribe({
      next: ({ customers, products }) => {
        this.customers = customers;
        this.products = products;
        this.cdr.markForCheck();
        void Promise.resolve().then(() => this.onFormUiMeta());
      },
    });
  }

  private resetState(): void {
    this.loading = false;
    this.error = '';
    this.cdr.markForCheck();
  }
}
