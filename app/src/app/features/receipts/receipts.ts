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
import { receiptState } from './receipt-states';

type View = 'open' | 'left' | 'done' | 'all';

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
  styles: '.number { white-space: nowrap; }',
})
export class ReceiptsPage {
  readonly books = inject(Books);
  /** Beim reinen Lesen steht hier, warum das Buchen gesperrt ist: Ein Tooltip fehlt am Touchgerät. */
  readonly subtitle = computed(() =>
    this.books.stage() === 'read'
      ? 'Buchen ist gesperrt, solange der Belegritter nur ansieht. Umschalten kannst du oben im Band.'
      : 'Neue Belege und alles, was der Belegritter gebucht hat. Tippe auf einen, um zu sehen, warum er so gebucht wird. Nach älteren fragst du im Gespräch.',
  );
  private readonly sheet = inject(UiSheet);

  readonly euro = euro;
  readonly day = day;
  private readonly own = computed(
    () =>
      (this.books.receipts.value() ?? []).filter((r) => r.state === 'left' && !r.finished).length,
  );
  /** Was der Nutzer selbst übernommen hat, ist nicht erledigt. Es steht für sich, damit es nicht untergeht. */
  readonly views = computed<{ key: View; label: string }[]>(() => [
    { key: 'open', label: 'Zu buchen' },
    ...(this.own() > 0 ? [{ key: 'left' as const, label: `Bei dir (${this.own()})` }] : []),
    { key: 'done', label: 'Gebucht' },
    { key: 'all', label: 'Alle' },
  ]);
  private readonly chosen = signal<View>('open');
  readonly view = computed(() =>
    this.chosen() === 'left' && this.own() === 0 ? 'open' : this.chosen(),
  );

  show(view: View): void {
    this.chosen.set(view);
  }

  readonly items = computed(() => {
    const view = this.view();
    return (this.books.receipts.value() ?? []).filter(
      (r) => view === 'all' || receiptState(r).view === view,
    );
  });

  readonly track = (r: ReceiptRow) => r.id;
  readonly searchText = (r: ReceiptRow) =>
    [
      r.supplier,
      r.number,
      day(r.date),
      r.foreign ?? euro(r.grossCents),
      ...r.shares.map((s) => s.category),
    ].join(' ');
  readonly categories = (r: ReceiptRow) =>
    [...new Set(r.shares.map((s) => s.category))].join(' + ') ||
    (r.state === 'booked' ? 'Selbst eingetragen' : 'Noch keine Kategorie');

  state(receipt: ReceiptRow): { label: string; chip: string } {
    return receiptState(receipt);
  }

  open(receipt: ReceiptRow): void {
    this.sheet.open(ReceiptSheet, receipt);
  }
}
