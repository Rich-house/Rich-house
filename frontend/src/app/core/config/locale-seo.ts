/**
 * Language-aware URLs and search copy, shared by the app and by the build-time page generator
 * (scripts/prerender-seo.mjs). Keep this file free of Angular imports so the build can load it.
 *
 * English pages keep their existing URLs; Arabic pages live under /ar.
 */

export type SeoLanguage = 'en' | 'ar';

export const ARABIC_PREFIX = '/ar';
export const SITE_URL = 'https://www.richhouseeg.com';
export const BRAND_EN = 'Rich House';
export const BRAND_AR = 'ريتش هاوس';

const arabicPrefixPattern = /^\/ar(?=\/|$|\?|#)/;

/** Language named by a URL path (`/ar/...` is Arabic, everything else English). */
export const urlLanguage = (path: string): SeoLanguage => (arabicPrefixPattern.test(path) ? 'ar' : 'en');

/** The path without its language prefix: `/ar/shop?x=1` → `/shop?x=1`, `/ar` → `/`. */
export const stripLanguagePrefix = (path: string): string => {
  const stripped = path.replace(arabicPrefixPattern, '');
  return stripped === '' || stripped.startsWith('?') || stripped.startsWith('#') ? `/${stripped}` : stripped;
};

/** The same page in the given language: `/shop` → `/ar/shop`, `/` → `/ar`. */
export const localizePath = (path: string, language: SeoLanguage): string => {
  const base = stripLanguagePrefix(path.startsWith('/') ? path : `/${path}`);
  if (language === 'en') {
    return base;
  }

  return base === '/' || base.startsWith('/?') || base.startsWith('/#')
    ? `${ARABIC_PREFIX}${base.slice(1)}`
    : `${ARABIC_PREFIX}${base}`;
};

export const absoluteUrl = (path: string): string =>
  new URL(path.startsWith('/') ? path : `/${path}`, `${SITE_URL}/`).href;

export const brandFor = (language: SeoLanguage): string => (language === 'ar' ? BRAND_AR : BRAND_EN);

/** `Name | Brand`, unless the name already carries the brand. */
export const pageTitle = (name: string | null | undefined, language: SeoLanguage): string => {
  const brand = brandFor(language);
  const value = name?.trim();
  if (!value) {
    return brand;
  }

  return value.includes(BRAND_EN) || value.includes(BRAND_AR) ? value : `${value} | ${brand}`;
};

export interface LocalizedCopy {
  title: string;
  description: string;
}

export type PageSeoKey =
  | 'home'
  | 'shop'
  | 'offers'
  | 'about'
  | 'contact'
  | 'sizeGuide'
  | 'returns'
  | 'privacy'
  | 'terms';

/** Title and description for the fixed storefront pages, written for each language. */
export const PAGE_SEO: Record<PageSeoKey, { path: string } & Record<SeoLanguage, LocalizedCopy>> = {
  home: {
    path: '/',
    en: {
      title: "Rich House | Men's Suits, Wedding Suits and Formalwear in Cairo",
      description:
        "RICH HOUSE: men's suits, wedding suits, blazers and formalwear, tailored for every occasion. Visit our stores in Nasr City and Mohandessin or order via WhatsApp.",
    },
    ar: {
      title: 'ريتش هاوس | بدل رجالي وبدل زفاف وملابس رسمية في القاهرة',
      description:
        'ريتش هاوس: بدل رجالي وبدل زفاف وبليزرات وملابس رسمية مفصّلة لكل مناسبة. زوروا فروعنا في مدينة نصر والمهندسين أو اطلبوا عبر واتساب.',
    },
  },
  shop: {
    path: '/shop',
    en: {
      title: 'Shop | Rich House',
      description:
        'Browse the Rich House menswear collection, including suits, shirts, elevated essentials, and formalwear.',
    },
    ar: {
      title: 'المتجر | ريتش هاوس',
      description: 'تسوّق مجموعة ريتش هاوس للملابس الرجالية: بدل وقمصان وبليزرات وقطع أساسية وملابس رسمية.',
    },
  },
  offers: {
    path: '/offers',
    en: {
      title: 'Current Offers | Rich House',
      description: 'Discover current Rich House offers across premium menswear, suits, shirts, and formalwear.',
    },
    ar: {
      title: 'العروض الحالية | ريتش هاوس',
      description: 'اكتشف عروض ريتش هاوس الحالية على البدل والقمصان والملابس الرجالية الرسمية.',
    },
  },
  about: {
    path: '/about',
    en: {
      title: 'About | Rich House',
      description:
        'RICH HOUSE is an Egyptian menswear house focused on refined tailoring, occasionwear and elevated everyday pieces, with stores in Nasr City and Mohandessin.',
    },
    ar: {
      title: 'من نحن | ريتش هاوس',
      description:
        'ريتش هاوس بيت أزياء رجالي مصري يهتم بالتفصيل الراقي وملابس المناسبات والقطع اليومية الأنيقة، بفروع في مدينة نصر والمهندسين.',
    },
  },
  contact: {
    path: '/contact',
    en: {
      title: 'Contact | Rich House',
      description: 'Contact Rich House for sizing, availability, styling guidance, and customer support.',
    },
    ar: {
      title: 'تواصل معنا | ريتش هاوس',
      description: 'تواصل مع ريتش هاوس للاستفسار عن المقاسات والتوفر ونصائح التنسيق وخدمة العملاء.',
    },
  },
  sizeGuide: {
    path: '/size-guide',
    en: {
      title: 'Size Guide | Rich House',
      description:
        'Use the Rich House size guide for tailoring, shirts, and knitwear across current catalog sizing.',
    },
    ar: {
      title: 'دليل المقاسات | ريتش هاوس',
      description: 'دليل مقاسات ريتش هاوس للبدل والقمصان والتريكو.',
    },
  },
  returns: {
    path: '/returns',
    en: {
      title: 'Returns and Exchanges | Rich House',
      description: 'Review the current Rich House returns and exchanges guidance for menswear orders.',
    },
    ar: {
      title: 'الاسترجاع والاستبدال | ريتش هاوس',
      description: 'إرشادات الاسترجاع والاستبدال الحالية لطلبات ريتش هاوس.',
    },
  },
  privacy: {
    path: '/privacy',
    en: {
      title: 'Privacy Policy | Rich House',
      description:
        'Read the current Rich House privacy overview for account, order, and storefront information handling.',
    },
    ar: {
      title: 'سياسة الخصوصية | ريتش هاوس',
      description: 'نظرة عامة على طريقة تعامل ريتش هاوس مع بيانات الحسابات والطلبات.',
    },
  },
  terms: {
    path: '/terms',
    en: {
      title: 'Terms | Rich House',
      description: 'Review the current Rich House storefront terms and ordering guidance.',
    },
    ar: {
      title: 'الشروط | ريتش هاوس',
      description: 'شروط متجر ريتش هاوس وإرشادات الطلب.',
    },
  },
};

/** Arabic names for breadcrumb labels the app uses in English. */
export const BREADCRUMB_NAMES_AR: Record<string, string> = {
  Home: 'الرئيسية',
  Shop: 'المتجر',
  Offers: 'العروض',
  About: 'من نحن',
  Contact: 'تواصل معنا',
  'Size Guide': 'دليل المقاسات',
  'Returns and Exchanges': 'الاسترجاع والاستبدال',
  'Privacy Policy': 'سياسة الخصوصية',
  Terms: 'الشروط',
};

/** Arabic names for the store's known categories; unknown names keep the stored name. */
export const KNOWN_CATEGORY_NAMES_AR: Record<string, string> = {
  suits: 'البدل',
  suit: 'البدل',
  blazers: 'البليزرات',
  blazer: 'البليزرات',
  'wedding suits': 'بدل الزفاف',
  wedding: 'بدل الزفاف',
  kids: 'الأطفال',
  tie: 'الكرافتات',
  ties: 'الكرافتات',
  belts: 'الأحزمة',
  belt: 'الأحزمة',
  shoes: 'الأحذية',
  't-shirts': 'التيشيرتات',
  tshirts: 'التيشيرتات',
  shirts: 'القمصان',
  'winter collection': 'مجموعة الشتاء',
  offers: 'العروض',
};

export const categoryNameFor = (name: string | null | undefined, language: SeoLanguage): string => {
  const value = name?.trim() ?? '';
  return language === 'ar' ? (KNOWN_CATEGORY_NAMES_AR[value.toLowerCase()] ?? value) : value;
};

export const breadcrumbNameFor = (name: string, language: SeoLanguage): string =>
  language === 'ar' ? (BREADCRUMB_NAMES_AR[name] ?? KNOWN_CATEGORY_NAMES_AR[name.toLowerCase()] ?? name) : name;

/** Category title/description. Admin-written text (English) wins on English pages only. */
export const categorySeo = (
  category: { name: string; seoTitle?: string | null; seoDescription?: string | null },
  language: SeoLanguage,
): LocalizedCopy => {
  const name = categoryNameFor(category.name, language);
  if (language === 'ar') {
    return {
      title: pageTitle(name, 'ar'),
      description: `تسوّق ${name} من ريتش هاوس: تشكيلة مختارة من الملابس الرجالية الراقية والرسمية.`,
    };
  }

  return {
    title: pageTitle(category.seoTitle?.trim() || name, 'en'),
    description:
      category.seoDescription?.trim() ||
      `Browse the Rich House ${name} selection, curated for premium menswear and formalwear shopping.`,
  };
};

/**
 * Product title/description. Product copy exists in English only, so Arabic pages use the
 * product name with a short Arabic sentence about ordering rather than a machine translation.
 */
export const productSeo = (
  product: {
    name: string;
    seoTitle?: string | null;
    seoDescription?: string | null;
    shortDescription?: string | null;
    description?: string | null;
  },
  language: SeoLanguage,
): LocalizedCopy => {
  if (language === 'ar') {
    return {
      title: pageTitle(product.name, 'ar'),
      description: `${product.name} من ريتش هاوس. اطلبه عبر واتساب أو زُر فروعنا في القاهرة والجيزة.`,
    };
  }

  return {
    title: pageTitle(product.seoTitle?.trim() || product.name, 'en'),
    description: truncate(
      product.seoDescription?.trim() ||
        product.shortDescription?.trim() ||
        product.description?.trim() ||
        PAGE_SEO.shop.en.description,
      300,
    ),
  };
};

const truncate = (value: string, max: number): string =>
  value.length <= max ? value : `${value.slice(0, max - 1).replace(/\s+\S*$/, '')}…`;
