import { environment } from '../../../environments/environment';

const trimTrailingSlash = (value: string) => value.replace(/\/+$/, '');
const trimLeadingSlash = (value: string) => value.replace(/^\/+/, '');

const assetBaseUrl = trimTrailingSlash(environment.api.assetBaseUrl || environment.api.baseUrl);
const absoluteUrlPattern = /^(?:https?:)?\/\//i;
const passthroughProtocolPattern = /^(?:data:|blob:)/i;
const frontendAssetPattern = /^\/?assets\//i;
const backendRelativePattern = /^\/?(?:uploads|images|catalog)\//i;
const filesystemPathPattern = /^(?:[a-z]:[\\/]|\/(?:home|users|var|tmp|mnt|srv)\b)/i;

export const productPlaceholderImage = 'assets/placeholders/product-placeholder.svg';

const buildBackendAssetUrl = (path: string): string => `${assetBaseUrl}/${trimLeadingSlash(path)}`;

export const resolveImageUrl = (path: string | null | undefined): string => {
  if (!path) {
    return productPlaceholderImage;
  }

  const normalizedPath = path.replace(/\\/g, '/').trim();
  if (!normalizedPath) {
    return productPlaceholderImage;
  }

  if (absoluteUrlPattern.test(normalizedPath) || passthroughProtocolPattern.test(normalizedPath)) {
    return normalizedPath;
  }

  if (filesystemPathPattern.test(normalizedPath)) {
    return productPlaceholderImage;
  }

  if (frontendAssetPattern.test(normalizedPath)) {
    return normalizedPath.startsWith('/') ? normalizedPath : normalizedPath;
  }

  if (backendRelativePattern.test(normalizedPath) || normalizedPath.startsWith('/')) {
    return buildBackendAssetUrl(normalizedPath);
  }

  return buildBackendAssetUrl(normalizedPath);
};

