import {
  ChangeDetectionStrategy,
  Component,
  computed,
  DestroyRef,
  inject,
  Input,
  signal,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { DbButtonComponent } from '../../../../../components/db-button/db-button.component';
import { ReferenceDataRefreshService } from '../../../../../store/reference-data-refresh.service';
import { SuppliesFacade } from '../../../../../store/supplies/supplies.facade';

/** Trae insumos, colores, talles y demás sin tocar lo ya cargado (§25.5.6). */
@Component({
  selector: 'app-product-form-refresh',
  standalone: true,
  imports: [DbButtonComponent],
  template: `
    <div class="refresh" [class.refresh--inset]="inset" data-discard-safe>
      <span
        class="refresh__status"
        [class.refresh__status--error]="failed()"
        role="status"
        >{{ message() }}</span
      >
      <db-button
        [label]="loading() ? 'Actualizando…' : 'Actualizar datos'"
        variant="secondary"
        format="solid"
        [disabled]="loading()"
        (clicked)="refresh()"
      />
    </div>
  `,
  styles: [
    `
      .refresh {
        display: flex;
        flex-wrap: wrap;
        align-items: center;
        justify-content: flex-end;
        gap: 8px;
        margin-bottom: 8px;
      }
      /* En la pantalla la tarjeta no tiene margen propio. */
      .refresh--inset {
        margin: 0;
        padding: 16px 24px 0;
      }
      .refresh__status {
        font-size: 13px;
        color: #5b7083;
      }
      .refresh__status--error {
        color: #b91c1c;
      }
      @media (max-width: 768px) {
        .refresh {
          margin: 0;
          padding: 12px 16px 0;
        }
        :host ::ng-deep .db-button {
          min-height: 44px;
        }
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductFormRefreshComponent {
  @Input() inset = false;

  private readonly data = inject(ReferenceDataRefreshService);
  private readonly destroyRef = inject(DestroyRef);
  private readonly suppliesError = toSignal(inject(SuppliesFacade).error$, {
    initialValue: null,
  });
  private readonly result = signal<boolean | null>(null);

  readonly loading = signal(false);
  /** También si falló sola la recarga de insumos, sin tocar el botón. */
  readonly failed = computed(
    () =>
      !this.loading() && (this.result() === false || !!this.suppliesError()),
  );
  readonly message = computed(() => {
    if (this.loading()) return '';
    if (this.failed()) {
      return 'No se pudieron actualizar los datos. Lo que cargaste sigue acá: probá de nuevo.';
    }
    return this.result() ? 'Datos actualizados' : '';
  });

  refresh(): void {
    if (this.loading()) return;
    this.loading.set(true);
    this.data
      .refresh()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((ok) => {
        this.result.set(ok);
        this.loading.set(false);
      });
  }
}
