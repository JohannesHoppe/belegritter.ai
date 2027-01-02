import { Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import type { FindingRow, InvoiceRow } from '@protocol';
import { MatButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatProgressBar } from '@angular/material/progress-bar';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { ON_PHONE } from '../../phone/on-phone';
import { day, euro } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiCol, UiRowLead } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiPage } from '../../ui/page/ui-page';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';
import { ShowButtons } from '../viewer/show-buttons';
import { ShowButton } from '../viewer/show-button';
import { Binder } from './binder';
import { MonthReport } from './month-report';
import { Outlook } from './outlook';
import { TaxPlan } from './tax-plan';
import { SentenceSheet, type SentenceTopic } from '../shared/sentence-sheet';

type View = 'invoices' | 'outlook' | 'month' | 'findings' | 'binder' | 'taxes';

const KINDS: Record<FindingRow['kind'], string> = {
  contacts: 'Kontakt',
  duplicate: 'Doppelt',
  draft: 'Entwurf',
  unchecked: 'Ungeprüft',
  old: 'Lange offen',
};

/** Auskünfte, die nur lesen: Wer schuldet mir Geld, wie lief der Monat, was ist aufzuräumen? */
@Component({
  selector: 'app-reports',
  imports: [
    ShowButtons,
    MatButton,
    MatProgressBar,
    MatIcon,
    UiPage,
    UiDataList,
    UiCol,
    UiRowLead,
    ShowButton,
    JobButton,
    LoadError,
    MonthReport,
    Binder,
    Outlook,
    TaxPlan,
  ],
  templateUrl: './reports.html',
  styleUrl: './reports.scss',
})
export class ReportsPage {
  readonly books = inject(Books);
  readonly live = inject(Live);
  private readonly sheet = inject(UiSheet);
  readonly euro = euro;
  readonly day = day;

  readonly views: { key: View; label: string }[] = [
    { key: 'invoices', label: 'Rechnungen' },
    { key: 'outlook', label: 'Vorschau' },
    { key: 'month', label: 'Monat' },
    { key: 'findings', label: 'Bestand' },
    { key: 'binder', label: 'Mappe' },
    // Was hier steht, ändert der Nutzer am Rechner.
    ...(inject(ON_PHONE) ? [] : [{ key: 'taxes' as const, label: 'Steuern' }]),
  ];
  /** Die Übersicht führt mit `?ansicht=steuern` gleich zu den Terminen. */
  readonly view = signal<View>(
    inject(ActivatedRoute).snapshot.queryParamMap.get('ansicht') === 'steuern' && !inject(ON_PHONE)
      ? 'taxes'
      : 'invoices',
  );

  readonly invoices = computed(() => this.books.reports.value()?.invoices ?? []);
  readonly findings = computed(() => this.books.reports.value()?.findings);
  readonly total = computed(() => {
    const list = this.invoices();
    if (list.length === 0) return '';
    const cents = list.reduce((sum, i) => sum + i.openCents, 0);
    return `Zusammen offen: ${euro(cents)} aus ${plural(list.length, 'Rechnung', 'Rechnungen')}.`;
  });

  readonly track = (row: { id: string }) => row.id;
  readonly invoiceText = (i: InvoiceRow) =>
    [i.customer, i.number, i.due && day(i.due), euro(i.openCents)].filter(Boolean).join(' ');

  constructor() {
    this.books.needs('reports');
  }

  write(): void {
    const topic: SentenceTopic = {
      title: 'Rechnung oder Angebot',
      intro:
        'Schreib in einem Satz, wer was zu welchem Preis bekommt. Im Gespräch zeigt dir der Belegritter den Entwurf, bevor er ihn anlegt.',
      label: 'Dein Satz',
      placeholder: 'Rechnung an Autowerkstatt Beispiel über drei Stunden Beratung zu je 90 €.',
      ask: (text) => `Entwirf das: ${text}`,
    };
    this.sheet.open(SentenceSheet, topic, { width: '560px' });
  }

  late(invoice: InvoiceRow): { label: string; tone: string } {
    if (invoice.receivedCents)
      return { label: `${euro(invoice.receivedCents)} schon auf dem Konto`, tone: 'chip-accent' };
    return invoice.daysOverdue === 0
      ? { label: 'Nicht überfällig', tone: 'chip-muted' }
      : {
          label: `${plural(invoice.daysOverdue, 'Tag', 'Tage')} überfällig`,
          tone: 'chip-warn',
        };
  }

  kind(finding: FindingRow): string {
    return KINDS[finding.kind];
  }
}
