import { inject, Injectable } from '@angular/core';
import { Store } from '@ngrx/store';
import { Observable } from 'rxjs';
import { Supply, SupplyCategory } from '../../core/models';
import { SuppliesActions } from './supplies.actions';
import {
  selectSuppliesError,
  selectSuppliesFiltered,
  selectSuppliesLoading,
} from './supplies.selectors';

@Injectable({ providedIn: 'root' })
export class SuppliesFacade {
  private readonly store = inject(Store);
  readonly loading$ = this.store.select(selectSuppliesLoading);
  readonly error$ = this.store.select(selectSuppliesError);

  load(refresh = false, category?: SupplyCategory): void {
    this.store.dispatch(
      SuppliesActions.load({ refresh, category }),
    );
  }

  refresh(): void {
    this.load(true);
  }

  supplies(category?: SupplyCategory): Observable<Supply[]> {
    return this.store.select(
      selectSuppliesFiltered({ category }),
    );
  }

  upsertSupply(supply: Supply): void {
    this.store.dispatch(SuppliesActions.upsertSupply({ supply }));
  }

  removeSupply(id: string): void {
    this.store.dispatch(SuppliesActions.removeSupply({ id }));
  }

  invalidate(): void {
    this.store.dispatch(SuppliesActions.invalidate());
  }
}
