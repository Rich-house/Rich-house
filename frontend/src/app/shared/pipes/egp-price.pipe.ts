import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService } from '../../core/i18n/i18n.service';
import { formatEgpPrice } from '../../core/utils/price';

/** Impure so prices re-render when the storefront language changes. */
@Pipe({
  name: 'egpPrice',
  pure: false,
})
export class EgpPricePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(value: number | null | undefined): string {
    return formatEgpPrice(value, this.i18n.lang());
  }
}
