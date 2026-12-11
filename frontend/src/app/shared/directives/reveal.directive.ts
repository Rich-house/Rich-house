import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

/**
 * One-time entrance for content that starts below the fold: a short rise and fade as it scrolls
 * into view. Content is never hidden unless this script runs, never for anything already on
 * screen (so LCP is untouched), and not at all when the visitor prefers reduced motion.
 * Only transform and opacity animate, so nothing shifts layout.
 */
@Directive({
  selector: '[appReveal]',
  standalone: true,
})
export class RevealDirective {
  /** Position in a group; staggers siblings by 70 ms, capped. */
  readonly revealIndex = input(0);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const element = this.host.nativeElement;
      const view = element.ownerDocument.defaultView;
      if (
        !view ||
        typeof view.IntersectionObserver === 'undefined' ||
        view.matchMedia?.('(prefers-reduced-motion: reduce)').matches ||
        element.getBoundingClientRect().top < view.innerHeight
      ) {
        return;
      }

      element.style.setProperty('--rh-reveal-delay', `${Math.min(this.revealIndex(), 5) * 70}ms`);
      element.classList.add('rh-reveal');
      const observer = new view.IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            element.classList.add('rh-reveal--in');
            observer.disconnect();
          }
        },
        { rootMargin: '0px 0px -8% 0px' },
      );
      observer.observe(element);
      destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
