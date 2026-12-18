import { HttpErrorResponse } from '@angular/common/http';
import { ChangeDetectionStrategy, Component, HostListener, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { catchError, forkJoin, of } from 'rxjs';
import { AdminTrackingService, TrackingAuditEntry, TrackingIntegration } from '../../../core/services/admin-tracking';
import { HasUnsavedChanges } from '../../../core/guards/unsaved-changes.guard';
import {
  TRACKING_PROVIDERS,
  TrackingDiagnostics,
  TrackingProviderKey,
  readTrackingDiagnostics,
} from '../../../core/marketing/tracking-runtime';
import { isValidTrackingId } from '../../../core/marketing/tracking.config';
import { ProviderHealth, deriveHealth, enabledCount } from './tracking-health';
import { TRACKING_TEXT, TrackingLanguage, TrackingTextKey, fillText } from './tracking.i18n';

interface Draft {
  isEnabled: boolean;
  primaryId: string;
  secondaryValue: string;
}

interface Message {
  kind: 'ok' | 'error';
  text: string;
}

interface Link {
  key: TrackingTextKey;
  url: string;
}

const EVENTS: Record<TrackingProviderKey, string[]> = {
  metaPixel: ['PageView', 'ViewContent', 'AddToCart', 'Contact'],
  ga4: ['page_view', 'view_item', 'add_to_cart', 'generate_lead'],
  gtm: ['dataLayer'],
  googleAds: ['conversion'],
};

const TAG_ASSISTANT: Link = { key: 'link_google_assistant', url: 'https://tagassistant.google.com/' };
const LINKS: Record<TrackingProviderKey, Link[]> = {
  metaPixel: [
    { key: 'link_metaPixel_events', url: 'https://business.facebook.com/events_manager2' },
    { key: 'link_metaPixel_helper', url: 'https://developers.facebook.com/docs/meta-pixel/support/pixel-helper' },
  ],
  ga4: [{ key: 'link_ga4_debug', url: 'https://support.google.com/analytics/answer/7201382' }, TAG_ASSISTANT],
  gtm: [{ key: 'link_gtm_preview', url: 'https://support.google.com/tagmanager/answer/6107056' }, TAG_ASSISTANT],
  googleAds: [{ key: 'link_googleAds_conversions', url: 'https://ads.google.com/aw/conversions' }, TAG_ASSISTANT],
};

const LABEL_FORMAT = /^[A-Za-z0-9_-]{6,64}$/;
const normalise = (value: string | null | undefined): string => (value ?? '').trim();

@Component({
  selector: 'app-admin-tracking',
  standalone: true,
  imports: [RouterLink],
  templateUrl: './tracking.html',
  styleUrl: './tracking.css',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AdminTrackingComponent implements HasUnsavedChanges {
  private readonly api = inject(AdminTrackingService);

  readonly providers = TRACKING_PROVIDERS;
  readonly language = signal<TrackingLanguage>('en');
  readonly direction = computed(() => (this.language() === 'ar' ? 'rtl' : 'ltr'));
  readonly loading = signal(true);
  readonly loadFailed = signal(false);
  readonly integrations = signal<TrackingIntegration[]>([]);
  readonly audit = signal<TrackingAuditEntry[]>([]);
  readonly diagnostics = signal<TrackingDiagnostics | null>(readTrackingDiagnostics());
  private readonly drafts = signal<Partial<Record<TrackingProviderKey, Draft>>>({});
  private readonly savingKeys = signal<ReadonlySet<TrackingProviderKey>>(new Set());
  private readonly messages = signal<Partial<Record<TrackingProviderKey, Message>>>({});
  private readonly serverErrors = signal<Partial<Record<TrackingProviderKey, Record<string, string>>>>({});

  readonly onCount = computed(() => enabledCount(this.integrations()));
  readonly lastChange = computed(() => {
    const changed = this.integrations()
      .filter((item) => item.updatedBy)
      .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0];
    return changed ?? null;
  });

  readonly cards = computed(() =>
    this.integrations().map((integration) => {
      const key = integration.provider;
      const draft = this.drafts()[key] ?? this.toDraft(integration);
      const dirty = this.isDirty(integration, draft);
      const idError = this.idError(key, draft) ?? this.serverErrors()[key]?.['primaryId'] ?? null;
      const labelError = this.labelError(key, draft) ?? this.serverErrors()[key]?.['secondaryValue'] ?? null;
      return {
        key,
        integration,
        draft,
        dirty,
        idError,
        labelError,
        saving: this.savingKeys().has(key),
        message: this.messages()[key] ?? null,
        health: deriveHealth(integration, this.diagnostics()),
        canSave: dirty && !idError && !labelError && !this.savingKeys().has(key),
      };
    }),
  );

  constructor() {
    this.load();
  }

  t(key: TrackingTextKey, params?: Record<string, string | number>): string {
    return fillText(TRACKING_TEXT[this.language()][key], params);
  }

  /** Text that exists once per provider: name, about, hint and idLabel. */
  tk(prefix: 'name' | 'about' | 'hint' | 'idLabel', provider: TrackingProviderKey): string {
    return this.t(`${prefix}_${provider}`);
  }

  setLanguage(language: TrackingLanguage): void {
    this.language.set(language);
  }

  load(): void {
    this.loading.set(true);
    this.loadFailed.set(false);
    // The change history is secondary: if only it fails, the settings are still usable.
    forkJoin({ items: this.api.list(), audit: this.api.audit().pipe(catchError(() => of([] as TrackingAuditEntry[]))) }).subscribe({
      next: ({ items, audit }) => {
        this.integrations.set(items);
        this.audit.set(audit);
        this.drafts.set({});
        this.diagnostics.set(readTrackingDiagnostics());
        this.loading.set(false);
      },
      error: () => {
        this.loadFailed.set(true);
        this.loading.set(false);
      },
    });
  }

  setEnabled(key: TrackingProviderKey, isEnabled: boolean): void {
    this.patch(key, { isEnabled });
  }

  setPrimaryId(key: TrackingProviderKey, value: string): void {
    this.patch(key, { primaryId: value });
  }

  setSecondary(key: TrackingProviderKey, value: string): void {
    this.patch(key, { secondaryValue: value });
  }

  cancel(key: TrackingProviderKey): void {
    this.drafts.update((all) => {
      const { [key]: _removed, ...rest } = all;
      return rest;
    });
    this.serverErrors.update((all) => ({ ...all, [key]: undefined }));
    this.messages.update((all) => ({ ...all, [key]: undefined }));
  }

  save(key: TrackingProviderKey): void {
    const card = this.cards().find((item) => item.key === key);
    if (!card || !card.canSave) return;

    this.savingKeys.update((set) => new Set(set).add(key));
    this.messages.update((all) => ({ ...all, [key]: undefined }));
    this.api
      .update(key, {
        isEnabled: card.draft.isEnabled,
        primaryId: normalise(card.draft.primaryId) || null,
        secondaryValue: key === 'googleAds' ? normalise(card.draft.secondaryValue) || null : null,
      })
      .subscribe({
        next: (saved) => {
          this.integrations.update((items) => items.map((item) => (item.provider === key ? saved : item)));
          this.cancel(key);
          this.finishSaving(key);
          this.messages.update((all) => ({ ...all, [key]: { kind: 'ok', text: this.t('saved', { name: this.t(`name_${key}`) }) } }));
          this.api.audit().subscribe({ next: (audit) => this.audit.set(audit), error: () => undefined });
        },
        error: (error: HttpErrorResponse) => {
          this.finishSaving(key);
          const fields = this.fieldErrorsFrom(error);
          if (fields) {
            this.serverErrors.update((all) => ({ ...all, [key]: fields }));
          } else {
            this.messages.update((all) => ({ ...all, [key]: { kind: 'error', text: this.t('saveFailed', { name: this.t(`name_${key}`) }) } }));
          }
        },
      });
  }

  hasUnsavedChanges(): boolean {
    return this.cards().some((card) => card.dirty);
  }

  unsavedChangesMessage(): string {
    return 'Your changes to ad tracking have not been saved.';
  }

  @HostListener('window:beforeunload', ['$event'])
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsavedChanges()) {
      event.preventDefault();
    }
  }

  // The storefront (same origin) records local observations; pick up new ones when returning here.
  @HostListener('window:focus')
  protected refreshDiagnostics(): void {
    this.diagnostics.set(readTrackingDiagnostics());
  }

  eventKeys(key: TrackingProviderKey): TrackingTextKey[] {
    return EVENTS[key].map((name) => `ev_${key}_${name}` as TrackingTextKey);
  }

  links(key: TrackingProviderKey): Link[] {
    return LINKS[key];
  }

  stageLabel(health: ProviderHealth): string {
    return health.stage === 'enabled' ? this.t('stageEnabled') : health.stage === 'configured' ? this.t('stageConfigured') : this.t('stageNotConfigured');
  }

  scriptText(health: ProviderHealth): string {
    const when = health.scriptAt ? this.formatWhen(health.scriptAt) : '';
    switch (health.script) {
      case 'loaded':
        return this.t('scriptLoaded', { when });
      case 'error':
        return this.t('scriptError', { when });
      case 'requested':
        return this.t('scriptRequested');
      default:
        return this.t('scriptNotObserved');
    }
  }

  eventText(health: ProviderHealth): string {
    return health.event
      ? this.t('eventLast', { event: health.event.name, when: this.formatWhen(health.event.at), count: health.event.count })
      : this.t('eventNone');
  }

  sourceText(): string | null {
    const diagnostics = this.diagnostics();
    return diagnostics ? this.t('sourceNote', { source: this.t(`source_${diagnostics.configSource}`) }) : null;
  }

  auditText(entry: TrackingAuditEntry): string {
    const parts: string[] = [];
    if (entry.oldEnabled !== entry.newEnabled) parts.push(this.t(entry.newEnabled ? 'auditOn' : 'auditOff'));
    if (entry.oldPrimaryId !== entry.newPrimaryId) parts.push(this.t('auditId'));
    if (entry.oldSecondaryValue !== entry.newSecondaryValue) parts.push(this.t('auditLabel'));
    return parts.join(' · ');
  }

  who(value: string | null): string {
    return !value ? '' : value.startsWith('system:') ? this.t('auditInitial') : value;
  }

  formatWhen(value: string | number): string {
    const date = typeof value === 'number' ? new Date(value) : new Date(value);
    return new Intl.DateTimeFormat(this.language() === 'ar' ? 'ar-EG' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(date);
  }

  // -- internals ----------------------------------------------------------------------------------

  private patch(key: TrackingProviderKey, change: Partial<Draft>): void {
    const integration = this.integrations().find((item) => item.provider === key);
    if (!integration) return;
    const current = this.drafts()[key] ?? this.toDraft(integration);
    this.drafts.update((all) => ({ ...all, [key]: { ...current, ...change } }));
    this.serverErrors.update((all) => ({ ...all, [key]: undefined }));
    this.messages.update((all) => ({ ...all, [key]: undefined }));
  }

  private finishSaving(key: TrackingProviderKey): void {
    this.savingKeys.update((set) => {
      const next = new Set(set);
      next.delete(key);
      return next;
    });
  }

  private toDraft(integration: TrackingIntegration): Draft {
    return { isEnabled: integration.isEnabled, primaryId: integration.primaryId ?? '', secondaryValue: integration.secondaryValue ?? '' };
  }

  private isDirty(integration: TrackingIntegration, draft: Draft): boolean {
    return (
      draft.isEnabled !== integration.isEnabled ||
      normalise(draft.primaryId) !== normalise(integration.primaryId) ||
      (integration.provider === 'googleAds' && normalise(draft.secondaryValue) !== normalise(integration.secondaryValue))
    );
  }

  private idError(key: TrackingProviderKey, draft: Draft): string | null {
    const id = normalise(draft.primaryId);
    if (!id) return draft.isEnabled ? this.t('idRequired') : null;
    return isValidTrackingId[key](id) ? null : this.t('idInvalid');
  }

  private labelError(key: TrackingProviderKey, draft: Draft): string | null {
    const label = normalise(draft.secondaryValue);
    return key === 'googleAds' && label && !LABEL_FORMAT.test(label) ? this.t('labelInvalid') : null;
  }

  private fieldErrorsFrom(error: HttpErrorResponse): Record<string, string> | null {
    const errors = error.status === 400 ? (error.error as { errors?: Record<string, string[]> } | null)?.errors : null;
    if (!errors) return null;
    const result: Record<string, string> = {};
    for (const [field, messages] of Object.entries(errors)) {
      if (messages?.[0]) result[field.charAt(0).toLowerCase() + field.slice(1)] = messages[0];
    }
    return Object.keys(result).length ? result : null;
  }
}
