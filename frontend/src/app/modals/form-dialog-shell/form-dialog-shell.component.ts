import { NgClass } from '@angular/common';
import {
  Component,
  ContentChildren,
  DestroyRef,
  EventEmitter,
  HostBinding,
  Input,
  OnInit,
  Output,
  QueryList,
  inject,
} from '@angular/core';
import { NgModel } from '@angular/forms';
import { DialogRef } from '@angular/cdk/dialog';
import { DbButtonComponent } from '../../components/db-button/db-button.component';
import { confirmMobileFormDiscard } from '../../components/mobile-form-shell/confirm-mobile-form-discard';
import { guardDialogDismiss } from '../dialog-dismiss-guard';
import { FormDialogService } from '../form-dialog.service';
import { ModalSize } from '../modal-size';

@Component({
  selector: 'app-form-dialog-shell',
  standalone: true,
  imports: [NgClass, DbButtonComponent],
  templateUrl: './form-dialog-shell.component.html',
  styleUrl: './form-dialog-shell.component.scss',
})
export class FormDialogShellComponent implements OnInit {
  private readonly dialogRef = inject(DialogRef, { optional: true });
  private readonly destroyRef = inject(DestroyRef);
  private readonly formDialogs = inject(FormDialogService);
  private confirmingDiscard = false;

  /** Campos del formulario proyectado: si alguno se tocó, hay cambios. */
  @ContentChildren(NgModel, { descendants: true })
  private readonly fields?: QueryList<NgModel>;

  @Input() title = '';
  @Input() subtitle = '';
  @Input() size: ModalSize = 'md';
  @Input() stickyHeader = false;
  /** Pie gris a ancho completo (RdPatrones §1): estiliza el db-form-footer del formulario. */
  @Input() footerBar = false;
  /** Confirmación (RdPatrones §2): sin cabecera en desktop, pie gris con `[modalFooter]`. */
  @Input() confirm = false;
  /** Activa flex column + body scroll para dejar el slot formDialogFooter fijo. */
  @Input() stickyFooter = false;
  @Output() close = new EventEmitter<void>();

  /**
   * Diálogos que no manejan su cierre: Esc y tocar afuera piden confirmación
   * solo si hay cambios sin guardar (2026-12-13). Los que ya lo manejan
   * (`disableClose` en su ngOnInit) siguen con su propio criterio.
   */
  ngOnInit(): void {
    const dialogRef = this.dialogRef;
    if (!dialogRef || dialogRef.disableClose) return;
    guardDialogDismiss(dialogRef, this.destroyRef, () => {
      if (this.confirmingDiscard) return;
      this.confirmingDiscard = true;
      confirmMobileFormDiscard(this.formDialogs, {
        hasChanges: !!this.fields?.some((field) => !!field.dirty),
        entityLabel: 'los cambios',
      }).subscribe((confirmed) => {
        this.confirmingDiscard = false;
        if (confirmed) dialogRef.close();
      });
    });
  }

  @HostBinding('class.form-dialog-shell--sticky-footer')
  get stickyFooterClass(): boolean {
    return this.stickyFooter;
  }

  /** Resalta el * del subtítulo en rojo, como en los mocks de formularios. */
  get subtitleWithRequiredMark(): string {
    if (!this.subtitle) {
      return '';
    }
    return this.subtitle.replace(
      /\*/g,
      '<span class="modal__required-mark">*</span>',
    );
  }

  modalClass(): Record<string, boolean> {
    return {
      modal: true,
      'modal--sm': this.size === 'sm',
      'modal--md': this.size === 'md',
      'modal--ml': this.size === 'ml',
      'modal--lg': this.size === 'lg',
      'modal--xl': this.size === 'xl',
      'modal--wide': this.size === 'wide',
      'modal--bar': this.footerBar || this.confirm,
      'modal--confirm': this.confirm,
    };
  }

  headerClass(): Record<string, boolean> {
    return {
      modal__header: true,
      'modal__header--sticky': this.stickyHeader,
    };
  }
}
