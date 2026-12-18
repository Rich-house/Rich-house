import { HttpClient } from '@angular/common/http';
import { Injectable, inject } from '@angular/core';
import { Observable } from 'rxjs';
import { apiConfig } from '../config/api.config';
import { TrackingProviderKey } from '../marketing/tracking-runtime';

/** One integration as stored: public identifiers only, never a secret. */
export interface TrackingIntegration {
  provider: TrackingProviderKey;
  isEnabled: boolean;
  primaryId: string | null;
  secondaryValue: string | null;
  isConfigured: boolean;
  updatedAt: string;
  updatedBy: string | null;
}

export interface TrackingUpdate {
  isEnabled: boolean;
  primaryId: string | null;
  secondaryValue: string | null;
}

export interface TrackingAuditEntry {
  id: number;
  provider: TrackingProviderKey;
  oldEnabled: boolean;
  newEnabled: boolean;
  oldPrimaryId: string | null;
  newPrimaryId: string | null;
  oldSecondaryValue: string | null;
  newSecondaryValue: string | null;
  changedBy: string;
  changedAt: string;
}

@Injectable({ providedIn: 'root' })
export class AdminTrackingService {
  private readonly http = inject(HttpClient);

  list(): Observable<TrackingIntegration[]> {
    return this.http.get<TrackingIntegration[]>(apiConfig.adminTracking);
  }

  update(provider: TrackingProviderKey, body: TrackingUpdate): Observable<TrackingIntegration> {
    return this.http.put<TrackingIntegration>(`${apiConfig.adminTracking}/${provider}`, body);
  }

  audit(take = 12): Observable<TrackingAuditEntry[]> {
    return this.http.get<TrackingAuditEntry[]>(`${apiConfig.adminTracking}/audit`, { params: { take } });
  }
}
