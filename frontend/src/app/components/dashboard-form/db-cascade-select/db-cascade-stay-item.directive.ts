import { CdkMenuItem } from '@angular/cdk/menu';
import { Directive } from '@angular/core';

/** Ítem de menú que actúa sin cerrarlo (desplegar o plegar hijas). */
@Directive({
  selector: '[dbCascadeStayItem]',
  standalone: true,
  providers: [{ provide: CdkMenuItem, useExisting: DbCascadeStayItemDirective }],
})
export class DbCascadeStayItemDirective extends CdkMenuItem {
  override trigger(): void {
    this.triggered.next();
  }
}
