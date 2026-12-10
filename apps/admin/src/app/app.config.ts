import { ApplicationConfig, inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { provideRouter } from '@angular/router';
import { AuthService, CatalogFacade, RUNTIME_CONFIG, resolveRuntimeConfig } from '@stores/data-access';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(appRoutes),
    { provide: RUNTIME_CONFIG, useFactory: () => resolveRuntimeConfig(environment, 'admin') },
    provideAppInitializer(() => inject(AuthService).waitUntilReady())
  ]
};
