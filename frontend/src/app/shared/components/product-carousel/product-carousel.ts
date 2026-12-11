import {
  ChangeDetectionStrategy,
  ChangeDetectorRef,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { TranslatePipe } from '../../../core/i18n/translate.pipe';
import { ProductCard as CatalogProductCard } from '../../models/product.models';
import { ProductCardComponent } from '../product-card/product-card';

const AUTOPLAY_MS = 3500;
const SLIDE_MS = 650;
const RESUME_AFTER_INTERACTION_MS = 8000;
const SWIPE_THRESHOLD_PX = 40;

/**
 * Auto-advancing product rail. One card slides every 3.5 s (650 ms); the first card is then
 * moved to the end, so the loop never jumps or runs out. Existing card elements are reused
 * (no clones), so no image is requested twice. Swipe, trackpad and the buttons move it by
 * hand; it pauses on hover, focus, interaction, off-screen, hidden tab and reduced motion.
 */
@Component({
  selector: 'app-product-carousel',
  standalone: true,
  imports: [ProductCardComponent, TranslatePipe],
  templateUrl: './product-carousel.html',
  styleUrl: './product-carousel.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    '(mouseenter)': 'hovered.set(true)',
    '(mouseleave)': 'hovered.set(false)',
    '(focusin)': 'focused.set(true)',
    '(focusout)': 'onFocusOut($event)',
  },
})
export class ProductCarouselComponent {
  readonly products = input.required<CatalogProductCard[]>();
  /** Accessible name of the carousel (the section title). */
  readonly label = input('');

  private readonly cdr = inject(ChangeDetectorRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  readonly i18n = inject(I18nService);
  private readonly track = viewChild.required<ElementRef<HTMLElement>>('track');

  /** How many cards have moved from the front to the back. */
  private readonly offset = signal(0);
  /**
   * Slides never change their layout position (DOM order = product order), so nothing ever counts
   * as a layout shift. Each slide is placed in its visual slot with a transform only.
   */
  readonly order = computed(() => this.products());
  readonly hovered = signal(false);
  readonly focused = signal(false);
  readonly userPaused = signal(false);
  private readonly interactedAt = signal(0);
  /** Bumped after each slide so the autoplay timer re-arms. */
  private readonly tick = signal(0);
  private readonly onScreen = signal(false);
  private readonly pageVisible = signal(true);
  readonly reducedMotion = signal(false);
  /** Cards that fit (rounded up): the rest are inert until they slide in. */
  readonly visibleCount = signal(4);

  readonly canSlide = computed(() => this.order().length > Math.floor(this.visibleCount()));
  readonly autoplayOn = computed(
    () => this.canSlide() && !this.reducedMotion() && !this.userPaused(),
  );

  private animating = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private drag: { id: number; x: number; y: number; dx: number; horizontal: boolean | null } | null = null;
  private suppressClick = false;
  private wheelAccumulated = 0;
  private wheelTimer: ReturnType<typeof setTimeout> | null = null;

  constructor() {
    const destroyRef = inject(DestroyRef);

    // Re-arm the timer whenever anything that affects autoplay changes.
    effect(() => {
      const blocked =
        !this.autoplayOn() || this.hovered() || this.focused() || !this.onScreen() || !this.pageVisible();
      this.tick();
      const interactedAt = this.interactedAt();
      this.clearTimer();
      if (!blocked) {
        const sinceInteraction = Date.now() - interactedAt;
        // A slide starts every 3.5 s: the 650 ms movement is part of the interval.
        const wait =
          sinceInteraction < RESUME_AFTER_INTERACTION_MS
            ? RESUME_AFTER_INTERACTION_MS - sinceInteraction
            : AUTOPLAY_MS - SLIDE_MS;
        this.timer = setTimeout(() => this.autoAdvance(), wait);
      }
    });

    afterNextRender(() => {
      const element = this.host.nativeElement;
      const view = element.ownerDocument.defaultView;
      if (!view) {
        return;
      }

      const motion = typeof view.matchMedia === 'function' ? view.matchMedia('(prefers-reduced-motion: reduce)') : null;
      this.reducedMotion.set(!!motion?.matches);
      const onMotion = () => this.reducedMotion.set(!!motion?.matches);
      motion?.addEventListener('change', onMotion);

      const onVisibility = () => this.pageVisible.set(element.ownerDocument.visibilityState === 'visible');
      element.ownerDocument.addEventListener('visibilitychange', onVisibility);

      // Without IntersectionObserver (old browsers, tests) the rail counts as on screen.
      const io = view.IntersectionObserver
        ? new view.IntersectionObserver(([entry]) => this.onScreen.set(entry.isIntersecting), { threshold: 0.25 })
        : null;
      if (io) io.observe(element);
      else this.onScreen.set(true);

      const measure = () => {
        const track = this.track().nativeElement;
        const width = track.getBoundingClientRect().width;
        const slideWidth = (track.children[0] as HTMLElement | undefined)?.getBoundingClientRect().width ?? width;
        const gap = parseFloat(view.getComputedStyle(track).columnGap) || 0;
        // Cards at least partly in view stay interactive; the rest are inert.
        this.visibleCount.set(Math.max(1, Math.ceil((width + gap) / Math.max(1, slideWidth + gap) - 0.01)));
        // A new width means a new slot size: re-place the slides (not while one is moving).
        if (!this.animating) this.placeSlides(this.stepPx(), false);
        this.cdr.markForCheck();
      };
      const ro = view.ResizeObserver ? new view.ResizeObserver(measure) : null;
      ro?.observe(this.track().nativeElement);
      measure();

      destroyRef.onDestroy(() => {
        motion?.removeEventListener('change', onMotion);
        element.ownerDocument.removeEventListener('visibilitychange', onVisibility);
        io?.disconnect();
        ro?.disconnect();
      });
    });

    destroyRef.onDestroy(() => {
      this.clearTimer();
      if (this.wheelTimer) clearTimeout(this.wheelTimer);
    });
  }

  next(byUser = true): void {
    this.move(1, byUser);
  }

  previous(byUser = true): void {
    this.move(-1, byUser);
  }

  togglePause(): void {
    this.userPaused.update((paused) => !paused);
  }

  /** Position of a product in the original list, for "3 of 7". */
  slideNumber(product: CatalogProductCard): number {
    return this.products().findIndex((item) => item.id === product.id) + 1;
  }

  /** Visual slot of the slide with this DOM index (0 = first visible). */
  slotOf(index: number): number {
    const count = this.products().length;
    return count ? (((index - this.offset()) % count) + count) % count : 0;
  }

  isInert(index: number): boolean {
    return this.slotOf(index) >= this.visibleCount();
  }

  onFocusOut(event: FocusEvent): void {
    if (!this.host.nativeElement.contains(event.relatedTarget as Node | null)) {
      this.focused.set(false);
    }
  }

  // ---------- Touch / mouse swipe ----------
  onPointerDown(event: PointerEvent): void {
    if (!this.canSlide() || this.animating || (event.pointerType === 'mouse' && event.button !== 0)) {
      return;
    }

    this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY, dx: 0, horizontal: null };
  }

