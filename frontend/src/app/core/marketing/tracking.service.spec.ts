import { TestBed } from '@angular/core/testing';

import { TRACKING } from './tracking.config';
import { TrackingService, isPrivatePath } from './tracking.service';

type FbqCall = unknown[];

describe('TrackingService (Meta Pixel)', () => {
  const saved = JSON.stringify(TRACKING);
  const win = window as unknown as { fbq?: ((...a: unknown[]) => void) & { queue?: FbqCall[] } };

  const reset = (pixel: { enabled: boolean; pixelId: string }) => {
    Object.assign(TRACKING.metaPixel, pixel);
    delete win.fbq;
    document.head.querySelectorAll('script[src*="fbevents"]').forEach((s) => s.remove());
  };

  afterEach(() => {
    Object.assign(TRACKING, JSON.parse(saved));
    delete win.fbq;
    document.head.querySelectorAll('script[src*="fbevents"]').forEach((s) => s.remove());
  });

  it('does nothing with the pixel disabled', () => {
    reset({ enabled: false, pixelId: '1474533898197209' });
    const service = TestBed.inject(TrackingService);
    service.start();
    service.pageView('/shop');
    expect(win.fbq).toBeUndefined();
  });

  it('rejects a malformed ID instead of loading a wrong script', () => {
    reset({ enabled: true, pixelId: 'abc' });
    TestBed.inject(TrackingService).start();
    expect(win.fbq).toBeUndefined();
  });

  it('initialises the configured pixel and queues PageView / ViewContent', () => {
    reset({ enabled: true, pixelId: '1474533898197209' });
    const service = TestBed.inject(TrackingService);
    service.start();
    service.pageView('/shop');
    service.viewItem({ id: 7, name: 'Jacket', price: 100 });
    const calls = win.fbq?.queue ?? [];
    expect(calls[0]).toEqual(['init', '1474533898197209']);
    expect(calls.some((c) => c[0] === 'track' && c[1] === 'PageView')).toBe(true);
    expect(calls.some((c) => c[0] === 'track' && c[1] === 'ViewContent')).toBe(true);
  });

  it('never reports admin, dashboard or profile pages', () => {
    reset({ enabled: true, pixelId: '1474533898197209' });
    const service = TestBed.inject(TrackingService);
    service.start();
    const before = (win.fbq?.queue ?? []).length;
    for (const path of ['/admin/login', '/dashboard/products', '/ar/dashboard', '/profile']) {
      service.pageView(path);
    }
    expect((win.fbq?.queue ?? []).length).toBe(before);
    expect(isPrivatePath('/shop/suits')).toBe(false);
    expect(isPrivatePath('/ar/shop')).toBe(false);
    expect(isPrivatePath('/admin')).toBe(true);
  });
});
