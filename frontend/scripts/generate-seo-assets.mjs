// Prebuild: sitemap.xml (English and Arabic URLs with hreflang alternates) and robots.txt from the
// live catalogue. Also caches the catalogue for prerender-seo.mjs (postbuild).
//   node scripts/generate-seo-assets.mjs                 write public/ files and the cache
//   node scripts/generate-seo-assets.mjs --fingerprint   print the catalogue fingerprint only
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { catalogFingerprint, fetchCatalog, loadLocaleSeo, projectRoot, siteUrl } from './seo-data.mjs';

export const catalogCachePath = resolve(projectRoot, 'node_modules/.cache/rich-house-seo/catalog.json');

const catalog = await fetchCatalog();
const fingerprint = catalogFingerprint(catalog);

if (process.argv.includes('--fingerprint')) {
  process.stdout.write(`${fingerprint}\n`);
  process.exit(0);
}

const { PAGE_SEO, localizePath, activeCampaigns } = await loadLocaleSeo();
const absolute = (path) => new URL(path, `${siteUrl}/`).href;

const paths = [
  ...Object.values(PAGE_SEO).map((page) => page.path),
  ...activeCampaigns().map((campaign) => `/collections/${campaign.slug}`),
  ...catalog.categories.filter((c) => c.slug?.trim()).map((c) => `/shop/${c.slug.trim()}`),
  ...catalog.products.filter((p) => p.slug?.trim()).map((p) => `/product/${p.slug.trim()}`),
];
const uniquePaths = [...new Set(paths)];

const escapeXml = (value) =>
  String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const entries = uniquePaths.flatMap((path) => {
  const en = absolute(localizePath(path, 'en'));
  const ar = absolute(localizePath(path, 'ar'));
  const alternates = [
    `    <xhtml:link rel="alternate" hreflang="en" href="${escapeXml(en)}"/>`,
    `    <xhtml:link rel="alternate" hreflang="ar" href="${escapeXml(ar)}"/>`,
    `    <xhtml:link rel="alternate" hreflang="x-default" href="${escapeXml(en)}"/>`,
  ].join('\n');
  return [en, ar].map((loc) => `  <url>\n    <loc>${escapeXml(loc)}</loc>\n${alternates}\n  </url>`);
});

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${entries.join('\n')}
</urlset>
`;

const robots = `User-agent: *
Allow: /
Disallow: /dashboard
Disallow: /admin
Disallow: /cart
Disallow: /create-order
Disallow: /profile
Disallow: /ar/cart
Disallow: /ar/create-order
Disallow: /ar/profile

Sitemap: ${absolute('/sitemap.xml')}
`;

const publicDirectory = resolve(projectRoot, 'public');
await mkdir(publicDirectory, { recursive: true });
await mkdir(dirname(catalogCachePath), { recursive: true });
await Promise.all([
  writeFile(resolve(publicDirectory, 'sitemap.xml'), sitemap, 'utf8'),
  writeFile(resolve(publicDirectory, 'robots.txt'), robots, 'utf8'),
  writeFile(catalogCachePath, JSON.stringify({ fingerprint, ...catalog }), 'utf8'),
]);

console.info(
  `Generated Rich House SEO assets: ${entries.length} sitemap URLs (${uniquePaths.length} pages x 2 languages), robots.txt, catalogue ${fingerprint}.`,
);
