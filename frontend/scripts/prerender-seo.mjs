// Postbuild: writes one HTML file per public page and language, so crawlers and link previews
// (WhatsApp, Facebook, X) get the right title, description, image, canonical and hreflang
// without running JavaScript. Each file is the built index.html with a different <head>; the
// app boots exactly as before and keeps the same tags up to date while the visitor browses.
//
// Unknown addresses get 404.html: the same app (it shows its not-found page), with a real
// 404 status and noindex.
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { imageVariantUrl, absoluteApiUrl, loadLocaleSeo, projectRoot, siteUrl } from './seo-data.mjs';

const distRoot = resolve(projectRoot, 'dist');
const browserDir = await findBrowserDir(distRoot);
const catalog = JSON.parse(
  await readFile(resolve(projectRoot, 'node_modules/.cache/rich-house-seo/catalog.json'), 'utf8'),
);
const seo = await loadLocaleSeo();
const template = await readFile(resolve(browserDir, 'index.html'), 'utf8');

const LOCALES = { en: 'en_US', ar: 'ar_EG' };
/** Placeholder copy left on a few early products; never published in feeds. */
const PLACEHOLDER_COPY = /provisional catalog entry/i;
const socialImage = `${siteUrl}/assets/brand/rh-social-1200x630.png`;
const logo = `${siteUrl}/assets/brand/rh-icon-512.png`;
const absolute = (path) => new URL(path, `${siteUrl}/`).href;
const breadcrumbHome = [{ name: 'Home', path: '/' }];
const breadcrumbShop = [...breadcrumbHome, { name: 'Shop', path: '/shop' }];

const pages = [];

const pageBreadcrumb = { shop: breadcrumbShop, offers: [...breadcrumbHome, { name: 'Offers', path: '/offers' }] };
for (const [key, page] of Object.entries(seo.PAGE_SEO)) {
  for (const language of ['en', 'ar']) {
    pages.push({
      path: page.path,
      language,
      ...page[language],
      breadcrumbs: page.path === '/' ? breadcrumbHome : pageBreadcrumb[key] ?? [...breadcrumbHome, { name: titleCase(key), path: page.path }],
    });
  }
}

for (const category of catalog.categories) {
  if (!category.slug?.trim()) continue;
  const path = `/shop/${category.slug.trim()}`;
  for (const language of ['en', 'ar']) {
    pages.push({
      path,
      language,
      ...seo.categorySeo(category, language),
      image: category.imageUrl ? imageVariantUrl(category.imageUrl, 640) : null,
      breadcrumbs: [...breadcrumbShop, { name: category.name, path }],
    });
  }
}

for (const product of catalog.products) {
  const slug = product.slug?.trim();
  const path = slug ? `/product/${slug}` : `/details/${product.id}`;
  const categoryPath = product.categorySlug ? `/shop/${product.categorySlug}` : '/shop';
  for (const language of ['en', 'ar']) {
    const copy = seo.productSeo(product, language);
    const url = absolute(seo.localizePath(path, language));
    const page = {
      path,
      language,
      ...copy,
      type: 'product',
      image: imageVariantUrl(product.imageUrls?.[0], 720),
      breadcrumbs: [
        ...breadcrumbShop,
        ...(product.categoryName ? [{ name: product.categoryName, path: categoryPath }] : []),
        { name: product.name, path },
      ],
      product: {
        '@context': 'https://schema.org',
        '@type': 'Product',
        name: product.name,
        description: copy.description,
        url,
        image: (product.imageUrls ?? []).map(absoluteApiUrl),
        sku: product.sku || undefined,
        category: product.categoryName || undefined,
        brand: { '@type': 'Brand', name: seo.BRAND_EN },
        offers: {
          '@type': 'Offer',
          priceCurrency: 'EGP',
          price: product.offerPrice ?? product.price,
          availability: product.stockQuantity > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          itemCondition: 'https://schema.org/NewCondition',
          url,
          seller: { '@type': 'Organization', name: seo.BRAND_EN },
        },
      },
    };
    pages.push(page);
    // Legacy /details/:id address: same tags, canonical to the slug URL.
    if (slug) {
      pages.push({ ...page, file: seo.localizePath(`/details/${product.id}`, language) });
    }
  }
}

for (const campaign of seo.activeCampaigns()) {
  const path = `/collections/${campaign.slug}`;
  for (const language of ['en', 'ar']) {
    pages.push({
      path,
      language,
      ...campaign.seo[language],
      image: `${siteUrl}/${campaign.image.src}`,
      breadcrumbs: [...breadcrumbHome, { name: campaign.copy.en.title, path }],
    });
  }
}

let written = 0;
for (const page of pages) {
  const file = page.file ?? seo.localizePath(page.path, page.language);
  await writePage(file, render(page));
  written += 1;
}

