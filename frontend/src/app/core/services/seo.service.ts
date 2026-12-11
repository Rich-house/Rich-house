import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { Meta, Title } from '@angular/platform-browser';
import { ProductDetails } from '../../shared/models/product.models';
import {
  LocalizedCopy,
  PAGE_SEO,
  SeoLanguage,
  absoluteUrl,
  breadcrumbNameFor,
  localizePath,
  productSeo,
  stripLanguagePrefix,
  urlLanguage,
} from '../config/locale-seo';
import {
  publicSiteSettings,
  richHouseBrand,
  richHouseStoreLocations,
} from '../config/site-settings.config';
import { resolveImageUrl, resolveImageVariantUrl } from '../utils/image-url';

export interface SeoBreadcrumbItem {
  name: string;
  path: string;
}

type StructuredDataValue = Record<string, unknown> | Record<string, unknown>[];

export interface RouteSeoConfig {
  breadcrumbs?: SeoBreadcrumbItem[];
  description?: string;
  image?: string | null;
  keywords?: readonly string[] | string;
  robots?: string;
  structuredData?: StructuredDataValue | null;
  title?: string;
  type?: 'website' | 'article' | 'product';
  /** Arabic title/description; used on /ar pages. */
  ar?: Partial<LocalizedCopy>;
}

interface SeoConfig extends RouteSeoConfig {
  /** App path without the language prefix (e.g. router.url). Defaults to the current page. */
  url?: string;
}

const LOCALES: Record<SeoLanguage, string> = { en: 'en_US', ar: 'ar_EG' };

@Injectable({
  providedIn: 'root',
})
export class SeoService {
  private readonly document = inject(DOCUMENT);
  private readonly meta = inject(Meta);
  private readonly titleService = inject(Title);

  /** Fixed for the page load: the router base (`/` or `/ar/`) never changes in place. */
  readonly language: SeoLanguage = urlLanguage(this.document.location?.pathname ?? '/');
  readonly defaultTitle = PAGE_SEO.home[this.language].title;
  readonly defaultDescription = PAGE_SEO.home[this.language].description;

  applyRouteSeo(config: RouteSeoConfig = {}, url?: string): void {
    this.setPageSeo({ ...config, url });
  }

  setPageSeo(config: SeoConfig): void {
    const arabic = this.language === 'ar';
    this.setSeo({
      ...config,
      title: (arabic ? config.ar?.title : undefined) || config.title || this.defaultTitle,
      description:
        (arabic ? config.ar?.description : undefined) || config.description || this.defaultDescription,
      type: config.type || 'website',
    });
  }

