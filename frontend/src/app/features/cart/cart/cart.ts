import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { forkJoin, of } from 'rxjs';
import { catchError, map } from 'rxjs/operators';
import { buildWhatsAppUrl, publicSiteSettings } from '../../../core/config/site-settings.config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ColourNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ProductsService } from '../../../core/services/product';
import {
  productPlaceholderImage,
  BAG_LINE_SIZES,
  imageVariantFallbacks,
  productSmallSrcset,
  resolveSmallProductImageUrl,
} from '../../../core/utils/image-url';
import { buildCartOrderMessage } from '../../../core/utils/whatsapp-order';
import { IconComponent } from '../../../shared/components/icon/icon';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { CartItem, CartResponse, getCartItemKey } from '../../../shared/models/cart.models';
import { ProductDetails } from '../../../shared/models/product.models';
import { EgpPricePipe } from '../../../shared/pipes/egp-price.pipe';

const NOTES_STORAGE_KEY = 'rich_house_order_notes';
const MAX_QUANTITY = 99;

import { TrackingService } from '../../../core/marketing/tracking.service';
@Component({
  selector: 'app-cart',
  standalone: true,
  imports: [
    FormsModule,
    RouterLink,
    ImageFallbackDirective,
    EgpPricePipe,
    TranslatePipe,
    ColourNamePipe,
    IconComponent,
  ],
  templateUrl: './cart.html',
  styleUrls: ['./cart.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Cart {
  private readonly destroyRef = inject(DestroyRef);
  private readonly productService = inject(ProductsService);
  readonly i18n = inject(I18nService);

  readonly fallbackImage = productPlaceholderImage;
  readonly imageSizes = BAG_LINE_SIZES;
  readonly cart = signal<CartResponse | null>(null);
  readonly loading = signal(true);
  readonly busyKey = signal<string | null>(null);
  readonly errorMessage = signal(false);
  readonly lastRemoved = signal<CartItem | null>(null);
  /** Stock limit per line (variant stock when known), from the cached product details. */
  readonly stockLimits = signal<Record<string, number>>({});
  readonly notes = signal(this.readNotes());

  readonly items = computed(() => this.cart()?.items ?? []);
  readonly itemCount = computed(() => this.items().reduce((sum, item) => sum + item.quantity, 0));
  readonly total = computed(() =>
    this.items().reduce((sum, item) => sum + item.unitPrice * item.quantity, 0),
  );

  private readonly tracking = inject(TrackingService);

  /** Reports the WhatsApp tap as a lead (when tracking is configured); the link opens as before. */
  onWhatsAppOrder(): void {
    this.tracking.whatsAppOrderStarted(
      this.items().map((item) => ({ id: item.productId, name: item.productName, price: item.unitPrice, quantity: item.quantity })),
    );
  }

  readonly whatsAppHref = computed(() => {
    const cart = this.cart();
    if (!cart || cart.items.length === 0) {
      return null;
    }

    const message = buildCartOrderMessage(
      cart,
      this.notes(),
      (key, params) => this.i18n.t(key, params),
      this.i18n.lang(),
      (colour) => this.i18n.colourForMessage(colour),
    );
    return buildWhatsAppUrl(publicSiteSettings.WhatsAppNumber, message);
  });

  constructor() {
    this.loadCart();
  }

  key(item: CartItem): string {
    return getCartItemKey(item);
  }

  image(item: CartItem): string {
    return resolveSmallProductImageUrl(item.productImage);
  }

  imageFallbacks(item: CartItem): readonly string[] {
    return [...imageVariantFallbacks(item.productImage), this.fallbackImage];
  }

  imageSrcset(item: CartItem): string {
    return productSmallSrcset(item.productImage);
  }

  productLink(item: CartItem): (string | number)[] {
    return item.productSlug ? ['/product', item.productSlug] : ['/details', item.productId];
  }

  maxQuantity(item: CartItem): number {
    return Math.max(1, Math.min(MAX_QUANTITY, this.stockLimits()[this.key(item)] ?? MAX_QUANTITY));
  }

  updateNotes(value: string): void {
    this.notes.set(value);
    try {
      sessionStorage.setItem(NOTES_STORAGE_KEY, value);
    } catch {
      // Notes are a convenience only.
    }
  }

  changeQuantity(item: CartItem, change: number): void {
    const quantity = item.quantity + change;
    if (quantity < 1 || quantity > this.maxQuantity(item) || this.busyKey()) {
      return;
    }

    this.busyKey.set(this.key(item));
    this.errorMessage.set(false);
    this.productService
      .updateQuantity(item.productId, quantity, item.size, item.color ?? null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadCart(false),
        error: () => {
          this.busyKey.set(null);
          this.errorMessage.set(true);
        },
      });
  }

  remove(item: CartItem): void {
    if (this.busyKey()) {
      return;
    }

    this.busyKey.set(this.key(item));
    this.errorMessage.set(false);
    this.productService
      .removeItem(item.productId, item.size, item.color ?? null)
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => {
          this.lastRemoved.set(item);
          this.loadCart(false);
        },
        error: (error) => {
          if (error?.status === 204) {
            this.lastRemoved.set(item);
            this.loadCart(false);
            return;
          }

          this.busyKey.set(null);
          this.errorMessage.set(true);
        },
      });
  }

  undoRemove(): void {
    const item = this.lastRemoved();
    if (!item) {
      return;
    }

    this.lastRemoved.set(null);
    this.productService
      .addToCart({
        productId: item.productId,
        quantity: item.quantity,
        selectedSize: item.size,
        color: item.color ?? null,
        productImage: item.productImage,
        productName: item.productName,
        productSlug: item.productSlug ?? null,
        unitPrice: item.unitPrice,
      })
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: () => this.loadCart(false),
        error: () => this.errorMessage.set(true),
      });
  }

  private loadCart(showLoading = true): void {
    if (showLoading) {
      this.loading.set(true);
    }

    this.productService
      .getCart()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (cart) => {
          this.cart.set(cart);
          this.loading.set(false);
          this.busyKey.set(null);
          this.loadStockLimits(cart.items);
        },
        error: () => {
          this.loading.set(false);
          this.busyKey.set(null);
          this.errorMessage.set(true);
        },
      });
  }

  private loadStockLimits(items: CartItem[]): void {
    const productIds = [...new Set(items.map((item) => item.productId))];
    if (productIds.length === 0) {
      return;
    }

    forkJoin(
      productIds.map((id) =>
        this.productService.getProductById(id).pipe(catchError(() => of(null as ProductDetails | null))),
      ),
    )
      .pipe(
        map((products) => {
          const limits: Record<string, number> = {};
          for (const item of items) {
            const product = products.find((candidate) => candidate?.id === item.productId);
            if (!product) {
              continue;
            }

            const variant = product.variants?.find(
              (candidate) =>
                candidate.isActive
                && (candidate.sizeName ?? '') === (item.size ?? '')
                && (!item.color || candidate.colorName === item.color),
            );
            const stock = variant ? variant.stockQuantity : product.stockQuantity;
            limits[this.key(item)] = Math.max(item.quantity, stock);
          }
          return limits;
        }),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe((limits) => this.stockLimits.set(limits));
  }

  private readNotes(): string {
    try {
      return sessionStorage.getItem(NOTES_STORAGE_KEY) ?? '';
    } catch {
      return '';
    }
  }
}
