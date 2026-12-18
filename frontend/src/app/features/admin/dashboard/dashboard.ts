import { CommonModule, DOCUMENT } from '@angular/common';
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
import { NavigationEnd, Router, RouterLink, RouterOutlet } from '@angular/router';
import { filter, map, startWith } from 'rxjs';
import { Auth } from '../../../core/services/auth';
import { richHouseBrand } from '../../../core/config/site-settings.config';
import { AdminThemeComponent } from '../shared/admin-theme';

interface AdminNavItem {
  icon: string;
  label: string;
  route: string;
  /** Other paths that belong to this section (create/edit screens). */
  matches: RegExp;
  superAdminOnly?: boolean;
}

const NAV_ITEMS: AdminNavItem[] = [
  { label: 'Overview', route: '/dashboard/overview', icon: 'bi-speedometer2', matches: /^\/dashboard\/overview/ },
  { label: 'Products', route: '/dashboard/products', icon: 'bi-bag', matches: /^\/dashboard\/(products|add-product|edit-product)/ },
  { label: 'Categories', route: '/dashboard/categories', icon: 'bi-grid', matches: /^\/dashboard\/(categories|add-category|edit-category)/ },
  { label: 'Offers', route: '/dashboard/offers', icon: 'bi-percent', matches: /^\/dashboard\/(offers|add-offer|edit-offer)/ },
  { label: 'User accounts', route: '/dashboard/users', icon: 'bi-people', matches: /^\/dashboard\/users/, superAdminOnly: true },
];

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, RouterOutlet, AdminThemeComponent],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly authService = inject(Auth);
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  private readonly menuButton = viewChild<ElementRef<HTMLButtonElement>>('menuButton');
  private readonly sidebar = viewChild<ElementRef<HTMLElement>>('sidebar');

  readonly brand = richHouseBrand;
  readonly canManageUsers = this.authService.isSuperAdmin();
  /** Sections the signed-in role may open; Users is never shown to plain admins. */
  readonly navItems = NAV_ITEMS.filter((item) => !item.superAdminOnly || this.canManageUsers);
  readonly sidebarOpen = signal(false);

  private readonly url = toSignal(
    this.router.events.pipe(
      filter((event): event is NavigationEnd => event instanceof NavigationEnd),
      map((event) => event.urlAfterRedirects),
      startWith(this.router.url),
    ),
    { initialValue: this.router.url },
  );

  /** Title of the current section, shown in the compact header on phones and tablets. */
  readonly sectionTitle = computed(() => {
    const path = this.url().split(/[?#]/)[0];
    if (/^\/dashboard\/tracking/.test(path)) {
      return 'Ad tracking';
    }
    return NAV_ITEMS.find((item) => item.matches.test(path))?.label ?? 'Dashboard';
  });

  constructor() {
    // A navigation from the drawer closes it.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(inject(DestroyRef)),
      )
      .subscribe(() => this.closeSidebar(false));
  }

  isSectionActive(item: AdminNavItem): boolean {
    return item.matches.test(this.url().split(/[?#]/)[0]);
  }

  toggleSidebar(): void {
    if (this.sidebarOpen()) {
      this.closeSidebar();
      return;
    }

    this.sidebarOpen.set(true);
    this.document.body.style.overflow = 'hidden';
    // Move focus into the drawer once it is visible.
    setTimeout(() => this.sidebar()?.nativeElement.querySelector<HTMLElement>('a, button')?.focus(), 0);
  }

  closeSidebar(returnFocus = true): void {
    if (!this.sidebarOpen()) {
      return;
    }

    this.sidebarOpen.set(false);
    this.document.body.style.overflow = '';
    if (returnFocus) {
      this.menuButton()?.nativeElement.focus();
    }
  }

  @HostListener('document:keydown.escape')
  onEscape(): void {
    this.closeSidebar();
  }

  /** Keeps Tab inside the open drawer on small screens. */
  onSidebarKeydown(event: KeyboardEvent): void {
    if (!this.sidebarOpen() || event.key !== 'Tab') {
      return;
    }

    const focusable = Array.from(
      this.sidebar()?.nativeElement.querySelectorAll<HTMLElement>('a[href], button:not([disabled])') ?? [],
    );
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && this.document.activeElement === first) {
      event.preventDefault();
      last?.focus();
    } else if (!event.shiftKey && this.document.activeElement === last) {
      event.preventDefault();
      first?.focus();
    }
  }

  onLogout(): void {
    this.document.body.style.overflow = '';
    this.authService.logout();
  }
}
