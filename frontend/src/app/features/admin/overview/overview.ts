import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { AdminTrackingService, TrackingIntegration } from '../../../core/services/admin-tracking';
import { enabledCount } from '../tracking/tracking-health';
import { ChangeDetectorRef, Component, inject } from '@angular/core';
import { AdminCatalogService } from '../../../core/services/admin-catalog';
import { describeApiError } from '../../../core/utils/http-error';
import { AdminDashboardSummary, AdminRecentItem } from '../../../shared/models/admin.models';
import {
  productPlaceholderImage,
  productSmallSrcset,
  resolveImageUrl,
  resolveImageVariantUrl,
} from '../../../core/utils/image-url';
import { Params } from '@angular/router';

interface OverviewMetric {
  label: string;
  value: number;
  link?: string;
  queryParams?: Params;
  tone?: 'warning';
  hint?: string;
}

@Component({
  selector: 'app-admin-overview',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './overview.html',
  styleUrl: './overview.css',
})
export class AdminOverviewComponent {
  private readonly adminCatalogService = inject(AdminCatalogService);
  private readonly cdr = inject(ChangeDetectorRef);

  summary: AdminDashboardSummary | null = null;
  loading = true;
  errorMessage = '';
  readonly fallbackImage = productPlaceholderImage;
  readonly skeletonCards = Array.from({ length: 7 }, (_, index) => index);
  private readonly adminTracking = inject(AdminTrackingService);
  /** Saved tracking configuration (null while loading); the same data as the Ad tracking page. */
  trackingItems: TrackingIntegration[] | null = null;
  trackingUnavailable = false;
  /** Products in the published Google feed (read from the site itself). */
  feedItems: number | null = null;

  constructor() {
    this.loadSummary();
    this.loadFeedCount();
    this.loadTracking();
  }

  private loadTracking(): void {
    this.adminTracking.list().subscribe({
      next: (items) => {
        this.trackingItems = items;
        this.cdr.markForCheck();
      },
      error: () => {
        this.trackingUnavailable = true;
        this.cdr.markForCheck();
      },
    });
  }

  private loadFeedCount(): void {
    if (typeof fetch === 'undefined') {
      return;
    }

    fetch('/feeds/google-merchant.xml', { cache: 'no-cache' })
      .then((response) => (response.ok ? response.text() : Promise.reject()))
      .then((text) => {
        this.feedItems = (text.match(/<item>/g) ?? []).length;
        this.cdr.markForCheck();
      })
      .catch(() => undefined);
  }

  loadSummary(): void {
    this.loading = true;
    this.errorMessage = '';

    this.adminCatalogService.getDashboardSummary().subscribe({
      next: (summary) => {
        if (!summary) {
          this.summary = null;
          this.errorMessage = 'The dashboard overview returned no data.';
          this.loading = false;
          return;
        }

        this.summary = {
          ...summary,
          recentOffers: summary.recentOffers ?? [],
          recentProducts: summary.recentProducts ?? [],
        };
        this.loading = false;
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.loading = false;
        this.errorMessage = describeApiError(error).message;
        this.cdr.markForCheck();
      },
    });
  }

  resolveImage(path?: string | null): string {
    return resolveImageUrl(path);
  }

  /** Small existing derivative for list thumbnails (never the full-size original). */
  thumb(path?: string | null): string {
    return resolveImageVariantUrl(path, 96);
  }

  thumbSrcset(path?: string | null): string {
    return path ? productSmallSrcset(path) : '';
  }

  /** Figures grouped the way the catalogue is managed; each opens the matching list. */
  get metricGroups(): { title: string; metrics: OverviewMetric[] }[] {
    const s = this.summary;
    if (!s) {
      return [];
    }

    return [
      {
        title: 'Catalogue',
        metrics: [
          { label: 'Products', value: s.totalProducts, link: '/dashboard/products' },
          { label: 'Active', value: s.activeProducts, link: '/dashboard/products', queryParams: { status: 'active' } },
          { label: 'Inactive', value: s.inactiveProducts, link: '/dashboard/products', queryParams: { status: 'inactive' } },
          { label: 'Categories', value: s.totalCategories, link: '/dashboard/categories' },
        ],
      },
      {
        title: 'Merchandising',
        metrics: [
          { label: 'Live campaign offers', value: s.activeOffers, link: '/dashboard/offers' },
          { label: 'Products on sale', value: s.activeProductDiscounts, hint: 'Products with an active sale price' },
          {
            label: 'Low stock',
            value: s.lowStockProducts,
            link: '/dashboard/products',
            queryParams: { lowStock: '1' },
            tone: s.lowStockProducts > 0 ? 'warning' : undefined,
            hint: '1 to 5 pieces left',
          },
        ],
      },
    ];
  }

  get liveIntegrations(): number {
    return enabledCount(this.trackingItems ?? []);
  }

  /** Text of the Ad tracking badge; always reflects what is saved, never a guess. */
  get trackingLabel(): string {
    if (this.trackingUnavailable) return 'Unavailable';
    if (!this.trackingItems) return 'Checking…';
    if (this.liveIntegrations > 0) return this.liveIntegrations + ' of ' + this.trackingItems.length + ' on';
    return this.trackingItems.some((item) => item.isConfigured) ? 'Off' : 'Off · not configured';
  }

  trackByRecentId(_index: number, item: AdminRecentItem): number {
    return item.id;
  }
}
