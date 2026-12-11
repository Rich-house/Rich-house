import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** Stroke icons (24×24, 1.4px) drawn for the storefront. Paths only, no icon font. */
const ICONS: Record<string, string> = {
  menu: 'M3.5 7h17M3.5 12h17M3.5 17h17',
  close: 'M6 6l12 12M18 6L6 18',
  search: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.6 15.6L20.5 20.5',
  bag: 'M5.5 8.5h13l-1 12h-11l-1-12zM9 8.5V7a3 3 0 0 1 6 0v1.5',
  'arrow-right': 'M4 12h16M14 6l6 6-6 6',
  'arrow-left': 'M20 12H4M10 6l-6 6 6 6',
  'chevron-down': 'M6 9l6 6 6-6',
  'chevron-up': 'M6 15l6-6 6 6',
  'chevron-right': 'M9 6l6 6-6 6',
  'chevron-left': 'M15 6l-6 6 6 6',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  pause: 'M9 5.5v13M15 5.5v13',
  play: 'M8.5 5.5v13l10-6.5z',
  check: 'M5 12.5l4.5 4.5L19 7.5',
  trash: 'M4.5 7h15M10 7V5h4v2M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5',
  pin: 'M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0 1 13 0c0 4.9-6.5 11-6.5 11zM12 12.25a2.25 2.25 0 1 0 0-4.5 2.25 2.25 0 0 0 0 4.5z',
  mail: 'M3.5 6h17v12h-17zM3.5 6.5l8.5 7 8.5-7',
  ruler: 'M3 15.5L15.5 3l5.5 5.5L8.5 21zM7 11.5l1.5 1.5M10 8.5l2 2M13 5.5l1.5 1.5',
  zoom: 'M10.5 17.5a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM15.6 15.6L20.5 20.5M10.5 7.5v6M7.5 10.5h6',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c2.5 2.5 3.5 5.5 3.5 9s-1 6.5-3.5 9c-2.5-2.5-3.5-5.5-3.5-9S9.5 5.5 12 3z',
  store: 'M4 9.5L5.5 4h13L20 9.5M4 9.5h16M4 9.5c0 1.4 1.1 2.5 2.7 2.5s2.6-1.1 2.6-2.5c0 1.4 1.1 2.5 2.7 2.5s2.7-1.1 2.7-2.5c0 1.4 1 2.5 2.6 2.5S20 10.9 20 9.5M5.5 12v8h13v-8M10 20v-5h4v5',
  needle: 'M5 19L17.5 6.5M15 4.5l4.5 4.5M17.5 6.5c1.2-1.2 3-.5 3 1',
  hanger: 'M12 7.5a2 2 0 1 1 2-2M12 7.5v1.5L3 15.5h18L12 9',
  chat: 'M4 5.5h16v10H9l-5 4v-14z',
  instagram: 'M7.5 3.5h9a4 4 0 0 1 4 4v9a4 4 0 0 1-4 4h-9a4 4 0 0 1-4-4v-9a4 4 0 0 1 4-4zM12 15.75a3.75 3.75 0 1 0 0-7.5 3.75 3.75 0 0 0 0 7.5zM17.25 6.9v.01',
  facebook: 'M14 21v-7.5h2.6l.4-3H14V8.8c0-.9.3-1.5 1.6-1.5H17V4.6a20 20 0 0 0-2.3-.1c-2.3 0-3.8 1.4-3.8 3.9v2.1H8.3v3H11V21',
  whatsapp:
    'M4 20l1.2-4.3A8.5 8.5 0 1 1 8.6 19zM9 7.8c.3-.3.8-.3 1 .1l.8 1.8c.1.3 0 .6-.2.8l-.6.6c.6 1.3 1.6 2.3 2.9 2.9l.6-.6c.2-.2.5-.3.8-.2l1.8.8c.4.2.4.7.1 1-.6.7-1.4 1.1-2.3.9-2.7-.6-4.9-2.8-5.5-5.5-.2-.9.2-1.8.6-2.6z',
};

@Component({
  selector: 'app-icon',
  template: `<svg
    class="rh-icon"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    [attr.stroke-width]="strokeWidth()"
    stroke-linecap="round"
    stroke-linejoin="round"
    aria-hidden="true"
    focusable="false"
  ><path [attr.d]="path()" /></svg>`,
  styles: [':host{display:inline-flex;line-height:0}'],
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class IconComponent {
  readonly name = input.required<string>();
  readonly strokeWidth = input(1.4);
  readonly path = computed(() => ICONS[this.name()] ?? '');
}
