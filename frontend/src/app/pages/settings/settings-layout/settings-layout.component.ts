import { Component, computed, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationEnd,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { DbButtonComponent } from '@general-components';
import { FormDialogService } from '../../../modals/public-api';
import { environment } from '../../../../environments/environment';
import { UserAccessService } from '../../../core/services/user-access.service';

@Component({
  selector: 'app-settings-layout',
  standalone: true,
  imports: [
    RouterOutlet,
    RouterLink,
    RouterLinkActive,
    DbButtonComponent,
  ],
  templateUrl: './settings-layout.component.html',
  styleUrl: './settings-layout.component.scss',
})
export class SettingsLayoutComponent {
  private readonly formDialogs = inject(FormDialogService);
  /** El reseteo de base solo se ofrece fuera de producción. */
  readonly showReset = !environment.production;

  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly adminAccess = toSignal(
    inject(UserAccessService).adminAccess$,
    { initialValue: false },
  );
  private readonly adminOnlyRoute = toSignal(
    this.router.events.pipe(
      filter((event) => event instanceof NavigationEnd),
      startWith(null),
      map(() => !!this.route.firstChild?.snapshot?.data['adminOnly']),
    ),
    { initialValue: false },
  );
  /** Solo admin cambia estos Ajustes (§16.2, §22); el resto los ve deshabilitados. */
  readonly locked = computed(() => this.adminOnlyRoute() && !this.adminAccess());

  openResetModal(): void {
    this.formDialogs.openResetDatabase().subscribe();
  }
}
