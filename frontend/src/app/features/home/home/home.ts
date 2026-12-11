import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { Observable, forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import {
  buildWhatsAppUrl,
  publicSiteSettings,
  richHouseBrand,
  richHouseStoreLocations,
} from '../../../core/config/site-settings.config';
import { TranslationKey } from '../../../core/i18n/dictionary.en';
import { I18nService } from '../../../core/i18n/i18n.service';
import { CategoryNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ProductsService } from '../../../core/services/product';
import { SeoService } from '../../../core/services/seo.service';
import { describeApiError, type ApiErrorKind } from '../../../core/utils/http-error';
import {
  productPlaceholderImage,
  productCardSrcset,
  imageVariantFallbacks,
  resolveImageVariantUrl,
} from '../../../core/utils/image-url';
import { IconComponent } from '../../../shared/components/icon/icon';
import { ProductCardComponent } from '../../../shared/components/product-card/product-card';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { LazyVideoDirective, type LazyVideoSource } from '../../../shared/directives/lazy-video.directive';
import { CategoryItem } from '../../../shared/models/category.models';
import { ProductCard } from '../../../shared/models/product.models';
import { findSuitsCategory, sortCategoriesByBrandPriority } from '../../../core/utils/category-priority';

type SectionState = 'loading' | 'ready' | 'empty' | 'error';

interface SectionResult<T> {
  data: T;
  error: ApiErrorKind | null;
}

interface ProductRail {
  id: string;
  kicker: TranslationKey;
  title: TranslationKey;
  link: string;
  queryParams?: Record<string, string>;
  products: ProductCard[];
}

const WINTER_SLUG_PATTERN = /winter/i;

import { PAGE_SEO } from '../../../core/config/locale-seo';
import { RevealDirective } from '../../../shared/directives/reveal.directive';
import { ProductCarouselComponent } from '../../../shared/components/product-carousel/product-carousel';
@Component({
  selector: 'app-home',
  imports: [ProductCarouselComponent, RevealDirective, LazyVideoDirective, 
    RouterLink,
    ProductCardComponent,
    ImageFallbackDirective,
    IconComponent,
    TranslatePipe,
    CategoryNamePipe,
  ],
  templateUrl: './home.html',
  styleUrl: './home.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Home {
  private readonly destroyRef = inject(DestroyRef);
  private readonly productsService = inject(ProductsService);
  private readonly router = inject(Router);
  private readonly seoService = inject(SeoService);
  readonly i18n = inject(I18nService);

  readonly fallbackImage = productPlaceholderImage;
  readonly stores = richHouseStoreLocations;
  /** Winter feature video: WebM first (smaller), MP4 for Safari; phone-sized files on phones. */
  readonly winterVideo: readonly LazyVideoSource[] = [
    { src: 'assets/editorial/winter-rotate-720.webm', type: 'video/webm; codecs="vp9"', media: '(max-width: 47.99rem)' },
    { src: 'assets/editorial/winter-rotate-720.mp4', type: 'video/mp4', media: '(max-width: 47.99rem)' },
    { src: 'assets/editorial/winter-rotate-960.webm', type: 'video/webm; codecs="vp9"', media: '(min-width: 48rem)' },
    { src: 'assets/editorial/winter-rotate-960.mp4', type: 'video/mp4', media: '(min-width: 48rem)' },
  ];
  readonly pillars: { title: TranslationKey; copy: TranslationKey; icon: string }[] = [
    { title: 'home.pillar1Title', copy: 'home.pillar1Copy', icon: 'needle' },
    { title: 'home.pillar2Title', copy: 'home.pillar2Copy', icon: 'ruler' },
    { title: 'home.pillar3Title', copy: 'home.pillar3Copy', icon: 'chat' },
  ];

  readonly state = signal<SectionState>('loading');
  readonly errorKind = signal<ApiErrorKind | null>(null);
  readonly categories = signal<CategoryItem[]>([]);
  readonly featured = signal<ProductCard[]>([]);
  readonly newArrivals = signal<ProductCard[]>([]);
  readonly bestSellers = signal<ProductCard[]>([]);
  readonly offers = signal<ProductCard[]>([]);

  readonly winterCategory = computed(
    () => this.categories().find((category) => WINTER_SLUG_PATTERN.test(category.slug ?? '')) ?? null,
  );

  /** Primary hero CTA: the Suits category (core of the brand), or the full shop until categories load. */
  readonly suitsLink = computed(() => {
    const suits = findSuitsCategory(this.categories());
    return suits?.slug ? ['/shop', suits.slug] : ['/shop'];
  });

  readonly gridCategories = computed(() => {
    const winter = this.winterCategory();
    return this.categories().filter((category) => category !== winter && !!category.slug);
  });

  /** The Best Sellers carousel (its controls sit in the rail header). */
  readonly carousel = viewChild<ProductCarouselComponent>('carousel');

  readonly rails = computed<ProductRail[]>(() =>
    (
      [
        {
          id: 'new',
          kicker: 'home.newKicker',
          title: 'home.newTitle',
          link: '/shop',
          queryParams: { sort: 'newest' },
          products: this.newArrivals(),
        },
        {
          id: 'best',
          kicker: 'home.bestKicker',
          title: 'home.bestTitle',
          link: '/shop',
          queryParams: { sort: 'bestSelling' },
          products: this.bestSellers(),
        },
        {
          id: 'offers',
          kicker: 'home.offersKicker',
          title: 'home.offersTitle',
          link: '/offers',
          products: this.offers(),
        },
      ] satisfies ProductRail[]
    ).filter((rail) => rail.products.length > 0),
  );

  readonly errorTitleKey = computed<TranslationKey>(() => {
    switch (this.errorKind()) {
      case 'unavailable':
        return 'error.unavailableTitle';
      case 'server':
        return 'error.serverTitle';
      case 'unauthorized':
        return 'error.unauthorizedTitle';
      case null:
        return 'home.emptyTitle';
      default:
        return 'error.unknownTitle';
    }
  });

  readonly errorCopyKey = computed<TranslationKey>(() => {
    switch (this.errorKind()) {
      case 'unavailable':
        return 'error.unavailableCopy';
      case 'server':
        return 'error.serverCopy';
      case 'unauthorized':
        return 'error.unauthorizedCopy';
      case null:
        return 'home.emptyCopy';
      default:
        return 'error.unknownCopy';
    }
  });

  constructor() {
    this.load();
  }

  get whatsAppUrl(): string | null {
    return buildWhatsAppUrl(publicSiteSettings.WhatsAppNumber, this.i18n.t('wa.inquiry'));
  }

  categoryImage(category: CategoryItem): string {
    return resolveImageVariantUrl(category.imageUrl, 640);
  }

  categorySrcset(category: CategoryItem): string {
    return productCardSrcset(category.imageUrl);
  }

  categoryFallbacks(category: CategoryItem): readonly string[] {
    return [...imageVariantFallbacks(category.imageUrl), this.fallbackImage];
  }

  retry(): void {
    if (this.errorKind() === 'unauthorized') {
      void this.router.navigate(['/admin/login']);
      return;
    }

    this.load();
  }

  private load(): void {
    this.state.set('loading');
    this.errorKind.set(null);

    forkJoin({
      categories: this.section(this.productsService.getCategories(), [] as CategoryItem[]),
      featured: this.section(
        this.productsService
          .getCatalog({ page: 1, pageSize: 8, sort: 'featured', featured: true })
          .pipe(map((response) => response.items)),
        [] as ProductCard[],
      ),
      newArrivals: this.section(
        this.productsService
          .getCatalog({ page: 1, pageSize: 4, sort: 'newest', newArrival: true })
          .pipe(map((response) => response.items)),
        [] as ProductCard[],
      ),
      bestSellers: this.section(
        this.productsService
          .getCatalog({ page: 1, pageSize: 12, sort: 'bestSelling', bestSeller: true })
          .pipe(map((response) => response.items)),
        [] as ProductCard[],
      ),
      offers: this.section(
        this.productsService
          .getOfferProducts({ page: 1, pageSize: 4, sort: 'priceLowToHigh' })
          .pipe(map((response) => response.items)),
        [] as ProductCard[],
      ),
    })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((sections) => {
        // Featured pieces first; top up to a full row from the other edits when there are few.
        const featured = [...sections.featured.data];
        for (const product of [...sections.bestSellers.data, ...sections.newArrivals.data]) {
          if (featured.length >= 4) {
            break;
          }
          if (!featured.some((item) => item.id === product.id)) {
            featured.push(product);
          }
        }

        this.categories.set(sortCategoriesByBrandPriority(sections.categories.data));
        this.featured.set(featured);
        this.newArrivals.set(sections.newArrivals.data);
        this.bestSellers.set(sections.bestSellers.data);
        this.offers.set(sections.offers.data);

        const hasContent =
          sections.categories.data.length > 0
          || featured.length > 0
          || sections.offers.data.length > 0;

        if (!hasContent) {
          const failed = Object.values(sections).find((section) => section.error);
          this.errorKind.set(failed?.error ?? null);
          this.state.set(failed ? 'error' : 'empty');
          return;
        }

        this.state.set('ready');
        this.seoService.setPageSeo({
          title: PAGE_SEO.home.en.title,
          ar: PAGE_SEO.home.ar,
          description:
            "RICH HOUSE: men's suits, wedding suits, blazers and formalwear, tailored for every occasion. Visit our stores in Nasr City and Mohandessin or order via WhatsApp.",
          keywords: richHouseBrand.defaultKeywords,
          breadcrumbs: [{ name: 'Home', path: '/' }],
          image: 'assets/editorial/hero-tailoring-1672.webp',
          type: 'website',
          url: this.router.url,
        });
      });
  }

  private section<T>(request$: Observable<T>, fallback: T): Observable<SectionResult<T>> {
    return request$.pipe(
      map((data): SectionResult<T> => ({ data, error: null })),
      catchError((error) => of<SectionResult<T>>({ data: fallback, error: describeApiError(error).kind })),
    );
  }
}
