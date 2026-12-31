import { Component, computed, inject } from '@angular/core';
import type { CostRow } from '@protocol';
import { Books } from '../../data/books';
import { day, euro } from '../../shared/format';
import { JobButton } from '../shared/job-button';

const OFTEN: Record<CostRow['every'], string> = {
  1: 'jeden Monat',
  3: 'alle drei Monate',
  6: 'alle sechs Monate',
  12: 'einmal im Jahr',
};

/** Wie lange das Geld auf dem Konto reicht und was regelmäßig davon abgeht. */
@Component({
  selector: 'app-outlook',
  imports: [JobButton],
  templateUrl: './outlook.html',
  styleUrl: './month-report.scss',
})
export class Outlook {
  readonly books = inject(Books);
  readonly euro = euro;
  readonly day = day;
  readonly outlook = computed(() => this.books.reports.value()?.outlook);
  readonly practice = computed(() => this.books.overview.value()?.stage === 'practice');

  readonly title = computed(() => {
    const o = this.outlook();
    if (!o?.money || (!o.until && !o.beyond)) return 'Wie lange reicht dein Geld?';
    if (o.beyond) return 'Dein Geld reicht länger als ein Jahr';
    return o.until && o.until >= o.money.day
      ? `Dein Geld reicht bis zum ${day(o.until)}`
      : 'Dein Geld reicht gerade nicht für alles, was fällig ist';
  });

  often(cost: CostRow): string {
    return OFTEN[cost.every];
  }
}
