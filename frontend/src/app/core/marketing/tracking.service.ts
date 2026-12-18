import { DOCUMENT } from '@angular/common';
import { Injectable, inject } from '@angular/core';
import { TRACKING, TrackingConfig, isValidTrackingId } from './tracking.config';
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

type Gtag = (...args: unknown[]) => void;
type Fbq = (...args: unknown[]) => void;

/**
 * One place for e-commerce events. With no IDs configured (the default) every method returns
 * immediately: nothing is loaded and nothing is sent. A WhatsApp tap is reported as a lead
 * ("generate_lead" / "Contact"), never as a purchase.
 */
@Injectable({ providedIn: 'root' })
export class TrackingService {
  private readonly document = inject(DOCUMENT);
  private readonly config: TrackingConfig = TRACKING;
  private started = false;

  /** Which integrations would run; used by the admin status panel. */
  status(): { name: string; configured: boolean; enabled: boolean }[] {
    const c = this.config;
    return [
      { name: 'Google Analytics 4', configured: isValidTrackingId.ga4(c.ga4.measurementId), enabled: c.ga4.enabled },
      { name: 'Google Tag Manager', configured: isValidTrackingId.gtm(c.gtm.containerId), enabled: c.gtm.enabled },
      { name: 'Meta Pixel', configured: isValidTrackingId.metaPixel(c.metaPixel.pixelId), enabled: c.metaPixel.enabled },
      { name: 'Google Ads conversions', configured: isValidTrackingId.googleAds(c.googleAds.conversionId), enabled: c.googleAds.enabled },
    ];
  }

  get active(): boolean {
    return (['ga4', 'gtm', 'metaPixel', 'googleAds'] as const).some((name) => this.on(name));
  }

  start(): void {
    if (this.started || !this.active) {
      return;
    }

    // Staff screens are never measured: do not even load third-party scripts there.
    if (isPrivatePath(this.document.defaultView?.location.pathname ?? '')) {
      return;
    }

    this.started = true;
    const c = this.config;
    const win = this.document.defaultView as (Window & { dataLayer?: unknown[]; gtag?: Gtag; fbq?: Fbq }) | null;
    if (!win) {
      return;
    }

    if (this.on('gtm')) {
      win.dataLayer = win.dataLayer ?? [];
      win.dataLayer.push({ 'gtm.start': Date.now(), event: 'gtm.js' });
      this.loadScript(`https://www.googletagmanager.com/gtm.js?id=${c.gtm.containerId}`);
    }

    if (this.on('ga4') || this.on('googleAds')) {
      win.dataLayer = win.dataLayer ?? [];
      win.gtag = function gtag() {
        // eslint-disable-next-line prefer-rest-params
        win.dataLayer!.push(arguments);
      };
      win.gtag('js', new Date());
      const firstId = this.on('ga4') ? c.ga4.measurementId : c.googleAds.conversionId;
      this.loadScript(`https://www.googletagmanager.com/gtag/js?id=${firstId}`);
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
      this.loadScript('https://connect.facebook.net/en_US/fbevents.js');
      fbq('init', c.metaPixel.pixelId);
    }
  }

  pageView(path: string): void {
    // Admin, dashboard and profile URLs never leave the browser.
    if (!this.started || isPrivatePath(path)) return;
    this.gtag('event', 'page_view', { page_path: path, ...this.campaign() });
    this.fbq('track', 'PageView');
  }

  viewItem(item: TrackedItem): void {
    if (!this.started) return;
    this.gtag('event', 'view_item', { currency: 'EGP', value: item.price, items: [this.ga4Item(item)] });
    this.fbq('track', 'ViewContent', { content_ids: [String(item.id)], content_type: 'product', value: item.price, currency: 'EGP' });
  }

  addToCart(item: TrackedItem): void {
    if (!this.started) return;
    const value = item.price * (item.quantity ?? 1);
    this.gtag('event', 'add_to_cart', { currency: 'EGP', value, items: [this.ga4Item(item)] });
    this.fbq('track', 'AddToCart', { content_ids: [String(item.id)], content_type: 'product', value, currency: 'EGP' });
  }

  /** The visitor opened WhatsApp to order. A lead, not a sale: WhatsApp may never be sent. */
  whatsAppOrderStarted(items: TrackedItem[]): void {
    if (!this.started) return;
    const value = items.reduce((sum, item) => sum + item.price * (item.quantity ?? 1), 0);
    const eventId = `wa-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    this.gtag('event', 'generate_lead', { currency: 'EGP', value, method: 'whatsapp', ...this.campaign() });
    this.fbq('track', 'Contact', { value, currency: 'EGP' }, { eventID: eventId });
    const ads = this.config.googleAds;
    if (this.on('googleAds') && ads.whatsappLeadLabel) {
      this.gtag('event', 'conversion', { send_to: `${ads.conversionId}/${ads.whatsappLeadLabel}`, value, currency: 'EGP' });
    }
  }

  private on(name: keyof TrackingConfig): boolean {
    const c = this.config;
    switch (name) {
      case 'ga4':
        return c.ga4.enabled && isValidTrackingId.ga4(c.ga4.measurementId);
      case 'gtm':
        return c.gtm.enabled && isValidTrackingId.gtm(c.gtm.containerId);
      case 'metaPixel':
        return c.metaPixel.enabled && isValidTrackingId.metaPixel(c.metaPixel.pixelId);
      case 'googleAds':
        return c.googleAds.enabled && isValidTrackingId.googleAds(c.googleAds.conversionId);
    }
  }

  private ga4Item(item: TrackedItem): Record<string, unknown> {
    return { item_id: String(item.id), item_name: item.name, price: item.price, quantity: item.quantity ?? 1, item_category: item.category ?? undefined };
  }

  private campaign(): Record<string, string> {
    const touch = readAttribution()?.last;
    return touch ? { campaign_source: touch.utm_source ?? '', campaign_medium: touch.utm_medium ?? '', campaign_name: touch.utm_campaign ?? '' } : {};
  }

  private gtag(...args: unknown[]): void {
    (this.document.defaultView as { gtag?: Gtag } | null)?.gtag?.(...args);
  }

  private fbq(...args: unknown[]): void {
    (this.document.defaultView as { fbq?: Fbq } | null)?.fbq?.(...args);
  }

  /**
   * Third-party scripts are added only after the page has loaded and the browser is idle, so they
   * can never compete with the hero image or the first render. Events fired meanwhile are queued
   * by the stubs (fbq / dataLayer) and replayed by the script.
   */
  private loadScript(src: string): void {
    const add = () => {
      const script = this.document.createElement('script');
      script.async = true;
      script.src = src;
      this.document.head.appendChild(script);
    };
    const win = this.document.defaultView as
      | (Window & { requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number })
      | null;
    const whenIdle = () => (win?.requestIdleCallback ? win.requestIdleCallback(add, { timeout: 3000 }) : setTimeout(add, 1500));
    if (this.document.readyState === 'complete') {
      whenIdle();
    } else {
      win?.addEventListener('load', whenIdle, { once: true });
    }
  }
}
