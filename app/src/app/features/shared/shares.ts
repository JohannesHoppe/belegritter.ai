import { Component, input } from '@angular/core';
import type { Share } from '@protocol';
import { euro } from '../../shared/format';

/** Auf welche Kategorien sich ein Beleg verteilt. */
@Component({
  selector: 'app-shares',
  template: `
    <ul class="item-list">
      @for (share of shares(); track $index) {
        <li>
          <span class="category">{{ share.category }}</span>
          <span class="muted small">{{
            share.owed
              ? 'USt. schuldest du selbst'
              : share.lost
                ? share.taxPercent + ' % USt., bekommst du nicht zurück'
                : share.taxPercent + ' % USt.'
          }}</span>
          <strong>{{ euro(share.grossCents) }}</strong>
        </li>
      }
    </ul>
  `,
  styles: `
    li {
      display: flex;
      flex-wrap: wrap;
      align-items: baseline;
      gap: 4px 16px;
      padding: 12px 16px;
      background: var(--mat-sys-surface);
    }

    /* Reicht die Breite nicht, rutschen Steuersatz und Betrag in die nächste Zeile. */
    .category {
      flex: 1 1 auto;
    }

    strong {
      font-variant-numeric: tabular-nums;
    }
  `,
})
export class Shares {
  readonly shares = input.required<readonly Share[]>();
  readonly euro = euro;
}
