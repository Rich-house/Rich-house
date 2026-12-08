import {
  PRODUCT_GALLERY_SIZES,
  PRODUCT_GRID_SIZES,
  imageVariantFallbacks,
  productCardSrcset,
  productGallerySrcset,
  productSmallSrcset,
  resolveImageVariantUrl,
  resolveSmallProductImageUrl,
} from './image-url';

describe('image-url responsive helpers', () => {
  const photo = '/images/products/jacket-abc.jpg';

  it('describes card variants with their real pixel widths', () => {
    const srcset = productCardSrcset(photo);
    expect(srcset).toContain('/images/products/v2/384/jacket-abc.webp 384w');
    expect(srcset).toContain('/images/products/v2/640/jacket-abc.webp 640w');
    expect(srcset).not.toContain('512w');
  });

  it('works for category covers, which only have card variants', () => {
    const cover = '/images/categories/suits-1.webp';
    expect(productCardSrcset(cover)).toContain('/images/categories/v2/384/suits-1.webp 384w');
    expect(resolveImageVariantUrl(cover, 96)).toContain('/images/categories/v2/384/suits-1.webp');
    expect(resolveImageVariantUrl(cover, 1280)).toContain('/images/categories/v2/640/suits-1.webp');
  });

  it('offers the 720 px and 1280 px gallery variants, never the original', () => {
    const srcset = productGallerySrcset(photo);
    expect(srcset).toContain('/images/products/v2/720/jacket-abc.webp 720w');
    expect(srcset).toContain('/images/products/v2/1280/jacket-abc.webp 1200w');
    expect(srcset).not.toContain('.jpg');
  });

  it('uses the dedicated 96 px and 192 px variants for small images', () => {
    expect(resolveSmallProductImageUrl(photo)).toContain('/images/products/v2/192/jacket-abc.webp');
    const srcset = productSmallSrcset(photo);
    expect(srcset).toContain('/images/products/v2/96/jacket-abc.webp 96w');
    expect(srcset).toContain('/images/products/v2/192/jacket-abc.webp 192w');
    expect(srcset).toContain('/images/products/v2/384/jacket-abc.webp 384w');
  });

  it('keeps absolute API URLs and query strings intact', () => {
    expect(resolveImageVariantUrl('https://api.example.com/images/products/a.png?x=1', 720)).toBe(
      'https://api.example.com/images/products/v2/720/a.webp?x=1',
    );
  });

  it('falls back to the original only, so a missing image costs at most one extra request', () => {
    expect(imageVariantFallbacks(photo)).toEqual([
      expect.stringContaining('/images/products/jacket-abc.jpg'),
    ]);
    expect(imageVariantFallbacks(null)).toEqual([]);
  });

  it('leaves legacy catalogue images on their existing variants without duplicate entries', () => {
    const legacy = '/catalog/products/navy-suit/navy-suit-01-abc.webp';
    expect(resolveImageVariantUrl(legacy, 640)).toContain('/catalog/thumbnails/navy-suit/navy-suit-01-abc.webp');
    expect(resolveImageVariantUrl(legacy, 96)).toContain('/catalog/responsive/384/navy-suit/navy-suit-01-abc.webp');
    expect(productSmallSrcset(legacy)).toBe(
      `${resolveImageVariantUrl(legacy, 384)} 384w`,
    );
    expect(productGallerySrcset(legacy).split(', ')).toHaveLength(1);
  });

  it('caps phone images at about 2x density through media conditions', () => {
    expect(PRODUCT_GRID_SIZES).toContain('(min-resolution: 2.5dppx)');
    expect(PRODUCT_GALLERY_SIZES).toContain('(min-resolution: 1.5dppx) 360px');
    expect(PRODUCT_GALLERY_SIZES).toContain('(min-width: 64rem) 52vw');
  });
});
