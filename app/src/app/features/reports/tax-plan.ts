import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { TaxInfo, TaxNoticeInfo, TaxRate, VatFiler } from '@protocol';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { day } from '../../shared/format';
import { plural } from '../../shared/plural';
import { UiToast } from '../../ui/toast/ui-toast';
import { PdfPages } from '../viewer/pdf-pages';

type Tax = TaxRate['tax'];
interface Field {
  day: FormControl<string>;
  amount: FormControl<string>;
  state?: TaxInfo['rates'][number]['state'];
  /** Der Nutzer hat gesagt, dass er von einem Konto gezahlt hat, das nicht in Lexware steht. */
  elsewhere: boolean;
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
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    PdfPages,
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
  /** Der Bescheid, aus dem die Beträge stammen, zum Vergleichen. */
  readonly notice = signal<{ file: File; pdf: boolean; url: string } | undefined>(undefined);
  readonly result = signal('');
  /** Diese Steuern standen im Bescheid. */
  private readonly found = new Set<Tax>();
  readonly reading = signal(false);
  readonly pending = signal(false);
  readonly error = signal('');

  readonly filers: { key: VatFiler; label: string }[] = [
    { key: 'advisor', label: 'Mein Steuerberater' },
    { key: 'lexware', label: 'Ich, mit Lexware' },
    { key: 'elster', label: 'Ich, bei ELSTER' },
    { key: 'none', label: 'Ich gebe keine ab' },
  ];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.forget());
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

  /** Trägt ein, was im Bescheid steht. Gespeichert wird erst, wenn der Nutzer es verglichen hat. */
  async read(picker: HTMLInputElement): Promise<void> {
    const file = picker.files?.[0];
    // Sonst löst dieselbe Auswahl beim nächsten Mal nichts aus.
    picker.value = '';
    if (!file || this.pending()) return;
    this.forget();
    this.pending.set(true);
    this.reading.set(true);
    this.error.set('');
    try {
      this.fill(await firstValueFrom(this.api.readTaxNotice(file)));
      const pdf = !file.type.startsWith('image/');
      this.notice.set({ file, pdf, url: pdf ? '' : URL.createObjectURL(file) });
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.reading.set(false);
      this.pending.set(false);
    }
  }

  private fill({ rates, unsure }: TaxNoticeInfo): void {
    const shown = (d: { tax: Tax; day: string }) =>
      this.years().includes(d.day.slice(0, 4)) && (d.tax === 'income' || !!this.info()?.trade);
    const known = rates.filter(shown);
    const open = unsure.filter(shown);
    const year = [...known, ...open].map((d) => d.day.slice(0, 4)).sort()[0];
    if (!year) {
      this.result.set(
        `Vorauszahlungen für ${this.years().join(' oder ')} finde ich darin nicht. Trag die Beträge bitte selbst ein.`,
      );
      return;
    }
    for (const d of [...known, ...open]) if (d.day.startsWith(year)) this.found.add(d.tax);
    if (year !== this.year()) this.choose(year);
    const usual = this.info()?.days[year];
    const rowOf = ({ tax, day }: { tax: Tax; day: string }) =>
      this.fields().find((f) => f.tax === tax)?.rows[usual?.[tax].indexOf(day) ?? -1];
    let filled = 0;
    for (const rate of known) {
      const row = rowOf(rate);
      if (!row) continue;
      row.amount.setValue(amountOf(rate.cents));
      filled++;
    }
    const left = open.filter((d) => {
      const row = rowOf(d);
      row?.amount.setValue('');
      return row;
    });
    const missing = left.map((d) => day(d.day)).join(', ');
    this.result.set(
      [
        filled > 0
          ? `${plural(filled, 'Betrag ist', 'Beträge sind')} eingetragen. Vergleich bitte mit dem Bescheid und speichere dann.`
          : '',
        missing
          ? `Hier bin ich mir nicht sicher, trag den Betrag bitte selbst ein: ${missing}.`
          : '',
      ]
        .filter(Boolean)
        .join(' '),
    );
  }

  private forget(): void {
    const url = this.notice()?.url;
    if (url) URL.revokeObjectURL(url);
    this.notice.set(undefined);
    this.found.clear();
    this.result.set('');
  }

  /** Ob zu dieser Steuer schon ein Bescheid auf dem Rechner liegt. */
  kept(tax: Tax): boolean {
    return !!this.info()?.papers.some((p) => p.tax === tax && p.year === this.year());
  }

  /** Zu welchen Steuern der offene Bescheid gehört. Was er nicht ablesen konnte, hat der Nutzer daraus eingetippt. */
  private noticeFor(): Tax[] {
    if (!this.notice()) return [];
    return this.fields()
      .filter(({ tax, rows }) => this.found.has(tax) || rows.some((r) => r.amount.dirty))
      .filter(({ rows }) => rows.some((r) => centsOf(r.amount.value) > 0))
      .map(({ tax }) => tax);
  }

  /** Gilt sofort. Klappt das Speichern nicht, bleibt alles, wie es war. */
  async settle(row: Field, elsewhere: boolean, event: Event): Promise<void> {
    const before = row.elsewhere;
    row.elsewhere = elsewhere;
    if (!(await this.save(event))) row.elsewhere = before;
  }

  async save(event: Event): Promise<boolean> {
    event.preventDefault();
    const all = this.fields().flatMap(({ tax, rows }) => rows.map((row) => ({ tax, row })));
    for (const { row } of all) {
      row.day.markAsTouched();
      row.amount.markAsTouched();
    }
    this.handover.markAsTouched();
    const advisor = this.filer() === 'advisor';
    if (advisor && this.handover.invalid) return false;
    if (this.pending() || all.some(({ row }) => row.day.invalid || row.amount.invalid))
      return false;
    const rates = all
      .map(({ tax, row }): TaxRate => ({
        tax,
        day: row.day.value,
        cents: centsOf(row.amount.value),
        ...(row.elsewhere ? { paid: true } : {}),
      }))
      .filter((rate) => rate.cents > 0);
    const notice = this.noticeFor();
    const filer = this.filer(),
      handoverDay = advisor ? this.handover.value : null;
    this.pending.set(true);
    this.error.set('');
    try {
      const saved = await firstValueFrom(
        this.api.saveTaxes({
          year: this.year(),
          rates,
          ...(notice.length > 0 ? { notice } : {}),
          ...(filer ? { filer } : {}),
          ...(handoverDay ? { handoverDay } : {}),
        }),
      );
      this.forget();
      this.show(saved, this.year());
      this.toast.success('Gespeichert.');
      return true;
    } catch (error) {
      this.error.set(errorMessage(error));
      return false;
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
          ...(rate ? { state: rate.state } : {}),
          elsewhere: !!rate?.paid,
          note: rate ? NOTES[rate.state] : '',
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
