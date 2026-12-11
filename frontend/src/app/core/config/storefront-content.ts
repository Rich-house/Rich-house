/**
 * Editable storefront content: the announcement bar and campaign landing pages.
 * Change this file and deploy; the build also reads it (sitemap and prerendered pages), so keep
 * it free of Angular imports. Only use claims the business has approved: no invented discounts,
 * shipping offers or dates.
 */
import type { LocalizedCopy, SeoLanguage } from './locale-seo';

export interface Announcement {
  id: string;
  en: string;
  ar: string;
  /** Optional in-site link (an app path such as /offers or /collections/winter). */
  link?: string;
  /** ISO dates; outside this window the message is not shown. */
  startsAt?: string;
  endsAt?: string;
}

/** The bar shows the first two active messages (phones alternate between them). */
export const ANNOUNCEMENTS: Announcement[] = [
  { id: 'whatsapp', en: 'Order directly via WhatsApp', ar: 'اطلب مباشرة عبر واتساب' },
  { id: 'stores', en: 'Three stores in Cairo and Giza', ar: 'ثلاثة فروع في القاهرة والجيزة', link: '/contact' },
];

export interface CampaignCopy {
  kicker: string;
  title: string;
  intro: string;
  cta: string;
}

export interface Campaign {
  /** Public address: /collections/<slug> (and /ar/collections/<slug>). */
  slug: string;
  startsAt?: string;
  endsAt?: string;
  image: { src: string; srcset: string; width: number; height: number; alt: Record<SeoLanguage, string> };
  copy: Record<SeoLanguage, CampaignCopy>;
  seo: Record<SeoLanguage, LocalizedCopy>;
  /** Which existing catalogue products to show (same filters as the shop). */
  products: {
    categorySlug?: string;
    onOffer?: boolean;
    featured?: boolean;
    newArrival?: boolean;
    sort: 'featured' | 'newest' | 'price-low-to-high' | 'price-high-to-low';
    limit: number;
  };
  /** "See all" destination for the full range. */
  shopPath: string;
}

export const CAMPAIGNS: Campaign[] = [
  {
    slug: 'winter',
    image: {
      src: 'assets/editorial/winter-jacket-741.webp',
      srcset: 'assets/editorial/winter-jacket-480.webp 480w, assets/editorial/winter-jacket-741.webp 741w',
      width: 741,
      height: 668,
      alt: {
        en: 'A burgundy suede bomber jacket with a RICH HOUSE label, hanging on a rail',
        ar: 'جاكيت بومبر شمواه نبيتي بعلامة RICH HOUSE معلّق على الشماعة',
      },
    },
    copy: {
      en: {
        kicker: 'Seasonal collection',
        title: 'The Winter Collection',
        intro:
          'Suede bombers, knitwear and overshirts for the colder months: a seasonal edit alongside our tailoring.',
        cta: 'Shop the full collection',
      },
      ar: {
        kicker: 'مجموعة موسمية',
        title: 'مجموعة الشتاء',
        intro: 'جاكيتات شمواه وتريكو وأوفرشيرت لأشهر البرد: تشكيلة موسمية إلى جانب بدلنا المفصّلة.',
        cta: 'تسوّق المجموعة كاملة',
      },
    },
    seo: {
      en: {
        title: 'The Winter Collection | Rich House',
        description:
          'Suede bombers, knitwear and overshirts for the colder months from Rich House. Order via WhatsApp or visit our stores in Cairo and Giza.',
      },
      ar: {
        title: 'مجموعة الشتاء | ريتش هاوس',
        description:
          'جاكيتات شمواه وتريكو وأوفرشيرت لأشهر البرد من ريتش هاوس. اطلب عبر واتساب أو زُر فروعنا في القاهرة والجيزة.',
      },
    },
    products: { categorySlug: 'winter-collection', sort: 'featured', limit: 12 },
    shopPath: '/shop/winter-collection',
  },
];

const isLive = (item: { startsAt?: string; endsAt?: string }, now: Date): boolean =>
  (!item.startsAt || new Date(item.startsAt) <= now) && (!item.endsAt || new Date(item.endsAt) >= now);

export const activeAnnouncements = (now = new Date()): Announcement[] =>
  ANNOUNCEMENTS.filter((item) => isLive(item, now)).slice(0, 2);

export const activeCampaign = (slug: string, now = new Date()): Campaign | null =>
  CAMPAIGNS.find((campaign) => campaign.slug === slug && isLive(campaign, now)) ?? null;

export const activeCampaigns = (now = new Date()): Campaign[] => CAMPAIGNS.filter((c) => isLive(c, now));
