import { Component, computed, inject, linkedSignal, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { euro, monthName } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiToast } from '../../ui/toast/ui-toast';
import { JobButton } from '../shared/job-button';

/** Wie lief der Monat, und was sollte ich zurücklegen? Eine Schätzung, und das steht dabei. */
@Component({
  selector: 'app-month-report',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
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
  readonly euro = euro;
  readonly monthName = monthName;
  readonly plural = plural;

  readonly months = computed(() => this.books.reports.value()?.months ?? []);
  readonly report = computed(() => this.books.reports.value()?.month);
  /** Bleibt beim Nachladen stehen, solange es den Monat noch gibt. */
  readonly month = linkedSignal<string[], string | undefined>({
    source: this.months,
    computation: (months, previous) =>
      previous?.value && months.includes(previous.value) ? previous.value : months[0],
  });

  readonly percent = new FormControl<number | null>(
    this.books.reports.value()?.month?.incomeTaxPercent ?? null,
    [Validators.min(0), Validators.max(99), Validators.pattern(/^\d*$/)],
  );
  readonly saving = signal(false);

  readonly ignored = computed(() => {
    const ignored = this.report()?.ignored;
    if (!ignored) return '';
    const parts = [
      ignored.unchecked ? `${ignored.unchecked} ungeprüft` : '',
      ignored.draft ? `${ignored.draft} im Entwurf` : '',
      ignored.voided ? `${ignored.voided} storniert` : '',
    ].filter(Boolean);
    return parts.length ? `Nicht mitgezählt: ${parts.join(', ')}.` : '';
  });

  async setPercent(event: Event): Promise<void> {
    event.preventDefault();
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
