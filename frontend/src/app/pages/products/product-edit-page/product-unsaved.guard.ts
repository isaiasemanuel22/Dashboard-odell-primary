import { inject } from '@angular/core';
import { CanDeactivateFn } from '@angular/router';
import { Observable } from 'rxjs';
import { confirmMobileFormDiscard } from '../../../components/mobile-form-shell/confirm-mobile-form-discard';
import { FormDialogService } from '../../../modals/form-dialog.service';

/** Salir de la pantalla de producto con cambios sin guardar pregunta antes. */
export const productUnsavedGuard: CanDeactivateFn<{
  hasUnsavedChanges(): boolean;
}> = (component): Observable<boolean> | boolean => {
  if (!component?.hasUnsavedChanges?.()) return true;
  return confirmMobileFormDiscard(inject(FormDialogService), {
    hasChanges: true,
    entityLabel: 'el producto',
    fromRouteGuard: true,
  });
};
