import { ChangeDetectionStrategy, Component, ViewEncapsulation } from '@angular/core';

/**
 * Carries the admin design system (admin-theme.css) as unencapsulated styles. It is rendered
 * once by the dashboard shell, so the storefront never downloads these rules.
 */
@Component({
  selector: 'app-admin-theme',
  standalone: true,
  template: '',
  styleUrls: ['./admin-theme.css', './admin-tables.css'],
  encapsulation: ViewEncapsulation.None,
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminThemeComponent {}
