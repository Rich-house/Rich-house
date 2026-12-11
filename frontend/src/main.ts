import { APP_BASE_HREF } from '@angular/common';
import { bootstrapApplication } from '@angular/platform-browser';
import { appConfig } from './app/app.config';
import { App } from './app/app';
import { urlLanguage } from './app/core/config/locale-seo';

// Arabic pages live under /ar. Routes and links are shared; only the router base differs, so
// every routerLink on an Arabic page stays Arabic. Assets keep resolving from <base href="/">.
const routerBase = urlLanguage(window.location.pathname) === 'ar' ? '/ar/' : '/';

bootstrapApplication(App, {
  ...appConfig,
  providers: [...appConfig.providers, { provide: APP_BASE_HREF, useValue: routerBase }],
}).catch((err) => console.error(err));