await writeFile(
  resolve(browserDir, '404.html'),
  render({
    path: '/',
    language: 'en',
    title: 'Page not found | Rich House',
    description: seo.PAGE_SEO.home.en.description,
    robots: 'noindex,follow',
  }),
  'utf8',
);
// App-only screens (bag, account, dashboard...) are served this neutral copy: never indexed.
await writeFile(
  resolve(browserDir, 'shell.html'),
  render({ path: '/', language: 'en', title: seo.BRAND_EN, description: seo.PAGE_SEO.home.en.description, robots: 'noindex,follow' }),
  'utf8',
);
await writeFeeds();
await writeFile(resolve(browserDir, 'seo-version.txt'), `${catalog.fingerprint}\n`, 'utf8');
await writeFile(resolve(browserDir, 'seo-build.txt'), `fingerprint=${catalog.fingerprint}\nbuilt=${new Date().toISOString()}\n`, 'utf8');
console.info(`Prerendered ${written} pages (+404.html), catalogue ${catalog.fingerprint}.`);

function render(page) {
  const { language } = page;
  const other = language === 'ar' ? 'en' : 'ar';
  const robots = page.robots ?? 'index,follow';
  const url = absolute(seo.localizePath(page.path, language));
  const image = page.image ?? socialImage;
  const structured = [
    {
      '@context': 'https://schema.org',
      '@type': 'ClothingStore',
      '@id': `${absolute('/')}#store`,
      name: seo.BRAND_EN,
      url: absolute(seo.localizePath('/', language)),
      logo,
      image: socialImage,
      areaServed: 'EG',
    },
    {
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      name: page.title,
      description: page.description,
      url,
      image,
      inLanguage: language,
    },
  ];
  if (page.breadcrumbs?.length) {
    structured.push({
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: page.breadcrumbs.map((crumb, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: seo.breadcrumbNameFor(crumb.name, language),
        item: absolute(seo.localizePath(crumb.path, language)),
      })),
    });
  }
  if (page.product) structured.push(page.product);

  const tags = [
    `<title>${esc(page.title)}</title>`,
    meta('name', 'description', page.description),
    meta('name', 'robots', robots),
    // A noindex page (404, app shell) names no canonical: the app sets the real one after boot.
    ...(robots.startsWith('noindex') ? [] : [`<link rel="canonical" href="${esc(url)}" />`]),
    ...(robots.startsWith('noindex')
      ? []
      : [
          alternate('en', absolute(seo.localizePath(page.path, 'en'))),
          alternate('ar', absolute(seo.localizePath(page.path, 'ar'))),
          alternate('x-default', absolute(seo.localizePath(page.path, 'en'))),
        ]),
    meta('property', 'og:site_name', seo.BRAND_EN),
    meta('property', 'og:locale', LOCALES[language]),
    meta('property', 'og:locale:alternate', LOCALES[other]),
    meta('property', 'og:type', page.type ?? 'website'),
    meta('property', 'og:title', page.title),
    meta('property', 'og:description', page.description),
    meta('property', 'og:url', url),
    meta('property', 'og:image', image),
    meta('property', 'og:image:alt', page.title),
    meta('name', 'twitter:card', 'summary_large_image'),
    meta('name', 'twitter:title', page.title),
    meta('name', 'twitter:description', page.description),
    meta('name', 'twitter:image', image),
    meta('name', 'twitter:image:alt', page.title),
    `<script id="rich-house-structured-data" type="application/ld+json">${JSON.stringify(structured).replace(/</g, '\\u003c')}</script>`,
  ].join('\n    ');

  let html = template
    .replace(/<title>[\s\S]*?<\/title>\s*/i, '')
    .replace(/<meta\s+(?:name|property)="(?:description|keywords|robots|og:[^"]+|twitter:[^"]+)"[^>]*>\s*/gi, '')
    .replace(/<link\s+rel="(?:canonical|alternate)"[^>]*>\s*/gi, '')
    .replace(/<script id="rich-house-structured-data"[\s\S]*?<\/script>\s*/i, '');

  const viewport = html.match(/<meta\s+name="viewport"[^>]*>/i);
  if (!viewport) throw new Error('index.html has no viewport meta to anchor the SEO tags.');
  html = html.replace(viewport[0], `${viewport[0]}\n    ${tags}`);
  if (language === 'ar') {
    html = html.replace(/<html[^>]*>/i, '<html lang="ar" dir="rtl" class="rh-lang-ar">');
  }
  return html;
}

async function writePage(path, html) {
  // /shop → shop.html, /ar → ar.html, / → index.html (left alone for English).
  if (path === '/') {
    await writeFile(resolve(browserDir, 'index.html'), html, 'utf8');
    return;
  }
  const target = resolve(browserDir, `.${path}.html`);
  if (!target.startsWith(browserDir)) throw new Error(`Refusing to write outside the build: ${path}`);
  await mkdir(dirname(target), { recursive: true });
  await writeFile(target, html, 'utf8');
}

function meta(attribute, key, value) {
  return `<meta ${attribute}="${key}" content="${esc(value)}" />`;
}

