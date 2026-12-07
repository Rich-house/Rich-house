import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { RouterLink } from '@angular/router';
import { catchError, map, of } from 'rxjs';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  publicSiteSettings,
} from '../../../core/config/site-settings.config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { CategoryNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ProductsService } from '../../../core/services/product';
import { IconComponent } from '../icon/icon';
import { LogoComponent } from '../logo/logo';
import { sortCategoriesByBrandPriority } from '../../../core/utils/category-priority';

type FooterSection = 'company' | 'collections' | 'contact';

@Component({
  selector: 'app-footer',
  imports: [RouterLink, TranslatePipe, CategoryNamePipe, IconComponent, LogoComponent],
  templateUrl: './footer.html',
  styleUrl: './footer.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Footer {
  readonly i18n = inject(I18nService);
  readonly year = new Date().getFullYear();
  readonly settings = publicSiteSettings;
  readonly mailto = buildMailtoUrl();
  readonly categories = toSignal(
    inject(ProductsService)
      .getCategories()
      .pipe(
        map((categories) =>
          sortCategoriesByBrandPriority(categories.filter((category) => !!category.slug)),
        ),
        catchError(() => of([])),
      ),
    { initialValue: [] },
  );

  /** Below 48rem the three link groups collapse into accordions; above it they are plain columns. */
  readonly compact = signal(false);
  private readonly openSections = signal<ReadonlySet<FooterSection>>(new Set());

  constructor() {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(max-width: 47.99rem)');
    const sync = () => this.compact.set(query.matches);
    sync();
    query.addEventListener('change', sync);
    inject(DestroyRef).onDestroy(() => query.removeEventListener('change', sync));
  }

  isOpen(section: FooterSection): boolean {
    return this.openSections().has(section);
  }

  toggle(section: FooterSection): void {
    this.openSections.update((current) => {
      const next = new Set(current);
      if (next.has(section)) next.delete(section);
      else next.add(section);
      return next;
    });
  }

  get whatsAppUrl(): string | null {
    return buildWhatsAppUrl(this.settings.WhatsAppNumber, this.i18n.t('wa.inquiry'));
  }
}
