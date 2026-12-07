import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import {
  buildMailtoUrl,
  buildWhatsAppUrl,
  publicSiteSettings,
  richHouseStoreLocations,
} from '../../../core/config/site-settings.config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { IconComponent } from '../../../shared/components/icon/icon';

@Component({
  selector: 'app-help-center',
  imports: [TranslatePipe, IconComponent],
  templateUrl: './help-center.html',
  styleUrl: './help-center.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HelpCenter {
  readonly i18n = inject(I18nService);
  readonly settings = publicSiteSettings;
  readonly stores = richHouseStoreLocations;
  readonly mailto = buildMailtoUrl();

  get whatsAppUrl(): string | null {
    return buildWhatsAppUrl(publicSiteSettings.WhatsAppNumber, this.i18n.t('wa.inquiry'));
  }
}