  onPointerMove(event: PointerEvent): void {
    const drag = this.drag;
    if (!drag || drag.id !== event.pointerId) {
      return;
    }

    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    if (drag.horizontal === null && (Math.abs(dx) > 6 || Math.abs(dy) > 6)) {
      drag.horizontal = Math.abs(dx) > Math.abs(dy);
      if (drag.horizontal) {
        this.track().nativeElement.setPointerCapture?.(event.pointerId);
        this.interactedAt.set(Date.now());
      }
    }

    if (drag.horizontal) {
      drag.dx = dx;
      this.setTransform(dx, false);
    }
  }

  onPointerUp(event: PointerEvent): void {
    const drag = this.drag;
    this.drag = null;
    if (!drag || drag.id !== event.pointerId || !drag.horizontal) {
      return;
    }

    // A drag is not a click on the card underneath.
    this.suppressClick = Math.abs(drag.dx) > 8;
    // The content follows the finger: in LTR a leftward swipe shows the next card, in RTL a rightward one.
    const forward = this.isRtl() ? drag.dx > 0 : drag.dx < 0;
    if (Math.abs(drag.dx) >= SWIPE_THRESHOLD_PX) {
      this.move(forward ? 1 : -1, true, drag.dx);
    } else {
      this.setTransform(0, true);
    }
  }

  onClickCapture(event: MouseEvent): void {
    if (this.suppressClick) {
      event.preventDefault();
      event.stopPropagation();
      this.suppressClick = false;
    }
  }

