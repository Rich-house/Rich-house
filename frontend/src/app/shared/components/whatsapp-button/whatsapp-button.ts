import { ChangeDetectionStrategy, Component, Input, inject } from '@angular/core';
import { buildWhatsAppUrl, publicSiteSettings } from '../../../core/config/site-settings.config';
import { I18nService } from '../../../core/i18n/i18n.service';
import { IconComponent } from '../icon/icon';

@Component({
  selector: 'app-whatsapp-button',
  imports: [IconComponent],
  templateUrl: './whatsapp-button.html',
  styleUrl: './whatsapp-button.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class WhatsAppButtonComponent {
  private readonly i18n = inject(I18nService);

  @Input() appearance: 'primary' | 'subtle' = 'primary';
  @Input() ariaLabel?: string;
  @Input() block = false;
  @Input() label?: string;
  @Input() message?: string;
  @Input() productName?: string | null;
  @Input() size: 'default' | 'compact' = 'default';
  @Input() variant: 'floating' | 'inline' = 'inline';

  get href(): string | null {
    const name = this.productName?.trim();
    const message =
      this.message
      || (name ? this.i18n.t('wa.inquiryProduct', { name }) : this.i18n.t('wa.inquiry'));
    return buildWhatsAppUrl(publicSiteSettings.WhatsAppNumber, message);
  }

  get resolvedLabel(): string {
    return this.label || this.i18n.t('home.whatsappCta');
  }

  get resolvedAriaLabel(): string {
    return `${this.ariaLabel || this.resolvedLabel} ${this.i18n.t('common.newTab')}`;
  }
}
