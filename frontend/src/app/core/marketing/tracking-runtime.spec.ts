import { TRACKING } from './tracking.config';
import { loadTrackingConfig, readTrackingDiagnostics, sanitizeTrackingConfig, writeTrackingDiagnostics } from './tracking-runtime';

const memoryStorage = (): Storage => {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear: () => data.clear(),
    getItem: (key: string) => data.get(key) ?? null,
    key: (index: number) => [...data.keys()][index] ?? null,
    removeItem: (key: string) => void data.delete(key),
    setItem: (key: string, value: string) => void data.set(key, value),
  };
};

const live = (overrides: Record<string, unknown> = {}) => ({
  metaPixel: { enabled: true, pixelId: '1474533898197209' },
  ga4: { enabled: false, measurementId: '' },
  gtm: { enabled: false, containerId: '' },
  googleAds: { enabled: false, conversionId: '', whatsappLeadLabel: '' },
  ...overrides,
});

const respond = (body: unknown, ok = true): typeof fetch =>
  (async () => ({ ok, json: async () => body }) as Response) as typeof fetch;

describe('sanitizeTrackingConfig', () => {
  it('keeps a valid configuration', () => {
    const config = sanitizeTrackingConfig(live({ ga4: { enabled: true, measurementId: 'G-ABC123XYZ9' } }));
    expect(config?.metaPixel).toEqual({ enabled: true, pixelId: '1474533898197209' });
    expect(config?.ga4).toEqual({ enabled: true, measurementId: 'G-ABC123XYZ9' });
  });

  it('turns an enabled provider off when its ID is malformed, and blanks the ID', () => {
    const config = sanitizeTrackingConfig(live({ metaPixel: { enabled: true, pixelId: '"><script>alert(1)</script>' } }));
    expect(config?.metaPixel).toEqual({ enabled: false, pixelId: '' });
  });

  it('only treats a literal true as enabled', () => {
    const config = sanitizeTrackingConfig(live({ metaPixel: { enabled: 'true', pixelId: '1474533898197209' } }));
    expect(config?.metaPixel.enabled).toBe(false);
  });

  it('drops an invalid Google Ads label but keeps the provider', () => {
    const config = sanitizeTrackingConfig(live({ googleAds: { enabled: true, conversionId: 'AW-1234567890', whatsappLeadLabel: 'bad label!' } }));
    expect(config?.googleAds).toEqual({ enabled: true, conversionId: 'AW-1234567890', whatsappLeadLabel: '' });
  });

  it('rejects shapes that are not the public configuration', () => {
    expect(sanitizeTrackingConfig(null)).toBeNull();
    expect(sanitizeTrackingConfig('x')).toBeNull();
    expect(sanitizeTrackingConfig([])).toBeNull();
    expect(sanitizeTrackingConfig({ metaPixel: {} })).toBeNull();
  });
});

describe('loadTrackingConfig', () => {
  const url = 'https://api.example.test/api/tracking/config';

  it('uses the live settings and saves a copy in the browser', async () => {
    const storage = memoryStorage();
    const result = await loadTrackingConfig(url, { fetchImpl: respond(live({ metaPixel: { enabled: false, pixelId: '' } })), storage });
    expect(result.source).toBe('api');
    expect(result.config.metaPixel.enabled).toBe(false);
    expect(storage.getItem('rh.tracking.config.v1')).toContain('"savedAt"');
  });

  it('falls back to the last saved copy when the request fails', async () => {
    const storage = memoryStorage();
    await loadTrackingConfig(url, { fetchImpl: respond(live({ metaPixel: { enabled: false, pixelId: '' } })), storage });
    const result = await loadTrackingConfig(url, { fetchImpl: (async () => Promise.reject(new Error('offline'))) as typeof fetch, storage });
    expect(result.source).toBe('cache');
    expect(result.config.metaPixel.enabled).toBe(false);
  });

  it('falls back to the built-in configuration with no saved copy (the pixel stays as it was)', async () => {
    const result = await loadTrackingConfig(url, { fetchImpl: respond({}, false), storage: memoryStorage() });
    expect(result.source).toBe('default');
    expect(result.config.metaPixel).toEqual({ enabled: TRACKING.metaPixel.enabled, pixelId: TRACKING.metaPixel.pixelId });
    expect(result.config.metaPixel.pixelId).toBe('1474533898197209');
  });

  it('ignores a malformed response', async () => {
    const result = await loadTrackingConfig(url, { fetchImpl: respond({ metaPixel: 1 }), storage: memoryStorage() });
    expect(result.source).toBe('default');
  });

  it('gives up after the timeout instead of blocking tracking', async () => {
    const hang = ((_: string, init?: RequestInit) =>
      new Promise((_resolve, reject) => init?.signal?.addEventListener('abort', () => reject(new Error('aborted'))))) as unknown as typeof fetch;
    const result = await loadTrackingConfig(url, { fetchImpl: hang, storage: memoryStorage(), timeoutMs: 20 });
    expect(result.source).toBe('default');
  });

  it('ignores a saved copy older than 30 days', async () => {
    const storage = memoryStorage();
    const day = 24 * 60 * 60 * 1000;
    await loadTrackingConfig(url, { fetchImpl: respond(live({ metaPixel: { enabled: false, pixelId: '' } })), storage, now: () => 1_000 });
    const result = await loadTrackingConfig(url, { fetchImpl: respond({}, false), storage, now: () => 1_000 + 31 * day });
    expect(result.source).toBe('default');
  });

  it('never sends credentials to the settings endpoint', async () => {
    let seen: RequestInit | undefined;
    const spy = (async (_: string, init?: RequestInit) => {
      seen = init;
      return { ok: true, json: async () => live() } as Response;
    }) as unknown as typeof fetch;
    await loadTrackingConfig(url, { fetchImpl: spy, storage: memoryStorage() });
    expect(seen?.credentials).toBe('omit');
  });
});

describe('tracking diagnostics storage', () => {
  it('round-trips and rejects junk', () => {
    const storage = memoryStorage();
    expect(readTrackingDiagnostics(storage)).toBeNull();
    writeTrackingDiagnostics({ updatedAt: 5, configSource: 'api', providers: { metaPixel: { id: '1', script: 'loaded' } } }, storage);
    expect(readTrackingDiagnostics(storage)?.providers.metaPixel?.script).toBe('loaded');
    storage.setItem('rh.tracking.diag.v1', '{"nope":1}');
    expect(readTrackingDiagnostics(storage)).toBeNull();
  });
});
