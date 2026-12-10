import { bootstrapApplication } from '@angular/platform-browser';
import { provideRouter } from '@angular/router';
import { AppComponent } from './app/app.component';
import { appRoutes } from './app/app.routes';
import { inject, provideAppInitializer } from '@angular/core';
import { AuthService, RUNTIME_CONFIG, resolveRuntimeConfig } from '@stores/data-access';

bootstrapApplication(AppComponent, {
  providers: [
    provideRouter(appRoutes),
    { provide: RUNTIME_CONFIG, useFactory: () => resolveRuntimeConfig({production:true,tenantSlug:'demo-market',supabaseUrl:'',supabasePublishableKey:''}, 'platform') },
    provideAppInitializer(() => inject(AuthService).waitUntilReady())
  ]
}).catch((err) => console.error(err));
