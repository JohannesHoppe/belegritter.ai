import { Component, computed, inject, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { Overview } from '@protocol';
import { Api } from '../data/api';
import { JobButton } from '../features/shared/job-button';

/** Steht in der letzten Testwoche über jeder Seite, und danach, bis ein Abo bezahlt ist. */
@Component({
  selector: 'app-subscription-bar',
  imports: [JobButton, MatButton, MatIconModule],
  template: `
    <mat-icon class="icon-18" svgIcon="info" aria-hidden="true" />
    <span data-testid="subscription-text">{{ info().text }}</span>
    @for (offer of offers(); track offer.id) {
      <a
        [matButton]="offer.id === 'month' ? 'filled' : 'outlined'"
        [href]="offer.url"
        target="_blank"
        rel="noopener noreferrer"
        [attr.data-testid]="'subscription-' + offer.id"
        (click)="order()"
        >{{ offer.text }}<mat-icon iconPositionEnd svgIcon="open_in_new" aria-hidden="true"
      /></a>
    }
    @if (info().ordered) {
      <app-job-button job="checkSubscription" />
    }
  `,
  host: { class: 'notice-bar notice-bar-info', role: 'status', 'data-testid': 'subscription' },
})
export class SubscriptionBar {
  readonly #api = inject(Api);
  readonly info = input.required<NonNullable<Overview['subscription']>>();

  readonly offers = computed(() => [
    { id: 'month', url: this.info().month, text: '9 € im Monat zzgl. USt.' },
    { id: 'year', url: this.info().year, text: '90 € im Jahr zzgl. USt.' },
  ]);

  /** Der Link öffnet die Bezahlseite. Ab jetzt lohnt es sich nachzufragen, ob bezahlt ist. */
  order(): void {
    this.#api.ordered().subscribe();
  }
}
