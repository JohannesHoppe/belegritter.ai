import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { TaxInfo, TaxRate, VatFiler } from '@protocol';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { UiToast } from '../../ui/toast/ui-toast';

type Tax = TaxRate['tax'];
interface Field {
  day: FormControl<string>;
  amount: FormControl<string>;
  paid: FormControl<boolean>;
  /** Der Termin ist vorbei, und eine Zahlung dazu ist nicht bekannt. */
  askPaid: boolean;
  note: string;
}

const AMOUNT = /^\s*(\d{1,3}(\.\d{3})+|\d+)(,\d{1,2})?\s*€?\s*$/;
const NOTES = { paid: 'Bezahlt', late: 'Überfällig', unknown: '', open: '' };

/** „1.250,50“ als ganze Cent, ein leeres Feld als 0. */
function centsOf(text: string): number {
  const [euros = '', cents = ''] = text.replace(/[.\s€]/g, '').split(',');
  return Number(euros) * 100 + Number(cents.padEnd(2, '0'));
}

function amountOf(cents: number): string {
  return (cents / 100).toLocaleString('de-DE', { minimumFractionDigits: 2 });
}

/** Die Vorauszahlungen laut Bescheid, vier je Steuer und Jahr, und wer die Voranmeldung abgibt. */
@Component({
  selector: 'app-tax-plan',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatCheckboxModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
  ],
  templateUrl: './tax-plan.html',
  styleUrl: './tax-plan.scss',
})
export class TaxPlan {
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);

  readonly info = signal<TaxInfo | undefined>(undefined);
  readonly year = signal('');
  readonly filer = signal<VatFiler | undefined>(undefined);
  readonly handover = new FormControl<number | null>(null, [
    Validators.min(1),
    Validators.max(28),
    Validators.pattern(/^\d*$/),
  ]);
  readonly fields = signal<{ tax: Tax; title: string; rows: Field[] }[]>([]);
  readonly years = computed(() => Object.keys(this.info()?.days ?? {}));
  readonly pending = signal(false);
  readonly error = signal('');

  readonly filers: { key: VatFiler; label: string }[] = [
    { key: 'advisor', label: 'Mein Steuerberater' },
    { key: 'lexware', label: 'Ich, mit Lexware' },
    { key: 'elster', label: 'Ich, bei ELSTER' },
    { key: 'none', label: 'Ich gebe keine ab' },
  ];

  constructor() {
    void this.load();
  }

  async load(): Promise<void> {
    this.error.set('');
    try {
      this.show(await firstValueFrom(this.api.taxes()));
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }

  choose(year: string): void {
    const info = this.info();
    if (info) this.show(info, year);
  }

  /** Nur wenn dahinter noch alles leer ist, damit kein Betrag verloren geht. */
  repeats([first, ...others]: Field[]): boolean {
    return !!first?.amount.value && first.amount.valid && others.every((r) => !r.amount.value);
  }

  /** Meist sind alle vier Beträge gleich. */
  repeat(rows: Field[]): void {
    const [first, ...others] = rows;
    if (first) for (const row of others) row.amount.setValue(first.amount.value);
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    const all = this.fields().flatMap(({ tax, rows }) => rows.map((row) => ({ tax, row })));
    for (const { row } of all) {
      row.day.markAsTouched();
      row.amount.markAsTouched();
    }
    this.handover.markAsTouched();
    const advisor = this.filer() === 'advisor';
    if (advisor && this.handover.invalid) return;
    if (this.pending() || all.some(({ row }) => row.day.invalid || row.amount.invalid)) return;
    const rates = all
      .map(({ tax, row }): TaxRate => ({
        tax,
        day: row.day.value,
        cents: centsOf(row.amount.value),
        ...(row.askPaid && row.paid.value ? { paid: true } : {}),
      }))
      .filter((rate) => rate.cents > 0);
    const filer = this.filer(),
      handoverDay = advisor ? this.handover.value : null;
    this.pending.set(true);
    this.error.set('');
    try {
      const saved = await firstValueFrom(
        this.api.saveTaxes({
          year: this.year(),
          rates,
          ...(filer ? { filer } : {}),
          ...(handoverDay ? { handoverDay } : {}),
        }),
      );
      this.show(saved, this.year());
      this.toast.success('Gespeichert.');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }

  private show(info: TaxInfo, year = info.year): void {
    this.info.set(info);
    this.year.set(year);
    this.filer.set(info.filer ?? info.guess);
    this.handover.setValue(info.handoverDay ?? null);
    const rowsOf = (tax: Tax) => {
      const known = info.rates.filter((r) => r.tax === tax && r.day.startsWith(year));
      return (info.days[year]?.[tax] ?? []).map((usual): Field => {
        // Ein verlegter Termin gehört zu dem üblichen, der ihm am nächsten liegt.
        const distance = (day: string) => Math.abs(Date.parse(day) - Date.parse(usual));
        const rate = known.find(
          (r) =>
            !(info.days[year]?.[tax] ?? []).some(
              (d) => Math.abs(Date.parse(r.day) - Date.parse(d)) < distance(r.day),
            ),
        );
        return {
          day: new FormControl(rate?.day ?? usual, {
            nonNullable: true,
            validators: [Validators.required, Validators.pattern(new RegExp(`^${year}-`))],
          }),
          amount: new FormControl(rate ? amountOf(rate.cents) : '', {
            nonNullable: true,
            validators: Validators.pattern(AMOUNT),
          }),
          paid: new FormControl(!!rate?.paid, { nonNullable: true }),
          askPaid: !!rate && (!!rate.paid || rate.state === 'late' || rate.state === 'unknown'),
          note: rate && !rate.paid ? NOTES[rate.state] : '',
        };
      });
    };
    this.fields.set([
      {
        tax: 'income',
        title: info.company ? 'Körperschaftsteuer' : 'Einkommensteuer',
        rows: rowsOf('income'),
      },
      ...(info.trade
        ? [{ tax: 'trade' as const, title: 'Gewerbesteuer', rows: rowsOf('trade') }]
        : []),
    ]);
  }
}
