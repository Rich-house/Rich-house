import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  resolveCatalogThumbnailUrl,
  resolveCatalogResponsiveThumbnailUrl,
  productPlaceholderImage,
  resolveImageUrl,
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
  @Input() sizes = '(max-width: 47.99rem) calc(50vw - 1.5rem), (max-width: 79.99rem) calc(33vw - 2rem), 21rem';

  private readonly i18n = inject(I18nService);

  readonly fallbackImage = productPlaceholderImage;
  readonly canHover =
    typeof window !== 'undefined' && window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  get productRoute(): (string | number)[] {
    if (this.product.slug) {
      return ['/product', this.product.slug];
    }

    return ['/details', this.product.id];
  }

  get primaryImage(): string {
    return resolveCatalogThumbnailUrl(this.product.imageUrls[0]);
  }

  get primaryImageSrcset(): string {
    return `${resolveCatalogResponsiveThumbnailUrl(this.product.imageUrls[0])} 384w, ${this.primaryImage} 512w`;
  }

  get secondaryImage(): string | null {
    return this.canHover && this.product.imageUrls.length > 1
      ? resolveCatalogThumbnailUrl(this.product.imageUrls[1])
      : null;
  }

  get secondaryImageSrcset(): string | null {
    return this.secondaryImage
      ? `${resolveCatalogResponsiveThumbnailUrl(this.product.imageUrls[1])} 384w, ${this.secondaryImage} 512w`
      : null;
  }

  get primaryImageFallbacks(): readonly string[] {
    return [resolveImageUrl(this.product.imageUrls[0]), this.fallbackImage];
  }

  get secondaryImageFallbacks(): readonly string[] {
    return [resolveImageUrl(this.product.imageUrls[1]), this.fallbackImage];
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
