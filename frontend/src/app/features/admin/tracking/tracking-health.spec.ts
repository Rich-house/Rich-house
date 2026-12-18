import { TrackingIntegration } from '../../../core/services/admin-tracking';
import { TrackingDiagnostics } from '../../../core/marketing/tracking-runtime';
import { deriveHealth, enabledCount } from './tracking-health';

const item = (over: Partial<TrackingIntegration> = {}): TrackingIntegration => ({
  provider: 'metaPixel',
  isEnabled: true,
  primaryId: '1474533898197209',
  secondaryValue: null,
  isConfigured: true,
  updatedAt: '2026-12-18T10:00:00Z',
  updatedBy: 'a@b.test',
  ...over,
});

const diag = (providers: TrackingDiagnostics['providers']): TrackingDiagnostics => ({ updatedAt: 1, configSource: 'api', providers });

describe('deriveHealth', () => {
  it('distinguishes not configured, configured and enabled', () => {
    expect(deriveHealth(item({ primaryId: null, isConfigured: false, isEnabled: false }), null).stage).toBe('notConfigured');
    expect(deriveHealth(item({ isEnabled: false }), null).stage).toBe('configured');
    expect(deriveHealth(item(), null).stage).toBe('enabled');
  });

  it('reports nothing observed when the browser has no record', () => {
    const health = deriveHealth(item(), null);
    expect(health).toMatchObject({ script: 'notObserved', event: null });
  });

  it('shows local observations for the current ID', () => {
    const health = deriveHealth(item(), diag({ metaPixel: { id: '1474533898197209', script: 'loaded', scriptAt: 10, lastEvent: 'PageView', lastEventAt: 20, events: 3 } }));
    expect(health.script).toBe('loaded');
    expect(health.event).toEqual({ name: 'PageView', at: 20, count: 3 });
  });

  it('surfaces a blocked or failed script as an error state', () => {
    expect(deriveHealth(item(), diag({ metaPixel: { id: '1474533898197209', script: 'error', scriptAt: 5 } })).script).toBe('error');
  });

  it('ignores observations made with a different ID, or while switched off', () => {
    const observed = diag({ metaPixel: { id: '999999999999', script: 'loaded', scriptAt: 1, lastEvent: 'PageView', lastEventAt: 2 } });
    expect(deriveHealth(item(), observed).script).toBe('notObserved');
    const same = diag({ metaPixel: { id: '1474533898197209', script: 'loaded', scriptAt: 1, lastEvent: 'PageView', lastEventAt: 2 } });
    expect(deriveHealth(item({ isEnabled: false }), same).script).toBe('notObserved');
  });

  it('never claims the provider verified anything', () => {
    const full = diag({ metaPixel: { id: '1474533898197209', script: 'loaded', scriptAt: 1, lastEvent: 'Contact', lastEventAt: 2, events: 99 } });
    expect(deriveHealth(item(), full).verified).toBe(false);
  });

  it('counts only integrations that are both on and valid', () => {
    expect(enabledCount([item(), item({ provider: 'ga4', isEnabled: true, isConfigured: false }), item({ provider: 'gtm', isEnabled: false })])).toBe(1);
  });
});
