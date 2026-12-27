import { Component, inject, input } from '@angular/core';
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
    <a
      matButton="filled"
      [href]="info().url"
      target="_blank"
      rel="noopener noreferrer"
      data-testid="subscription-order"
      (click)="order()"
      >Abo abschließen</a
    >
    @if (info().ordered) {
      <app-job-button job="checkSubscription" />
    }
  `,
  styleUrl: './subscription-bar.scss',
  host: { role: 'status', 'data-testid': 'subscription' },
})
export class SubscriptionBar {
  readonly #api = inject(Api);
  readonly info = input.required<NonNullable<Overview['subscription']>>();

  /** Der Link öffnet die Bezahlseite. Ab jetzt lohnt es sich nachzufragen, ob bezahlt ist. */
  order(): void {
    this.#api.ordered().subscribe();
  }
}