  setProductSeo(product: ProductDetails): void {
    const { title, description } = productSeo(product, this.language);
    // /details/:id and /product/:slug show the same product; both point search engines at the slug.
    const productPath = product.slug?.trim() ? `/product/${product.slug.trim()}` : `/details/${product.id}`;
    const productUrl = this.pageUrl(productPath);
    const breadcrumbs: SeoBreadcrumbItem[] = [
      { name: 'Home', path: '/' },
      { name: 'Shop', path: '/shop' },
    ];

    if (product.categoryName?.trim()) {
      breadcrumbs.push({
        name: product.categoryName.trim(),
        path: product.categorySlug?.trim() ? `/shop/${product.categorySlug.trim()}` : '/shop',
      });
    }

    breadcrumbs.push({ name: product.name, path: productPath });

    this.setSeo({
      breadcrumbs,
      title,
      description,
      image: product.imageUrls[0] ? resolveImageVariantUrl(product.imageUrls[0], 720) : null,
      keywords: [product.name, product.categoryName || 'menswear', richHouseBrand.name, 'formalwear'],
      type: 'product',
      url: productPath,
      structuredData: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description,
        url: productUrl,
        image: product.imageUrls.map((imageUrl) => resolveImageUrl(imageUrl)),
        sku: product.sku || undefined,
        category: product.categoryName || undefined,
        brand: { '@type': 'Brand', name: richHouseBrand.name },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'EGP',
          price: product.offerPrice ?? product.price,
          availability:
            product.stockQuantity > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          url: productUrl,
          seller: { '@type': 'Organization', name: richHouseBrand.name },
        },
      },
    });
  }

  private setSeo(config: Required<Pick<SeoConfig, 'title' | 'description' | 'type'>> & SeoConfig): void {
    const path = stripLanguagePrefix(config.url || this.currentPath());
    const pageUrl = this.pageUrl(path);
    const robots = config.robots || 'index,follow';
    const imageUrl = this.absoluteImageUrl(
      config.image ? resolveImageUrl(config.image) : richHouseBrand.socialImagePath,
    );
    const otherLanguage: SeoLanguage = this.language === 'ar' ? 'en' : 'ar';

    this.titleService.setTitle(config.title);
    this.updateNamedMeta('description', config.description);
    this.updateNamedMeta('keywords', this.normalizeKeywords(config.keywords));
    this.updateNamedMeta('robots', robots);
    this.updateNamedMeta('twitter:card', 'summary_large_image');
    this.updateNamedMeta('twitter:title', config.title);
    this.updateNamedMeta('twitter:description', config.description);
    this.updateNamedMeta('twitter:image', imageUrl);
    this.updateNamedMeta('twitter:image:alt', config.title);
    this.updatePropertyMeta('og:site_name', richHouseBrand.name);
    this.updatePropertyMeta('og:locale', LOCALES[this.language]);
    this.updatePropertyMeta('og:locale:alternate', LOCALES[otherLanguage]);
    this.updatePropertyMeta('og:type', config.type);
    this.updatePropertyMeta('og:title', config.title);
    this.updatePropertyMeta('og:description', config.description);
    this.updatePropertyMeta('og:url', pageUrl);
    this.updatePropertyMeta('og:image', imageUrl);
    this.updatePropertyMeta('og:image:alt', config.title);
    this.updateCanonicalLink(pageUrl);
    // Language alternates only make sense for pages that can be indexed.
    this.updateLanguageLinks(robots.startsWith('noindex') ? null : path);
    this.updateStructuredData(this.buildStructuredData(config, pageUrl, imageUrl));
  }

  /** Absolute URL of an app path in the current page's language. */
  private pageUrl(path: string): string {
    return absoluteUrl(localizePath(stripLanguagePrefix(path), this.language));
  }

  private currentPath(): string {
    const location = this.document.location;
    return location ? location.pathname + location.search : '/';
  }

  private updateNamedMeta(name: string, content: string): void {
    this.meta.updateTag({ name, content });
  }

  private updatePropertyMeta(property: string, content: string): void {
    this.meta.updateTag({ property, content });
  }

  private updateCanonicalLink(href: string): void {
    const head = this.document.head;
    let link = head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
    if (!link) {
      link = this.document.createElement('link');
      link.setAttribute('rel', 'canonical');
      head.appendChild(link);
    }

    link.setAttribute('href', href);
  }

  /** hreflang links for both languages plus x-default (English), or none. */
  private updateLanguageLinks(path: string | null): void {
    const head = this.document.head;
    head.querySelectorAll('link[rel="alternate"][hreflang]').forEach((link) => link.remove());
    if (path === null) {
      return;
    }

    const base = path.split('#')[0];
    const entries: [string, string][] = [
      ['en', absoluteUrl(localizePath(base, 'en'))],
      ['ar', absoluteUrl(localizePath(base, 'ar'))],
      ['x-default', absoluteUrl(localizePath(base, 'en'))],
    ];

    for (const [hreflang, href] of entries) {
      const link = this.document.createElement('link');
      link.setAttribute('rel', 'alternate');
      link.setAttribute('hreflang', hreflang);
      link.setAttribute('href', href);
      head.appendChild(link);
    }
  }

  private updateStructuredData(data: StructuredDataValue): void {
    let script = this.document.getElementById('rich-house-structured-data');
    if (!(script instanceof HTMLScriptElement)) {
      script = this.document.createElement('script');
      script.id = 'rich-house-structured-data';
      script.setAttribute('type', 'application/ld+json');
      this.document.head.appendChild(script);
    }

    (script as HTMLScriptElement).text = JSON.stringify(data);
  }

  private absoluteImageUrl(path: string): string {
    return /^(?:https?:)?\/\//i.test(path) ? path : absoluteUrl(path);
  }

  private normalizeKeywords(keywords?: readonly string[] | string): string {
    const values = Array.isArray(keywords)
      ? keywords
      : typeof keywords === 'string'
        ? keywords.split(',')
        : richHouseBrand.defaultKeywords;

    return values
      .map((keyword) => keyword.trim())
      .filter(Boolean)
      .filter((value, index, array) => array.indexOf(value) === index)
      .join(', ');
  }

  private buildStructuredData(
    config: Required<Pick<SeoConfig, 'title' | 'description' | 'type'>> & SeoConfig,
    pageUrl: string,
    imageUrl: string,
  ): Record<string, unknown>[] {
    const homeUrl = this.pageUrl('/');
    const logo = absoluteUrl(richHouseBrand.publicLogoPath);
    const sameAs = [
      publicSiteSettings.FacebookUrl,
      publicSiteSettings.InstagramUrl,
      `https://wa.me/${publicSiteSettings.WhatsAppNumber}`,
    ].filter(Boolean);

    const items: Record<string, unknown>[] = [
      {
        '@context': 'https://schema.org',
        '@type': 'ClothingStore',
        '@id': `${absoluteUrl('/')}#store`,
        name: richHouseBrand.name,
        url: homeUrl,
        logo,
        image: absoluteUrl(richHouseBrand.socialImagePath),
        email: publicSiteSettings.PublicEmail,
        sameAs,
        areaServed: 'EG',
        contactPoint: {
          '@type': 'ContactPoint',
          contactType: 'customer service',
          email: publicSiteSettings.PublicEmail,
          availableLanguage: ['English', 'Arabic'],
        },
        department: richHouseStoreLocations.map((location) => ({
          '@type': 'Place',
          name: `${richHouseBrand.name} ${location.name}`,
          url: location.directionsUrl,
          address: { '@type': 'PostalAddress', streetAddress: location.address, addressCountry: 'EG' },
        })),
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebSite',
        name: richHouseBrand.name,
        url: homeUrl,
        inLanguage: this.language,
        potentialAction: {
          '@type': 'SearchAction',
          target: `${this.pageUrl('/shop')}?search={search_term_string}`,
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@context': 'https://schema.org',
        '@type': 'WebPage',
        name: config.title,
        description: config.description,
        url: pageUrl,
        image: imageUrl,
        inLanguage: this.language,
      },
    ];

    if (config.breadcrumbs?.length) {
      items.push({
        '@context': 'https://schema.org',
        '@type': 'BreadcrumbList',
        itemListElement: config.breadcrumbs.map((breadcrumb, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: breadcrumbNameFor(breadcrumb.name, this.language),
          item: this.pageUrl(breadcrumb.path),
        })),
      });
    }

    const extra = config.structuredData;
    return extra ? [...items, ...(Array.isArray(extra) ? extra : [extra])] : items;
  }
}
