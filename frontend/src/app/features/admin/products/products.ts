import { CommonModule } from '@angular/common';
import { ChangeDetectorRef, Component, DestroyRef, ElementRef, ViewChild, inject } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Params, Router, RouterLink } from '@angular/router';
import { Subject, of } from 'rxjs';
import { catchError, debounceTime, distinctUntilChanged, map, switchMap, tap } from 'rxjs/operators';
import Swal from 'sweetalert2';
import { adminConfig } from '../../../core/config/admin.config';
import { AdminCatalogService } from '../../../core/services/admin-catalog';
import { AdminProductsListState } from '../../../core/services/admin-products-list-state';
import {
  BulkOutcome,
  BulkPriceMode,
  ProductFieldChanges,
  StockLevel,
  applyBulkPrice,
  runWithConcurrency,
  stockLevel,
  validatePrice,
  validateStock,
} from '../../../core/utils/admin-product-update';
import { describeApiError } from '../../../core/utils/http-error';
import { resolveImageUrl, productPlaceholderImage } from '../../../core/utils/image-url';
import { AdminPaginationMeta } from '../../../shared/models/admin.models';
import { AdminCategoryItem } from '../../../shared/models/category.models';
import { AdminProductDetails, AdminProductListItem, AdminProductQuery } from '../../../shared/models/product.models';
import { EgpPricePipe } from '../../../shared/pipes/egp-price.pipe';

type BulkAction = 'price' | 'activate' | 'deactivate';

interface BulkPreviewRow {
  product: AdminProductListItem;
  changes: ProductFieldChanges | null;
  before: string;
  after: string;
  warning?: string;
}

interface BulkFailure {
  product: AdminProductListItem;
  message: string;
}

interface InlineEditState {
  id: number;
  price: number | null;
  stock: number | null;
  priceError: string | null;
  stockError: string | null;
  saveError: string | null;
}

const PAGE_SIZE = 10;