  // ---------- Trackpad ----------
  onWheel(event: WheelEvent): void {
    if (!this.canSlide() || Math.abs(event.deltaX) <= Math.abs(event.deltaY)) {
      return;
    }

    event.preventDefault();
    this.interactedAt.set(Date.now());
    this.wheelAccumulated += event.deltaX;
    if (this.wheelTimer) clearTimeout(this.wheelTimer);
    this.wheelTimer = setTimeout(() => (this.wheelAccumulated = 0), 180);
    if (Math.abs(this.wheelAccumulated) >= 60 && !this.animating) {
      const towardsEnd = this.wheelAccumulated > 0;
      this.wheelAccumulated = 0;
      this.move(towardsEnd !== this.isRtl() ? 1 : -1, true);
    }
  }

  // ---------- Movement ----------
  private autoAdvance(): void {
    this.timer = null;
    this.move(1, false);
  }

  private move(direction: 1 | -1, byUser: boolean, fromOffset = 0): void {
    if (!this.canSlide() || this.animating) {
      return;
    }

    if (byUser) {
      this.interactedAt.set(Date.now());
    }

    const step = this.stepPx();
    const instant = this.reducedMotion();
    this.animating = true;
    // A drag leaves the whole rail offset; fold that into the slides before animating.
    this.setTransform(0, false);
    this.placeSlides(step, false, fromOffset);

    if (direction === 1) {
      this.afterFrame(() => {
        // Everyone moves one slot towards the start; the first card leaves the view.
        this.placeSlides(step, !instant, 0, -1);
        this.onSlideEnd(instant, () => {
          this.offset.update((value) => value + 1);
          this.cdr.detectChanges();
          // The card that left now waits, invisibly, in the last slot.
          this.placeSlides(step, false);
        });
      });
    } else {
      // The last card jumps (off-screen) to just before the first slot, then all move in.
      this.offset.update((value) => value - 1);
      this.cdr.detectChanges();
      this.placeSlides(step, false, fromOffset, -1);
      this.afterFrame(() => {
        this.placeSlides(step, !instant);
        this.onSlideEnd(instant, () => undefined);
      });
    }

  }

  /**
   * Places every slide in its visual slot with a transform (layout positions never change).
   * `shiftSlots` moves the whole arrangement by whole slots; `extraPx` adds a drag offset.
   */
  private placeSlides(step: number, animate: boolean, extraPx = 0, shiftSlots = 0): void {
    const slides = Array.from(this.track().nativeElement.children) as HTMLElement[];
    const direction = this.isRtl() ? -1 : 1;
    const count = slides.length;
    slides.forEach((slide, index) => {
      let slot = this.slotOf(index) + shiftSlots;
      // While moving towards the start, the slide leaving slot 0 travels to -1 (off-screen).
      if (slot < -1) slot += count;
      const x = (slot - index) * step * direction + extraPx;
      slide.style.transition = animate ? `transform ${SLIDE_MS}ms cubic-bezier(0.22, 0.61, 0.36, 1)` : 'none';
      slide.style.transform = x ? `translate3d(${x}px, 0, 0)` : '';
    });
  }

  private onSlideEnd(instant: boolean, done: () => void): void {
    const finish = () => {
      done();
      this.animating = false;
      this.tick.update((value) => value + 1);
    };

    if (instant) {
      finish();
      return;
    }

    setTimeout(finish, SLIDE_MS + 30);
  }

  /** Whole-rail offset while a finger or mouse drags it (transform only). */
  private setTransform(px: number, animate: boolean): void {
    const track = this.track().nativeElement;
    track.style.transition = animate ? `transform ${SLIDE_MS}ms cubic-bezier(0.22, 0.61, 0.36, 1)` : 'none';
    track.style.transform = px ? `translate3d(${px}px, 0, 0)` : '';
  }

  /** Distance between two neighbouring slots, from layout positions (transforms excluded). */
  private stepPx(): number {
    const [first, second] = Array.from(this.track().nativeElement.children) as HTMLElement[];
    if (!first) return 0;
    if (!second) return first.offsetWidth;
    return Math.abs(second.offsetLeft - first.offsetLeft);
  }

  private afterFrame(callback: () => void): void {
    // Two frames: the start position must be painted before the transition begins.
    requestAnimationFrame(() => requestAnimationFrame(callback));
  }

  private isRtl(): boolean {
    return this.i18n.dir() === 'rtl';
  }

  private clearTimer(): void {
    if (this.timer) {
      clearTimeout(this.timer);
      this.timer = null;
    }
  }
}
