/** Admin dashboard settings. Adjust here rather than in components. */
export const adminConfig = {
  /** Products at or below this quantity (and above zero) are highlighted as low stock. */
  lowStockThreshold: 3,
  /** Maximum simultaneous product updates during bulk actions. */
  bulkConcurrency: 3,
  /** Delay before a typed search runs, in milliseconds. */
  searchDebounceMs: 300,
} as const;
