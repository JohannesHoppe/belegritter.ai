import { Component, computed, inject, signal } from '@angular/core';
import type { ReceiptRow } from '@protocol';
import { Books } from '../../data/books';
import { day, euro } from '../../shared/format';
import { UiCol, UiRowLead } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiPage } from '../../ui/page/ui-page';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';
import { ShowButton } from '../viewer/show-button';
import { InboxCard } from './inbox-card';
import { AmazonCard } from './amazon-card';
import { MailCard } from './mail-card';
import { ReceiptSheet } from './receipt-sheet';
import { RECEIPT_STATES } from './receipt-states';

type View = 'open' | 'done' | 'all';

/** Alle Belege, die Belegritter kennt, mit Stand und Aufteilung. */
@Component({
  selector: 'app-receipts',
  imports: [
    UiPage,
    UiDataList,
    UiCol,
    UiRowLead,
    ShowButton,
    JobButton,
    LoadError,
    InboxCard,
    MailCard,
    AmazonCard,
  ],
  templateUrl: './receipts.html',
})
export class ReceiptsPage {
  readonly books = inject(Books);
  /** Beim reinen Lesen steht hier, warum das Buchen gesperrt ist: Ein Tooltip fehlt am Touchgerät. */
  readonly subtitle = computed(() =>
    this.books.stage() === 'read'
      ? 'Buchen ist gesperrt, solange der Belegritter nur ansieht. Umschalten kannst du oben im Band.'
      : 'Tippe auf einen Beleg, um zu sehen, wie und warum er so gebucht wird.',
  );
  private readonly sheet = inject(UiSheet);

  readonly euro = euro;
  readonly day = day;
  readonly views: { key: View; label: string }[] = [
    { key: 'open', label: 'Offen' },
    { key: 'done', label: 'Erledigt' },
    { key: 'all', label: 'Alle' },
  ];
  readonly view = signal<View>('open');

  readonly items = computed(() => {
    const view = this.view();
    return (this.books.receipts.value() ?? []).filter(
      (r) => view === 'all' || RECEIPT_STATES[r.state].done === (view === 'done'),
    );
  });

  readonly track = (r: ReceiptRow) => r.id;
  readonly searchText = (r: ReceiptRow) =>
    [
      r.supplier,
      r.number,
      day(r.date),
      euro(r.grossCents),
      ...r.shares.map((s) => s.category),
    ].join(' ');
  readonly categories = (r: ReceiptRow) =>
    r.shares.map((s) => s.category).join(' + ') || 'Noch keine Kategorie';

  state(receipt: ReceiptRow): { label: string; chip: string } {
    return RECEIPT_STATES[receipt.state];
  }

  open(receipt: ReceiptRow): void {
    this.sheet.open(ReceiptSheet, receipt);
  }
}
