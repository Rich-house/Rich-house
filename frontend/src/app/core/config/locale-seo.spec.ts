import { describe, expect, it } from 'vitest';
import {
  categorySeo,
  localizePath,
  pageTitle,
  productSeo,
  stripLanguagePrefix,
  urlLanguage,
} from './locale-seo';

describe('locale-seo', () => {
  it('reads the language from the URL', () => {
    expect(urlLanguage('/ar')).toBe('ar');
    expect(urlLanguage('/ar/shop')).toBe('ar');
    expect(urlLanguage('/ar?x=1')).toBe('ar');
    expect(urlLanguage('/arabic-suits')).toBe('en');
    expect(urlLanguage('/shop')).toBe('en');
  });

  it('strips and adds the Arabic prefix without touching other paths', () => {
    expect(stripLanguagePrefix('/ar')).toBe('/');
    expect(stripLanguagePrefix('/ar/shop?page=2')).toBe('/shop?page=2');
    expect(stripLanguagePrefix('/ar?x=1')).toBe('/?x=1');
    expect(stripLanguagePrefix('/arabic')).toBe('/arabic');
    expect(localizePath('/', 'ar')).toBe('/ar');
    expect(localizePath('/shop/suits', 'ar')).toBe('/ar/shop/suits');
    expect(localizePath('/ar/shop/suits', 'ar')).toBe('/ar/shop/suits');
    expect(localizePath('/ar/shop/suits', 'en')).toBe('/shop/suits');
    expect(localizePath('/?search=x', 'ar')).toBe('/ar?search=x');
  });

  it('titles pages without doubling the brand', () => {
    expect(pageTitle('Suits', 'en')).toBe('Suits | Rich House');
    expect(pageTitle('البدل', 'ar')).toBe('البدل | ريتش هاوس');
    expect(pageTitle('Rich House Winter', 'en')).toBe('Rich House Winter');
  });

  it('uses admin SEO text on English pages only', () => {
    const category = { name: 'Suits', seoTitle: 'Tailored Suits', seoDescription: 'Custom copy' };
    expect(categorySeo(category, 'en')).toEqual({ title: 'Tailored Suits | Rich House', description: 'Custom copy' });
    expect(categorySeo(category, 'ar').title).toBe('البدل | ريتش هاوس');

    const product = { name: 'Navy Suit', seoTitle: null, seoDescription: null, shortDescription: 'Short', description: 'Long' };
    expect(productSeo(product, 'en')).toEqual({ title: 'Navy Suit | Rich House', description: 'Short' });
    expect(productSeo(product, 'ar').description).toContain('Navy Suit');
  });
});
