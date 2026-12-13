import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  OnInit,
  ViewChild,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { DIALOG_DATA, DialogRef } from '@angular/cdk/dialog';
import { filter } from 'rxjs';
import {
  CreateCustomerPayload,
  Customer,
  UpdateCustomerPayload,
} from '../core/models';
import { BreakpointService } from '../core/services/breakpoint.service';
import { CustomerCatalogService } from '../core/services/customer-catalog.service';
import { CustomersService } from '../core/services/customers.service';
import { FormDialogShellComponent } from './form-dialog-shell/form-dialog-shell.component';
import { MobileFormShellComponent } from '../components/mobile-form-shell/mobile-form-shell.component';
import { confirmMobileFormDiscard } from '../components/mobile-form-shell/confirm-mobile-form-discard';
import type { MobileDockAction } from '../components/mobile-dock/mobile-dock.component';
import { extractApiErrorMessage } from '../shared/utils/api-error';
import { CustomerFormComponent } from '../pages/customers/customer-form/customer-form.component';
import { FormDialogService } from './form-dialog.service';
import { closeDialogOnNavigation } from './unsaved-dialog-guard';

export interface CustomerFormDialogData {
  customer: Customer | null;
}

@Component({
  standalone: true,
  imports: [
    FormDialogShellComponent,
    MobileFormShellComponent,
    CustomerFormComponent,
  ],
  template: `
    <app-form-dialog-shell
      [title]="customer ? 'Editar cliente' : 'Nuevo cliente'"
      [subtitle]="isMobile() ? '' : 'Los campos con * son obligatorios'"
      size="ml"
      [footerBar]="true"
      (close)="cancel()"
    >
      @if (isMobile()) {
        <db-mobile-form-shell
          [title]="customer ? 'Editar cliente' : 'Nuevo cliente'"
          [dockActions]="mobileDockActions"
          [dockSecondaryFixed]="true"
          discardEntityLabel="el cliente"
          [isDirty]="!!customerForm?.hasUnsavedChanges()"
          (close)="forceClose()"
          (dockAction)="onMobileDockAction($event)"
        >
          @if (savedNotice) {
            <p class="customer-saved" role="status">{{ savedNotice }}</p>
          }
          <app-customer-form
            #customerForm
            [customer]="customer"
            [loading]="loading"
            [error]="error"
            [hideFooter]="true"
            (save)="save($event)"
            (cancel)="cancel()"
          />
          @if (
            customerForm &&
            !customerForm.canSubmit &&
            customerForm.submitMissingLabel
          ) {
            <p dockHint role="status">{{ customerForm.submitMissingLabel }}</p>
          }
        </db-mobile-form-shell>
      } @else {
        @if (savedNotice) {
          <p class="customer-saved" role="status">{{ savedNotice }}</p>
        }
        <app-customer-form
          [customer]="customer"
          [loading]="loading"
          [error]="error"
          (save)="save($event)"
          (cancel)="cancel()"
        />
      }
    </app-form-dialog-shell>
  `,
  changeDetection: ChangeDetectionStrategy.OnPush,
  styleUrl: './customer-form-dialog.component.scss',
})
export class CustomerFormDialogComponent implements OnInit {
  private readonly customersService = inject(CustomersService);
  private readonly customerCatalog = inject(CustomerCatalogService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly breakpoint = inject(BreakpointService);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(DialogRef<Customer>);
  private readonly data = inject<CustomerFormDialogData>(DIALOG_DATA);

  @ViewChild('customerForm') customerForm?: CustomerFormComponent;
  @ViewChild(MobileFormShellComponent)
  private mobileShell?: MobileFormShellComponent;

  readonly isMobile = this.breakpoint.isMobile;

  customer: Customer | null = null;
  loading = false;
  error = '';
  savedNotice = '';
  private closing = false;
  private confirmingDiscard = false;

  constructor() {
    closeDialogOnNavigation(
      () => !this.closing && !!this.customerForm?.hasUnsavedChanges(),
      'el cliente',
      () => this.forceClose(),
    );
  }

  get mobileDockActions(): MobileDockAction[] {
    const form = this.customerForm;
    return [
      {
        id: 'cancel',
        label: 'Cancelar',
        kind: 'secondary',
        disabled: this.loading,
      },
      {
        id: 'save',
        label: this.loading
          ? 'Guardando...'
          : this.customer
            ? 'Guardar'
            : 'Crear cliente',
        kind: 'primary',
        disabled: this.loading || !(form?.canSubmit ?? false),
        loading: this.loading,
      },
    ];
  }

  @HostListener('input')
  @HostListener('change')
  onFormEdit(): void {
    this.cdr.markForCheck();
  }

  ngOnInit(): void {
    this.customer = this.data.customer;
    this.resetState();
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

  onMobileDockAction(id: string): void {
    if (id === 'cancel') {
      this.cancel();
      return;
    }
    if (id === 'save') {
      this.customerForm?.onSubmit();
    }
  }

  save(data: CreateCustomerPayload): void {
    this.loading = true;
    this.error = '';
    this.cdr.markForCheck();

    const request = this.customer
      ? this.customersService.updateCustomer(
          this.customer.id,
          data as UpdateCustomerPayload,
        )
      : this.customersService.createCustomer(data);

    request.subscribe({
      next: (saved) => {
        this.loading = false;
        this.closing = true;
        this.customerCatalog.upsert(saved);
        if (!this.customer) {
          this.savedNotice = `Cliente ${saved.name} creado`;
          this.cdr.markForCheck();
          setTimeout(() => this.dialogRef.close(saved), 700);
          return;
        }
        this.dialogRef.close(saved);
      },
      error: (err) => {
        this.loading = false;
        this.error = extractApiErrorMessage(err, 'Error al guardar el cliente');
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
      hasChanges: !!this.customerForm?.hasUnsavedChanges(),
      entityLabel: 'el cliente',
    }).subscribe((confirmed) => {
      this.confirmingDiscard = false;
      if (confirmed) this.forceClose();
    });
  }

  private resetState(): void {
    this.loading = false;
    this.error = '';
    this.cdr.markForCheck();
  }
}
