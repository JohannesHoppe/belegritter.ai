import { Component, computed, inject, signal } from '@angular/core';
import type { TransactionRow } from '@protocol';
import { Books } from '../../data/books';
import { day, euro } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiCol } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiPage } from '../../ui/page/ui-page';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';

/** Kontoumsätze mit dem, was Belegritter dazu meint. */
@Component({
  selector: 'app-transactions',
  imports: [UiPage, UiDataList, UiCol, JobButton, LoadError],
  templateUrl: './transactions.html',
  styleUrl: './transactions.scss',
})
export class TransactionsPage {
  readonly books = inject(Books);
  readonly euro = euro;
  readonly day = day;
  readonly onlyOpen = signal(true);

  readonly items = computed(() => {
    const all = this.books.transactions.value() ?? [];
    return this.onlyOpen() ? all.filter((t) => t.state !== 'assigned') : all;
  });
  readonly subtitle = computed(() => {
    // Der Grund steht hier, weil ein Tooltip am Touchgerät fehlt.
    if (this.books.stage() === 'read') {
      return 'Verknüpfen ist gesperrt, solange Belegritter bei deinen Daten nur lesen darf.';
    }
    const sure = (this.books.transactions.value() ?? []).filter(
      (t) => t.state !== 'assigned' && t.match?.sure,
    ).length;
    return sure === 0
      ? 'Zahlungen auf deinen Konten und die Belege, die dazu passen.'
      : `${plural(sure, 'Zahlung passt', 'Zahlungen passen')} eindeutig zu einem Beleg.`;
  });

  readonly track = (t: TransactionRow) => t.id;
  readonly searchFields = ['name', 'purpose', 'account'];

  chip(t: TransactionRow): { label: string; tone: string } {
    if (t.state === 'assigned') return { label: 'Verknüpft', tone: 'chip-muted' };
    if (t.match?.sure) return { label: 'Eindeutig', tone: 'chip-accent' };
    return t.state === 'suggested'
      ? { label: 'Vorschlag', tone: 'chip-warn' }
      : { label: 'Offen', tone: '' };
  }
}
