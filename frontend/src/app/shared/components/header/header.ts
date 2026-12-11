import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  HostListener,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { NavigationEnd, Router, RouterLink } from '@angular/router';
import { filter } from 'rxjs';
import { I18nService } from '../../../core/i18n/i18n.service';
import { CategoryNamePipe, TranslatePipe } from '../../../core/i18n/translate.pipe';
import { TranslationKey } from '../../../core/i18n/dictionary.en';
import { ProductsService } from '../../../core/services/product';
import { CategoryItem } from '../../models/category.models';
import { IconComponent } from '../icon/icon';
import { LogoComponent } from '../logo/logo';
import { sortCategoriesByBrandPriority } from '../../../core/utils/category-priority';

interface NavLink {
  key: TranslationKey;
  route: string;
  fragment?: string;
}

import { activeAnnouncements } from '../../../core/config/storefront-content';
@Component({
  selector: 'app-header',
  imports: [RouterLink, TranslatePipe, CategoryNamePipe, IconComponent, LogoComponent],
  templateUrl: './header.html',
  styleUrl: './header.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Header {
  private readonly destroyRef = inject(DestroyRef);
  private readonly router = inject(Router);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly productService = inject(ProductsService);
  readonly i18n = inject(I18nService);

  private readonly searchInput = viewChild<ElementRef<HTMLInputElement>>('searchInput');
  private readonly drawerClose = viewChild<ElementRef<HTMLButtonElement>>('drawerClose');
  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');

  readonly desktopLinks: NavLink[] = [
    { key: 'nav.offers', route: '/offers' },
    { key: 'nav.about', route: '/about' },
    { key: 'nav.contact', route: '/contact' },
  ];

  readonly cartCount = toSignal(this.productService.cartCount$, { initialValue: 0 });
  readonly categories = signal<CategoryItem[]>([]);
  readonly drawerOpen = signal(false);
  readonly searchOpen = signal(false);
  readonly collectionsOpen = signal(false);
  readonly currentUrl = signal(this.router.url);
  searchText = '';
  /** Configured in core/config/storefront-content.ts. */
  readonly announcements = activeAnnouncements();

  readonly menuCategories = computed(() => this.categories().slice(0, 12));

  constructor() {
    this.productService
      .getCategories()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        next: (categories) => this.categories.set(sortCategoriesByBrandPriority(categories ?? [])),
        error: () => this.categories.set([]),
      });

    this.router.events
      .pipe(
        filter((event): event is NavigationEnd => event instanceof NavigationEnd),
        takeUntilDestroyed(this.destroyRef),
      )
      .subscribe(() => {
        this.currentUrl.set(this.router.url);
        this.closeAll();
      });

    this.destroyRef.onDestroy(() => this.lockScroll(false));
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    if (this.drawerOpen()) {
      this.closeDrawer();
      return;
    }

    if (this.searchOpen() || this.collectionsOpen()) {
      this.searchOpen.set(false);
      this.collectionsOpen.set(false);
    }
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(event: MouseEvent): void {
    if (!this.collectionsOpen()) {
      return;
    }

    const menu = this.host.nativeElement.querySelector('.rh-nav__collections');
    if (menu && !menu.contains(event.target as Node)) {
      this.collectionsOpen.set(false);
    }
  }

  isActive(route: string): boolean {
    const url = this.currentUrl().split(/[?#]/)[0];
    if (route === '/') {
      return url === '/' || url === '/home';
    }

    return url === route || url.startsWith(`${route}/`);
  }

  isCategoryActive(category: CategoryItem): boolean {
    return !!category.slug && this.isActive(`/shop/${category.slug}`);
  }

  toggleCollections(): void {
    this.searchOpen.set(false);
    this.collectionsOpen.update((open) => !open);
  }

  toggleSearch(): void {
    this.collectionsOpen.set(false);
    this.searchOpen.update((open) => !open);
    if (this.searchOpen()) {
      setTimeout(() => this.searchInput()?.nativeElement.focus());
    }
  }

  openDrawer(): void {
    this.searchOpen.set(false);
    this.collectionsOpen.set(false);
    this.drawerOpen.set(true);
    this.lockScroll(true);
    setTimeout(() => this.drawerClose()?.nativeElement.focus());
  }

  closeDrawer(): void {
    if (!this.drawerOpen()) {
      return;
    }

    this.drawerOpen.set(false);
    this.lockScroll(false);
    setTimeout(() => this.menuButton()?.nativeElement.focus());
  }

  /** Keeps keyboard focus inside the open drawer. */
  onDrawerKeydown(event: KeyboardEvent): void {
    if (event.key !== 'Tab') {
      return;
    }

    const drawer = event.currentTarget as HTMLElement;
    const focusable = Array.from(
      drawer.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input'),
    ).filter((element) => element.offsetParent !== null);
    const first = focusable[0];
    const last = focusable[focusable.length - 1];

    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  toggleLanguage(): void {
    this.i18n.switchLanguage(this.i18n.isArabic() ? 'en' : 'ar');
  }

  submitSearch(): void {
    const query = this.searchText.trim();
    void this.router.navigate(['/shop'], {
      queryParams: query ? { search: query } : {},
    });
    this.searchOpen.set(false);
    this.closeDrawer();
  }

  private closeAll(): void {
    this.searchOpen.set(false);
    this.collectionsOpen.set(false);
    if (this.drawerOpen()) {
      this.drawerOpen.set(false);
      this.lockScroll(false);
    }
  }

  private lockScroll(locked: boolean): void {
    if (typeof document === 'undefined') {
      return;
    }

    document.documentElement.style.overflow = locked ? 'hidden' : '';
  }
}
