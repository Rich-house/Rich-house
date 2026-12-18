import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { apiConfig } from '../config/api.config';
import { TrackingConfig } from './tracking.config';
import {
  ProviderDiagnostics,
  TrackingConfigSource,
  TrackingDiagnostics,
  TrackingProviderKey,
  loadTrackingConfig,
  writeTrackingDiagnostics,
} from './tracking-runtime';
import { readAttribution } from './attribution';

export interface TrackedItem {
  id: number;
  name: string;
  price: number;
  quantity?: number;
  category?: string | null;
}

/** Storefront-only measurement: staff screens (admin login, dashboard, profile) are excluded. */
const PRIVATE_PATH = /^(?:\/ar)?\/(?:admin|dashboard|profile)(?:[/?#]|$)/;
export const isPrivatePath = (path: string): boolean => PRIVATE_PATH.test(path);

/** The same URL reported twice inside this window is one page view (router double-emits). */
const PAGE_VIEW_DEDUPE_MS = 1500;

type Gtag = (...args: unknown[]) => void;
type Fbq = (...args: unknown[]) => void;
type TrackingWindow = Window & { dataLayer?: unknown[]; gtag?: Gtag; fbq?: Fbq };

type State = 'idle' | 'loading' | 'ready' | 'off';

/**
 * One place for e-commerce events. The live configuration comes from the admin dashboard through
 * `GET /api/tracking/config`; with nothing enabled every method returns immediately, nothing is
 * loaded and nothing is sent. A WhatsApp tap is reported as a lead ("generate_lead" / "Contact"),
 * never as a purchase. There is no Purchase event: payment happens outside the site.
 *
 * Tag Manager: when a GTM container is enabled it owns the Google tags. GA4 and Google Ads are then
 * NOT also installed directly (that would count every page twice); events are pushed to the
 * dataLayer for the container to use. The Meta Pixel is always installed directly, so the container
 * must not contain a second Meta Pixel tag.
 */
@Injectable({ providedIn: 'root' })
export class TrackingService {
  private readonly document = inject(DOCUMENT);
  private config: TrackingConfig | null = null;
  private source: TrackingConfigSource = 'default';
  private state: State = 'idle';
  private pending: (() => void)[] = [];
  private lastPage: { path: string; at: number } | null = null;
  private diagnostics: TrackingDiagnostics = { updatedAt: 0, configSource: 'default', providers: {} };

  /** Resolves once the configuration is loaded and the enabled providers are initialised. */
  ready: Promise<void> = Promise.resolve();

  get active(): boolean {
    return this.state === 'ready';
  }

  start(): void {
    if (this.state !== 'idle') {
      return;
    }

    // Staff screens are never measured: do not even load the configuration or third-party scripts.
    const win = this.window();
    if (!win || isPrivatePath(win.location.pathname)) {
      return;
    }

    this.state = 'loading';
    this.ready = loadTrackingConfig(apiConfig.tracking + '/config').then(({ config, source }) => {
      this.config = config;
      this.source = source;
      this.diagnostics = { updatedAt: Date.now(), configSource: source, providers: {} };
      this.initialise(win, config);
      const queued = this.pending;
      this.pending = [];
      if (this.state === 'ready') {
        queued.forEach((run) => run());
      }
    });
  }

  pageView(path: string): void {
    // Admin, dashboard and profile URLs never leave the browser.
    if (isPrivatePath(path)) return;
    this.whenReady(() => {
      const now = Date.now();
      if (this.lastPage && this.lastPage.path === path && now - this.lastPage.at < PAGE_VIEW_DEDUPE_MS) return;
      this.lastPage = { path, at: now };
      this.google('page_view', { page_path: path, ...this.campaign() });
      this.fbq('track', 'PageView');
    });
  }

  viewItem(item: TrackedItem): void {
    this.whenReady(() => {
      this.google('view_item', { currency: 'EGP', value: item.price, items: [this.ga4Item(item)] });
      this.fbq('track', 'ViewContent', { content_ids: [String(item.id)], content_type: 'product', value: item.price, currency: 'EGP' });
    });
  }

  addToCart(item: TrackedItem): void {
    this.whenReady(() => {
      const value = item.price * (item.quantity ?? 1);
      this.google('add_to_cart', { currency: 'EGP', value, items: [this.ga4Item(item)] });
      this.fbq('track', 'AddToCart', { content_ids: [String(item.id)], content_type: 'product', value, currency: 'EGP' });
    });
  }

  /** The visitor opened WhatsApp to order. A lead, not a sale: WhatsApp may never be sent. */
  whatsAppOrderStarted(items: TrackedItem[]): void {
    this.whenReady(() => {
      const value = items.reduce((sum, item) => sum + item.price * (item.quantity ?? 1), 0);
      const eventId = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      this.google('generate_lead', { currency: 'EGP', value, method: 'whatsapp', ...this.campaign() });
      this.fbq('track', 'Contact', { value, currency: 'EGP' }, { eventID: eventId });
      const ads = this.config?.googleAds;
      // With a container the conversion is configured inside it, from the generate_lead event.
      if (ads && this.on('googleAds') && !this.on('gtm') && ads.whatsappLeadLabel) {
        this.gtag('event', 'conversion', { send_to: `${ads.conversionId}/${ads.whatsappLeadLabel}`, value, currency: 'EGP' });
        this.noteEvent('googleAds', 'conversion');
      }
    });
  }

  /** Events raised while the configuration is loading are replayed once it is known. */
  private whenReady(run: () => void): void {
    if (this.state === 'ready') {
      run();
    } else if (this.state === 'loading') {
      this.pending.push(run);
    }
  }

  private initialise(win: TrackingWindow, c: TrackingConfig): void {
    if (!(['ga4', 'gtm', 'metaPixel', 'googleAds'] as const).some((name) => this.on(name))) {
      this.state = 'off';
      this.pending = [];
      this.persist();
      return;
    }

    this.state = 'ready';

    if (this.on('gtm')) {
      win.dataLayer = win.dataLayer ?? [];
      win.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      this.loadScript(`https://www.googletagmanager.com/gtm.js?id=${c.gtm.containerId}`, 'gtm');
    } else if (this.on('ga4') || this.on('googleAds')) {
      win.dataLayer = win.dataLayer ?? [];
      win.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        win.dataLayer!.push(arguments);
      };
      win.gtag('js', new Date());
      const firstId = this.on('ga4') ? c.ga4.measurementId : c.googleAds.conversionId;
      const firstProvider: TrackingProviderKey = this.on('ga4') ? 'ga4' : 'googleAds';
      this.loadScript(`https://www.googletagmanager.com/gtag/js?id=${firstId}`, firstProvider);
      if (this.on('ga4')) win.gtag('config', c.ga4.measurementId, { send_page_view: false });
      if (this.on('googleAds')) win.gtag('config', c.googleAds.conversionId);
    }

    if (this.on('metaPixel')) {
      const queue: unknown[][] = [];
      const fbq: Fbq & { queue?: unknown[][]; loaded?: boolean; version?: string; push?: Fbq } = (...args) => queue.push(args);
      fbq.queue = queue;
      fbq.loaded = true;
      fbq.version = '2.0';
      fbq.push = fbq;
      win.fbq = fbq;
      this.loadScript('https://connect.facebook.net/en_US/fbevents.js', 'metaPixel');
      fbq('init', c.metaPixel.pixelId);
    }

    this.persist();
  }

  private on(name: TrackingProviderKey): boolean {
    const c = this.config;
    // The loader already sanitised the configuration: "enabled" implies a valid identifier.
    if (!c) return false;
    switch (name) {
      case 'ga4':
        return c.ga4.enabled;
      case 'gtm':
        return c.gtm.enabled;
      case 'metaPixel':
        return c.metaPixel.enabled;
      case 'googleAds':
        return c.googleAds.enabled;
    }
  }

  private ga4Item(item: TrackedItem): Record<string, unknown> {
    return { item_id: String(item.id), item_name: item.name, price: item.price, quantity: item.quantity ?? 1, item_category: item.category ?? undefined };
  }

  private campaign(): Record<string, string> {
    const touch = readAttribution()?.last;
    return touch ? { campaign_source: touch.utm_source ?? '', campaign_medium: touch.utm_medium ?? '', campaign_name: touch.utm_campaign ?? '' } : {};
  }

  /** Google-side event: to the container when there is one, otherwise straight to gtag. */
  private google(name: string, params: Record<string, unknown>): void {
    if (this.on('gtm')) {
      const win = this.window();
      (win?.dataLayer ?? (win ? (win.dataLayer = []) : [])).push({ event: name, ...params });
      this.noteEvent('gtm', name);
      return;
    }
    if (this.on('ga4') || this.on('googleAds')) {
      this.gtag('event', name, params);
      if (this.on('ga4')) this.noteEvent('ga4', name);
    }
  }

  private gtag(...args: unknown[]): void {
    this.window()?.gtag?.(...args);
  }

  private fbq(...args: unknown[]): void {
    if (!this.on('metaPixel')) return;
    this.window()?.fbq?.(...args);
    if (args[0] === 'track' && typeof args[1] === 'string') this.noteEvent('metaPixel', args[1]);
  }

  private window(): TrackingWindow | null {
    return this.document.defaultView as TrackingWindow | null;
  }

  // -- local diagnostics (what this browser observed; not proof of receipt) -----------------------

  private entry(provider: TrackingProviderKey): ProviderDiagnostics {
    const id = this.idOf(provider);
    const existing = this.diagnostics.providers[provider];
    if (existing && existing.id === id) return existing;
    return (this.diagnostics.providers[provider] = { id });
  }

  private idOf(provider: TrackingProviderKey): string {
    const c = this.config;
    if (!c) return '';
    return { metaPixel: c.metaPixel.pixelId, ga4: c.ga4.measurementId, gtm: c.gtm.containerId, googleAds: c.googleAds.conversionId }[provider];
  }

  private noteEvent(provider: TrackingProviderKey, name: string): void {
    const entry = this.entry(provider);
    entry.lastEvent = name;
    entry.lastEventAt = Date.now();
    entry.events = (entry.events ?? 0) + 1;
    this.persist();
  }

  private noteScript(provider: TrackingProviderKey, state: 'requested' | 'loaded' | 'error'): void {
    const entry = this.entry(provider);
    entry.script = state;
    entry.scriptAt = Date.now();
    this.persist();
  }

  private persist(): void {
    this.diagnostics.updatedAt = Date.now();
    this.diagnostics.configSource = this.source;
    writeTrackingDiagnostics(this.diagnostics);
  }

  /**
   * Third-party scripts are added only after the page has loaded and the browser is idle, so they
   * can never compete with the hero image or the first render. Events fired meanwhile are queued
   * by the stubs (fbq / dataLayer) and replayed by the script. A script is never added twice.
   */
  private loadScript(src: string, provider: TrackingProviderKey): void {
    this.entry(provider);
    const add = () => {
      if (this.document.head.querySelector(`script[data-rh-tracking="${provider}"]`)) return;
      const script = this.document.createElement('script');
      script.async = true;
      script.src = src;
      script.dataset['rhTracking'] = provider;
      script.addEventListener('load', () => this.noteScript(provider, 'loaded'));
      script.addEventListener('error', () => this.noteScript(provider, 'error'));
      this.noteScript(provider, 'requested');
      this.document.head.appendChild(script);
    };
    const win = this.window() as (Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number }) | null;
    const whenIdle = () => (win?.requestIdleCallback ? win.requestIdleCallback(add, { timeout: 3000 }) : setTimeout(add, 1500));
    if (this.document.readyState === 'complete') {
      whenIdle();
    } else {
      win?.addEventListener('load', whenIdle, { once: true });
    }
  }
}
