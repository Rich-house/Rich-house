import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { buildWhatsAppUrl, publicSiteSettings } from '../../../core/config/site-settings.config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { CategoryNamePipe, ColourNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationKey } from '../../../core/i18n/dictionary.en';
import { Auth } from '../../../core/services/auth';
import { ProductsService } from '../../../core/services/product';
import { SeoService } from '../../../core/services/seo.service';
import { colourSwatch } from '../../../core/utils/colour-swatch';
import {
  productPlaceholderImage,
  resolveCatalogThumbnailUrl,
  resolveImageUrl,
  resolveOptimizedProductImageUrl,
  resolveResponsiveProductImageUrl,
} from '../../../core/utils/image-url';
import { buildSingleItemOrderMessage } from '../../../core/utils/whatsapp-order';
import { IconComponent } from '../../../shared/components/icon/icon';
import { ProductCardComponent } from '../../../shared/components/product-card/product-card';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { AddToCartRequest } from '../../../shared/models/cart.models';
import { ProductCard, ProductDetails, ProductVariant } from '../../../shared/models/product.models';
import { EgpPricePipe } from '../../../shared/pipes/egp-price.pipe';

interface ColourOption {
  name: string;
  slug: string;
  swatch: string | null;
  stock: number;
}

interface SizeOption {
  name: string;
  stock: number | null;
}

interface ProductReview {
  userName?: string;
  rating: number;
  comment: string;
  createdAt?: string;
}

const LOW_STOCK_THRESHOLD = 3;
const MAX_QUANTITY = 20;

