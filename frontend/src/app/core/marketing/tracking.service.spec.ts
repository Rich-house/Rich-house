import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';

import { readTrackingDiagnostics } from './tracking-runtime';
import { TrackingService, isPrivatePath } from './tracking.service';

type Call = unknown[];
type TrackingWindow = {
  fbq?: ((...a: unknown[]) => void) & { queue?: Call[] };
  gtag?: unknown;
  dataLayer?: unknown[];
  requestIdleCallback?: (cb: () => void) => number;
};

const win = window as unknown as TrackingWindow;
const META = '1474533898197209';

const config = (overrides: Record<string, unknown> = {}) => ({
  metaPixel: { enabled: true, pixelId: META },
  ga4: { enabled: false, measurementId: '' },
  gtm: { enabled: false, containerId: '' },
  googleAds: { enabled: false, conversionId: '', whatsappLeadLabel: '' },
  ...overrides,
});

const serve = (body: unknown, ok = true) =>
  vi.spyOn(globalThis, 'fetch').mockResolvedValue({ ok, json: async () => body } as Response);

const scripts = (selector = 'script[data-rh-tracking]') => Array.from(document.head.querySelectorAll<HTMLScriptElement>(selector));
const queue = () => win.fbq?.queue ?? [];
const tracked = (name: string) => queue().filter((call) => call[0] === 'track' && call[1] === name);

