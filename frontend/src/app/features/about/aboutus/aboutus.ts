import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  buildWhatsAppUrl,
  publicSiteSettings,
  richHouseBrand,
  richHouseStoreLocations,
} from '../../../core/config/site-settings.config';
import { TranslationKey } from '../../../core/i18n/dictionary.en';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { SeoService } from '../../../core/services/seo.service';
import { IconComponent } from '../../../shared/components/icon/icon';

import { PAGE_SEO } from '../../../core/config/locale-seo';
@Component({
  selector: 'app-aboutus',
  imports: [RouterLink, TranslatePipe, IconComponent],
  templateUrl: './aboutus.html',
  styleUrl: './aboutus.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Aboutus {
  readonly i18n = inject(I18nService);
  readonly stores = richHouseStoreLocations;
  readonly values: { title: TranslationKey; copy: TranslationKey }[] = [
    { title: 'about.value1Title', copy: 'about.value1Copy' },
    { title: 'about.value2Title', copy: 'about.value2Copy' },
    { title: 'about.value3Title', copy: 'about.value3Copy' },
    { title: 'about.value4Title', copy: 'about.value4Copy' },
  ];

  constructor() {
    inject(SeoService).setPageSeo({
      title: `About | ${richHouseBrand.name}`,
      description:
        'RICH HOUSE is an Egyptian menswear house focused on refined tailoring, occasionwear and elevated everyday pieces, with stores in Nasr City and Mohandessin.',
      keywords: [richHouseBrand.name, 'Rich House Egypt', 'about', 'Egyptian menswear', 'tailoring', 'suits'],
      breadcrumbs: [
        { name: 'Home', path: '/' },
        { name: 'About', path: '/about' },
      ],
      image: 'assets/editorial/about-tailor-1400.webp',
      ar: PAGE_SEO.about.ar,
    });
  }

  get whatsAppUrl(): string | null {
    return buildWhatsAppUrl(publicSiteSettings.WhatsAppNumber, this.i18n.t('wa.inquiry'));
  }
}