@Component({
  selector: 'app-admin-products',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink, EgpPricePipe],
  templateUrl: './products.html',
  styleUrl: './products.css',
})
export class AdminProductsComponent {
  private readonly adminCatalogService = inject(AdminCatalogService);
  private readonly listState = inject(AdminProductsListState);
  private readonly cdr = inject(ChangeDetectorRef);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly destroyRef = inject(DestroyRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  @ViewChild('bulkDialog') private bulkDialog?: ElementRef<HTMLDialogElement>;

  readonly lowStockThreshold = adminConfig.lowStockThreshold;
  readonly fallbackImage = productPlaceholderImage;

  categories: AdminCategoryItem[] = [];
  products: AdminProductListItem[] = [];
  loading = true;
  refreshing = false;
  errorMessage = '';
  searchText = '';
  readonly query: Required<AdminProductQuery> = {
    page: 1,
    pageSize: PAGE_SIZE,
    search: '',
    categoryId: null,
    isActive: null,
    lowStockOnly: false,
  };
  pagination: AdminPaginationMeta = {
    page: 1,
    pageSize: PAGE_SIZE,
    totalItems: 0,
    totalPages: 0,
    hasPreviousPage: false,
    hasNextPage: false,
  };

  /** Products selected on the current page, by id. Cleared when the page or filters change. */
  readonly selected = new Map<number, AdminProductListItem>();

  inlineEdit: InlineEditState | null = null;
  inlineSaving = false;
  recentlySavedId: number | null = null;

  bulkAction: BulkAction | null = null;
  bulkPriceMode: BulkPriceMode = 'set';
  bulkPriceValue: number | null = null;
  bulkRunning = false;
  bulkDone = 0;
  bulkTotal = 0;
  bulkSucceeded: AdminProductListItem[] = [];
  bulkFailed: BulkFailure[] = [];
  bulkFinished = false;

  toastMessage = '';
  toastTone: 'success' | 'error' = 'success';
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private savedTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly load$ = new Subject<void>();
  private readonly search$ = new Subject<string>();

  constructor() {
    this.readQueryFromUrl(this.route.snapshot.queryParams);
    this.searchText = this.query.search;

    this.load$
      .pipe(
        tap(() => {
          this.refreshing = !this.loading;
          this.errorMessage = '';
        }),
        // switchMap drops any older response, so a slow earlier search can never replace newer results.
        switchMap(() =>
          this.adminCatalogService.getProducts({ ...this.query }).pipe(
            map((response) => ({ response, error: null as unknown })),
            catchError((error) => of({ response: null, error })),
          ),
        ),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(({ response, error }) => {
        this.loading = false;
        this.refreshing = false;
        if (response) {
          this.products = response.items;
          this.pagination = response.meta;
          this.pruneSelection();
        } else {
          this.errorMessage = describeApiError(error).message;
        }
        this.cdr.markForCheck();
      });

    this.search$
      .pipe(debounceTime(adminConfig.searchDebounceMs), distinctUntilChanged(), takeUntilDestroyed(this.destroyRef))
      .subscribe((term) => this.runSearch(term));

    this.destroyRef.onDestroy(() => {
      if (this.toastTimer) clearTimeout(this.toastTimer);
      if (this.savedTimer) clearTimeout(this.savedTimer);
    });

    const flash = this.listState.takeFlash();
    if (flash) {
      this.showToast(flash, 'success');
    }

    this.loadCategories();
    this.loadProducts();
  }

  // ---------------------------------------------------------------- loading, filters, pagination

  loadCategories(): void {
    this.adminCatalogService.getCategories().subscribe({
      next: (categories) => {
        this.categories = categories;
        this.cdr.markForCheck();
      },
      error: () => {
        this.categories = [];
        this.cdr.markForCheck();
      },
    });
  }

  loadProducts(): void {
    this.syncUrl();
    this.load$.next();
  }

  onSearchInput(term: string): void {
    this.search$.next(term.trim());
  }

  /** Enter runs the search at once instead of waiting for the debounce. */
  searchNow(): void {
    this.runSearch(this.searchText.trim());
  }

  applyFilters(): void {
    this.query.page = 1;
    this.clearSelection();
    this.loadProducts();
  }

  clearFilters(): void {
    this.searchText = '';
    this.query.search = '';
    this.query.categoryId = null;
    this.query.isActive = null;
    this.query.lowStockOnly = false;
    this.applyFilters();
  }

  get hasActiveFilters(): boolean {
    return !!this.query.search || this.query.categoryId !== null || this.query.isActive !== null || !!this.query.lowStockOnly;
  }

  goToPage(page: number): void {
    if (page < 1 || (this.pagination.totalPages > 0 && page > this.pagination.totalPages)) {
      return;
    }

    this.cancelInlineEdit();
    this.clearSelection();
    this.query.page = page;
    this.loadProducts();
    this.host.nativeElement.querySelector('.admin-results-bar')?.scrollIntoView({ block: 'start' });
  }

  get rangeStart(): number {
    return this.pagination.totalItems === 0 ? 0 : (this.pagination.page - 1) * this.pagination.pageSize + 1;
  }

  get rangeEnd(): number {
    return Math.min(this.pagination.page * this.pagination.pageSize, this.pagination.totalItems);
  }

  // ---------------------------------------------------------------- navigation

  addProduct(): void {
    void this.router.navigate(['/dashboard/add-product']);
  }

  editProduct(id: number): void {
    void this.router.navigate(['/dashboard/edit-product', id]);
  }

  /** Opens the editor when the card/row itself is clicked, never from its controls. */
  onRowClick(event: MouseEvent, product: AdminProductListItem): void {
    if (this.inlineEdit?.id === product.id) {
      return;
    }

    const target = event.target as HTMLElement | null;
    if (target?.closest('a, button, input, select, textarea, label, [data-row-ignore]')) {
      return;
    }

    if (window.getSelection()?.toString()) {
      return;
    }

    this.editProduct(product.id);
  }

  // ---------------------------------------------------------------- stock display

  stockLevelOf(product: AdminProductListItem): StockLevel {
    return stockLevel(product.stockQuantity, this.lowStockThreshold);
  }

  // ---------------------------------------------------------------- inline price/stock editing

  startInlineEdit(product: AdminProductListItem): void {
    if (this.inlineSaving) {
      return;
    }

    this.inlineEdit = {
      id: product.id,
      price: product.price,
      stock: product.stockQuantity,
      priceError: null,
      stockError: null,
      saveError: null,
    };
    this.cdr.detectChanges();
    this.host.nativeElement.querySelector<HTMLInputElement>(`#inline-price-${product.id}`)?.focus();
  }

  cancelInlineEdit(): void {
    if (this.inlineSaving) {
      return;
    }

    const id = this.inlineEdit?.id;
    this.inlineEdit = null;
    if (id) {
      setTimeout(() => this.host.nativeElement.querySelector<HTMLElement>(`#quick-edit-${id}`)?.focus());
    }
  }

  onInlineKeydown(event: KeyboardEvent, product: AdminProductListItem): void {
    if (event.key === 'Enter') {
      event.preventDefault();
      this.saveInlineEdit(product);
    } else if (event.key === 'Escape') {
      event.preventDefault();
      this.cancelInlineEdit();
    }
  }

  saveInlineEdit(product: AdminProductListItem): void {
    const edit = this.inlineEdit;
    if (!edit || edit.id !== product.id || this.inlineSaving) {
      return;
    }

    edit.priceError = validatePrice(edit.price);
    edit.stockError = validateStock(edit.stock);
    edit.saveError = null;
    if (edit.priceError || edit.stockError) {
      return;
    }

    const price = Number(edit.price);
    const stockQuantity = Number(edit.stock);
    if (price === product.price && stockQuantity === product.stockQuantity) {
      this.cancelInlineEdit();
      return;
    }

    this.inlineSaving = true;
    this.adminCatalogService.updateProductFields(product.id, { price, stockQuantity }).subscribe({
      next: (saved) => {
        this.inlineSaving = false;
        this.applySaved(saved);
        this.inlineEdit = null;
        this.markRecentlySaved(product.id);
        this.showToast(`Saved ${product.name}: ${this.formatEgp(saved.price)}, stock ${saved.stockQuantity}.`, 'success');
        this.cdr.markForCheck();
      },
      error: (error) => {
        this.inlineSaving = false;
        if (this.inlineEdit) {
          this.inlineEdit.saveError = this.errorText(error);
        }
        this.cdr.markForCheck();
      },
    });
  }

  // ---------------------------------------------------------------- selection

  isSelected(product: AdminProductListItem): boolean {
    return this.selected.has(product.id);
  }

  toggleSelected(product: AdminProductListItem, checked: boolean): void {
    if (checked) {
      this.selected.set(product.id, product);
    } else {
      this.selected.delete(product.id);
    }
  }

  get allOnPageSelected(): boolean {
    return this.products.length > 0 && this.products.every((product) => this.selected.has(product.id));
  }

  get someOnPageSelected(): boolean {
    return this.selected.size > 0 && !this.allOnPageSelected;
  }

  toggleSelectAll(checked: boolean): void {
    if (checked) {
      this.products.forEach((product) => this.selected.set(product.id, product));
    } else {
      this.clearSelection();
    }
  }

  clearSelection(): void {
    this.selected.clear();
  }

  // ---------------------------------------------------------------- bulk actions

  openBulk(action: BulkAction): void {
    if (this.selected.size === 0 || this.bulkRunning) {
      return;
    }

    this.cancelInlineEdit();
    this.bulkAction = action;
    this.bulkPriceMode = 'set';
    this.bulkPriceValue = null;
    this.bulkFinished = false;
    this.bulkSucceeded = [];
    this.bulkFailed = [];
    this.bulkDone = 0;
    this.bulkTotal = 0;
    this.cdr.detectChanges();
    this.bulkDialog?.nativeElement.showModal();
  }

  get bulkTitle(): string {
    switch (this.bulkAction) {
      case 'price':
        return 'Change price';
      case 'activate':
        return 'Activate products';
      case 'deactivate':
        return 'Deactivate products';
      default:
        return '';
    }
  }

  get bulkPriceError(): string | null {
    if (this.bulkAction !== 'price') {
      return null;
    }

    if (this.bulkPriceValue === null || (this.bulkPriceValue as unknown) === '') {
      return this.bulkPriceMode === 'set' ? 'Enter the new price.' : 'Enter a percentage, for example 10 or -15.';
    }

    const value = Number(this.bulkPriceValue);
    if (this.bulkPriceMode === 'set') {
      return validatePrice(value);
    }

    if (!Number.isFinite(value) || value <= -100 || value === 0 || value > 1000) {
      return 'Use a percentage between -99 and 1000, other than 0.';
    }

    return null;
  }

  get bulkPreview(): BulkPreviewRow[] {
    const products = Array.from(this.selected.values());

    if (this.bulkAction === 'price') {
      const invalid = this.bulkPriceError !== null;
      return products.map((product) => {
        const next = invalid ? null : applyBulkPrice(product.price, this.bulkPriceMode, Number(this.bulkPriceValue));
        const changes = next !== null && next !== product.price ? { price: next } : null;
        const sale = product.salePrice;
        return {
          product,
          changes,
          before: this.formatEgp(product.price),
          after: next === null ? '—' : next === product.price ? 'No change' : this.formatEgp(next),
          warning: next !== null && sale !== null && sale >= next ? `Sale price ${this.formatEgp(sale)} is not below the new price.` : undefined,
        };
      });
    }

    const activate = this.bulkAction === 'activate';
    return products.map((product) => ({
      product,
      changes: product.isActive === activate ? null : { isActive: activate },
      before: product.isActive ? 'Active' : 'Inactive',
      after: product.isActive === activate ? 'No change' : activate ? 'Active' : 'Inactive',
    }));
  }

  get bulkChangeCount(): number {
    return this.bulkPreview.filter((row) => row.changes !== null).length;
  }

  applyBulk(): void {
    if (this.bulkRunning || this.bulkFinished || this.bulkPriceError) {
      return;
    }

    const rows = this.bulkPreview.filter((row) => row.changes !== null);
    this.runBulk(rows);
  }

  retryFailed(): void {
    if (this.bulkRunning || this.bulkFailed.length === 0) {
      return;
    }

    const failedIds = new Set(this.bulkFailed.map((failure) => failure.product.id));
    const rows = this.bulkPreview.filter((row) => row.changes !== null && failedIds.has(row.product.id));
    this.runBulk(rows, true);
  }

  closeBulk(): void {
    if (this.bulkRunning) {
      return;
    }

    this.bulkDialog?.nativeElement.close();
  }

  /** Esc must not close the dialog while updates are in flight. */
  onBulkCancel(event: Event): void {
    if (this.bulkRunning) {
      event.preventDefault();
    }
  }

  onBulkClosed(): void {
    const finished = this.bulkFinished;
    const succeeded = this.bulkSucceeded.length;
    this.bulkAction = null;
    this.bulkFinished = false;

    if (finished && succeeded > 0) {
      // Keep only the failures selected so they can be retried; reload to show saved values.
      const failedIds = new Set(this.bulkFailed.map((failure) => failure.product.id));
      Array.from(this.selected.keys()).forEach((id) => {
        if (!failedIds.has(id)) this.selected.delete(id);
      });
      this.loadProducts();
    }
  }

  private runBulk(rows: BulkPreviewRow[], retry = false): void {
    if (rows.length === 0) {
      return;
    }

    this.bulkRunning = true;
    this.bulkDone = 0;
    this.bulkTotal = rows.length;
    if (!retry) {
      this.bulkSucceeded = [];
    }
    this.bulkFailed = [];

    runWithConcurrency(
      rows,
      (row) =>
        this.adminCatalogService
          .updateProductFields(row.product.id, row.changes as ProductFieldChanges)
          .pipe(tap({ next: () => this.bulkProgress(), error: () => this.bulkProgress() })),
      adminConfig.bulkConcurrency,
    ).subscribe((outcomes: BulkOutcome<BulkPreviewRow, AdminProductDetails>[]) => {
      outcomes.forEach((outcome) => {
        if (outcome.ok && outcome.result) {
          this.applySaved(outcome.result);
          this.bulkSucceeded.push(outcome.item.product);
        } else {
          this.bulkFailed.push({ product: outcome.item.product, message: this.errorText(outcome.error) });
        }
      });
      this.bulkRunning = false;
      this.bulkFinished = true;
      const failed = this.bulkFailed.length;
      this.showToast(
        failed === 0
          ? `Updated ${this.bulkSucceeded.length} product${this.bulkSucceeded.length === 1 ? '' : 's'}.`
          : `Updated ${this.bulkSucceeded.length}, ${failed} failed.`,
        failed === 0 ? 'success' : 'error',
      );
      this.cdr.markForCheck();
    });
  }

  private bulkProgress(): void {
    this.bulkDone += 1;
    this.cdr.markForCheck();
  }

  // ---------------------------------------------------------------- delete (unchanged behaviour)

  deleteProduct(product: AdminProductListItem): void {
    void Swal.fire({
      title: `Delete ${product.name}?`,
      text: 'The product record and its uploaded images will be removed.',
      icon: 'warning',
      showCancelButton: true,
      confirmButtonText: 'Delete product',
      confirmButtonColor: '#b08a44',
    }).then((result) => {
      if (!result.isConfirmed) {
        return;
      }

      this.adminCatalogService.deleteProduct(product.id).subscribe({
        next: () => {
          this.products = this.products.filter((item) => item.id !== product.id);
          this.selected.delete(product.id);
          this.pagination = { ...this.pagination, totalItems: Math.max(0, this.pagination.totalItems - 1) };
          this.cdr.markForCheck();
          void Swal.fire('Deleted', 'The product was removed successfully.', 'success');
          if (this.products.length === 0 && this.query.page > 1) {
            this.goToPage(this.query.page - 1);
          }
        },
        error: (error) => {
          const message = error?.error?.message || describeApiError(error).message;
          void Swal.fire('Delete failed', message, 'error');
        },
      });
    });
  }

  // ---------------------------------------------------------------- helpers

  resolveImage(path?: string | null): string {
    return resolveImageUrl(path);
  }

  trackByProductId(_index: number, product: AdminProductListItem): number {
    return product.id;
  }

  dismissToast(): void {
    this.toastMessage = '';
  }

  private runSearch(term: string): void {
    if (term === this.query.search) {
      return;
    }

    this.query.search = term;
    this.applyFilters();
  }

  private applySaved(saved: AdminProductDetails): void {
    this.products = this.products.map((product) =>
      product.id === saved.id
        ? { ...product, price: saved.price, stockQuantity: saved.stockQuantity, isActive: saved.isActive }
        : product,
    );
    const selected = this.selected.get(saved.id);
    if (selected) {
      this.selected.set(saved.id, { ...selected, price: saved.price, stockQuantity: saved.stockQuantity, isActive: saved.isActive });
    }
  }

  private markRecentlySaved(id: number): void {
    this.recentlySavedId = id;
    if (this.savedTimer) clearTimeout(this.savedTimer);
    this.savedTimer = setTimeout(() => {
      this.recentlySavedId = null;
      this.cdr.markForCheck();
    }, 2400);
  }

  private showToast(message: string, tone: 'success' | 'error'): void {
    this.toastMessage = message;
    this.toastTone = tone;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastMessage = '';
      this.cdr.markForCheck();
    }, tone === 'success' ? 4500 : 8000);
  }

