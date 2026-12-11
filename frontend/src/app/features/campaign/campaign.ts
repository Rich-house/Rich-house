import { ChangeDetectionStrategy, Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { catchError, map, of, switchMap } from 'rxjs';
import { I18nService } from '../../core/i18n/i18n.service';
import { TranslatePipe } from '../../core/i18n/translate.pipe';
import { ProductsService } from '../../core/services/product';
import { SeoService } from '../../core/services/seo.service';
import { activeCampaign } from '../../core/config/storefront-content';
import { buildWhatsAppUrl, publicSiteSettings } from '../../core/config/site-settings.config';
import { ProductCardComponent } from '../../shared/components/product-card/product-card';
import { IconComponent } from '../../shared/components/icon/icon';
import { RevealDirective } from '../../shared/directives/reveal.directive';
import { ProductCard } from '../../shared/models/product.models';

type LoadState = 'loading' | 'ready' | 'error';

/** Campaign landing page: /collections/:slug, configured in storefront-content.ts. */
@Component({
  selector: 'app-campaign',
  imports: [RouterLink, TranslatePipe, ProductCardComponent, IconComponent, RevealDirective],
  templateUrl: './campaign.html',
  styleUrl: './campaign.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CampaignPage {
  private readonly route = inject(ActivatedRoute);
  private readonly products = inject(ProductsService);
  private readonly seo = inject(SeoService);
  readonly i18n = inject(I18nService);

  readonly campaign = signal(activeCampaign(this.route.snapshot.paramMap.get('slug') ?? ''));
  readonly items = signal<ProductCard[]>([]);
  readonly state = signal<LoadState>('loading');
  readonly copy = computed(() => this.campaign()?.copy[this.i18n.lang()] ?? null);
  readonly whatsAppHref = computed(() =>
    buildWhatsAppUrl(publicSiteSettings.WhatsAppNumber, this.i18n.t('wa.inquiry')),
  );
  readonly skeletons = Array.from({ length: 4 }, (_, index) => index);

  constructor() {
    const destroyRef = inject(DestroyRef);

    this.route.paramMap
      .pipe(
        map((params) => activeCampaign(params.get('slug') ?? '')),
        switchMap((campaign) => {
          this.campaign.set(campaign);
          this.applySeo();
          if (!campaign) {
            return of(null);
          }

          this.state.set('loading');
          const { limit, ...filters } = campaign.products;
          return this.products.getCatalog({ ...filters, page: 1, pageSize: limit }).pipe(
            map((response) => response.items),
            catchError(() => of(undefined)),
          );
        }),
        takeUntilDestroyed(destroyRef),
      )
      .subscribe((items) => {
        if (items === null) {
          return;
        }

        if (items === undefined) {
          this.state.set('error');
          return;
        }

        this.items.set(items);
        this.state.set('ready');
      });
  }

  retry(): void {
    const campaign = this.campaign();
    if (!campaign) {
      return;
    }

    this.state.set('loading');
    const { limit, ...filters } = campaign.products;
    this.products.getCatalog({ ...filters, page: 1, pageSize: limit }).subscribe({
      next: (response) => {
        this.items.set(response.items);
        this.state.set('ready');
      },
      error: () => this.state.set('error'),
    });
  }

  private applySeo(): void {
    const campaign = this.campaign();
    if (!campaign) {
      this.seo.setPageSeo({
        title: 'Collection not found | Rich House',
        ar: { title: 'المجموعة غير متاحة | ريتش هاوس' },
        robots: 'noindex,follow',
      });
      return;
    }

    const path = `/collections/${campaign.slug}`;
    this.seo.setPageSeo({
      ...campaign.seo.en,
      ar: campaign.seo.ar,
      url: path,
      image: campaign.image.src,
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: campaign.copy.en.title, path },
      ],
    });
  }
}
