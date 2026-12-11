import { ApplicationConfig, provideBrowserGlobalErrorListeners } from '@angular/core';
import { TitleStrategy, provideRouter, withInMemoryScrolling } from '@angular/router';
import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { routes } from './app.routes';
import { authInterceptor } from './core/interceptors/auth.interceptor';

export const appConfig: ApplicationConfig = {
  providers: [
    provideBrowserGlobalErrorListeners(),
    provideHttpClient(withInterceptors([authInterceptor])),
    // SeoService owns the document title. The router's default strategy runs after a page is
    // created and would replace a title the page has already set.
    { provide: TitleStrategy, useValue: { updateTitle: () => undefined } },
    provideRouter(
      routes,
      // Scroll to top on navigation, restore on back, and honour #fragments (e.g. /contact#stores).
      withInMemoryScrolling({ scrollPositionRestoration: 'enabled', anchorScrolling: 'enabled' }),
    ),
  ],
};
