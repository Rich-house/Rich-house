// Catalogue data and shared copy for the build-time SEO steps (sitemap, prerendered pages,
// refresh check). Read-only GET requests to the public API.
import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { writeFile, mkdir } from 'node:fs/promises';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const siteUrl = trim(process.env.RICH_HOUSE_SITE_URL || 'https://www.richhouseeg.com');
export const apiUrl = trim(process.env.RICH_HOUSE_API_URL || 'https://richhouse-api.runasp.net');

/**
 * Loads the plain-TypeScript config shared with the app (locale-seo.ts, storefront-content.ts)
 * for use in Node. They have no Angular imports; type-only imports are erased.
 */
export async function loadLocaleSeo() {
  const ts = (await import('typescript')).default;
  const cacheDir = resolve(projectRoot, 'node_modules/.cache/rich-house-seo');
  await mkdir(cacheDir, { recursive: true });
  const modules = {};
  for (const name of ['locale-seo', 'storefront-content']) {
    const source = await readFile(resolve(projectRoot, `src/app/core/config/${name}.ts`), 'utf8');
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
    });
    const target = resolve(cacheDir, `${name}.mjs`);
    await writeFile(target, outputText.replace(/from '\.\/([\w-]+)'/g, "from './$1.mjs'"), 'utf8');
    Object.assign(modules, await import(`${pathToFileURL(target).href}?v=${Date.now()}`));
  }
  return modules;
}

export async function fetchJson(path) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(`${apiUrl}${path}`, { headers: { Accept: 'application/json' } });
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      return await response.json();
    } catch (error) {
      if (attempt >= 3) {
        throw new Error(`Failed to fetch ${path}: ${error.message}`);
      }
      await new Promise((ok) => setTimeout(ok, attempt * 1500));
    }
  }
}

/** Active categories, every active product, and each product's details (SEO fields, SKU). */
export async function fetchCatalog() {
  const categories = await fetchJson('/api/Category');
  if (!Array.isArray(categories)) {
    throw new Error('Expected /api/Category to return an array.');
  }

  const products = [];
  const seen = new Set();
  for (let page = 1, totalPages = 1; page <= totalPages; page += 1) {
    const response = await fetchJson(`/api/Product/catalog?page=${page}&pageSize=48&sort=featured`);
    if (!response || !Array.isArray(response.items) || !response.meta) {
      throw new Error(`Unexpected catalog response shape on page ${page}.`);
    }
    totalPages = Number(response.meta.totalPages || 1);
    for (const product of response.items) {
      if (product && typeof product.id === 'number' && !seen.has(product.id)) {
        seen.add(product.id);
        products.push(product);
      }
    }
  }

  // Details carry the admin SEO text and SKU; fetched a few at a time.
  const queue = [...products];
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      for (let product = queue.shift(); product; product = queue.shift()) {
        const key = product.slug?.trim() ? `slug/${encodeURIComponent(product.slug.trim())}` : product.id;
        const details = await fetchJson(`/api/Product/${key}`);
        product.seoTitle = details.seoTitle ?? null;
        product.seoDescription = details.seoDescription ?? null;
        product.sku = details.sku ?? null;
      }
    }),
  );

  products.sort((a, b) => a.id - b.id);
  categories.sort((a, b) => a.id - b.id);
  return { categories, products };
}

/** Changes whenever anything that the generated pages or sitemap show changes. */
export function catalogFingerprint({ categories, products }) {
  const relevant = {
    categories: categories.map((c) => [c.id, c.name, c.slug, c.imageUrl, c.seoTitle ?? null, c.seoDescription ?? null]),
    products: products.map((p) => [
      p.id, p.slug, p.name, p.categorySlug, p.categoryName, p.price, p.offerPrice, p.stockQuantity > 0,
      p.imageUrls?.[0] ?? null, p.shortDescription, p.description, p.seoTitle, p.seoDescription, p.sku,
    ]),
  };
  return createHash('sha256').update(JSON.stringify(relevant)).digest('hex').slice(0, 32);
}

/** Same rule as the app's resolveImageVariantUrl: an existing v2 derivative, never a new encode. */
export function imageVariantUrl(path, width) {
  if (!path) {
    return null;
  }
  const normalized = path.replace(/\\/g, '/').trim();
  const match = normalized.match(/\/images\/(products|categories|offers)\/([^/?#]+)\.(?:jpe?g|png|webp)$/i);
  if (!match) {
    return absoluteApiUrl(normalized);
  }
  const widths = match[1].toLowerCase() === 'products' ? [96, 192, 384, 640, 720, 1280] : [384, 640];
  const chosen = widths.find((candidate) => candidate >= width) ?? widths[widths.length - 1];
  return absoluteApiUrl(`/images/${match[1]}/v2/${chosen}/${match[2]}.webp`);
}

export function absoluteApiUrl(path) {
  return /^https?:\/\//i.test(path) ? path : `${apiUrl}${path.startsWith('/') ? '' : '/'}${path}`;
}

function trim(value) {
  return value.replace(/\/+$/, '');
}
