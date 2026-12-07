export interface RichHousePublicSiteSettings {
  FacebookUrl: string;
  InstagramUrl: string;
  WhatsAppNumber: string;
  PublicEmail: string;
}

export interface RichHouseStoreLocation {
  id: string;
  address: string;
  addressAr: string;
  area: string;
  areaAr: string;
  directionsUrl: string;
  name: string;
  nameAr: string;
}

export const defaultWhatsAppMessage = 'Hello Rich House, I would like to ask about your products.';

export const richHouseBrand = {
  name: 'Rich House',
  adminTitle: 'Rich House Admin',
  browserTitle: 'Rich House',
  siteUrl: 'https://www.richhouseeg.com',
  eyebrow: 'RICH HOUSE MENSWEAR',
  fallbackProductName: 'Rich House product',
  homeTitle: 'Rich House',
  logoAlt: 'Rich House',
  logoPath: 'assets/brand/rich-house-logo-transparent.png',
  logoWebpPath: 'assets/brand/rich-house-logo.webp',
  logoSmallWebpPath: 'assets/brand/rich-house-logo-small.webp',
  iconPath: 'assets/brand/rich-house-icon-512.png',
  shortDescription:
    'Rich House is a premium menswear destination shaped around refined tailoring, elevated essentials, and confident modern dressing.',
  defaultKeywords: [
    'Rich House',
    'Rich House Egypt',
    'men suits',
    'wedding suits',
    'tuxedo',
    'formalwear',
    'blazers',
    'menswear',
    'shirts',
    'ties',
    'belts',
    'shoes',
    'Cairo fashion',
  ],
  themeColor: '#171614',
  socialImagePath: 'assets/brand/rh-social-1200x630.png',
  publicLogoPath: 'assets/brand/rh-icon-512.png',
  heroHeading: 'Crafted for the Modern Gentleman',
  heroCopy: 'Refined suits and timeless menswear for every defining moment.',
} as const;

export const richHouseUi = {
  modalConfirmColor: '#1e1e1e',
} as const;

export const publicSiteSettings: RichHousePublicSiteSettings = {
  FacebookUrl: 'https://www.facebook.com/share/1YQkSUeoBj/?mibextid=wwXIfr',
  InstagramUrl: 'https://www.instagram.com/rich_houseeg/',
  WhatsAppNumber: '201024682081',
  PublicEmail: 'c.s@richhouseeg.com',
};

export const buildMailtoUrl = (email = publicSiteSettings.PublicEmail): string => `mailto:${email}`;

export const buildGoogleMapsSearchUrl = (address: string): string =>
  `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`;

export const richHouseStoreLocations: RichHouseStoreLocation[] = [
  {
    id: 'nasr-city',
    name: 'Nasr City',
    nameAr: 'مدينة نصر',
    area: 'Cairo',
    areaAr: 'القاهرة',
    address: '23 Abbas El Akkad St, Nasr City, Cairo',
    addressAr: '23 شارع عباس العقاد، مدينة نصر، القاهرة',
    directionsUrl: buildGoogleMapsSearchUrl('23 Abbas El Akkad Street, Nasr City, Cairo, Egypt'),
  },
  {
    id: 'mohandessin-shehab',
    name: 'Mohandessin, Shehab',
    nameAr: 'المهندسين، شهاب',
    area: 'Giza',
    areaAr: 'الجيزة',
    address: '41 Shehab St, Mohandessin, Giza',
    addressAr: '41 شارع شهاب، المهندسين، الجيزة',
    directionsUrl: buildGoogleMapsSearchUrl('41 Shehab Street, Mohandessin, Giza, Egypt'),
  },
  {
    id: 'mohandessin-geziret-el-arab',
    name: 'Mohandessin, Geziret El Arab',
    nameAr: 'المهندسين، جزيرة العرب',
    area: 'Giza',
    areaAr: 'الجيزة',
    address: '33 Geziret El Arab St, Mohandessin, Giza',
    addressAr: '33 شارع جزيرة العرب، المهندسين، الجيزة',
    directionsUrl: buildGoogleMapsSearchUrl('33 Geziret El Arab Street, Mohandessin, Giza, Egypt'),
  },
];

export const footerInformationLinks = [
  { label: 'About', route: '/about' },
  { label: 'Contact', route: '/contact' },
  { label: 'Size Guide', route: '/size-guide' },
  { label: 'Returns and Exchanges', route: '/returns' },
  { label: 'Privacy Policy', route: '/privacy' },
  { label: 'Terms', route: '/terms' },
] as const;

export const primaryNavigationLinks = [
  { label: 'Home', route: '/' },
  { label: 'Shop', route: '/shop' },
  { label: 'Offers', route: '/offers' },
  { label: 'About', route: '/about' },
  { label: 'Contact', route: '/contact' },
] as const;

export const buildWhatsAppUrl = (
  phoneNumber: string,
  message = defaultWhatsAppMessage,
): string | null => {
  const normalized = phoneNumber.replace(/[^\d]/g, '');
  return normalized ? `https://wa.me/${normalized}?text=${encodeURIComponent(message)}` : null;
};

export const buildProductInquiryMessage = (productName?: string | null): string =>
  productName?.trim()
    ? `Hello Rich House, I would like to ask about ${productName.trim()}.`
    : defaultWhatsAppMessage;

export const buildProductTitle = (productName?: string | null): string =>
  productName?.trim()
    ? productName.includes(richHouseBrand.name)
      ? productName.trim()
      : `${productName.trim()} | ${richHouseBrand.name}`
    : richHouseBrand.browserTitle;

export const buildCategoryTitle = (categoryName?: string | null): string =>
  categoryName?.trim()
    ? categoryName.includes(richHouseBrand.name)
      ? categoryName.trim()
      : `${categoryName.trim()} | ${richHouseBrand.name}`
    : richHouseBrand.browserTitle;

export const buildCanonicalUrl = (path = '/'): string => {
  const siteUrl = richHouseBrand.siteUrl.replace(/\/+$/, '');
  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return new URL(normalizedPath, `${siteUrl}/`).href;
};
