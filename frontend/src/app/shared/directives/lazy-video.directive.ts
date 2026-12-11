import { DestroyRef, Directive, ElementRef, afterNextRender, inject, input } from '@angular/core';

export interface LazyVideoSource {
  src: string;
  type: string;
  /** Same meaning as <source media>: only used when it matches (video elements ignore it natively). */
  media?: string;
}

/**
 * Decorative looping video that costs nothing until it is about to be seen.
 *
 * - No network request for the video until the element is within ~250px of the viewport.
 * - Plays only while visible; pauses off-screen and in background tabs.
 * - Never loads for visitors who prefer reduced motion or have Data Saver on: the poster
 *   (a sibling <img>) stays, so layout and content are identical.
 * - The video fades in over the poster once it is really playing, so there is no flash.
 *
 * The host must be a muted, looping, inline <video> with preload="none".
 */
@Directive({
  selector: 'video[appLazyVideo]',
  standalone: true,
})
export class LazyVideoDirective {
  readonly sources = input.required<readonly LazyVideoSource[]>({ alias: 'appLazyVideo' });

  private readonly host = inject<ElementRef<HTMLVideoElement>>(ElementRef);

  constructor() {
    const destroyRef = inject(DestroyRef);

    afterNextRender(() => {
      const video = this.host.nativeElement;
      const view = video.ownerDocument.defaultView;
      const reduced = view?.matchMedia?.('(prefers-reduced-motion: reduce)');
      const connection = (view?.navigator as Navigator & { connection?: { saveData?: boolean } } | undefined)
        ?.connection;
      if (
        !view ||
        typeof view.IntersectionObserver === 'undefined' ||
        reduced?.matches ||
        connection?.saveData
      ) {
        return;
      }

      // Autoplay needs the *property*; the attribute alone is not enough in every browser.
      video.muted = true;
      video.defaultMuted = true;
      video.loop = true;
      video.playsInline = true;

      let loaded = false;
      let visible = false;

      const load = () => {
        loaded = true;
        for (const source of this.sources()) {
          if (source.media && !view.matchMedia(source.media).matches) {
            continue;
          }
          const element = video.ownerDocument.createElement('source');
          element.src = source.src;
          element.type = source.type;
          video.appendChild(element);
        }
        video.load();
      };

      const sync = () => {
        const shouldPlay = visible && !reduced?.matches && video.ownerDocument.visibilityState === 'visible';
        if (shouldPlay) {
          if (!loaded) {
            load();
          }
          video.play().catch(() => {
            /* Autoplay refused: the poster simply stays. */
          });
        } else if (loaded) {
          video.pause();
        }
      };

      const observer = new view.IntersectionObserver(
        (entries) => {
          const last = entries[entries.length - 1];
          if (last) {
            visible = last.isIntersecting;
            sync();
          }
        },
        { rootMargin: '250px 0px' },
      );
      observer.observe(video);

      const onPlaying = () => video.classList.add('is-playing');
      const onReducedChange = () => {
        if (reduced?.matches) {
          video.classList.remove('is-playing');
        }
        sync();
      };
      video.addEventListener('playing', onPlaying);
      video.ownerDocument.addEventListener('visibilitychange', sync);
      reduced?.addEventListener?.('change', onReducedChange);

      destroyRef.onDestroy(() => {
        observer.disconnect();
        video.removeEventListener('playing', onPlaying);
        video.ownerDocument.removeEventListener('visibilitychange', sync);
        reduced?.removeEventListener?.('change', onReducedChange);
        video.pause();
        // Release the decoder and buffered data.
        video.removeAttribute('src');
        video.replaceChildren();
        video.load();
      });
    });
  }
}
