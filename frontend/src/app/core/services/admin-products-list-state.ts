import { Injectable } from '@angular/core';
import { Params } from '@angular/router';

/**
 * Remembers the product list's filters and page so the editor can return to the
 * same view, and carries a one-time confirmation message back to the list.
 */
@Injectable({ providedIn: 'root' })
export class AdminProductsListState {
  private lastQueryParams: Params = {};
  private flashMessage: string | null = null;

  get queryParams(): Params {
    return this.lastQueryParams;
  }

  rememberQuery(params: Params): void {
    this.lastQueryParams = { ...params };
  }

  setFlash(message: string): void {
    this.flashMessage = message;
  }

  takeFlash(): string | null {
    const message = this.flashMessage;
    this.flashMessage = null;
    return message;
  }
}
