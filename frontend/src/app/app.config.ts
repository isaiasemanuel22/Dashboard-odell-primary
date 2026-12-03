import {
  ApplicationConfig,
  provideZoneChangeDetection,
} from '@angular/core';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import {
  provideRouter,
  withInMemoryScrolling,
  withNavigationErrorHandler,
  withPreloading,
} from '@angular/router';

import { routes } from './app.routes';
import { authInterceptor } from './core/auth/auth.interceptor';
import { etagInterceptor } from './core/http/etag.interceptor';
import { recargarSiFaltaChunk } from './core/routing/chunk-error.handler';
import { SelectivePreloadStrategy } from './core/routing/selective-preload.strategy';
import { storeProviders } from './store';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(
      routes,
      withPreloading(SelectivePreloadStrategy),
      withInMemoryScrolling({ anchorScrolling: 'enabled' }),
      withNavigationErrorHandler(recargarSiFaltaChunk),
    ),
    provideHttpClient(withInterceptors([authInterceptor, etagInterceptor])),
    ...storeProviders,
  ],
};
