import { Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import type { TodoRow } from '@protocol';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { euro, monthName } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiToast } from '../../ui/toast/ui-toast';
import { JobButton } from '../shared/job-button';

const shownItems = 4;
const receipts = { to: '/belege', label: 'Zu den Belegen' };
const transactions = { to: '/umsaetze', label: 'Zu den Umsätzen' };
/** Wo sich etwas erledigen lässt. Der Rest geht nur in Lexware oder beim Lieferanten. */
const links: Partial<Record<TodoRow['kind'], { to: string; label: string }>> = {
  unchecked: receipts,
  undated: receipts,
  open: transactions,
  unread: transactions,
};

/** Wie lief der Monat, und was sollte ich zurücklegen? Eine Schätzung, und das steht dabei. */
@Component({
  selector: 'app-month-report',
  imports: [
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
    JobButton,
  ],
  templateUrl: './month-report.html',
  styleUrl: './month-report.scss',
})
export class MonthReport {
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  readonly books = inject(Books);
  readonly live = inject(Live);
  readonly euro = euro;
  readonly monthName = monthName;
  readonly plural = plural;

  readonly months = computed(() => this.books.reports.value()?.months ?? []);
  readonly report = computed(() => this.books.reports.value()?.month);
  /** Beginnt mit dem Monat, dessen Bericht dasteht, und bleibt beim Nachladen stehen. */
  readonly month = linkedSignal<string[], string | undefined>({
    source: this.months,
    computation: (months, previous) =>
      [previous?.value, this.report()?.month].find((m) => m && months.includes(m)) ?? months[0],
  });

  readonly percent = new FormControl<number | null>(null, [
    Validators.min(0),
    Validators.max(99),
    Validators.pattern(/^\d*$/),
  ]);
  readonly saving = signal(false);
  readonly asking = this.live.asking;

  /** Fehlen die Ladeneinnahmen, wäre jede Schätzung falsch. */
  readonly withoutTakings = computed(() =>
    (this.report()?.todos ?? []).some((t) => t.kind === 'takings'),
  );
  readonly todos = computed(() =>
    (this.report()?.todos ?? []).map((t) => {
      const more = t.items.length - shownItems;
      const examples = t.items.slice(0, shownItems).join('; ');
      return {
        ...t,
        examples: more > 0 ? `${examples} und ${more} weitere` : examples,
      };
    }),
  );
  /** Jedes Ziel einmal, auch wenn sich mehrere Punkte auf derselben Seite erledigen lassen. */
  readonly ways = computed(() => [
    ...new Set((this.report()?.todos ?? []).flatMap((t) => links[t.kind] ?? [])),
  ]);

  constructor() {
    // Der Bericht kann nach der Seite kommen. Was der Nutzer gerade tippt, bleibt stehen.
    effect(() => {
      const saved = this.report()?.incomeTaxPercent;
      if (saved !== undefined && this.percent.pristine) this.percent.setValue(saved);
    });
  }

  /** Der gewählte Monat, solange der Bericht noch einen anderen zeigt. */
  readonly otherMonth = computed(() => {
    const month = this.month();
    return month && month !== this.report()?.month ? month : undefined;
  });
  readonly vatAmount = computed(() => Math.abs(this.report()?.vatCents ?? 0));

  exportMonth(month: string): Promise<void> {
    return this.live.askInChat({ press: 'exportMonth', month });
  }

  async setPercent(event: Event): Promise<void> {
    event.preventDefault();
    this.percent.markAsTouched();
    if (this.percent.invalid || this.saving()) return;
    this.saving.set(true);
    try {
      await firstValueFrom(this.api.setTaxShare(this.percent.value));
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.saving.set(false);
    }
  }
}
