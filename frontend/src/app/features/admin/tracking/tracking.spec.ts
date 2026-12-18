import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { apiConfig } from '../../../core/config/api.config';
import { TrackingIntegration } from '../../../core/services/admin-tracking';
import { AdminTrackingComponent } from './tracking';

const row = (provider: TrackingIntegration['provider'], over: Partial<TrackingIntegration> = {}): TrackingIntegration => ({
  provider,
  isEnabled: false,
  primaryId: null,
  secondaryValue: null,
  isConfigured: false,
  updatedAt: '2026-12-18T10:00:00Z',
  updatedBy: null,
  ...over,
});

const initial = (): TrackingIntegration[] => [
  row('metaPixel', { isEnabled: true, primaryId: '1474533898197209', isConfigured: true, updatedBy: 'system: migration (previous site configuration)' }),
  row('ga4'),
  row('gtm'),
  row('googleAds'),
];

describe('AdminTrackingComponent', () => {
  let http: HttpTestingController;
  let fixture: ComponentFixture<AdminTrackingComponent>;

  const flushLoad = (items = initial()) => {
    http.expectOne(apiConfig.adminTracking).flush(items);
    http.expectOne((req) => req.url === `${apiConfig.adminTracking}/audit`).flush([]);
    fixture.detectChanges();
  };

  const el = () => fixture.nativeElement as HTMLElement;
  const card = (provider: string) => el().querySelector<HTMLFormElement>(`form[data-provider="${provider}"]`)!;
  const type = (input: HTMLInputElement, value: string) => {
    input.value = value;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  };
  const toggle = (provider: string, on: boolean) => {
    const box = card(provider).querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    box.checked = on;
    box.dispatchEvent(new Event('change'));
    fixture.detectChanges();
  };
  const saveButton = (provider: string) => card(provider).querySelector<HTMLButtonElement>('button[type="submit"]')!;

  beforeEach(() => {
    TestBed.configureTestingModule({ imports: [AdminTrackingComponent], providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()] });
    http = TestBed.inject(HttpTestingController);
    localStorage.clear();
    fixture = TestBed.createComponent(AdminTrackingComponent);
    fixture.detectChanges();
  });

  afterEach(() => http.verify());

  it('shows a loading state, then the four integrations from the saved configuration', () => {
    expect(el().textContent).toContain('Loading tracking settings');
    flushLoad();
    expect(el().querySelectorAll('form[data-provider]')).toHaveLength(4);
    expect(el().querySelector('.trk-summary')?.textContent).toContain('1 of 4 on');
    const meta = card('metaPixel').querySelector<HTMLInputElement>('input[type="text"]')!;
    expect(meta.value).toBe('1474533898197209');
    expect(card('metaPixel').querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(true);
    expect(card('ga4').querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
  });

  it('shows an error with a retry when the settings cannot be loaded', () => {
    http.expectOne((req) => req.url === `${apiConfig.adminTracking}/audit`).flush([]);
    http.expectOne(apiConfig.adminTracking).flush('no', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el().querySelector('[role="alert"]')?.textContent).toContain('could not be loaded');
    (Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.includes('Try again')) as HTMLButtonElement).click();
    flushLoad();
    expect(el().querySelectorAll('form[data-provider]')).toHaveLength(4);
  });

  it('still shows the settings when only the change history fails to load', () => {
    http.expectOne(apiConfig.adminTracking).flush(initial());
    http.expectOne((req) => req.url === `${apiConfig.adminTracking}/audit`).flush('no', { status: 500, statusText: 'Server Error' });
    fixture.detectChanges();
    expect(el().querySelectorAll('form[data-provider]')).toHaveLength(4);
    expect(el().textContent).toContain('No changes recorded yet');
  });

  it('keeps Save disabled until something changes, and tracks unsaved changes', () => {
    flushLoad();
    expect(saveButton('ga4').disabled).toBe(true);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
    type(card('ga4').querySelector<HTMLInputElement>('input[type="text"]')!, 'G-ABC123XYZ9');
    expect(saveButton('ga4').disabled).toBe(false);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    expect(card('ga4').textContent).toContain('Unsaved changes');
  });

  it('rejects a wrongly formatted ID before any request is made', () => {
    flushLoad();
    type(card('metaPixel').querySelector<HTMLInputElement>('input[type="text"]')!, 'not-a-pixel');
    expect(card('metaPixel').textContent).toContain('not in the expected format');
    expect(saveButton('metaPixel').disabled).toBe(true);
  });

  it('will not switch an integration on without an ID', () => {
    flushLoad();
    toggle('gtm', true);
    expect(card('gtm').textContent).toContain('Enter the ID before switching this on');
    expect(saveButton('gtm').disabled).toBe(true);
  });

  it('saves a change, updates the summary and clears the unsaved state', () => {
    flushLoad();
    toggle('ga4', true);
    type(card('ga4').querySelector<HTMLInputElement>('input[type="text"]')!, 'G-ABC123XYZ9');
    saveButton('ga4').click();
    const put = http.expectOne(`${apiConfig.adminTracking}/ga4`);
    expect(put.request.method).toBe('PUT');
    expect(put.request.body).toEqual({ isEnabled: true, primaryId: 'G-ABC123XYZ9', secondaryValue: null });
    put.flush(row('ga4', { isEnabled: true, primaryId: 'G-ABC123XYZ9', isConfigured: true, updatedBy: 'boss@example.test' }));
    http.expectOne((req) => req.url === `${apiConfig.adminTracking}/audit`).flush([]);
    fixture.detectChanges();
    expect(el().querySelector('.trk-summary')?.textContent).toContain('2 of 4 on');
    expect(card('ga4').textContent).toContain('Google Analytics 4 saved');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });

  it('sends the Google Ads label only for Google Ads', () => {
    flushLoad();
    toggle('googleAds', true);
    const inputs = card('googleAds').querySelectorAll<HTMLInputElement>('input[type="text"]');
    type(inputs[0], 'AW-1234567890');
    type(inputs[1], 'AbC-123_xyz');
    saveButton('googleAds').click();
    const put = http.expectOne(`${apiConfig.adminTracking}/googleAds`);
    expect(put.request.body).toEqual({ isEnabled: true, primaryId: 'AW-1234567890', secondaryValue: 'AbC-123_xyz' });
    put.flush(row('googleAds'), { status: 500, statusText: 'x' });
  });

  it('keeps the edits and explains when saving fails on the network', () => {
    flushLoad();
    type(card('gtm').querySelector<HTMLInputElement>('input[type="text"]')!, 'GTM-ABC123');
    saveButton('gtm').click();
    http.expectOne(`${apiConfig.adminTracking}/gtm`).error(new ProgressEvent('error'));
    fixture.detectChanges();
    expect(card('gtm').textContent).toContain('Could not save Google Tag Manager');
    expect(card('gtm').querySelector<HTMLInputElement>('input[type="text"]')!.value).toBe('GTM-ABC123');
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(true);
    expect(saveButton('gtm').disabled).toBe(false);
  });

  it('shows the server validation message under the field', () => {
    flushLoad();
    type(card('gtm').querySelector<HTMLInputElement>('input[type="text"]')!, 'GTM-ABC123');
    saveButton('gtm').click();
    http.expectOne(`${apiConfig.adminTracking}/gtm`).flush({ errors: { primaryId: ['The server did not accept this ID.'] } }, { status: 400, statusText: 'Bad Request' });
    fixture.detectChanges();
    expect(card('gtm').textContent).toContain('The server did not accept this ID.');
  });

  it('cancel restores the saved values', () => {
    flushLoad();
    toggle('ga4', true);
    type(card('ga4').querySelector<HTMLInputElement>('input[type="text"]')!, 'G-ABC123XYZ9');
    (Array.from(card('ga4').querySelectorAll('button')).find((b) => b.textContent?.includes('Cancel')) as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(card('ga4').querySelector<HTMLInputElement>('input[type="text"]')!.value).toBe('');
    expect(card('ga4').querySelector<HTMLInputElement>('input[type="checkbox"]')!.checked).toBe(false);
    expect(fixture.componentInstance.hasUnsavedChanges()).toBe(false);
  });

  it('switches to Arabic with right-to-left layout and back', () => {
    flushLoad();
    const page = el().querySelector<HTMLElement>('section.trk')!;
    expect(page.getAttribute('dir')).toBe('ltr');
    (Array.from(el().querySelectorAll('.trk-lang button')).find((b) => b.getAttribute('lang') === 'ar') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.getAttribute('dir')).toBe('rtl');
    expect(page.getAttribute('lang')).toBe('ar');
    expect(el().querySelector('h1')?.textContent).toContain('تتبع الإعلانات');
    expect(card('metaPixel').querySelector('input[type="text"]')?.getAttribute('dir')).toBe('ltr');
    (Array.from(el().querySelectorAll('.trk-lang button')).find((b) => b.getAttribute('lang') === 'en') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(page.getAttribute('dir')).toBe('ltr');
  });

  it('never claims a provider verified anything; local observations are labelled as such', () => {
    localStorage.setItem(
      'rh.tracking.diag.v1',
      JSON.stringify({ updatedAt: 1, configSource: 'api', providers: { metaPixel: { id: '1474533898197209', script: 'loaded', scriptAt: 1_000, lastEvent: 'PageView', lastEventAt: 2_000, events: 4 } } }),
    );
    flushLoad();
    const rowText = el().querySelector('tr[data-health="metaPixel"]')!.textContent!;
    expect(rowText).toContain('Loaded');
    expect(rowText).toContain('PageView');
    expect(rowText).toContain('Not verified');
    expect(el().textContent).not.toMatch(/provider verified:\s*yes/i);
    expect(rowText).toContain('Meta Events Manager');
  });

  it('shows a blocked script as an error, not as success', () => {
    localStorage.setItem(
      'rh.tracking.diag.v1',
      JSON.stringify({ updatedAt: 1, configSource: 'default', providers: { metaPixel: { id: '1474533898197209', script: 'error', scriptAt: 1_000 } } }),
    );
    flushLoad();
    expect(el().querySelector('tr[data-health="metaPixel"]')!.textContent).toContain('Failed to load');
    expect(el().textContent).toContain('built-in fallback');
  });

  it('documents the Meta events and states there is no Purchase event', () => {
    flushLoad();
    const text = card('metaPixel').textContent!;
    for (const name of ['PageView', 'ViewContent', 'AddToCart', 'Contact']) expect(text).toContain(name);
    expect(el().textContent).toContain('no Purchase event');
  });

  it('exposes labelled controls: every input has a label, switches have a role', () => {
    flushLoad();
    for (const input of Array.from(el().querySelectorAll<HTMLInputElement>('input[type="text"]'))) {
      expect(el().querySelector(`label[for="${input.id}"]`), input.id).not.toBeNull();
    }
    for (const box of Array.from(el().querySelectorAll<HTMLInputElement>('input[type="checkbox"]'))) {
      expect(box.getAttribute('role')).toBe('switch');
      expect(box.closest('label')?.textContent?.trim().length).toBeGreaterThan(0);
    }
  });
});
