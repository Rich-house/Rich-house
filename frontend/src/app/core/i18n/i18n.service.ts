import { DOCUMENT } from '@angular/common';
import { Injectable, computed, inject, signal } from '@angular/core';
import { AR_DICTIONARY } from './dictionary.ar';
import { EN_DICTIONARY, TranslationKey } from './dictionary.en';
import { KNOWN_CATEGORY_NAMES_AR, localizePath, urlLanguage } from '../config/locale-seo';

export type SiteLanguage = 'en' | 'ar';

export type TranslationParams = Record<string, string | number | null | undefined>;

const STORAGE_KEY = 'rich_house_language';

const KNOWN_COLOUR_NAMES_AR: Record<string, string> = {
  black: 'أسود',
  white: 'أبيض',
  ivory: 'عاجي',
  ecru: 'إكرو',
  cream: 'كريمي',
  beige: 'بيج',
  stone: 'حجري',
  sand: 'رملي',
  taupe: 'رمادي بني',
  camel: 'جملي',
  'camel brown': 'بني جملي',
  brown: 'بني',
  mocha: 'موكا',
  tobacco: 'تبغي',
  chocolate: 'شوكولاتة',
  grey: 'رمادي',
  gray: 'رمادي',
  'light grey': 'رمادي فاتح',
  'heather grey': 'رمادي مُبرقش',
  'slate grey': 'رمادي أردوازي',
  graphite: 'جرافيت',
  charcoal: 'فحمي',
  navy: 'كحلي',
  blue: 'أزرق',
  'blue marl': 'أزرق مُبرقش',
  sage: 'أخضر مريمي',
  olive: 'زيتي',
  green: 'أخضر',
  pistachio: 'فستقي',
  burgundy: 'عنابي',
  plum: 'برقوقي',
  mauve: 'موف',
  'dusty rose': 'وردي هادئ',
  mustard: 'خردلي',
  'mustard marl': 'خردلي مُبرقش',
  red: 'أحمر',
};

/**
 * Lightweight, signal-based translation service for the public storefront.
 * The admin area always renders in English (see `setStorefrontActive`).
 */
@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly document = inject(DOCUMENT);
  private readonly preferred = signal<SiteLanguage>(this.readStoredLanguage());
  private readonly storefrontActive = signal(true);

  /** The visitor's chosen language (persisted). */
  readonly preference = this.preferred.asReadonly();

  /** The language actually rendered: admin/auth screens stay in English. */
  readonly lang = computed<SiteLanguage>(() =>
    this.storefrontActive() ? this.preferred() : 'en',
  );

  readonly dir = computed<'ltr' | 'rtl'>(() => (this.lang() === 'ar' ? 'rtl' : 'ltr'));
  readonly isArabic = computed(() => this.lang() === 'ar');

  constructor() {
    this.applyDocumentAttributes();
  }

  setLanguage(language: SiteLanguage): void {
    if (language === this.preferred()) {
      return;
    }

    this.preferred.set(language);
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Storage can be unavailable (private mode); the choice still applies for this visit.
    }
    this.applyDocumentAttributes();
  }

  toggleLanguage(): void {
    this.setLanguage(this.preferred() === 'ar' ? 'en' : 'ar');
  }

  setStorefrontActive(active: boolean): void {
    if (active === this.storefrontActive()) {
      return;
    }

    this.storefrontActive.set(active);
    this.applyDocumentAttributes();
  }

  t(key: TranslationKey, params?: TranslationParams, language: SiteLanguage = this.lang()): string {
    const dictionary = language === 'ar' ? AR_DICTIONARY : EN_DICTIONARY;
    const template = dictionary[key] ?? EN_DICTIONARY[key] ?? key;

    if (!params) {
      return template;
    }

    return template.replace(/\{(\w+)\}/g, (match, name: string) => {
      const value = params[name];
      return value === null || value === undefined ? match : String(value);
    });
  }

  /** Picks the Arabic text when available and the UI is Arabic; falls back to English. */
  pick(english: string | null | undefined, arabic?: string | null): string {
    if (this.lang() === 'ar' && arabic?.trim()) {
      return arabic;
    }

    return english ?? '';
  }

  /** Translates well-known category names; unknown names fall back to the stored name. */
  categoryName(name: string | null | undefined): string {
    const value = name?.trim() ?? '';
    if (!value || this.lang() !== 'ar') {
      return value;
    }

    return KNOWN_CATEGORY_NAMES_AR[value.toLowerCase()] ?? value;
  }

  /** Translates common colour names for display; compound names ("Charcoal / Sage") are split. */
  colourName(name: string | null | undefined): string {
    const value = name?.trim() ?? '';
    if (!value || this.lang() !== 'ar') {
      return value;
    }

    const parts = value.split('/').map((part) => part.trim());
    const translated = parts.map((part) => KNOWN_COLOUR_NAMES_AR[part.toLowerCase()] ?? part);
    return translated.join(' / ');
  }

  /** Colour label for messages: Arabic name with the stored (English) name for exact matching. */
  colourForMessage(name: string | null | undefined): string {
    const value = name?.trim() ?? '';
    const localized = this.colourName(value);
    return localized && localized !== value ? `${localized} (${value})` : value;
  }

  private applyDocumentAttributes(): void {
    const root = this.document?.documentElement;
    if (!root) {
      return;
    }

    root.lang = this.lang();
    root.dir = this.dir();
    root.classList.toggle('rh-lang-ar', this.lang() === 'ar');
  }

  /**
   * Opens the current page in the other language. The language is part of the URL (/ar), so
   * this is a full page load; the choice is remembered for links that arrive without /ar.
   */
  switchLanguage(language: SiteLanguage): void {
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Private mode: the URL still carries the language.
    }

    const location = this.document.defaultView?.location;
    if (!location) {
      this.setLanguage(language);
      return;
    }

    location.assign(localizePath(location.pathname + location.search + location.hash, language));
  }

  /** The URL decides (/ar is Arabic); outside a browser fall back to the stored choice. */
  private readStoredLanguage(): SiteLanguage {
    const path = this.document?.location?.pathname;
    if (path) {
      return urlLanguage(path);
    }

    try {
      return localStorage.getItem(STORAGE_KEY) === 'ar' ? 'ar' : 'en';
    } catch {
      return 'en';
    }
  }
}
