/**
 * Advertising and analytics IDs. The live values are managed in the admin dashboard
 * (Dashboard > Overview > Ad tracking) and served at runtime by `GET /api/tracking/config`.
 *
 * `TRACKING` below is only the FALLBACK used when that request fails and no previously fetched
 * copy is cached in the browser. It mirrors the configuration that was live when runtime
 * management was introduced, so a network failure never switches existing tracking off. Keep it
 * in step with the dashboard only if you want a different failure-time behaviour.
 *
 * These are public, client-side IDs only; server-side secrets (e.g. a Meta Conversions API
 * token) never belong in frontend code or in the tracking tables.
 */
export interface TrackingConfig {
  ga4: { enabled: boolean; measurementId: string };
  gtm: { enabled: boolean; containerId: string };
  metaPixel: { enabled: boolean; pixelId: string };
  googleAds: { enabled: boolean; conversionId: string; whatsappLeadLabel: string };
}

export const TRACKING: TrackingConfig = {
  ga4: { enabled: false, measurementId: '' },
  gtm: { enabled: false, containerId: '' },
  // Meta Pixel (dataset) ID supplied by the media buyer, 2026-12-18.
  metaPixel: { enabled: true, pixelId: '1474533898197209' },
  googleAds: { enabled: false, conversionId: '', whatsappLeadLabel: '' },
};

/** Format checks so a typo can never load a wrong script. */
export const isValidTrackingId = {
  ga4: (id: string) => /^G-[A-Z0-9]{6,}$/.test(id),
  gtm: (id: string) => /^GTM-[A-Z0-9]{4,}$/.test(id),
  metaPixel: (id: string) => /^\d{10,20}$/.test(id),
  googleAds: (id: string) => /^AW-\d{6,}$/.test(id),
};