@Component({
  selector: 'app-details',
  standalone: true,
  imports: [
    DatePipe,
    FormsModule,
    RouterLink,
    ImageFallbackDirective,
    ProductCardComponent,
    EgpPricePipe,
    IconComponent,
    TranslatePipe,
    CategoryNamePipe,
    ColourNamePipe,
  ],
  templateUrl: './details.html',
  styleUrl: './details.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Details {
  private readonly destroyRef = inject(DestroyRef);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly productService = inject(ProductsService);
  private readonly seoService = inject(SeoService);
  readonly authService = inject(Auth);
  readonly i18n = inject(I18nService);

  private readonly zoomDialog = viewChild<ElementRef<HTMLDialogElement>>('zoomDialog');
  private readonly sizeDialog = viewChild<ElementRef<HTMLDialogElement>>('sizeDialog');

  readonly fallbackImage = productPlaceholderImage;
  readonly tailoringSizes = ['46', '48', '50', '52', '54', '56', '58', '60'];
  readonly topSizes = ['S', 'M', 'L', 'XL', 'XXL'];

  readonly product = signal<ProductDetails | null>(null);
  readonly loading = signal(true);
  readonly notFound = signal(false);
  readonly related = signal<ProductCard[]>([]);
  readonly reviews = signal<ProductReview[]>([]);

  readonly selectedColour = signal<string | null>(null);
  readonly selectedSize = signal<string | null>(null);
  readonly quantity = signal(1);
  readonly activeIndex = signal(0);
  readonly zoomed = signal(false);
  readonly zoomOrigin = signal('50% 50%');
  readonly validation = signal<TranslationKey | null>(null);
  readonly adding = signal(false);
  readonly addResult = signal<'added' | 'error' | null>(null);

  newReview = { rating: 5, comment: '' };
  readonly reviewState = signal<'idle' | 'sending' | 'sent' | 'error' | 'empty'>('idle');

  private touchStartX: number | null = null;

  /** Active, colour-carrying variants in admin sort order. */
  private readonly variants = computed<ProductVariant[]>(() =>
    [...(this.product()?.variants ?? [])]
      .filter((variant) => variant.isActive !== false)
      .sort((a, b) => a.sortOrder - b.sortOrder),
  );

  readonly colours = computed<ColourOption[]>(() => {
    const options: ColourOption[] = [];
    for (const variant of this.variants()) {
      const name = variant.colorName?.trim();
      if (!name) {
        continue;
      }

      const slug = variant.colorSlug || name.toLowerCase();
      const existing = options.find((option) => option.slug === slug);
      if (existing) {
        existing.stock += Math.max(0, variant.stockQuantity);
      } else {
        options.push({ name, slug, swatch: colourSwatch(name), stock: Math.max(0, variant.stockQuantity) });
      }
    }
    return options;
  });

  readonly hasColours = computed(() => this.colours().length > 0);

  readonly selectedColourOption = computed(
    () => this.colours().find((colour) => colour.slug === this.selectedColour()) ?? null,
  );

  readonly sizes = computed<SizeOption[]>(() => {
    const product = this.product();
    if (!product) {
      return [];
    }

    const sized = this.variants().filter((variant) => !!variant.sizeName?.trim());
    if (sized.length === 0) {
      return (product.sizes ?? []).map((name) => ({ name, stock: null }));
    }

    const colour = this.selectedColour();
    const names: string[] = [];
    for (const variant of sized) {
      if (!names.includes(variant.sizeName!.trim())) {
        names.push(variant.sizeName!.trim());
      }
    }

    return names.map((name) => {
      const matching = sized.filter(
        (variant) =>
          variant.sizeName!.trim() === name
          && (!colour || !this.hasColours() || (variant.colorSlug || variant.colorName?.toLowerCase()) === colour),
      );
      return { name, stock: matching.reduce((sum, variant) => sum + Math.max(0, variant.stockQuantity), 0) };
    });
  });

  readonly selectedVariant = computed<ProductVariant | null>(() => {
    const colour = this.selectedColour();
    const size = this.selectedSize();
    return (
      this.variants().find(
        (variant) =>
          (!this.hasColours() || (variant.colorSlug || variant.colorName?.toLowerCase()) === colour)
          && (!this.sizes().length || (variant.sizeName ?? '').trim() === (size ?? '')),
      ) ?? null
    );
  });

  /** Stock for the current selection: variant → colour total → product. */
  readonly availableStock = computed(() => {
    const product = this.product();
    if (!product) {
      return 0;
    }

    if (this.variants().length === 0) {
      return Math.max(0, product.stockQuantity);
    }

    const variant = this.selectedVariant();
    if (variant) {
      return Math.max(0, variant.stockQuantity);
    }

    const colour = this.selectedColourOption();
    if (colour && !this.selectedSize()) {
      return colour.stock;
    }

    if (this.selectedSize()) {
      return this.sizes().find((size) => size.name === this.selectedSize())?.stock ?? 0;
    }

    return this.variants().reduce((sum, item) => sum + Math.max(0, item.stockQuantity), 0);
  });

  readonly stockLabel = computed<{ key: TranslationKey; count?: number; tone: 'ok' | 'low' | 'out' }>(() => {
    const stock = this.availableStock();
    if (stock <= 0) {
      return { key: this.selectedColour() && this.selectedSize() ? 'pd.comboUnavailable' : 'pd.outOfStock', tone: 'out' };
    }

    if (stock <= LOW_STOCK_THRESHOLD) {
      return { key: 'pd.lowStock', count: stock, tone: 'low' };
    }

    return { key: 'pd.inStock', tone: 'ok' };
  });

  readonly unitPrice = computed(() => this.selectedVariant()?.priceOverride ?? this.product()?.price ?? 0);

  readonly hasCompareAt = computed(() => {
    const product = this.product();
    return !!product?.compareAtPrice && product.compareAtPrice > this.unitPrice();
  });

  readonly discountPercent = computed(() => {
    const compareAt = this.product()?.compareAtPrice;
    return this.hasCompareAt() && compareAt
      ? Math.round(((compareAt - this.unitPrice()) / compareAt) * 100)
      : null;
  });

  readonly maxQuantity = computed(() => Math.max(1, Math.min(MAX_QUANTITY, this.availableStock())));

  /**
   * Images follow colour order by convention: when the image count divides evenly by the
   * number of colours, each colour owns an equal, consecutive group. Otherwise all images show.
   */
  readonly galleryImages = computed<string[]>(() => {
    const images = this.product()?.imageUrls ?? [];
    if (images.length === 0) {
      return [];
    }

    const colours = this.colours();
    const colourIndex = colours.findIndex((colour) => colour.slug === this.selectedColour());
    if (colours.length > 1 && colourIndex >= 0 && images.length % colours.length === 0) {
      const groupSize = images.length / colours.length;
      return images.slice(colourIndex * groupSize, (colourIndex + 1) * groupSize);
    }

    return images;
  });

  readonly activeImage = computed(() => this.galleryImages()[this.activeIndex()] ?? null);

  readonly displayDescription = computed(
    () => this.clean(this.product()?.description) || this.clean(this.product()?.shortDescription),
  );

  readonly summary = computed(() => {
    const source = this.clean(this.product()?.shortDescription) || this.clean(this.product()?.description);
    if (!source) {
      return '';
    }

    const sentence = source.match(/^.*?[.!?](?:\s|$)/)?.[0]?.trim() || source;
    return sentence.length > 180 ? `${sentence.slice(0, 177).trimEnd()}…` : sentence;
  });

  constructor() {
    this.route.paramMap.pipe(takeUntilDestroyed(this.destroyRef)).subscribe((params) => {
      const slug = params.get('slug');
      const id = params.get('id');
      if (slug) {
        this.load(this.productService.getProductBySlug(slug));
      } else if (id) {
        this.load(this.productService.getProductById(id));
      } else {
        this.loading.set(false);
        this.notFound.set(true);
      }
    });
  }

  @HostListener('document:keydown', ['$event'])
  onKeydown(event: KeyboardEvent): void {
    if (!this.zoomDialog()?.nativeElement.open) {
      return;
    }

    if (event.key === 'ArrowRight') {
      this.i18n.isArabic() ? this.previousImage() : this.nextImage();
    } else if (event.key === 'ArrowLeft') {
      this.i18n.isArabic() ? this.nextImage() : this.previousImage();
    }
  }

  // ---------- Gallery ----------
  mainSrc(path: string | null): string {
    return path ? resolveOptimizedProductImageUrl(path) : this.fallbackImage;
  }

  mainSrcset(path: string | null): string | null {
    return path ? `${resolveResponsiveProductImageUrl(path)} 720w, ${resolveOptimizedProductImageUrl(path)} 1024w` : null;
  }

  thumbSrc(path: string): string {
    return resolveCatalogThumbnailUrl(path);
  }

  fallbacks(path: string | null): readonly string[] {
    return [resolveImageUrl(path), this.fallbackImage];
  }

  selectImage(index: number): void {
    const total = this.galleryImages().length;
    if (total === 0) {
      return;
    }

    this.activeIndex.set((index + total) % total);
    this.zoomed.set(false);
  }

  nextImage(): void {
    this.selectImage(this.activeIndex() + 1);
  }

  previousImage(): void {
    this.selectImage(this.activeIndex() - 1);
  }

  onGalleryKeydown(event: KeyboardEvent): void {
    const forward = this.i18n.isArabic() ? 'ArrowLeft' : 'ArrowRight';
    const backward = this.i18n.isArabic() ? 'ArrowRight' : 'ArrowLeft';
    if (event.key === forward) {
      event.preventDefault();
      this.nextImage();
    } else if (event.key === backward) {
      event.preventDefault();
      this.previousImage();
    }
  }

  onTouchStart(event: TouchEvent): void {
    this.touchStartX = event.touches[0]?.clientX ?? null;
  }

  onTouchEnd(event: TouchEvent): void {
    if (this.touchStartX === null) {
      return;
    }

    const delta = (event.changedTouches[0]?.clientX ?? this.touchStartX) - this.touchStartX;
    this.touchStartX = null;
    if (Math.abs(delta) < 40) {
      return;
    }

    const swipedLeft = delta < 0;
    const forward = this.i18n.isArabic() ? !swipedLeft : swipedLeft;
    if (forward) {
      this.nextImage();
    } else {
      this.previousImage();
    }
  }

  openZoom(): void {
    if (!this.activeImage()) {
      return;
    }

    this.zoomed.set(false);
    this.zoomDialog()?.nativeElement.showModal();
  }

  closeZoom(): void {
    this.zoomDialog()?.nativeElement.close();
  }

  toggleZoom(event: MouseEvent): void {
    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    const x = ((event.clientX - rect.left) / rect.width) * 100;
    const y = ((event.clientY - rect.top) / rect.height) * 100;
    this.zoomOrigin.set(`${x}% ${y}%`);
    this.zoomed.update((value) => !value);
  }

  panZoom(event: MouseEvent): void {
    if (!this.zoomed()) {
      return;
    }

    const target = event.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    this.zoomOrigin.set(
      `${((event.clientX - rect.left) / rect.width) * 100}% ${((event.clientY - rect.top) / rect.height) * 100}%`,
    );
  }

  // ---------- Options ----------
  selectColour(colour: ColourOption): void {
    this.selectedColour.set(colour.slug);
    this.activeIndex.set(0);
    this.validation.set(null);
    this.addResult.set(null);

    const size = this.selectedSize();
    const sizeOption = this.sizes().find((option) => option.name === size);
    if (size && sizeOption && sizeOption.stock === 0) {
      this.selectedSize.set(null);
    }
    this.clampQuantity();
  }

  selectSize(size: SizeOption): void {
    if (size.stock === 0) {
      return;
    }

    this.selectedSize.set(size.name);
    this.validation.set(null);
    this.addResult.set(null);
    this.clampQuantity();
  }

  changeQuantity(delta: number): void {
    this.quantity.set(Math.min(this.maxQuantity(), Math.max(1, this.quantity() + delta)));
  }

  openSizeGuide(): void {
    this.sizeDialog()?.nativeElement.showModal();
  }

  closeSizeGuide(): void {
    this.sizeDialog()?.nativeElement.close();
  }

  onDialogBackdrop(event: MouseEvent, dialog: HTMLDialogElement): void {
    if (event.target === dialog) {
      dialog.close();
    }
  }

  // ---------- Ordering ----------
  orderViaWhatsApp(): void {
    const product = this.product();
    if (!product || !this.validateSelection()) {
      return;
    }

    const colour = this.selectedColourOption()?.name ?? null;
    const message = buildSingleItemOrderMessage(
      {
        productId: product.id,
        productName: product.name,
        productSlug: product.slug,
        color: colour,
        size: this.selectedSize(),
        quantity: this.quantity(),
        unitPrice: this.unitPrice(),
      },
      (key, params) => this.i18n.t(key, params),
      this.i18n.lang(),
      null,
      (value) => this.i18n.colourForMessage(value),
    );
    const url = buildWhatsAppUrl(publicSiteSettings.WhatsAppNumber, message);
    if (url) {
      window.open(url, '_blank', 'noopener,noreferrer');
    }
  }

  addToBag(): void {
    const product = this.product();
    if (!product || this.adding() || !this.validateSelection()) {
      return;
    }

    this.adding.set(true);
    this.addResult.set(null);
    const payload: AddToCartRequest = {
      productId: product.id,
      quantity: this.quantity(),
      productImage: this.galleryImages()[0] ?? product.imageUrls[0] ?? '',
      productName: product.name,
      productSlug: product.slug,
      selectedSize: this.selectedSize() ?? '',
      color: this.selectedColourOption()?.name ?? null,
      unitPrice: this.unitPrice(),
    };

    this.productService
      .addToCart(payload)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.adding.set(false);
          this.addResult.set('added');
        },
        error: () => {
          this.adding.set(false);
          this.addResult.set('error');
        },
      });
  }

  // ---------- Reviews ----------
  submitReview(): void {
    const product = this.product();
    if (!product) {
      return;
    }

    if (!this.newReview.comment.trim()) {
      this.reviewState.set('empty');
      return;
    }

    this.reviewState.set('sending');
    this.productService
      .addReview({ productId: product.id, rating: Number(this.newReview.rating), comment: this.newReview.comment })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.reviewState.set('sent');
          this.newReview = { rating: 5, comment: '' };
          this.loadReviews(product.id);
        },
        error: () => this.reviewState.set('error'),
      });
  }

  stars(rating: number): boolean[] {
    const value = Math.max(0, Math.min(5, Math.round(rating)));
    return Array.from({ length: 5 }, (_, index) => index < value);
  }

  // ---------- Loading ----------
  private load(request: ReturnType<ProductsService['getProductById']>): void {
    this.loading.set(true);
    this.notFound.set(false);
    request.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (product) => this.onProduct(product),
      error: () => {
        this.product.set(null);
        this.loading.set(false);
        this.notFound.set(true);
      },
    });
  }

  private onProduct(product: ProductDetails): void {
    this.product.set(product);
    this.loading.set(false);
    this.activeIndex.set(0);
    this.quantity.set(1);
    this.selectedSize.set(null);
    this.validation.set(null);
    this.addResult.set(null);

    const firstAvailable = this.colours().find((colour) => colour.stock > 0) ?? this.colours()[0];
    this.selectedColour.set(firstAvailable?.slug ?? null);

    const sizes = this.sizes();
    if (sizes.length === 1 && sizes[0].stock !== 0) {
      this.selectedSize.set(sizes[0].name);
    }

    this.seoService.setProductSeo(product, this.router.url);
    this.loadReviews(product.id);
    this.productService
      .getProductsByCategoryId(product.categoryId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (items) => this.related.set(items.filter((item) => item.id !== product.id).slice(0, 4)),
        error: () => this.related.set([]),
      });
  }

  private loadReviews(productId: number): void {
    this.productService
      .getProductReviews(productId)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (reviews) => this.reviews.set(Array.isArray(reviews) ? reviews : []),
        error: () => this.reviews.set([]),
      });
  }

  private validateSelection(): boolean {
    if (this.hasColours() && !this.selectedColour()) {
      this.validation.set('pd.colourRequired');
      return false;
    }

    if (this.sizes().length > 0 && !this.selectedSize()) {
      this.validation.set('pd.sizeRequired');
      return false;
    }

    if (this.availableStock() <= 0) {
      this.validation.set('pd.comboUnavailable');
      return false;
    }

    this.validation.set(null);
    return true;
  }

  private clampQuantity(): void {
    this.quantity.set(Math.min(this.maxQuantity(), Math.max(1, this.quantity())));
  }

  private clean(copy?: string | null): string {
    const cleaned = copy?.replace(/\s+/g, ' ').trim() ?? '';
    if (/provisional catalog entry|inferred from the supplied photography/i.test(cleaned)) {
      return '';
    }

    return cleaned;
  }
}
