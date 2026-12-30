import { Routes, UrlMatchResult, UrlSegment } from '@angular/router';
import { authGuard, guestGuard } from './core/auth/auth.guard';
import { LayoutComponent } from './layout/layout.component';
import { unsavedDialogGuard } from './modals/unsaved-dialog-guard';
import { settingsUnsavedChangesGuard } from './pages/settings/settings-unsaved-changes';
import { productUnsavedGuard } from './pages/products/product-edit-page/product-unsaved.guard';

export const routes: Routes = [
  {
    path: 'login',
    canActivate: [guestGuard],
    loadComponent: () =>
      import('./pages/login/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    component: LayoutComponent,
    canActivate: [authGuard],
    // Un diálogo de formulario con cambios (producto, pedido, cliente…) se abre
    // desde cualquier pantalla: `always` corre el guard en toda navegación.
    canDeactivate: [unsavedDialogGuard],
    runGuardsAndResolvers: 'always',
    children: [
      { path: '', redirectTo: 'dashboard', pathMatch: 'full' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./pages/dashboard/dashboard.component').then(
            (m) => m.DashboardComponent,
          ),
      },
      {
        // `chats` y `chats/:id` en una sola ruta: al elegir otra conversación
        // se reutiliza el componente (la bandeja no se vuelve a cargar).
        matcher: chatsMatcher,
        loadComponent: () =>
          import('./pages/chats/chats.component').then(
            (m) => m.ChatsComponent,
          ),
      },
      {
        path: 'billetera',
        loadComponent: () =>
          import('./pages/wallet/wallet.component').then(
            (m) => m.WalletComponent,
          ),
      },
      {
        path: 'mas',
        loadComponent: () =>
          import('./pages/more/more.component').then((m) => m.MoreComponent),
      },
      {
        path: 'ventas',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/sales/sales.component').then(
                (m) => m.SalesComponent,
              ),
          },
          {
            path: 'nueva',
            loadComponent: () =>
              import('./pages/sales/sale-create/sale-create.component').then(
                (m) => m.SaleCreateComponent,
              ),
          },
          {
            path: ':id/editar',
            loadComponent: () =>
              import('./pages/sales/sale-create/sale-create.component').then(
                (m) => m.SaleCreateComponent,
              ),
          },
        ],
      },
      {
        path: 'pedidos',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/orders/orders.component').then(
                (m) => m.OrdersComponent,
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./pages/orders/order-detail/order-detail.component').then(
                (m) => m.OrderDetailComponent,
              ),
          },
        ],
      },
      {
        path: 'presupuestos',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/quotes/quotes.component').then(
                (m) => m.QuotesComponent,
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./pages/quotes/quote-detail/quote-detail.component').then(
                (m) => m.QuoteDetailComponent,
              ),
          },
        ],
      },
      {
        path: 'cola',
        loadComponent: () =>
          import('./pages/print-jobs/print-jobs.component').then(
            (m) => m.PrintJobsComponent,
          ),
      },
      {
        path: 'calendario',
        loadComponent: () =>
          import('./pages/calendar/calendar.component').then(
            (m) => m.CalendarComponent,
          ),
      },
      {
        path: 'ferias',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/fairs/fairs.component').then(
                (m) => m.FairsComponent,
              ),
          },
          {
            path: ':id/vender',
            loadComponent: () =>
              import('./pages/fairs/fair-sell/fair-sell.component').then(
                (m) => m.FairSellComponent,
              ),
          },
          {
            path: ':id/cierre',
            loadComponent: () =>
              import('./pages/fairs/fair-close/fair-close.component').then(
                (m) => m.FairCloseComponent,
              ),
          },
        ],
      },
      {
        path: 'productos',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/products/products.component').then(
                (m) => m.ProductsComponent,
              ),
          },
          {
            path: 'nuevo',
            canDeactivate: [productUnsavedGuard],
            loadComponent: () =>
              import('./pages/products/product-edit-page/product-edit-page.component').then(
                (m) => m.ProductEditPageComponent,
              ),
          },
          {
            path: ':id/editar',
            canDeactivate: [productUnsavedGuard],
            loadComponent: () =>
              import('./pages/products/product-edit-page/product-edit-page.component').then(
                (m) => m.ProductEditPageComponent,
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./pages/products/product-detail/product-detail.component').then(
                (m) => m.ProductDetailComponent,
              ),
          },
        ],
      },
      {
        path: 'insumos',
        loadComponent: () =>
          import('./pages/supplies/supplies.component').then(
            (m) => m.SuppliesComponent,
          ),
      },
      {
        path: 'clientes',
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/customers/customers.component').then(
                (m) => m.CustomersComponent,
              ),
          },
          {
            path: ':id',
            loadComponent: () =>
              import('./pages/customers/customer-detail/customer-detail.component').then(
                (m) => m.CustomerDetailComponent,
              ),
          },
        ],
      },
      {
        path: 'herramientas',
        canDeactivate: [settingsUnsavedChangesGuard],
        loadComponent: () =>
          import('./pages/tools/tools.component').then((m) => m.ToolsComponent),
      },
      {
        path: 'ajustes',
        loadComponent: () =>
          import('./pages/settings/settings-layout/settings-layout.component').then(
            (m) => m.SettingsLayoutComponent,
          ),
        children: [
          {
            path: '',
            loadComponent: () =>
              import('./pages/settings/settings-home/settings-home.component').then(
                (m) => m.SettingsHomeComponent,
              ),
            pathMatch: 'full',
          },
          {
            path: 'valores-generales',
            data: { adminOnly: true },
            canDeactivate: [settingsUnsavedChangesGuard],
            loadComponent: () =>
              import('./pages/settings/general-values/general-values.component').then(
                (m) => m.GeneralValuesComponent,
              ),
          },
          {
            path: 'filamento',
            data: { adminOnly: true },
            loadComponent: () =>
              import('./pages/settings/filament-settings/filament-settings.component').then(
                (m) => m.FilamentSettingsComponent,
              ),
          },
          {
            path: 'colores',
            data: { adminOnly: true },
            loadComponent: () =>
              import('./pages/settings/color-settings/color-settings.component').then(
                (m) => m.ColorSettingsComponent,
              ),
          },
          {
            path: 'caracteristicas',
            canDeactivate: [settingsUnsavedChangesGuard],
            loadComponent: () =>
              import('./pages/settings/characteristics-settings/characteristics-settings.component').then(
                (m) => m.CharacteristicsSettingsComponent,
              ),
          },
          {
            path: 'proveedores',
            loadComponent: () =>
              import('./pages/settings/supplier-settings/supplier-settings.component').then(
                (m) => m.SupplierSettingsComponent,
              ),
          },
          {
            path: 'resina',
            data: { adminOnly: true },
            loadComponent: () =>
              import('./pages/settings/resin-settings/resin-settings.component').then(
                (m) => m.ResinSettingsComponent,
              ),
          },
          {
            path: 'impresos',
            canDeactivate: [settingsUnsavedChangesGuard],
            loadComponent: () =>
              import('./pages/settings/impresos-settings/impresos-settings.component').then(
                (m) => m.ImpresosSettingsComponent,
              ),
          },
          {
            path: 'ganancias',
            data: { adminOnly: true },
            canDeactivate: [settingsUnsavedChangesGuard],
            loadComponent: () =>
              import('./pages/settings/profit-settings/profit-settings.component').then(
                (m) => m.ProfitSettingsComponent,
              ),
          },
          {
            path: 'api-y-agentes',
            loadComponent: () =>
              import('./pages/settings/agents-settings/agents-settings.component').then(
                (m) => m.AgentsSettingsComponent,
              ),
          },
          {
            path: 'avisos',
            loadComponent: () =>
              import('./pages/settings/alerts-settings/alerts-settings.component').then(
                (m) => m.AlertsSettingsComponent,
              ),
          },
          {
            path: 'integraciones',
            data: { adminOnly: true },
            canDeactivate: [settingsUnsavedChangesGuard],
            loadComponent: () =>
              import('./pages/settings/integrations-settings/integrations-settings.component').then(
                (m) => m.IntegrationsSettingsComponent,
              ),
          },
          {
            path: 'usuarios',
            loadComponent: () =>
              import('./pages/settings/user-access/user-access-layout.component').then(
                (m) => m.UserAccessLayoutComponent,
              ),
            children: [
              { path: '', redirectTo: 'usuarios', pathMatch: 'full' },
              {
                path: 'usuarios',
                loadComponent: () =>
                  import('./pages/settings/user-access/users-admin-page.component').then(
                    (m) => m.UsersAdminPageComponent,
                  ),
              },
              {
                path: 'roles',
                loadComponent: () =>
                  import('./pages/settings/user-access/roles-admin-page.component').then(
                    (m) => m.RolesAdminPageComponent,
                  ),
              },
              {
                path: 'areas',
                loadComponent: () =>
                  import('./pages/settings/user-access/work-areas-admin-page.component').then(
                    (m) => m.WorkAreasAdminPageComponent,
                  ),
              },
            ],
          },
        ],
      },
      { path: 'impresos', redirectTo: 'ajustes/impresos', pathMatch: 'full' },
      { path: 'cola-de-trabajo', redirectTo: 'cola', pathMatch: 'full' },
      // Ruta inexistente: al inicio en vez de una pantalla en blanco.
      { path: '**', redirectTo: 'dashboard' },
    ],
  },
  { path: '**', redirectTo: '' },
];

/** `chats` o `chats/:id`. */
export function chatsMatcher(segments: UrlSegment[]): UrlMatchResult | null {
  if (segments[0]?.path !== 'chats' || segments.length > 2) return null;
  return {
    consumed: segments,
    posParams: segments[1] ? { id: segments[1] } : {},
  };
}
