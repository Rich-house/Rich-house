import { TRACKING, TrackingConfig, isValidTrackingId } from './tracking.config';

export type TrackingProviderKey = 'metaPixel' | 'ga4' | 'gtm' | 'googleAds';
export const TRACKING_PROVIDERS: readonly TrackingProviderKey[] = ['metaPixel', 'ga4', 'gtm', 'googleAds'];

/** Where the configuration the storefront is running with came from. */
export type TrackingConfigSource = 'api' | 'cache' | 'default';

export interface LoadedTrackingConfig {
  config: TrackingConfig;
  source: TrackingConfigSource;
}

const CONFIG_CACHE_KEY = 'rh.tracking.config.v1';
const CONFIG_CACHE_MAX_AGE_MS = 30 * 24 * 60 * 60 * 1000;
export const TRACKING_CONFIG_TIMEOUT_MS = 3500;

const asText = (value: unknown): string => (typeof value === 'string' ? value.trim() : '');
const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Accepts only the exact public shape. An integration is "on" only when the server says so AND its
 * identifier passes the same format check used everywhere else, so a malformed or tampered
 * response can never cause a wrong script to load. Anything else becomes "off" with no ID.
 */
export function sanitizeTrackingConfig(raw: unknown): TrackingConfig | null {
  if (!isObject(raw) || !isObject(raw['metaPixel']) || !isObject(raw['ga4']) || !isObject(raw['gtm']) || !isObject(raw['googleAds'])) {
    return null;
  }

  const meta = raw['metaPixel'];
  const ga4 = raw['ga4'];
  const gtm = raw['gtm'];
  const ads = raw['googleAds'];
  const pixelId = asText(meta['pixelId']);
  const measurementId = asText(ga4['measurementId']);
  const containerId = asText(gtm['containerId']);
  const conversionId = asText(ads['conversionId']);
  const label = asText(ads['whatsappLeadLabel']);

  const metaOn = meta['enabled'] === true && isValidTrackingId.metaPixel(pixelId);
  const ga4On = ga4['enabled'] === true && isValidTrackingId.ga4(measurementId);
  const gtmOn = gtm['enabled'] === true && isValidTrackingId.gtm(containerId);
  const adsOn = ads['enabled'] === true && isValidTrackingId.googleAds(conversionId);

  return {
    metaPixel: { enabled: metaOn, pixelId: metaOn ? pixelId : '' },
    ga4: { enabled: ga4On, measurementId: ga4On ? measurementId : '' },
    gtm: { enabled: gtmOn, containerId: gtmOn ? containerId : '' },
    googleAds: {
      enabled: adsOn,
      conversionId: adsOn ? conversionId : '',
      whatsappLeadLabel: adsOn && /^[A-Za-z0-9_-]{6,64}$/.test(label) ? label : '',
    },
  };
}

function readCache(storage: Storage | null, now: number): TrackingConfig | null {
  try {
    const parsed = JSON.parse(storage?.getItem(CONFIG_CACHE_KEY) ?? 'null') as { savedAt?: number; config?: unknown } | null;
    if (!parsed || typeof parsed.savedAt !== 'number' || now - parsed.savedAt > CONFIG_CACHE_MAX_AGE_MS) {
      return null;
    }
    return sanitizeTrackingConfig(parsed.config);
  } catch {
    return null;
  }
}

function writeCache(storage: Storage | null, config: TrackingConfig, now: number): void {
  try {
    storage?.setItem(CONFIG_CACHE_KEY, JSON.stringify({ savedAt: now, config }));
  } catch {
    // Private mode or full storage: the cache is a convenience only.
  }
}

/**
 * Reads the live public configuration. A slow, failed or malformed response never blocks the page:
 * the last copy this browser fetched is used, and only if there is none the built-in fallback.
 */
export async function loadTrackingConfig(
  url: string,
  options: { fetchImpl?: typeof fetch; storage?: Storage | null; timeoutMs?: number; now?: () => number } = {},
): Promise<LoadedTrackingConfig> {
  const now = options.now ?? Date.now;
  const storage = options.storage === undefined ? safeStorage() : options.storage;
  const fetchImpl = options.fetchImpl ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : null);

  if (fetchImpl) {
    const controller = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = setTimeout(() => controller?.abort(), options.timeoutMs ?? TRACKING_CONFIG_TIMEOUT_MS);
    try {
      const response = await fetchImpl(url, { credentials: 'omit', headers: { Accept: 'application/json' }, signal: controller?.signal });
      if (response.ok) {
        const config = sanitizeTrackingConfig(await response.json());
        if (config) {
          writeCache(storage, config, now());
          return { config, source: 'api' };
        }
      }
    } catch {
      // Network error, timeout or invalid JSON: fall through to the cached or default copy.
    } finally {
      clearTimeout(timer);
    }
  }

  const cached = readCache(storage, now());
  if (cached) {
    return { config: cached, source: 'cache' };
  }

  return { config: sanitizeTrackingConfig(TRACKING) ?? TRACKING, source: 'default' };
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------------------------
// Local diagnostics. The storefront records what it OBSERVED in this browser; the admin page reads
// it (same origin). It proves nothing about what a provider received: "script loaded" means the
// browser fetched the provider's script, "event dispatched" means our code called the provider's
// function. Only the provider's own tools can confirm receipt.
// ---------------------------------------------------------------------------------------------

export type ScriptState = 'requested' | 'loaded' | 'error';

export interface ProviderDiagnostics {
  /** The identifier the observation was made with, so a later ID change invalidates it. */
  id: string;
  script?: ScriptState;
  scriptAt?: number;
  lastEvent?: string;
  lastEventAt?: number;
  events?: number;
}

export interface TrackingDiagnostics {
  updatedAt: number;
  configSource: TrackingConfigSource;
  providers: Partial<Record<TrackingProviderKey, ProviderDiagnostics>>;
}

const DIAGNOSTICS_KEY = 'rh.tracking.diag.v1';

export function readTrackingDiagnostics(storage: Storage | null = safeStorage()): TrackingDiagnostics | null {
  try {
    const parsed = JSON.parse(storage?.getItem(DIAGNOSTICS_KEY) ?? 'null') as TrackingDiagnostics | null;
    return parsed && isObject(parsed) && isObject(parsed.providers) && typeof parsed.updatedAt === 'number' ? parsed : null;
  } catch {
    return null;
  }
}

export function writeTrackingDiagnostics(diagnostics: TrackingDiagnostics, storage: Storage | null = safeStorage()): void {
  try {
    storage?.setItem(DIAGNOSTICS_KEY, JSON.stringify(diagnostics));
  } catch {
    // Diagnostics are best effort.
  }
}
