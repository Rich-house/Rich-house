import { TrackingIntegration } from '../../../core/services/admin-tracking';
import { TrackingDiagnostics } from '../../../core/marketing/tracking-runtime';

/**
 * What can honestly be said about a provider.
 *
 *  - `stage` is the saved configuration (server truth).
 *  - `script` and `event` are what THIS browser observed on the storefront (same origin); they are
 *    ignored when the identifier changed since, or the integration is off.
 *  - `verified` is never true: confirming that a provider received data needs the provider's own
 *    tools (or a server-side API we do not use). It exists so the UI states that plainly.
 */
export interface ProviderHealth {
  stage: 'notConfigured' | 'configured' | 'enabled';
  script: 'notObserved' | 'requested' | 'loaded' | 'error';
  scriptAt: number | null;
  event: { name: string; at: number; count: number } | null;
  verified: false;
}

export function deriveHealth(integration: TrackingIntegration, diagnostics: TrackingDiagnostics | null): ProviderHealth {
  const stage = !integration.isConfigured ? 'notConfigured' : integration.isEnabled ? 'enabled' : 'configured';
  const observed = diagnostics?.providers[integration.provider];
  const usable = stage === 'enabled' && observed !== undefined && observed.id === integration.primaryId;

  return {
    stage,
    script: usable ? (observed.script ?? 'notObserved') : 'notObserved',
    scriptAt: usable ? (observed.scriptAt ?? null) : null,
    event: usable && observed.lastEvent && observed.lastEventAt
      ? { name: observed.lastEvent, at: observed.lastEventAt, count: observed.events ?? 1 }
      : null,
    verified: false,
  };
}

export function enabledCount(integrations: readonly TrackingIntegration[]): number {
  return integrations.filter((item) => item.isEnabled && item.isConfigured).length;
}