  private pruneSelection(): void {
    const onPage = new Map(this.products.map((product) => [product.id, product]));
    Array.from(this.selected.keys()).forEach((id) => {
      const fresh = onPage.get(id);
      if (fresh) {
        this.selected.set(id, fresh);
      } else {
        this.selected.delete(id);
      }
    });
  }

  private errorText(error: unknown): string {
    const err = error as { error?: unknown } | null;
    if (typeof err?.error === 'string' && err.error.trim()) {
      return err.error;
    }

    const message = (err?.error as { message?: string } | undefined)?.message;
    return message || describeApiError(error).message;
  }

  private formatEgp(value: number): string {
    return `EGP ${value.toLocaleString('en-US', { maximumFractionDigits: 2 })}`;
  }

  private readQueryFromUrl(params: Params): void {
    const page = Number(params['page']);
    this.query.page = Number.isInteger(page) && page > 0 ? page : 1;
    this.query.search = typeof params['search'] === 'string' ? params['search'] : '';
    const categoryId = Number(params['category']);
    this.query.categoryId = Number.isInteger(categoryId) && categoryId > 0 ? categoryId : null;
    this.query.isActive = params['status'] === 'active' ? true : params['status'] === 'inactive' ? false : null;
    this.query.lowStockOnly = params['lowStock'] === '1';
  }

  /** Keeps the current filters in the address bar so returning from the editor restores them. */
  private syncUrl(): void {
    const queryParams: Params = {
      page: this.query.page > 1 ? this.query.page : null,
      search: this.query.search || null,
      category: this.query.categoryId ?? null,
      status: this.query.isActive === null ? null : this.query.isActive ? 'active' : 'inactive',
      lowStock: this.query.lowStockOnly ? '1' : null,
    };
    this.listState.rememberQuery(Object.fromEntries(Object.entries(queryParams).filter(([, value]) => value !== null)));
    void this.router.navigate([], { relativeTo: this.route, queryParams, replaceUrl: true });
  }
}
