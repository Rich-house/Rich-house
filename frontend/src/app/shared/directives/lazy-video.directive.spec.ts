import { Component } from '@angular/core';
import { TestBed } from '@angular/core/testing';

import { LazyVideoDirective, type LazyVideoSource } from './lazy-video.directive';

const SOURCES: LazyVideoSource[] = [
  { src: 'a-small.webm', type: 'video/webm', media: '(max-width: 10px)' },
  { src: 'a-big.mp4', type: 'video/mp4', media: '(min-width: 10px)' },
];

@Component({
  imports: [LazyVideoDirective],
  template: `<video [appLazyVideo]="sources" muted loop playsinline preload="none"></video>`,
})
class HostComponent {
  readonly sources = SOURCES;
}

describe('LazyVideoDirective', () => {
  let callback: ((entries: { isIntersecting: boolean }[]) => void) | null = null;
  const originalObserver = window.IntersectionObserver;
  const originalMatchMedia = window.matchMedia;
  const originalPlay = HTMLMediaElement.prototype.play;
  const originalPause = HTMLMediaElement.prototype.pause;
  const originalLoad = HTMLMediaElement.prototype.load;
  let played = 0;
  let paused = 0;

  const setup = (reduced: boolean) => {
    window.matchMedia = ((query: string) => ({
      matches: query.includes('reduce') ? reduced : query.includes('min-width'),
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    })) as unknown as typeof window.matchMedia;
    const fixture = TestBed.createComponent(HostComponent);
    fixture.detectChanges();
    return fixture;
  };

  beforeEach(() => {
    callback = null;
    played = 0;
    paused = 0;
    window.IntersectionObserver = class {
      constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
        callback = cb;
      }
      observe() {}
      disconnect() {}
      unobserve() {}
    } as unknown as typeof IntersectionObserver;
    HTMLMediaElement.prototype.play = () => {
      played += 1;
      return Promise.resolve();
    };
    HTMLMediaElement.prototype.pause = () => {
      paused += 1;
    };
    HTMLMediaElement.prototype.load = () => undefined;
  });

  afterEach(() => {
    window.IntersectionObserver = originalObserver;
    window.matchMedia = originalMatchMedia;
    HTMLMediaElement.prototype.play = originalPlay;
    HTMLMediaElement.prototype.pause = originalPause;
    HTMLMediaElement.prototype.load = originalLoad;
  });

  it('downloads nothing until the video is near the viewport, then adds only matching sources', async () => {
    const fixture = setup(false);
    await fixture.whenStable();
    const video = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    expect(video.querySelectorAll('source').length).toBe(0);
    callback?.([{ isIntersecting: true }]);
    const sources = [...video.querySelectorAll('source')].map((s) => s.getAttribute('src'));
    expect(sources).toEqual(['a-big.mp4']);
    expect(played).toBe(1);
    expect(video.muted).toBe(true);
  });

  it('pauses when it scrolls out of view and resumes without reloading', async () => {
    const fixture = setup(false);
    await fixture.whenStable();
    const video = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    callback?.([{ isIntersecting: true }]);
    callback?.([{ isIntersecting: false }]);
    expect(paused).toBeGreaterThan(0);
    callback?.([{ isIntersecting: true }]);
    expect(video.querySelectorAll('source').length).toBe(1);
    expect(played).toBe(2);
  });

  it('never loads or plays with reduced motion', async () => {
    const fixture = setup(true);
    await fixture.whenStable();
    const video = fixture.nativeElement.querySelector('video') as HTMLVideoElement;
    expect(callback).toBeNull();
    expect(video.querySelectorAll('source').length).toBe(0);
    expect(played).toBe(0);
  });
});