function alternate(hreflang, href) {
  return `<link rel="alternate" hreflang="${hreflang}" href="${esc(href)}" />`;
}

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function titleCase(key) {
  return { sizeGuide: 'Size Guide', returns: 'Returns and Exchanges', privacy: 'Privacy Policy' }[key] ??
    key.charAt(0).toUpperCase() + key.slice(1);
}

async function findBrowserDir(root) {
  for (const entry of await readdir(root, { withFileTypes: true })) {
    if (entry.isDirectory()) {
      const candidate = resolve(root, entry.name, 'browser');
      try {
        await readFile(resolve(candidate, 'index.html'));
        return candidate;
      } catch {
        // keep looking
      }
    }
  }
  throw new Error(`No built index.html under ${root}.`);
}

/**
 * Product feeds for Google Merchant Center and Meta Commerce Manager, from the same live
 * catalogue as the pages. Product-level items (no per-size variants), original photos (no
 * re-encoding), real prices and stock only. Served at /feeds/google-merchant.xml and
 * /feeds/meta-catalog.xml; nothing is sent anywhere until a platform is set up to fetch them.
 */
async function writeFeeds() {
  const taxonomy = (product) => {
    const slug = `${product.categorySlug ?? ''}`.toLowerCase();
    if (slug.includes('shoe')) return 'Apparel & Accessories > Shoes';
    if (slug.includes('belt')) return 'Apparel & Accessories > Clothing Accessories > Belts';
    if (slug === 'tie' || slug.includes('ties')) return 'Apparel & Accessories > Clothing Accessories > Neckties';
    return 'Apparel & Accessories > Clothing';
  };
  const money = (value) => `${Number(value).toFixed(2)} EGP`;
  const plain = (value) => String(value ?? '').replace(/\s+/g, ' ').trim();

  const items = catalog.products
    .filter((product) => product.slug?.trim() && product.imageUrls?.length && plain(product.name))
    .map((product) => {
      const effective = Number(product.offerPrice ?? product.price);
      const regular = Math.max(Number(product.price), Number(product.compareAtPrice ?? 0));
      const onSale = effective < regular;
      const kids = `${product.categorySlug ?? ''}`.toLowerCase().includes('kid');
      return {
        id: `RH-${product.id}`,
        title: plain(product.name).slice(0, 150),
        // A few early entries still carry placeholder copy; the feeds use the short description
        // for those instead of publishing it. The product text itself is not changed.
        description: plain(
          (!PLACEHOLDER_COPY.test(product.description ?? '') && product.description) ||
            product.shortDescription ||
            product.name,
        ).slice(0, 5000),
        link: absolute(`/product/${product.slug.trim()}`),
        image: absoluteApiUrl(product.imageUrls[0]),
        extraImages: product.imageUrls.slice(1, 11).map(absoluteApiUrl),
        availability: product.stockQuantity > 0 ? 'in stock' : 'out of stock',
        price: money(onSale ? regular : effective),
        salePrice: onSale ? money(effective) : null,
        productType: plain(product.categoryName),
        category: taxonomy(product),
        ageGroup: kids ? 'kids' : 'adult',
      };
    });

  const xml = (value) => esc(value).replace(/'/g, '&apos;');
  const rss = (title) => `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">
  <channel>
    <title>${xml(title)}</title>
    <link>${xml(absolute('/'))}</link>
    <description>Rich House menswear catalogue</description>
${items
  .map(
    (item) => `    <item>
      <g:id>${xml(item.id)}</g:id>
      <g:title>${xml(item.title)}</g:title>
      <g:description>${xml(item.description)}</g:description>
      <g:link>${xml(item.link)}</g:link>
      <g:image_link>${xml(item.image)}</g:image_link>
${item.extraImages.map((url) => `      <g:additional_image_link>${xml(url)}</g:additional_image_link>\n`).join('')}      <g:availability>${item.availability}</g:availability>
      <g:price>${item.price}</g:price>
${item.salePrice ? `      <g:sale_price>${item.salePrice}</g:sale_price>\n` : ''}      <g:condition>new</g:condition>
      <g:brand>Rich House</g:brand>
      <g:identifier_exists>no</g:identifier_exists>
      <g:google_product_category>${xml(item.category)}</g:google_product_category>
      <g:product_type>${xml(item.productType)}</g:product_type>
      <g:gender>male</g:gender>
      <g:age_group>${item.ageGroup}</g:age_group>
    </item>`,
  )
  .join('\n')}
  </channel>
</rss>
`;

  await mkdir(resolve(browserDir, 'feeds'), { recursive: true });
  await writeFile(resolve(browserDir, 'feeds/google-merchant.xml'), rss('Rich House (Google Merchant Center)'), 'utf8');
  await writeFile(resolve(browserDir, 'feeds/meta-catalog.xml'), rss('Rich House (Meta catalogue)'), 'utf8');
  console.info(`Wrote product feeds: ${items.length} items.`);
}
