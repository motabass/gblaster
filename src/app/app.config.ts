import type { ApplicationConfig } from '@angular/core';
import { provideBrowserGlobalErrorListeners } from '@angular/core';
import { provideServiceWorker } from '@angular/service-worker';
import { environment } from '../environments/environment';
import { provideNgxWebstorage, withLocalStorage, withNgxWebstorageConfig } from 'ngx-webstorage';
import { provideIndexedDb } from 'ngx-indexed-db';
import { provideRouter, withExperimentalPlatformNavigation, withViewTransitions } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { loadingIndicatorInterceptor } from './services/loading-indicator/loading-indicator.interceptor';
import { MAT_TOOLTIP_DEFAULT_OPTIONS } from '@angular/material/tooltip';
import { routes } from './app.routes';
import { gamepadServiceFactory } from './services/gamepad.service.factory';
import { GamepadService } from './services/gamepad.service';
import { KeyboardService } from './services/keyboard/keyboard-service';
import { keyboardServiceFactory } from './services/keyboard/keyboard-service.factory';
import { WakelockService } from './services/wakelock.service';
import { wakelockServiceFactory } from './services/wakelock.service.factory';
import { mediaSessionServiceFactory } from './services/media-session.service.factory';
import { MediaSessionService } from './services/media-session.service';
import { databaseConfig } from './indexed-db-config';
import { LocationStrategy, NoTrailingSlashPathLocationStrategy } from '@angular/common';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideIndexedDb(databaseConfig),
    provideServiceWorker('ngsw-worker.js', {
      enabled: environment.production,
      registrationStrategy: 'registerImmediately',
      type: 'module'
    }),
    provideNgxWebstorage(
      withNgxWebstorageConfig({
        separator: '|',
        caseSensitive: true,
        prefix: 'gblaster'
      }),
      withLocalStorage()
    ),
    provideHttpClient(withInterceptors([loadingIndicatorInterceptor])),
    provideRouter(routes, withViewTransitions(), withExperimentalPlatformNavigation()),
    { provide: LocationStrategy, useClass: NoTrailingSlashPathLocationStrategy },
    { provide: GamepadService, useFactory: gamepadServiceFactory },
    { provide: KeyboardService, useFactory: keyboardServiceFactory },
    { provide: WakelockService, useFactory: wakelockServiceFactory },
    { provide: MediaSessionService, useFactory: mediaSessionServiceFactory },
    {
      provide: MAT_TOOLTIP_DEFAULT_OPTIONS,
      useValue: {
        showDelay: 800,
        position: 'above',
        disableTooltipInteractivity: true
      }
    }
  ]
};
