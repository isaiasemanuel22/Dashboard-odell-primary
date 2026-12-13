import { DestroyRef, Injectable, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { CanDeactivateFn, NavigationEnd, Router } from '@angular/router';
import { Observable, filter, of } from 'rxjs';
import { confirmMobileFormDiscard } from '../components/mobile-form-shell/confirm-mobile-form-discard';
import { FormDialogService } from './form-dialog.service';

/**
 * Un diálogo de formulario abierto avisa acá si tiene cambios sin guardar,
 * para que un guard de ruta pregunte "¿descartar?" antes de navegar.
 */
@Injectable({ providedIn: 'root' })
export class UnsavedDialogRegistry {
  private entries: { check: () => boolean; label: string }[] = [];

  register(hasChanges: () => boolean, entityLabel: string): () => void {
    const entry = { check: hasChanges, label: entityLabel };
    this.entries.push(entry);
    return () => {
      this.entries = this.entries.filter((item) => item !== entry);
    };
  }

  get pendingLabel(): string | null {
    return this.entries.find((item) => item.check())?.label ?? null;
  }
}

/**
 * Para diálogos abiertos con `keepOnNavigation`: el «atrás» (navegador o
 * Android) con cambios sin guardar pregunta "¿descartar?" vía guard de ruta;
 * si se confirma, el diálogo se cierra al terminar la navegación.
 * Llamar en contexto de inyección (constructor o inicializador de campo).
 */
export function closeDialogOnNavigation(
  hasChanges: () => boolean,
  entityLabel: string,
  close: () => void,
): void {
  const destroyRef = inject(DestroyRef);
  destroyRef.onDestroy(
    inject(UnsavedDialogRegistry).register(hasChanges, entityLabel),
  );
  inject(Router)
    .events.pipe(
      filter((event) => event instanceof NavigationEnd),
      takeUntilDestroyed(destroyRef),
    )
    .subscribe(() => close());
}

/** Reusa `confirmMobileFormDiscard` (el mismo aviso que el resto de formularios). */
export const unsavedDialogGuard: CanDeactivateFn<unknown> = ():
  | Observable<boolean>
  | boolean => {
  const label = inject(UnsavedDialogRegistry).pendingLabel;
  if (!label) return of(true);
  return confirmMobileFormDiscard(inject(FormDialogService), {
    hasChanges: true,
    entityLabel: label,
    fromRouteGuard: true,
  });
};
