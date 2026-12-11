import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  HostListener,
  inject,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, NavigationEnd, Router, RouterModule } from '@angular/router';
import { combineLatest, filter } from 'rxjs';
import { ProductsService } from '../../../core/services/product';
import {
  richHouseBrand,
} from '../../../core/config/site-settings.config';
import { SeoService } from '../../../core/services/seo.service';
import { CategoryItem } from '../../../shared/models/category.models';
import { CatalogQuery, PaginationMeta, ProductCard } from '../../../shared/models/product.models';
import { ProductCardComponent } from '../../../shared/components/product-card/product-card';
import { IconComponent } from '../../../shared/components/icon/icon';
import { I18nService } from '../../../core/i18n/i18n.service';
import { CategoryNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationKey } from '../../../core/i18n/dictionary.en';
import { sortCategoriesByBrandPriority } from '../../../core/utils/category-priority';

interface FilterChip {
  id: string;
  label: string;
}

type CatalogMode = 'shop' | 'offers';

import { PAGE_SEO, categorySeo } from '../../../core/config/locale-seo';
@Component({
  selector: 'app-product',
  standalone: true,
  imports: [FormsModule, RouterModule, ProductCardComponent, IconComponent, TranslatePipe, CategoryNamePipe],
  templateUrl: './product.html',
  styleUrl: './product.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Product {
  private readonly destroyRef = inject(DestroyRef);
  private readonly productService = inject(ProductsService);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly seoService = inject(SeoService);
  readonly i18n = inject(I18nService);

  readonly sortOptions: { value: string; label: TranslationKey }[] = [
    { value: 'featured', label: 'shop.sortFeatured' },
    { value: 'newest', label: 'shop.sortNewest' },
    { value: 'priceLowToHigh', label: 'shop.sortPriceLow' },
    { value: 'priceHighToLow', label: 'shop.sortPriceHigh' },
    { value: 'bestSelling', label: 'shop.sortBest' },
  ];
  readonly skeletonItems = [1, 2, 3, 4, 5, 6];

  readonly sizeOptions = [
    '46',
    '48',
    '50',
    '52',
    '54',
    '56',
    '58',
    '60',
    'S',
    'M',
    'L',
    'XL',
    'XXL',
  ];

  mode: CatalogMode = 'shop';
  categories: CategoryItem[] = [];
  private categoriesLoaded = false;
  products: ProductCard[] = [];
  loading = true;
  errorMessage = '';
  mobileFiltersOpen = false;

  filters = {
    search: '',
    sort: 'featured',
    size: '',
    minPrice: '',
    maxPrice: '',
    inStock: false,
    onOffer: false,
    page: 1,
  };

  meta: PaginationMeta = {
    page: 1,
    pageSize: 12,
    totalItems: 0,
    totalPages: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  };

  categorySlug: string | null = null;

  constructor() {
    this.productService
      .getCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe((categories) => {
        this.categories = sortCategoriesByBrandPriority(categories ?? []);
        this.categoriesLoaded = true;
        this.updateCatalogSeo();
        this.cdr.markForCheck();
      });

    combineLatest([this.route.data, this.route.paramMap, this.route.queryParamMap])
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe(([data, params, queryParams]) => {
        this.mode = data['offersOnly'] ? 'offers' : 'shop';
        this.categorySlug = this.mode === 'shop' ? params.get('categorySlug') : null;
        this.filters = {
          search: queryParams.get('search') ?? '',
          sort: queryParams.get('sort') ?? 'featured',
          size: queryParams.get('size') ?? '',
          minPrice: queryParams.get('minPrice') ?? '',
          maxPrice: queryParams.get('maxPrice') ?? '',
          inStock: queryParams.get('inStock') === 'true',
          onOffer: this.mode === 'offers' || queryParams.get('onOffer') === 'true',
          page: Number(queryParams.get('page') ?? '1') || 1,
        };
        this.loadCatalog();
        this.cdr.markForCheck();
      });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        // Keep the mobile filter drawer open while filters auto-apply; it closes from its own button.
        this.cdr.markForCheck();
      });

    this.destroyRef.onDestroy(() => {
      document.documentElement.style.overflow = '';
    });
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.mobileFiltersOpen) {
      this.closeFilters();
    }
  }

  get heading(): string {
    if (this.mode === 'offers') {
      return this.i18n.t('shop.offersTitle');
    }

    if (this.selectedCategory) {
      return this.i18n.categoryName(this.selectedCategory.name);
    }

    if (this.unknownCategory) {
      return this.i18n.t('shop.categoryNotFoundTitle');
    }

    return this.categorySlug ? this.i18n.t('common.loading') : this.i18n.t('shop.allTitle');
  }

  get subheading(): string {
    if (this.mode === 'offers') {
      return this.i18n.t('shop.offersIntro');
    }

    if (this.filters.search) {
      return this.i18n.t('shop.searchIntro', { query: this.filters.search });
    }

    if (this.selectedCategory) {
      return this.i18n.t('shop.categoryIntro', { name: this.i18n.categoryName(this.selectedCategory.name) });
    }

    return this.i18n.t('shop.intro');
  }

  get resultLabel(): string {
    return this.meta.totalItems === 1
      ? this.i18n.t('shop.result1')
      : this.i18n.t('shop.results', { count: this.meta.totalItems });
  }

  get filterCount(): number {
    return this.chips.length;
  }

  /** Active filters as removable chips (category is shown in the pill row instead). */
  get chips(): FilterChip[] {
    const chips: FilterChip[] = [];

    if (this.filters.search) {
      chips.push({ id: 'search', label: this.i18n.t('shop.chipSearch', { query: this.filters.search }) });
    }

    if (this.filters.size) {
      chips.push({ id: 'size', label: this.i18n.t('shop.chipSize', { size: this.filters.size }) });
    }

    if (this.filters.minPrice || this.filters.maxPrice) {
      chips.push({
        id: 'price',
        label: this.i18n.t('shop.chipPrice', {
          min: this.filters.minPrice || '0',
          max: this.filters.maxPrice || this.i18n.t('shop.chipAny'),
        }),
      });
    }

    if (this.filters.inStock) {
      chips.push({ id: 'inStock', label: this.i18n.t('shop.chipInStock') });
    }

    if (this.filters.onOffer && this.mode !== 'offers') {
      chips.push({ id: 'onOffer', label: this.i18n.t('shop.chipOffers') });
    }

    return chips;
  }

  removeChip(id: string): void {
    switch (id) {
      case 'search':
        this.filters.search = '';
        break;
      case 'size':
        this.filters.size = '';
        break;
      case 'price':
        this.filters.minPrice = '';
        this.filters.maxPrice = '';
        break;
      case 'inStock':
        this.filters.inStock = false;
        break;
      case 'onOffer':
        this.filters.onOffer = false;
        break;
    }

    this.applyFilters();
  }

  toggleSize(size: string): void {
    this.filters.size = this.filters.size === size ? '' : size;
    this.applyFilters();
  }

  openFilters(): void {
    this.mobileFiltersOpen = true;
    document.documentElement.style.overflow = 'hidden';
    this.cdr.markForCheck();
  }

  closeFilters(): void {
    this.mobileFiltersOpen = false;
    document.documentElement.style.overflow = '';
    this.cdr.markForCheck();
  }

  /** The URL names a category that is not in the loaded list. */
  get unknownCategory(): boolean {
    return !!this.categorySlug && this.categoriesLoaded && !this.selectedCategory;
  }

  get selectedCategory(): CategoryItem | null {
    if (!this.categorySlug) {
      return null;
    }

    return this.categories.find((category) => category.slug === this.categorySlug) ?? null;
  }

  get categoryLinks(): CategoryItem[] {
    return this.categories.filter((category) => !!category.slug);
  }

  get showPagination(): boolean {
    return this.meta.totalPages > 1;
  }

  get pageNumbers(): number[] {
    const total = this.meta.totalPages;
    const current = this.meta.page;
    const start = Math.max(1, current - 1);
    const end = Math.min(total, current + 1);
    const pages: number[] = [];

    for (let page = start; page <= end; page += 1) {
      pages.push(page);
    }

    return pages;
  }

  applyFilters(resetPage = true): void {
    this.navigateWithFilters(resetPage ? 1 : this.filters.page);
  }

  changeCategory(categorySlug: string | null): void {
    const target = categorySlug ? ['/shop', categorySlug] : ['/shop'];
    this.router.navigate(target, {
      queryParams: this.buildQueryParams(1),
    });
  }

  clearFilters(): void {
    this.filters = {
      search: '',
      sort: 'featured',
      size: '',
      minPrice: '',
      maxPrice: '',
      inStock: false,
      onOffer: this.mode === 'offers',
      page: 1,
    };

    if (this.mode === 'offers') {
      this.router.navigate(['/offers'], { queryParams: this.buildQueryParams(1) });
      return;
    }

    this.router.navigate(this.categorySlug ? ['/shop', this.categorySlug] : ['/shop'], {
      queryParams: this.buildQueryParams(1),
    });
  }

  goToPage(page: number): void {
    if (page < 1 || page > this.meta.totalPages || page === this.meta.page) {
      return;
    }

    this.navigateWithFilters(page);
  }

  retry(): void {
    this.loadCatalog();
  }

  trackById(_index: number, item: { id: number }): number {
    return item.id;
  }

  private loadCatalog(): void {
    this.loading = true;
    this.errorMessage = '';

    const query: CatalogQuery = {
      page: this.filters.page,
      pageSize: 12,
      search: this.filters.search || undefined,
      categorySlug: this.mode === 'shop' ? (this.categorySlug ?? undefined) : undefined,
      size: this.filters.size || undefined,
      minPrice: this.filters.minPrice ? Number(this.filters.minPrice) : undefined,
      maxPrice: this.filters.maxPrice ? Number(this.filters.maxPrice) : undefined,
      inStock: this.filters.inStock || undefined,
      onOffer: this.filters.onOffer || undefined,
      sort: this.filters.sort,
    };

    const request =
      this.mode === 'offers'
        ? this.productService.getOfferProducts(query)
        : this.productService.getCatalog(query);

    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (response) => {
        this.products = response.items;
        this.meta = response.meta;
        this.loading = false;
        this.updateCatalogSeo();
        this.cdr.markForCheck();
      },
      error: () => {
        this.products = [];
        this.loading = false;
        this.errorMessage = 'error';
        this.cdr.markForCheck();
      },
    });
  }

  private updateCatalogSeo(): void {
    if (this.mode === 'offers') {
      this.seoService.setPageSeo({
        title: `Current Offers | ${richHouseBrand.name}`,
        description:
          'Discover current Rich House offers across premium menswear, suits, shirts, and formalwear.',
        keywords: [
          richHouseBrand.name,
          'offers',
          'discounts',
          'menswear sale',
          'formalwear offers',
        ],
        breadcrumbs: [
          { name: 'Home', path: '/' },
          { name: 'Offers', path: '/offers' },
        ],
        image: this.products[0]?.imageUrls[0] ?? null,
        url: this.listingUrl,
        ar: PAGE_SEO.offers.ar,
      });
      return;
    }

    if (this.unknownCategory) {
      this.seoService.setPageSeo({
        title: `Category not found | ${richHouseBrand.name}`,
        ar: { title: 'القسم غير متاح | ريتش هاوس' },
        robots: 'noindex,follow',
        url: this.router.url,
      });
      return;
    }

    if (this.selectedCategory) {
      this.seoService.setPageSeo({
        ...categorySeo(this.selectedCategory, 'en'),
        ar: categorySeo(this.selectedCategory, 'ar'),
        keywords: [
          this.selectedCategory.name,
          `${this.selectedCategory.name} ${richHouseBrand.name}`,
          richHouseBrand.name,
          'menswear',
          'formalwear',
          'shop Egypt',
        ],
        breadcrumbs: [
          { name: 'Home', path: '/' },
          { name: 'Shop', path: '/shop' },
          {
            name: this.selectedCategory.name,
            path: `/shop/${this.selectedCategory.slug ?? ''}`,
          },
        ],
        image: this.selectedCategory.imageUrl ?? this.products[0]?.imageUrls[0] ?? null,
        url: this.listingUrl,
      });
      return;
    }

    this.seoService.setPageSeo({
      title: this.filters.search
        ? `Search: ${this.filters.search.trim()} | ${richHouseBrand.name}`
        : `Shop | ${richHouseBrand.name}`,
      description:
        'Browse the Rich House menswear collection, including suits, shirts, elevated essentials, and formalwear.',
      keywords: this.filters.search
        ? [
            this.filters.search.trim(),
            richHouseBrand.name,
            'menswear search',
            'formalwear',
          ]
        : [
            richHouseBrand.name,
            'shop',
            'menswear',
            'formalwear',
            'suits',
            'shirts',
            'belts',
            'shoes',
          ],
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'Shop', path: '/shop' },
      ],
      image: this.products[0]?.imageUrls[0] ?? null,
      url: this.listingUrl,
      ar: this.filters.search
        ? { title: `بحث: ${this.filters.search.trim()} | ريتش هاوس`, description: PAGE_SEO.shop.ar.description }
        : PAGE_SEO.shop.ar,
      // Internal search results are not landing pages.
      robots: this.filters.search ? 'noindex,follow' : undefined,
    });
  }

  /** Canonical for a listing: filters and sorting are variations of the same page; pages are not. */
  private get listingUrl(): string {
    const path = this.router.url.split(/[?#]/)[0];
    return this.filters.page > 1 ? `${path}?page=${this.filters.page}` : path;
  }

  private navigateWithFilters(page: number): void {
    const target =
      this.mode === 'offers'
        ? ['/offers']
        : this.categorySlug
          ? ['/shop', this.categorySlug]
          : ['/shop'];
    this.router.navigate(target, {
      queryParams: this.buildQueryParams(page),
    });
  }

  private buildQueryParams(page: number): Record<string, string | number | boolean> {
    const queryParams: Record<string, string | number | boolean> = {
      sort: this.filters.sort,
      page,
    };

    if (this.filters.search) {
      queryParams['search'] = this.filters.search;
    }

    if (this.filters.size) {
      queryParams['size'] = this.filters.size;
    }

    if (this.filters.minPrice) {
      queryParams['minPrice'] = this.filters.minPrice;
    }

    if (this.filters.maxPrice) {
      queryParams['maxPrice'] = this.filters.maxPrice;
    }

    if (this.filters.inStock) {
      queryParams['inStock'] = true;
    }

    if (this.filters.onOffer && this.mode !== 'offers') {
      queryParams['onOffer'] = true;
    }

    return queryParams;
  }
}