export const resolveCatalogThumbnailUrl = (path: string | null | undefined): string => {
  if (!path) {
    return productPlaceholderImage;
  }

  const thumbnailPath = path
    .replace('/catalog/products/', '/catalog/thumbnails/')
    .replace(/\/images\/(products|categories)\/([^/?#]+)\.(?:jpe?g|png|webp)([?#].*)?$/i, '/images/$1/thumbnails/$2.webp$3');
  return resolveImageUrl(thumbnailPath);
};

export const resolveCatalogResponsiveThumbnailUrl = (
  path: string | null | undefined,
): string => {
  if (!path) {
    return productPlaceholderImage;
  }

  const responsivePath = path
    .replace(/\/catalog\/(?:products|thumbnails)\//i, '/catalog/responsive/384/')
    .replace(
      /\/images\/(products|categories)\/(?:thumbnails\/)?([^/?#]+)\.(?:jpe?g|png|webp)([?#].*)?$/i,
      '/images/$1/responsive/384/$2.webp$3',
    );
  return resolveImageUrl(responsivePath);
};

export const resolveOptimizedProductImageUrl = (path: string | null | undefined): string => {
  if (!path) {
    return productPlaceholderImage;
  }

  const optimizedPath = path.replace(
    /\/images\/products\/([^/?#]+)\.(?:jpe?g|png|webp)([?#].*)?$/i,
    '/images/products/optimized/$1.webp$2',
  );
  return resolveImageUrl(optimizedPath);
};

export const resolveResponsiveProductImageUrl = (
  path: string | null | undefined,
): string => {
  if (!path) {
    return productPlaceholderImage;
  }

  const responsivePath = path.replace(
    /\/images\/products\/(?:optimized\/)?([^/?#]+)\.(?:jpe?g|png|webp)([?#].*)?$/i,
    '/images/products/responsive/720/$1.webp$2',
  );
  return resolveImageUrl(responsivePath);
};

/*
 * Current derivatives (backend CatalogImageStorageService, version "v2") are stored next to each
 * uploaded original as images/<folder>/v2/<width>/<name>.webp:
 *   products:            96, 192 (q80), 384, 640x800 (q82), 720, 1280x1600 (q85)
 *   categories, offers:  384, 640x800 (q82)
 * The version folder is part of the URL, so a re-encode never reuses an older cached file.
 * Images from the legacy /catalog/ importer, and anything else, keep their legacy variants.
 */
const DERIVATIVE_VERSION = 'v2';
const PRODUCT_VARIANT_WIDTHS = [96, 192, 384, 640, 720, 1280] as const;
const CARD_VARIANT_WIDTHS = [384, 640] as const;
const storedOriginalPattern =
  /\/images\/(products|categories|offers)\/([^/?#]+)\.(?:jpe?g|png|webp)([?#].*)?$/i;

export type ImageVariantWidth = (typeof PRODUCT_VARIANT_WIDTHS)[number];

/** The variant the pre-v2 pipeline produced for this width (also used as a fallback). */
const resolveLegacyVariantUrl = (path: string, width: ImageVariantWidth): string => {
  if (width <= 384) return resolveCatalogResponsiveThumbnailUrl(path);
  if (width <= 640) return resolveCatalogThumbnailUrl(path);
  if (width <= 720) return resolveResponsiveProductImageUrl(path);
  return resolveOptimizedProductImageUrl(path);
};

/** Smallest generated variant at least `width` pixels wide (or the largest available). */
export const resolveImageVariantUrl = (
  path: string | null | undefined,
  width: ImageVariantWidth,
): string => {
  if (!path) {
    return productPlaceholderImage;
  }

  const normalizedPath = path.replace(/\\/g, '/').trim();
  const match = normalizedPath.match(storedOriginalPattern);
  if (!match) {
    return resolveLegacyVariantUrl(normalizedPath, width);
  }

  const widths: readonly number[] =
    match[1].toLowerCase() === 'products' ? PRODUCT_VARIANT_WIDTHS : CARD_VARIANT_WIDTHS;
  const variantWidth = widths.find((candidate) => candidate >= width) ?? widths[widths.length - 1];
  return resolveImageUrl(
    normalizedPath.replace(storedOriginalPattern, `/images/$1/${DERIVATIVE_VERSION}/${variantWidth}/$2.webp$3`),
  );
};

/**
 * Fallbacks for `appImageFallback` if the variant fails to load. The API already answers a
 * missing v2 variant with the matching legacy image in the same response, so a failure here means
 * the image family is gone: try the original upload once; the directive then shows the placeholder.
 */
export const imageVariantFallbacks = (path: string | null | undefined): readonly string[] => (path ? [resolveImageUrl(path)] : []);

/* `w` descriptors are the real widths. The 1280 box holds 1067–1280 px wide photos, so it is
 * declared as 1200w and the browser never over-estimates it. Duplicate URLs (legacy images with
 * fewer variants) keep only their largest descriptor. */
const buildSrcset = (
  path: string | null | undefined,
  entries: readonly (readonly [ImageVariantWidth, number])[],
): string => {
  const byUrl = new Map<string, number>();
  for (const [width, descriptor] of entries) {
    byUrl.set(resolveImageVariantUrl(path, width), descriptor);
  }
  return [...byUrl].map(([url, descriptor]) => `${url} ${descriptor}w`).join(', ');
};

/** Product and category cards. */
export const productCardSrcset = (path: string | null | undefined): string =>
  buildSrcset(path, [
    [384, 384],
    [640, 640],
  ]);

/** Product gallery and zoom. */
export const productGallerySrcset = (path: string | null | undefined): string =>
  buildSrcset(path, [
    [720, 720],
    [1280, 1200],
  ]);

/** Colour swatches, gallery thumbnails, bag and order lines. */
export const productSmallSrcset = (path: string | null | undefined): string =>
  buildSrcset(path, [
    [96, 96],
    [192, 192],
    [384, 384],
  ]);

/** `src` for small images (browsers without srcset support, and the preload fallback). */
export const resolveSmallProductImageUrl = (path: string | null | undefined): string =>
  resolveImageVariantUrl(path, 192);

/** Rendered widths of the small images, used as their `sizes`. */
export const SWATCH_PHOTO_SIZES = '50px';
export const GALLERY_THUMB_SIZES = '(min-width: 64rem) 88px, 72px';
export const BAG_LINE_SIZES = '(min-width: 48rem) 128px, 100px';
export const ORDER_LINE_SIZES = '72px';

/*
 * On phones, screens above ~2x density gain no visible detail from larger files, while the
 * image host delivers roughly 160 KB/s per connection. These `sizes` hints cap phone images
 * at about 2x density (the media conditions use `min-resolution`, which `sizes` supports).
 */
export const PRODUCT_GRID_SIZES =
  '(max-width: 47.99rem) and (min-resolution: 2.5dppx) calc(33vw - 1rem), (max-width: 47.99rem) calc(50vw - 1.5rem), (max-width: 79.99rem) calc(33vw - 2rem), 21rem';

export const PRODUCT_GALLERY_SIZES =
  '(max-width: 47.99rem) and (min-resolution: 2.5dppx) 240px, (max-width: 47.99rem) and (min-resolution: 1.5dppx) 360px, (min-width: 64rem) 52vw, 100vw';
