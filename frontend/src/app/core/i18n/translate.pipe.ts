import { Pipe, PipeTransform, inject } from '@angular/core';
import { I18nService, TranslationParams } from './i18n.service';
import { TranslationKey } from './dictionary.en';

/**
 * Impure on purpose: the active language is a signal read inside `transform`,
 * so templates re-render when the visitor switches language.
 */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(key: TranslationKey, params?: TranslationParams): string {
    return this.i18n.t(key, params);
  }
}

@Pipe({ name: 'categoryName', pure: false })
export class CategoryNamePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(name: string | null | undefined): string {
    return this.i18n.categoryName(name);
  }
}

@Pipe({ name: 'colourName', pure: false })
export class ColourNamePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(name: string | null | undefined): string {
    return this.i18n.colourName(name);
  }
}
