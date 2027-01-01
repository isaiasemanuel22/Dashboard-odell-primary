import { inject, Injectable } from '@angular/core';
import { Actions, ofType } from '@ngrx/effects';
import { ActionCreator } from '@ngrx/store';
import {
  catchError,
  defer,
  forkJoin,
  map,
  merge,
  Observable,
  of,
  take,
  timeout,
} from 'rxjs';
import { CharacteristicsService } from '../core/services/characteristics.service';
import { CatalogActions } from './catalog/catalog.actions';
import { CatalogFacade } from './catalog/catalog.facade';
import { ImpresosActions } from './impresos/impresos.actions';
import { SettingsActions } from './settings/settings.actions';
import { StoreBootstrapService } from './store-bootstrap.service';
import { SuppliesActions } from './supplies/supplies.actions';

const REFRESH_TIMEOUT_MS = 30_000;

/** «Actualizar datos» (§25.5.6): vuelve a pedir todo lo que usa un formulario. */
@Injectable({ providedIn: 'root' })
export class ReferenceDataRefreshService {
  private readonly actions$ = inject(Actions);
  private readonly bootstrap = inject(StoreBootstrapService);
  private readonly catalog = inject(CatalogFacade);
  private readonly characteristics = inject(CharacteristicsService);

  /** Emite una vez: true si llegó todo, false si algo falló o tardó demasiado. */
  refresh(): Observable<boolean> {
    return forkJoin([
      this.outcome(CatalogActions.loadSuccess, CatalogActions.loadFailure),
      this.outcome(
        CatalogActions.loadAllProductsSuccess,
        CatalogActions.loadAllProductsFailure,
      ),
      this.outcome(SettingsActions.loadSuccess, SettingsActions.loadFailure),
      this.outcome(ImpresosActions.loadSuccess, ImpresosActions.loadFailure),
      this.outcome(SuppliesActions.loadSuccess, SuppliesActions.loadFailure),
      this.characteristics.refresh().pipe(
        map(() => true),
        catchError(() => of(false)),
      ),
      // Último: los de arriba ya están escuchando la respuesta.
      defer(() => {
        this.bootstrap.bootstrap(true);
        this.catalog.loadAllProducts(true);
        return of(true);
      }),
    ]).pipe(
      map((results) => results.every(Boolean)),
      timeout({ first: REFRESH_TIMEOUT_MS, with: () => of(false) }),
    );
  }

  private outcome(
    success: ActionCreator,
    failure: ActionCreator,
  ): Observable<boolean> {
    return merge(
      this.actions$.pipe(ofType(success), map(() => true)),
      this.actions$.pipe(ofType(failure), map(() => false)),
    ).pipe(take(1));
  }
}
