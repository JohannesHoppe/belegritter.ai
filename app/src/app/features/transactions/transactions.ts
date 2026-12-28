import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { Router, RouterLink } from '@angular/router';
import type { TransactionRow } from '@protocol';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { day, euro } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiCol, UiRowActions } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiToast } from '../../ui/toast/ui-toast';
import { UiPage } from '../../ui/page/ui-page';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';
import { ShowButton } from '../viewer/show-button';
import { PaypalCard } from './paypal-card';

type View = 'open' | 'missing' | 'all';

const CONFIRM: Record<NonNullable<TransactionRow['confirm']>, string> = {
  link: 'Verknüpfen',
  partial: 'Als Teilzahlung verknüpfen',
  discount: 'Mit Skonto verknüpfen',
  dunning: 'Mit Mahngebühr verknüpfen',
  private: 'Als privat buchen',
  transit: 'Als Umbuchung buchen',
};

/** Kontoumsätze mit dem, was Belegritter dazu meint. */
@Component({
  selector: 'app-transactions',
  imports: [
    RouterLink,
    UiPage,
    UiDataList,
    UiCol,
    UiRowActions,
    ShowButton,
    MatButton,
    JobButton,
    LoadError,
    PaypalCard,
  ],
  templateUrl: './transactions.html',
  styleUrl: './transactions.scss',
})
export class TransactionsPage {
  readonly books = inject(Books);
  readonly live = inject(Live);
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly toast = inject(UiToast);
  readonly asking = signal(false);
  readonly euro = euro;
  readonly day = day;
  readonly views: { key: View; label: string }[] = [
    { key: 'open', label: 'Offen' },
    { key: 'missing', label: 'Beleg fehlt' },
    { key: 'all', label: 'Alle' },
  ];
  readonly view = signal<View>('open');
  /** Nur wenn es feststeht. Beim ersten Start weiß es noch niemand. */
  readonly signedOut = computed(() => this.books.overview.value()?.signedIn === false);

  readonly unread = computed(() => this.books.overview.value()?.transactionsRead === false);

  readonly emptyTitle = computed(() => {
    if (this.unread()) return 'Umsätze noch nicht geholt.';
    return this.view() === 'missing'
      ? 'Zu keiner Abbuchung fehlt ein Beleg.'
      : 'Kein Umsatz offen.';
  });

  readonly items = computed(() => {
    const all = this.books.transactions.value() ?? [];
    const view = this.view();
    return all.filter(
      (t) => view === 'all' || (view === 'missing' ? t.missing : t.state !== 'assigned'),
    );
  });
  readonly subtitle = computed(() => {
    if (this.signedOut()) {
      return 'Deine Anmeldung bei Lexware ist abgelaufen. Melde dich wieder an, dann geht es weiter.';
    }
    // Der Grund steht hier, weil ein Tooltip am Touchgerät fehlt.
    if (this.books.stage() === 'read') {
      return 'Verknüpfen ist gesperrt, solange der Belegritter nur ansieht. Umschalten kannst du oben im Band.';
    }
    const sure = (this.books.transactions.value() ?? []).filter(
      (t) => t.state !== 'assigned' && t.match?.sure,
    ).length;
    return sure === 0
      ? 'Zahlungen auf deinen Konten und die Belege, die dazu passen.'
      : `${plural(sure, 'Zahlung ist', 'Zahlungen sind')} eindeutig, der Rest braucht dich.`;
  });

  readonly track = (t: TransactionRow) => t.id;
  readonly searchText = (t: TransactionRow) =>
    [t.name, t.purpose, t.account, day(t.date), euro(t.cents)].join(' ');

  readonly confirmLabel = (t: TransactionRow) => CONFIRM[t.confirm ?? 'link'];

  /** Danach verschwindet die Zeile aus „Offen“. Ohne Meldung sähe man nicht, was geschah, und fände das Lösen nicht. */
  async settle(t: TransactionRow, done: Promise<boolean>, asPrivate: boolean): Promise<void> {
    if (!(await done)) return;
    const what = asPrivate ? 'ist als privat gebucht' : 'ist zugeordnet';
    this.toast
      .show(`${t.name}, ${euro(t.cents)}, ${what}.`, {
        kind: 'success',
        action: 'Rückgängig',
        duration: 10_000,
      })
      .onAction()
      .subscribe(() => void this.askInChat('release', t));
  }

  /** Im Gespräch steht vor dem Ja, was dann geschieht. */
  async askInChat(press: 'release' | 'fromCash', { id }: TransactionRow): Promise<void> {
    if (this.asking()) return;
    this.asking.set(true);
    try {
      await firstValueFrom(this.api.press({ press, transaction: id }));
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.asking.set(false);
    }
  }

  chip(t: TransactionRow): { label: string; tone: string } {
    if (t.state === 'assigned') return { label: 'Erledigt', tone: 'chip-done' };
    if (t.missing) return { label: 'Beleg fehlt', tone: 'chip-warn' };
    if (t.confirm === 'partial') return { label: 'Teilzahlung?', tone: 'chip-warn' };
    if (t.confirm === 'private') return { label: 'Privat?', tone: 'chip-warn' };
    if (t.confirm === 'transit') return { label: 'Umbuchung?', tone: 'chip-warn' };
    if (t.match?.sure) return { label: 'Eindeutig', tone: 'chip-accent' };
    return t.state === 'suggested'
      ? { label: 'Vorschlag', tone: 'chip-warn' }
      : { label: 'Offen', tone: '' };
  }
}
