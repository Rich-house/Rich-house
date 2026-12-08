import { ChangeDetectionStrategy, Component, Input, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  PRODUCT_GRID_SIZES,
  imageVariantFallbacks,
  productCardSrcset,
  productPlaceholderImage,
  resolveImageVariantUrl,
} from '../../../core/utils/image-url';
import { ProductCard as CatalogProductCard } from '../../models/product.models';
import { ImageFallbackDirective } from '../../directives/image-fallback.directive';
import { EgpPricePipe } from '../../pipes/egp-price.pipe';
import { I18nService } from '../../../core/i18n/i18n.service';
import { CategoryNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';

@Component({
  selector: 'app-product-card',
  imports: [RouterLink, EgpPricePipe, ImageFallbackDirective, TranslatePipe, CategoryNamePipe],
  templateUrl: './product-card.html',
  styleUrl: './product-card.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ProductCardComponent {
  @Input({ required: true }) product!: CatalogProductCard;
  @Input() priority = false;
  /** Responsive `sizes` hint; defaults to the 2 / 3 / 4-column product grid. */
  @Input() sizes = PRODUCT_GRID_SIZES;

  private readonly i18n = inject(I18nService);

  readonly fallbackImage = productPlaceholderImage;
  readonly canHover =
    typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;
  /** The hover photo is only requested once the visitor points at or focuses the card. */
  readonly hoverRequested = signal(false);

  requestHoverImage(): void {
    if (this.canHover && !this.hoverRequested()) {
      this.hoverRequested.set(true);
    }
  }

  get productRoute(): (string | number)[] {
    if (this.product.slug) {
      return ['/product', this.product.slug];
    }

    return ['/details', this.product.id];
  }

  get primaryImage(): string {
    return resolveImageVariantUrl(this.product.imageUrls[0], 640);
  }

  get primaryImageSrcset(): string {
    return productCardSrcset(this.product.imageUrls[0]);
  }

  get secondaryImage(): string | null {
    return this.canHover && this.hoverRequested() && this.product.imageUrls.length > 1
      ? resolveImageVariantUrl(this.product.imageUrls[1], 640)
      : null;
  }

  get secondaryImageSrcset(): string | null {
    return this.secondaryImage
      ? productCardSrcset(this.product.imageUrls[1])
      : null;
  }

  get primaryImageFallbacks(): readonly string[] {
    return [...imageVariantFallbacks(this.product.imageUrls[0]), this.fallbackImage];
  }

  get secondaryImageFallbacks(): readonly string[] {
    return [...imageVariantFallbacks(this.product.imageUrls[1]), this.fallbackImage];
  }

  get hasCompareAtPrice(): boolean {
    return !!this.product.compareAtPrice && this.product.compareAtPrice > this.product.price;
  }

  get discountPercent(): number | null {
    if (!this.hasCompareAtPrice || !this.product.compareAtPrice) {
      return null;
    }

    return Math.round(((this.product.compareAtPrice - this.product.price) / this.product.compareAtPrice) * 100);
  }

  get isSoldOut(): boolean {
    return this.product.stockQuantity <= 0;
  }

  get badgeKey(): 'card.offer' | 'card.new' | 'card.best' | null {
    if (this.product.isOnOffer) {
      return 'card.offer';
    }

    if (this.product.isNewArrival) {
      return 'card.new';
    }

    return this.product.isBestSeller ? 'card.best' : null;
  }

  get altText(): string {
    return this.product.name;
  }
}
