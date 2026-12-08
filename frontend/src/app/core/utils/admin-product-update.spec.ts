import { firstValueFrom, of, throwError, timer } from 'rxjs';
import { map } from 'rxjs/operators';
import { AdminProductDetails } from '../../shared/models/product.models';
import {
  applyBulkPrice,
  buildProductUpdateFormData,
  runWithConcurrency,
  stockLevel,
  validatePrice,
  validateStock,
} from './admin-product-update';

const product: AdminProductDetails = {
  id: 7,
  name: 'Piped Bomber Jacket',
  slug: 'piped-bomber-jacket',
  shortDescription: null,
  description: 'A textured bomber.',
  categoryId: 3,
  price: 2350,
  compareAtPrice: 2600,
  offerPrice: null,
  offerStart: '2026-01-01T00:00:00+00:00',
  offerEnd: null,
  stockQuantity: 6,
  status: 'Active',
  isActive: true,
  isFeatured: false,
  isBestSeller: true,
  isNewArrival: true,
  selectedSizeIds: [2, 3],
  colors: ['Charcoal', 'Mauve'],
  images: [
    { id: 2, url: '/images/products/b.jpg', isMain: false, sortOrder: 1 },
    { id: 1, url: '/images/products/a.jpg', isMain: true, sortOrder: 0 },
  ],
};

describe('buildProductUpdateFormData', () => {
  it('changes only the requested fields and re-sends everything else as stored', () => {
    const data = buildProductUpdateFormData(product, { price: 6000 });

    expect(data.get('Price')).toBe('6000');
    expect(data.get('StockQuantity')).toBe('6');
    expect(data.get('IsActive')).toBe('true');
    expect(data.get('Name')).toBe(product.name);
    expect(data.get('Slug')).toBe(product.slug);
    expect(data.get('CompareAtPrice')).toBe('2600');
    expect(data.has('OfferPrice')).toBe(false);
    expect(data.get('OfferStart')).toBe(product.offerStart);
    expect(data.get('IsBestSeller')).toBe('true');
    expect(data.getAll('SelectedSizeIds')).toEqual(['2', '3']);
    expect(data.getAll('Colors')).toEqual(['Charcoal', 'Mauve']);
  });

  it('keeps every image in its saved order with the same main image', () => {
    const data = buildProductUpdateFormData(product, { isActive: false });

    expect(data.getAll('ImageOrder')).toEqual(['existing:/images/products/a.jpg', 'existing:/images/products/b.jpg']);
    expect(data.get('MainImageReference')).toBe('existing:/images/products/a.jpg');
    expect(data.has('Images')).toBe(false);
    expect(data.get('IsActive')).toBe('false');
  });
});

describe('validation', () => {
  it('validates prices', () => {
    expect(validatePrice('')).toBe('Enter a price.');
    expect(validatePrice(0)).toBe('Price must be greater than zero.');
    expect(validatePrice(-5)).toBe('Price must be greater than zero.');
    expect(validatePrice(10.555)).toBe('Use at most two decimal places.');
    expect(validatePrice(1999.5)).toBeNull();
  });

  it('validates stock', () => {
    expect(validateStock(null)).toBe('Enter a stock quantity.');
    expect(validateStock(-1)).not.toBeNull();
    expect(validateStock(2.5)).not.toBeNull();
    expect(validateStock(0)).toBeNull();
  });

  it('classifies stock levels against the threshold', () => {
    expect(stockLevel(0, 3)).toBe('out');
    expect(stockLevel(3, 3)).toBe('low');
    expect(stockLevel(4, 3)).toBe('ok');
  });
});

describe('applyBulkPrice', () => {
  it('sets or adjusts and rounds to whole pounds', () => {
    expect(applyBulkPrice(2350, 'set', 6000)).toBe(6000);
    expect(applyBulkPrice(2950, 'percent', 10)).toBe(3245);
    expect(applyBulkPrice(1150, 'percent', -15)).toBe(978);
    expect(applyBulkPrice(100, 'percent', -100)).toBeNull();
  });
});

describe('runWithConcurrency', () => {
  it('reports successes and failures separately, in the original order', async () => {
    const outcomes = await firstValueFrom(
      runWithConcurrency([1, 2, 3, 4], (n) => (n === 3 ? throwError(() => new Error('boom')) : of(n * 10)), 2),
    );

    expect(outcomes.map((o) => o.ok)).toEqual([true, true, false, true]);
    expect(outcomes.map((o) => o.item)).toEqual([1, 2, 3, 4]);
    expect(outcomes[1].result).toBe(20);
  });

  it('never runs more than the limit at once', async () => {
    let active = 0;
    let peak = 0;
    await firstValueFrom(
      runWithConcurrency(
        [1, 2, 3, 4, 5, 6],
        (n) => {
          active += 1;
          peak = Math.max(peak, active);
          return timer(5).pipe(
            map(() => {
              active -= 1;
              return n;
            }),
          );
        },
        3,
      ),
    );

    expect(peak).toBe(3);
  });
});
