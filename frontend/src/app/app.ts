import { CommonModule } from '@angular/common';
import { Component, DestroyRef, computed, effect, inject } from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRouteSnapshot, NavigationEnd, ResolveEnd, Router, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { Footer } from './shared/components/footer/footer';
import { Header } from './shared/components/header/header';
import { RouteSeoConfig, SeoService } from './core/services/seo.service';
import { WhatsAppButtonComponent } from './shared/components/whatsapp-button/whatsapp-button';
import { ProductsService } from './core/services/product';
import { I18nService } from './core/i18n/i18n.service';
import { stripLanguagePrefix } from './core/config/locale-seo';
import { TranslatePipe } from './core/i18n/translate.pipe';
import {
  PRODUCT_GALLERY_SIZES,
  PRODUCT_GRID_SIZES,
  productCardSrcset,
  productGallerySrcset,
  resolveImageVariantUrl,
} from './core/utils/image-url';

import { TrackingService } from './core/marketing/tracking.service';
import { captureAttribution } from './core/marketing/attribution';
@Component({
  selector: 'app-root',
  imports: [CommonModule, RouterOutlet, Header, Footer, WhatsAppButtonComponent, TranslatePipe],
  templateUrl: './app.html',
  styleUrl: './app.css',
})
export class App {
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);
  private readonly productsService = inject(ProductsService);
  private readonly i18n = inject(I18nService);
  private readonly tracking = inject(TrackingService);

  private readonly currentUrl = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map(() => this.router.url),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  readonly showCustomerChrome = computed(
    () => !/^\/(?:admin|dashboard|login|register|confirmemail)(?:\/|$)/.test(this.currentUrl()),
  );
  readonly showFloatingWhatsApp = computed(
    () =>
      this.showCustomerChrome()
      && !/^\/(?:product|details|cart|create-order)(?:\/|$)/.test(this.currentUrl()),
  );

  constructor() {
    // Admin and auth screens are never translated: keep them English / LTR.
    effect(() => this.i18n.setStorefrontActive(this.showCustomerChrome()));
    this.warmInitialStorefrontData();
    if (typeof window !== 'undefined') {
      captureAttribution(window.location, document.referrer);
    }
    this.tracking.start();

    // Route defaults are applied before the page component is created. Applying them any later
    // overwrites the tags of a page whose data was already cached (e.g. a prefetched product).
    this.router.events
      .pipe(
        filter((event): event is ResolveEnd => event instanceof ResolveEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => {
        this.applyRouteSeo(event.state.root, event.urlAfterRedirects);
      });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((event) => this.tracking.pageView(event.urlAfterRedirects));
  }

  skipToContent(event: Event): void {
    event.preventDefault();
    document.getElementById('main-content')?.focus();
  }

  private warmInitialStorefrontData(): void {
    if (typeof window === 'undefined') {
      return;
    }

    const path = stripLanguagePrefix(window.location.pathname).replace(/\/+$/, '') || '/';
    if (path === '/shop' && !window.location.search) {
      this.productsService
        .getCatalog({ page: 1, pageSize: 12, sort: 'featured' })
        .subscribe({
          next: (response) => this.preloadCatalogImage(response.items[0]?.imageUrls[0]),
          error: () => undefined,
        });
      return;
    }

    if (path === '/offers' && !window.location.search) {
      this.productsService
        .getOfferProducts({ page: 1, pageSize: 12, onOffer: true, sort: 'featured' })
        .subscribe({
          next: (response) => this.preloadCatalogImage(response.items[0]?.imageUrls[0]),
          error: () => undefined,
        });
      return;
    }

    const productSlug = path.match(/^\/product\/([^/]+)$/)?.[1];
    if (productSlug) {
      this.productsService
        .getProductBySlug(decodeURIComponent(productSlug))
        .subscribe({
          next: (product) => this.preloadProductImage(product.imageUrls[0]),
          error: () => undefined,
        });
    }
  }

  private preloadCatalogImage(imageUrl?: string): void {
    if (!imageUrl) {
      return;
    }

    this.appendImagePreload(
      resolveImageVariantUrl(imageUrl, 384),
      // Must match the product card's srcset/sizes, or the browser fetches two variants.
      productCardSrcset(imageUrl),
      PRODUCT_GRID_SIZES,
    );
  }

  private preloadProductImage(imageUrl?: string): void {
    if (!imageUrl) {
      return;
    }

    this.appendImagePreload(
      resolveImageVariantUrl(imageUrl, 720),
      // Must match the product gallery's srcset/sizes, or the browser fetches two variants.
      productGallerySrcset(imageUrl),
      PRODUCT_GALLERY_SIZES,
    );
  }

  private appendImagePreload(href: string, srcset: string, sizes: string): void {
    if (document.head.querySelector(`link[rel="preload"][href="${href}"]`)) {
      return;
    }

    const preload = document.createElement('link');
    preload.rel = 'preload';
    preload.as = 'image';
    preload.href = href;
    preload.imageSrcset = srcset;
    preload.imageSizes = sizes;
    preload.fetchPriority = 'high';
    document.head.appendChild(preload);
  }

  private applyRouteSeo(root: ActivatedRouteSnapshot, url: string): void {
    const activeRoute = this.getDeepestRoute(root);
    const seoConfig = (activeRoute.data['seo'] as RouteSeoConfig | undefined) ?? {};

    this.seoService.applyRouteSeo(
      {
        ...seoConfig,
        title: seoConfig.title || activeRoute.title,
      },
      url,
    );
  }

  private getDeepestRoute(route: ActivatedRouteSnapshot): ActivatedRouteSnapshot {
    let currentRoute = route;

    while (currentRoute.firstChild) {
      currentRoute = currentRoute.firstChild;
    }

    return currentRoute;
  }
}