describe('TrackingService', () => {
  beforeEach(() => {
    localStorage.clear();
    // Run "idle" work immediately so script injection is observable without real timers.
    win.requestIdleCallback = (cb: () => void) => {
      cb();
      return 1;
    };
  });

  afterEach(() => {
    vi.restoreAllMocks();
    delete win.fbq;
    delete win.gtag;
    delete win.dataLayer;
    delete win.requestIdleCallback;
    scripts().forEach((script) => script.remove());
    localStorage.clear();
  });

  const started = async () => {
    const service = TestBed.inject(TrackingService);
    service.start();
    return service;
  };

  it('does nothing when no provider is enabled', async () => {
    serve(config({ metaPixel: { enabled: false, pixelId: '' } }));
    const service = await started();
    service.pageView('/shop');
    await service.ready;
    expect(win.fbq).toBeUndefined();
    expect(win.dataLayer).toBeUndefined();
    expect(scripts()).toHaveLength(0);
    expect(service.active).toBe(false);
  });

  it('loads only the enabled provider, from the live settings', async () => {
    serve(config({ ga4: { enabled: false, measurementId: 'G-ABC123XYZ9' } }));
    const service = await started();
    await service.ready;
    expect(scripts().map((s) => s.dataset['rhTracking'])).toEqual(['metaPixel']);
    expect(win.gtag).toBeUndefined();
  });

  it('initialises the pixel and replays events raised while settings were loading', async () => {
    serve(config());
    const service = await started();
    service.pageView('/shop');
    service.viewItem({ id: 7, name: 'Jacket', price: 100 });
    expect(win.fbq).toBeUndefined();
    await service.ready;
    expect(queue()[0]).toEqual(['init', META]);
    expect(tracked('PageView')).toHaveLength(1);
    expect(tracked('ViewContent')).toHaveLength(1);
  });

  it('adds each script once even if started twice', async () => {
    serve(config());
    const service = await started();
    service.start();
    service.start();
    await service.ready;
    expect(scripts()).toHaveLength(1);
    expect(queue().filter((call) => call[0] === 'init')).toHaveLength(1);
  });

  it('counts the same page view only once', async () => {
    serve(config());
    const service = await started();
    await service.ready;
    service.pageView('/product/4');
    service.pageView('/product/4');
    service.pageView('/shop');
    expect(tracked('PageView')).toHaveLength(2);
  });

  it('never reports admin, dashboard, profile or sign-in pages', async () => {
    serve(config());
    const service = await started();
    await service.ready;
    for (const path of ['/admin/login', '/dashboard/tracking', '/ar/dashboard', '/profile', '/ar/admin']) {
      service.pageView(path);
    }
    expect(tracked('PageView')).toHaveLength(0);
    expect(isPrivatePath('/shop/suits')).toBe(false);
    expect(isPrivatePath('/ar/shop')).toBe(false);
    expect(isPrivatePath('/admin')).toBe(true);
    expect(isPrivatePath('/dashboardish')).toBe(false);
  });

  it('keeps Meta event semantics: ViewContent, AddToCart, and a WhatsApp tap is Contact, never Purchase', async () => {
    serve(config());
    const service = await started();
    await service.ready;
    service.viewItem({ id: 7, name: 'Jacket', price: 100 });
    service.addToCart({ id: 7, name: 'Jacket', price: 100, quantity: 2 });
    service.whatsAppOrderStarted([{ id: 7, name: 'Jacket', price: 100, quantity: 2 }]);
    expect(tracked('ViewContent')[0][2]).toEqual({ content_ids: ['7'], content_type: 'product', value: 100, currency: 'EGP' });
    expect(tracked('AddToCart')[0][2]).toMatchObject({ value: 200, currency: 'EGP' });
    const contact = tracked('Contact')[0];
    expect(contact[2]).toEqual({ value: 200, currency: 'EGP' });
    expect((contact[3] as { eventID: string }).eventID).toMatch(/^wa-/);
    expect(tracked('Purchase')).toHaveLength(0);
  });

  it('sends no personal data: events carry only product, value and currency', async () => {
    serve(config());
    const service = await started();
    await service.ready;
    service.whatsAppOrderStarted([{ id: 3, name: 'Suit', price: 50 }]);
    const payload = JSON.stringify(queue());
    expect(payload).not.toMatch(/email|phone|address|@|Suit/i);
  });

  it('with Tag Manager on, does not also install GA4 / Google Ads directly (no double counting)', async () => {
    serve(
      config({
        gtm: { enabled: true, containerId: 'GTM-ABC123' },
        ga4: { enabled: true, measurementId: 'G-ABC123XYZ9' },
        googleAds: { enabled: true, conversionId: 'AW-1234567890', whatsappLeadLabel: 'AbC-123_xyz' },
      }),
    );
    const service = await started();
    service.pageView('/shop');
    await service.ready;
    expect(scripts().map((s) => s.dataset['rhTracking']).sort()).toEqual(['gtm', 'metaPixel']);
    expect(win.gtag).toBeUndefined();
    const events = (win.dataLayer ?? []).filter((entry) => (entry as { event?: string }).event === 'page_view');
    expect(events).toHaveLength(1);
    service.whatsAppOrderStarted([{ id: 1, name: 'A', price: 10 }]);
    const dataLayer = win.dataLayer as { event?: string }[];
    expect(dataLayer.some((entry) => entry.event === 'generate_lead')).toBe(true);
    expect(dataLayer.some((entry) => entry.event === 'conversion')).toBe(false);
  });

  it('with Tag Manager off, GA4 and Google Ads use gtag and send the WhatsApp conversion', async () => {
    serve(
      config({
        metaPixel: { enabled: false, pixelId: '' },
        ga4: { enabled: true, measurementId: 'G-ABC123XYZ9' },
        googleAds: { enabled: true, conversionId: 'AW-1234567890', whatsappLeadLabel: 'AbC-123_xyz' },
      }),
    );
    const service = await started();
    await service.ready;
    expect(scripts().map((s) => s.dataset['rhTracking'])).toEqual(['ga4']);
    service.whatsAppOrderStarted([{ id: 1, name: 'A', price: 10 }]);
    const sent = (win.dataLayer ?? []).map((entry) => Array.from(entry as ArrayLike<unknown>));
    expect(sent.some((call) => call[0] === 'event' && call[1] === 'generate_lead')).toBe(true);
    expect(sent.some((call) => call[0] === 'event' && call[1] === 'conversion' && (call[2] as { send_to: string }).send_to === 'AW-1234567890/AbC-123_xyz')).toBe(true);
  });

  it('survives a failed settings request: uses the built-in fallback (Meta Pixel stays on)', async () => {
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const service = await started();
    service.pageView('/shop');
    await service.ready;
    expect(queue()[0]).toEqual(['init', META]);
    expect(tracked('PageView')).toHaveLength(1);
    expect(readTrackingDiagnostics()?.configSource).toBe('default');
  });

  it('uses the last saved copy on failure, so a switched-off provider stays off', async () => {
    serve(config({ metaPixel: { enabled: false, pixelId: '' } }));
    const first = await started();
    await first.ready;
    TestBed.resetTestingModule();
    vi.restoreAllMocks();
    vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    const second = await started();
    await second.ready;
    expect(win.fbq).toBeUndefined();
    expect(readTrackingDiagnostics()?.configSource).toBe('cache');
  });

  it('records what this browser observed: script loaded, script blocked, last event', async () => {
    serve(config());
    const service = await started();
    await service.ready;
    service.pageView('/shop');
    const script = scripts()[0];
    script.dispatchEvent(new Event('load'));
    let diagnostics = readTrackingDiagnostics();
    expect(diagnostics?.providers.metaPixel).toMatchObject({ id: META, script: 'loaded', lastEvent: 'PageView', events: 1 });
    script.dispatchEvent(new Event('error'));
    diagnostics = readTrackingDiagnostics();
    expect(diagnostics?.providers.metaPixel?.script).toBe('error');
  });
});
