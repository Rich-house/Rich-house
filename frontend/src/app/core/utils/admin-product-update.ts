import { Observable, from, of } from 'rxjs';
import { catchError, map, mergeMap, toArray } from 'rxjs/operators';
import { AdminProductDetails } from '../../shared/models/product.models';

/** The only fields quick edits and bulk actions may change. */
export interface ProductFieldChanges {
  price?: number;
  stockQuantity?: number;
  isActive?: boolean;
}

export type StockLevel = 'out' | 'low' | 'ok';

export type BulkPriceMode = 'set' | 'percent';

export interface BulkOutcome<TItem, TResult> {
  item: TItem;
  ok: boolean;
  result?: TResult;
  error?: unknown;
}

/**
 * Builds the multipart body for PUT /api/Product/{id} from the product as stored,
 * changing only the given fields. Images are re-sent as `existing:` tokens in their
 * saved order with the same main image, so no image is added, removed or reordered.
 */
export function buildProductUpdateFormData(product: AdminProductDetails, changes: ProductFieldChanges): FormData {
  const formData = new FormData();
  const price = changes.price ?? product.price;
  const stockQuantity = changes.stockQuantity ?? product.stockQuantity;
  const isActive = changes.isActive ?? product.isActive;

  formData.append('Name', product.name);
  formData.append('Slug', product.slug);
  formData.append('ShortDescription', product.shortDescription ?? '');
  formData.append('Description', product.description);
  formData.append('CategoryId', String(product.categoryId));
  formData.append('Price', String(price));
  formData.append('StockQuantity', String(stockQuantity));
  formData.append('Status', product.status || 'Draft');
  formData.append('IsActive', String(isActive));
  formData.append('IsFeatured', String(product.isFeatured));
  formData.append('IsBestSeller', String(product.isBestSeller));
  formData.append('IsNewArrival', String(product.isNewArrival));

  if (product.compareAtPrice !== null && product.compareAtPrice !== undefined) {
    formData.append('CompareAtPrice', String(product.compareAtPrice));
  }

  if (product.offerPrice !== null && product.offerPrice !== undefined) {
    formData.append('OfferPrice', String(product.offerPrice));
  }

  if (product.offerStart) {
    formData.append('OfferStart', product.offerStart);
  }

  if (product.offerEnd) {
    formData.append('OfferEnd', product.offerEnd);
  }

  product.selectedSizeIds.forEach((sizeId) => formData.append('SelectedSizeIds', String(sizeId)));
  product.colors.forEach((color) => formData.append('Colors', color));

  const images = [...product.images].sort((a, b) => a.sortOrder - b.sortOrder);
  images.forEach((image) => formData.append('ImageOrder', `existing:${image.url}`));

  const mainImage = images.find((image) => image.isMain) ?? images[0];
  if (mainImage) {
    formData.append('MainImageReference', `existing:${mainImage.url}`);
  }

  return formData;
}

/** Returns an error message, or null when the price is valid (above zero, at most 2 decimals). */
export function validatePrice(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return 'Enter a price.';
  }

  const price = Number(value);
  if (!Number.isFinite(price) || price <= 0) {
    return 'Price must be greater than zero.';
  }

  if (Math.round(price * 100) !== price * 100) {
    return 'Use at most two decimal places.';
  }

  if (price > 10_000_000) {
    return 'Price is too large.';
  }

  return null;
}

/** Returns an error message, or null when the stock is a whole number of zero or more. */
export function validateStock(value: unknown): string | null {
  if (value === null || value === undefined || value === '') {
    return 'Enter a stock quantity.';
  }

  const stock = Number(value);
  if (!Number.isInteger(stock) || stock < 0) {
    return 'Stock must be a whole number of 0 or more.';
  }

  if (stock > 1_000_000) {
    return 'Stock is too large.';
  }

  return null;
}

export function stockLevel(stockQuantity: number, lowStockThreshold: number): StockLevel {
  if (stockQuantity <= 0) {
    return 'out';
  }

  return stockQuantity <= lowStockThreshold ? 'low' : 'ok';
}

/** New price for a bulk change, rounded to whole pounds. Returns null when the result is not a valid price. */
export function applyBulkPrice(currentPrice: number, mode: BulkPriceMode, value: number): number | null {
  if (!Number.isFinite(value)) {
    return null;
  }

  const next = mode === 'set' ? value : currentPrice * (1 + value / 100);
  const rounded = Math.round(next);
  return rounded > 0 ? rounded : null;
}

/**
 * Runs `worker` for every item with at most `concurrency` in flight, never failing as a whole:
 * each item reports its own success or error, in the original order.
 */
export function runWithConcurrency<TItem, TResult>(
  items: readonly TItem[],
  worker: (item: TItem) => Observable<TResult>,
  concurrency: number,
): Observable<BulkOutcome<TItem, TResult>[]> {
  if (items.length === 0) {
    return of([]);
  }

  return from(items.map((item, index) => ({ item, index }))).pipe(
    mergeMap(
      ({ item, index }) =>
        worker(item).pipe(
          map((result) => ({ index, outcome: { item, ok: true, result } as BulkOutcome<TItem, TResult> })),
          catchError((error) => of({ index, outcome: { item, ok: false, error } as BulkOutcome<TItem, TResult> })),
        ),
      Math.max(1, concurrency),
    ),
    toArray(),
    map((entries) => entries.sort((a, b) => a.index - b.index).map((entry) => entry.outcome)),
  );
}
