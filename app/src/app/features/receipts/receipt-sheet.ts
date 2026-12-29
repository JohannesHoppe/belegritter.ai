import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialogModule } from '@angular/material/dialog';
import { RouterLink } from '@angular/router';
import type { ReceiptRow } from '@protocol';
import { Live } from '../../data/live';
import { day, euro } from '../../shared/format';
import { UI_SHEET_DATA } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { Shares } from '../shared/shares';
import { ShowButton } from '../viewer/show-button';
import { Viewer } from '../viewer/viewer';
import { receiptState } from './receipt-states';

/** Ein Beleg im Ganzen: Angaben, Aufteilung und die Begründung. */
@Component({
  selector: 'app-receipt-sheet',
  imports: [
    RouterLink,
    MatButtonModule,
    MatDialogModule,
    MatIconModule,
    UiSheetFrame,
    Shares,
    ShowButton,
  ],
  template: `
    <ui-sheet-frame [title]="receipt.supplier">
      <div class="top">
        <app-show-button
          [large]="true"
          [what]="{ kind: 'document', id: receipt.id, label: receipt.supplier }"
        />
        <dl class="fact-list">
          <dt>Stand</dt>
          <dd>
            <span class="chip" [class]="state.chip">{{ state.label }}</span>
          </dd>
          <dt>Betrag</dt>
          <dd>{{ receipt.foreign ?? euro(receipt.grossCents) }}</dd>
          <dt>Datum</dt>
          <dd>{{ day(receipt.date) }}</dd>
          <dt>Nummer</dt>
          <dd>{{ receipt.number || 'unbekannt' }}</dd>
        </dl>
      </div>
      @if (receipt.shares.length > 0) {
        <h3 class="overline">Aufteilung</h3>
        <app-shares [shares]="receipt.shares" />
      }
      <h3 class="overline">Begründung</h3>
      <p data-testid="receipt-reason">{{ receipt.reason }}</p>
      <ng-container sheet-actions>
        <button type="button" matButton mat-dialog-close>Schließen</button>
        <button
          type="button"
          matButton="outlined"
          data-testid="receipt-show"
          (click)="viewer.open({ kind: 'document', id: receipt.id, label: receipt.supplier })"
        >
          Beleg ansehen
        </button>
        @if (receipt.state === 'question') {
          <a
            matButton="filled"
            routerLink="/rueckfragen"
            [queryParams]="{ beleg: receipt.id }"
            data-testid="receipt-question"
            mat-dialog-close
            ><mat-icon svgIcon="question" aria-hidden="true" />Frage beantworten</a
          >
        } @else if (state.view === 'open') {
          <button
            type="button"
            matButton="filled"
            data-testid="receipt-book"
            [disabled]="!!live.blocked('bookReceipts')"
            [attr.title]="live.blocked('bookReceipts') || null"
            [attr.aria-description]="live.blocked('bookReceipts') || null"
            mat-dialog-close
            (click)="live.start('bookReceipts', { receipt: receipt.id })"
          >
            Diesen Beleg buchen
          </button>
        }
      </ng-container>
    </ui-sheet-frame>
  `,
  styles: `
    .top {
      display: flex;
      flex-wrap: wrap;
      gap: 24px;
      align-items: flex-start;
    }

    .fact-list {
      align-items: center;
    }

    .overline {
      margin: 24px 0 8px;
    }
  `,
})
export class ReceiptSheet {
  readonly live = inject(Live);
  readonly viewer = inject(Viewer);
  readonly receipt = inject<ReceiptRow>(UI_SHEET_DATA);
  readonly state = receiptState(this.receipt);
  readonly euro = euro;
  readonly day = day;
}
