import { Component, input } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { JobButton } from '../features/shared/job-button';

/** Steht über jeder Seite, bis die passende Version von Lexware Office gebucht ist. Schließen lässt sie sich nicht. */
@Component({
  selector: 'app-tariff-bar',
  imports: [JobButton, MatButton, MatIconModule],
  template: `
    <mat-icon class="icon-18" svgIcon="warning" aria-hidden="true" />
    <span data-testid="tariff-text">{{ text() }}</span>
    <a
      matButton="filled"
      href="https://app.lexware.de/subscription/contracts/account"
      target="_blank"
      rel="noopener noreferrer"
      data-testid="tariff-change"
      >Version wechseln<mat-icon iconPositionEnd svgIcon="open_in_new" aria-hidden="true"
    /></a>
    <app-job-button job="checkTariff" />
  `,
  host: { class: 'notice-bar notice-bar-error', role: 'alert', 'data-testid': 'tariff' },
})
export class TariffBar {
  readonly text = input.required<string>();
}
