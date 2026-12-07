import { CategoryItem } from '../../shared/models/category.models';

/**
 * RICH HOUSE is first a suits and formalwear house. Storefront category lists
 * (header, footer, homepage, shop pills) lead with the core tailoring lines,
 * then accessories, then everything else in the API's own order. Seasonal
 * collections such as Winter come after the core lines.
 *
 * Matching is by slug pattern (not id), so it works with local and production data.
 * This only changes display order in the storefront; it never writes to the API.
 */
const BRAND_PRIORITY: readonly RegExp[] = [
  /^suits?(-\d+)?$/i, // Suits
  /wedding/i, // Wedding suits
  /formal|tuxedo|smoking|evening/i, // Formalwear
  /blazer/i, // Blazers
  /^ties?(-\d+)?$|bow-?tie/i, // Ties
  /^(?!t-?shirt|tee).*shirt/i, // Dress shirts (not t-shirts)
  /^shoes?(-\d+)?$/i, // Shoes
  /belt/i, // Belts
];

function rank(category: CategoryItem): number {
  const slug = category.slug ?? '';
  const index = BRAND_PRIORITY.findIndex((pattern) => pattern.test(slug));
  return index === -1 ? BRAND_PRIORITY.length : index;
}

/** Stable sort: core tailoring first; unranked categories keep the API order. */
export function sortCategoriesByBrandPriority<T extends CategoryItem>(categories: readonly T[]): T[] {
  return categories
    .map((category, position) => ({ category, position, rank: rank(category) }))
    .sort((a, b) => a.rank - b.rank || a.position - b.position)
    .map((entry) => entry.category);
}

/** Finds the main Suits category (not Wedding Suits), if the catalogue has one. */
export function findSuitsCategory<T extends CategoryItem>(categories: readonly T[]): T | null {
  return categories.find((category) => BRAND_PRIORITY[0].test(category.slug ?? '')) ?? null;
}
