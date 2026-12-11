import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { buildWhatsAppUrl, publicSiteSettings } from '../../../core/config/site-settings.config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { ColourNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ProductsService } from '../../../core/services/product';
import {
  productPlaceholderImage,
  ORDER_LINE_SIZES,
  imageVariantFallbacks,
  productSmallSrcset,
  resolveSmallProductImageUrl,
} from '../../../core/utils/image-url';
import { buildCartOrderMessage } from '../../../core/utils/whatsapp-order';
import { IconComponent } from '../../../shared/components/icon/icon';
import { ImageFallbackDirective } from '../../../shared/directives/image-fallback.directive';
import { CartItem, CartResponse, getCartItemKey } from '../../../shared/models/cart.models';
import { EgpPricePipe } from '../../../shared/pipes/egp-price.pipe';

/**
 * Order review page. Kept reachable at /create-order for existing links, but the normal
 * customer flow now orders straight from the product page or the bag.
 */
import { TrackingService } from '../../../core/marketing/tracking.service';
@Component({
  selector: 'app-order',
  standalone: true,
  imports: [FormsModule, RouterLink, ImageFallbackDirective, EgpPricePipe, TranslatePipe, ColourNamePipe, IconComponent],
  templateUrl: './order.html',
  styleUrls: ['./order.css'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class OrderComponent {
  private readonly destroyRef = inject(DestroyRef);
  private readonly productService = inject(ProductsService);
  readonly i18n = inject(I18nService);

  readonly fallbackImage = productPlaceholderImage;
  readonly imageSizes = ORDER_LINE_SIZES;
  readonly cart = signal<CartResponse | null>(null);
  readonly loading = signal(true);
  readonly notes = signal('');

  readonly items = computed(() => this.cart()?.items ?? []);
  readonly total = computed(() => this.items().reduce((sum, item) => sum + item.unitPrice * item.quantity, 0));
  private readonly tracking = inject(TrackingService);

  /** Reports the WhatsApp tap as a lead (when tracking is configured); the link opens as before. */
  onWhatsAppOrder(): void {
    this.tracking.whatsAppOrderStarted(
      this.items().map((item) => ({ id: item.productId, name: item.productName, price: item.unitPrice, quantity: item.quantity })),
    );
  }

  readonly whatsAppHref = computed(() => {
    const cart = this.cart();
    if (!cart?.items.length) {
      return null;
    }

    return buildWhatsAppUrl(
      publicSiteSettings.WhatsAppNumber,
      buildCartOrderMessage(
        cart,
        this.notes(),
        (key, params) => this.i18n.t(key, params),
        this.i18n.lang(),
        (colour) => this.i18n.colourForMessage(colour),
      ),
    );
  });

  constructor() {
    this.productService
      .getCart()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (cart) => {
          this.cart.set(cart);
          this.loading.set(false);
        },
        error: () => this.loading.set(false),
      });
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
}
