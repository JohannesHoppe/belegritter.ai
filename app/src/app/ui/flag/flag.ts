import { Component, input } from '@angular/core';

/** Eine kleine Landesflagge neben dem Namen des Landes. Gezeichnet, weil Windows Flaggen-Emojis nur als Buchstaben zeigt. */
@Component({
  selector: 'ui-flag',
  template: `
    <svg viewBox="0 0 39 26" aria-hidden="true" [attr.data-country]="country()">
      @switch (country()) {
        @case ('de') {
          <path d="M0 0h39v9H0z" />
          <path fill="#d00" d="M0 8.67h39v8.67H0z" />
          <path fill="#ffce00" d="M0 17.33h39V26H0z" />
        }
        @case ('fr') {
          <path fill="#fff" d="M0 0h39v26H0z" />
          <path fill="#000091" d="M0 0h13v26H0z" />
          <path fill="#e1000f" d="M26 0h13v26H26z" />
        }
        @case ('us') {
          <path fill="#fff" d="M0 0h39v26H0z" />
          <path
            stroke="#b31942"
            stroke-width="2"
            d="M0 1h39M0 5h39M0 9h39M0 13h39M0 17h39M0 21h39M0 25h39"
          />
          <path fill="#0a3161" d="M0 0h17v14H0z" />
          <path
            stroke="#fff"
            stroke-width="1.8"
            stroke-linecap="round"
            stroke-dasharray="0 4"
            d="M2.5 2.5h13M4.5 5.5h9M2.5 8.5h13M4.5 11.5h9"
          />
        }
      }
    </svg>
  `,
  styles: `
    svg {
      display: block;
      width: 18px;
      height: 12px;
      border-radius: 2px;
      box-shadow: 0 0 0 1px var(--mat-sys-outline-variant);
    }
  `,
})
export class Flag {
  readonly country = input.required<'de' | 'fr' | 'us'>();
}
