/**
 * Campaign attribution kept in the visitor's own browser (no network, no personal data):
 * UTM tags, ad click IDs, landing page and referring site, first and last touch, 90 days.
 * Ready to be attached to recorded orders once order recording exists.
 */
const STORAGE_KEY = 'rich_house_attribution';
const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const PARAMS = ['utm_source', 'utm_medium', 'utm_campaign', 'utm_content', 'utm_term', 'gclid', 'gbraid', 'wbraid', 'fbclid'] as const;

export type Touch = Partial<Record<(typeof PARAMS)[number], string>> & {
  landingPage: string;
  referrer?: string;
  at: number;
};

export interface Attribution {
  first: Touch;
  last: Touch;
}

export function captureAttribution(location: Location, referrer: string, now = Date.now()): void {
  const params = new URLSearchParams(location.search);
  const touch: Touch = { landingPage: location.pathname, at: now };
  for (const key of PARAMS) {
    const value = params.get(key)?.trim();
    if (value) touch[key] = value.slice(0, 200);
  }

  let external: string | undefined;
  try {
    external = referrer && !referrer.startsWith(location.origin) ? new URL(referrer).hostname : undefined;
  } catch {
    external = undefined;
  }
  const hasCampaign = PARAMS.some((key) => touch[key]);
  if (!hasCampaign && !external) {
    return;
  }

  if (external) touch.referrer = external;
  const existing = readAttribution(now);
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({ first: existing?.first ?? touch, last: touch }));
  } catch {
    // Storage unavailable: attribution is simply not kept.
  }
}

export function readAttribution(now = Date.now()): Attribution | null {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Attribution | null;
    if (!stored?.last || now - stored.last.at > RETENTION_MS) {
      localStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return stored;
  } catch {
    return null;
  }
}
