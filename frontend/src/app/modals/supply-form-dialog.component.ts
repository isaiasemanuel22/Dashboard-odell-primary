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
import { Router } from '@angular/router';
import { filter } from 'rxjs';
import { Supply, SupplyBatchPayload, SupplyCategory } from '../core/models';
import { SuppliesService } from '../core/services/settings.service';
import { BreakpointService } from '../core/services/breakpoint.service';
import { FormDialogShellComponent } from './form-dialog-shell/form-dialog-shell.component';
import { MobileFormShellComponent } from '../components/mobile-form-shell/mobile-form-shell.component';
import { confirmMobileFormDiscard } from '../components/mobile-form-shell/confirm-mobile-form-discard';
import type { MobileDockAction } from '../components/mobile-dock/mobile-dock.component';
import { extractApiErrorMessage } from '../shared/utils/api-error';
import { supplyDisplayName } from '../shared/utils/supply-name.util';
import { SupplyFormComponent } from '../pages/supplies/supply-form/supply-form.component';
import { FormDialogService } from './form-dialog.service';
import { closeDialogOnNavigation } from './unsaved-dialog-guard';

export interface SupplyFormDialogData {
  supply: Supply | null;
  defaultCategory?: SupplyCategory;
}

@Component({
  standalone: true,
  imports: [
    FormDialogShellComponent,
    MobileFormShellComponent,
    SupplyFormComponent,
  ],
  template: `
    <app-form-dialog-shell
      [title]="supply ? 'Editar insumo' : 'Nuevo insumo'"
      size="md"
      (close)="cancel()"
    >
      @if (isMobile()) {
        <db-mobile-form-shell
          [title]="supply ? 'Editar insumo' : 'Nuevo insumo'"
          [showHeader]="false"
          [dockActions]="mobileDockActions"
          [dockSecondaryFixed]="true"
          discardEntityLabel="el insumo"
          [isDirty]="!!supplyForm?.hasUnsavedChanges()"
          (close)="forceClose()"
          (dockAction)="onMobileDockAction($event)"
        >
          <app-supply-form
            #supplyForm
            [supply]="supply"
            [defaultCategory]="defaultCategory"
            [loading]="loading"
            [error]="error"
            [hideFooter]="true"
            (save)="save($event)"
            (saveBatch)="saveBatch($event)"
            (cancel)="cancel()"
          />
          @if (supply) {
            <div class="supply-form-dialog-m-actions">
              <button
                type="button"
                class="m-sheet-action"
                [disabled]="loading || deleting"
                (click)="openPurchase()"
              >
                Registrar compra
              </button>
              <button
                type="button"
                class="m-sheet-action m-sheet-action--danger"
                [disabled]="loading || deleting"
                (click)="deleteSupply()"
              >
                Eliminar
              </button>
            </div>
          }
          @if (supplyForm && !supplyForm.canSubmit && supplyForm.submitMissingLabel) {
            <p dockHint role="status">{{ supplyForm.submitMissingLabel }}</p>
          }
        </db-mobile-form-shell>
      } @else {
        <app-supply-form
          [supply]="supply"
          [defaultCategory]="defaultCategory"
          [loading]="loading"
          [error]="error"
          (save)="save($event)"
          (saveBatch)="saveBatch($event)"
          (cancel)="cancel()"
        />
      }
    </app-form-dialog-shell>
  `,
  styles: [
    `
      .supply-form-dialog-m-actions {
        display: flex;
        flex-direction: column;
        gap: 0;
        margin: 8px 0 12px;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SupplyFormDialogComponent implements OnInit {
  private readonly suppliesService = inject(SuppliesService);
  private readonly breakpoint = inject(BreakpointService);
  private readonly formDialogs = inject(FormDialogService);
  private readonly router = inject(Router);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly dialogRef = inject(DialogRef<Supply | { deleted: true }>);
  private readonly data = inject<SupplyFormDialogData>(DIALOG_DATA);

  @ViewChild('supplyForm') supplyForm?: SupplyFormComponent;
  @ViewChild(MobileFormShellComponent)
  private mobileShell?: MobileFormShellComponent;

  readonly isMobile = this.breakpoint.isMobile;

  supply: Supply | null = null;
  defaultCategory?: SupplyCategory;
  loading = false;
  deleting = false;
  error = '';
  private closing = false;
  private confirmingDiscard = false;

  constructor() {
    closeDialogOnNavigation(
      () => !this.closing && !!this.supplyForm?.hasUnsavedChanges(),
      'el insumo',
      () => this.forceClose(),
    );
  }

  get mobileDockActions(): MobileDockAction[] {
    const form = this.supplyForm;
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
          : (form?.submitLabel ?? (this.supply ? 'Guardar' : 'Crear insumo')),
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
    this.supply = this.data.supply;
    this.defaultCategory = this.data.defaultCategory;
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
      this.supplyForm?.onSubmit();
    }
  }

  /** Misma navegación que «Registrar compra» en la lista desktop de insumos. */
  openPurchase(): void {
    if (!this.supply || this.closing) return;
    this.closing = true;
    this.dialogRef.close();
    void this.router.navigate(['/billetera'], { queryParams: { compra: '1' } });
  }

  /** Misma confirmación y servicio (NgRx) que `SuppliesComponent.deleteSupply`. */
  deleteSupply(): void {
    if (!this.supply || this.deleting || this.closing) return;
    const supply = this.supply;
    this.formDialogs
      .openConfirm({
        title: 'Eliminar insumo',
        message: `¿Eliminar "${supplyDisplayName(supply)}"?`,
        confirmLabel: 'Eliminar',
        confirmVariant: 'delete',
      })
      .subscribe((confirmed) => {
        if (!confirmed) return;
        this.deleting = true;
        this.cdr.markForCheck();
        this.suppliesService.deleteSupply(supply.id).subscribe({
          next: () => {
            this.deleting = false;
            this.closing = true;
            this.dialogRef.close({ deleted: true });
          },
          error: (err) => {
            this.deleting = false;
            this.cdr.markForCheck();
            this.formDialogs
              .openConfirm({
                title: 'No se pudo eliminar',
                message: extractApiErrorMessage(
                  err,
                  'No se pudo eliminar el insumo',
                ),
                confirmLabel: 'Entendido',
                alertOnly: true,
              })
              .subscribe();
          },
        });
      });
  }

  save(data: Partial<Supply>): void {
    this.loading = true;
    this.error = '';
    this.cdr.markForCheck();

    const request = this.supply
      ? this.suppliesService.updateSupply(this.supply.id, data)
      : this.suppliesService.createSupply(
          data as Omit<Supply, 'id' | 'updatedAt'>,
        );

    request.subscribe({
      next: (saved) => {
        this.loading = false;
        this.dialogRef.close(saved);
      },
      error: (err) => {
        this.loading = false;
        this.error = extractApiErrorMessage(err, 'Error al guardar');
        this.cdr.markForCheck();
      },
    });
  }

  /** «Cargar varios»: si falla, el formulario queda como estaba. */
  saveBatch(data: SupplyBatchPayload): void {
    this.loading = true;
    this.error = '';
    this.cdr.markForCheck();

    this.suppliesService.createSupplyBatch(data).subscribe({
      next: (created) => {
        this.loading = false;
        this.dialogRef.close(created[0]);
      },
      error: (err) => {
        this.loading = false;
        this.error = extractApiErrorMessage(err, 'Error al guardar');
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
      hasChanges: !!this.supplyForm?.hasUnsavedChanges(),
      entityLabel: 'el insumo',
    }).subscribe((confirmed) => {
      this.confirmingDiscard = false;
      if (confirmed) this.forceClose();
    });
  }
}
