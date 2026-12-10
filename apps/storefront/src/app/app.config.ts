import { ApplicationConfig, inject, provideAppInitializer, provideZoneChangeDetection } from '@angular/core';
import { provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideIonicAngular } from '@ionic/angular/standalone';
import { AuthService, CatalogFacade, RUNTIME_CONFIG, resolveRuntimeConfig } from '@stores/data-access';
import { environment } from '../environments/environment';
import { appRoutes } from './app.routes';

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(appRoutes, withInMemoryScrolling({ scrollPositionRestoration: 'enabled' })),
    provideIonicAngular({ mode: 'ios' }),
    { provide: RUNTIME_CONFIG, useFactory: () => resolveRuntimeConfig(environment, 'storefront') },
    provideAppInitializer(() => {
      const auth = inject(AuthService);
      const facade = inject(CatalogFacade);
      return auth.waitUntilReady().then(() => facade.loadAllForTenant());
    })
  ]
};
