import { Component, computed, effect, inject, linkedSignal, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import type { BinderWish } from '@protocol';
import { Books } from '../../data/books';
import { JOBS } from '../../data/jobs';
import { Live } from '../../data/live';
import { euro, monthName } from '../../shared/format';
import { plural } from '../../shared/plural';

type BinderKind = NonNullable<BinderWish['kind']>;

const word = () =>
  new FormControl('', {
    nonNullable: true,
    // Leerzeichen am Rand zählen nicht, sie gehen auch nicht mit.
    validators: [Validators.pattern(/^\s*\S.*\S\s*$/), Validators.maxLength(80)],
  });

/** Sammelt Belege samt Dateien und Übersicht in einem Ordner, etwa für eine Rückfrage vom Finanzamt. */
@Component({
  selector: 'app-binder',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatSelectModule,
  ],
  templateUrl: './binder.html',
  styleUrl: './binder.scss',
})
export class Binder {
  private readonly live = inject(Live);
  readonly books = inject(Books);
  readonly euro = euro;
  readonly monthName = monthName;
  readonly plural = plural;
  readonly job = JOBS.collectBinder;

  readonly months = computed(() => this.books.reports.value()?.months ?? []);
  readonly binder = computed(() => this.books.reports.value()?.binder);
  /** Vorgewählt ist das jüngste Jahr mit Belegen. */
  readonly from = linkedSignal<string[], string | undefined>({
    source: this.months,
    computation: (months, previous) =>
      previous?.value && months.includes(previous.value)
        ? previous.value
        : months.filter((m) => m.slice(0, 4) === months[0]?.slice(0, 4)).at(-1),
  });
  readonly to = linkedSignal<string[], string | undefined>({
    source: this.months,
    computation: (months, previous) =>
      previous?.value && months.includes(previous.value) ? previous.value : months[0],
  });
  readonly kind = signal<BinderKind>('expenses');
  readonly nameLabel = computed(
    () =>
      ({ expenses: 'Nur dieser Lieferant', income: 'Nur dieser Kunde', all: 'Nur dieser Name' })[
        this.kind()
      ],
  );
  readonly wrongOrder = computed(() => (this.from() ?? '') > (this.to() ?? ''));
  readonly blocked = computed(
    () =>
      this.live.blocked('collectBinder') ||
      (this.wrongOrder() ? 'Der erste Monat liegt nach dem letzten.' : ''),
  );
  readonly form = new FormGroup({ category: word(), supplier: word() });

  constructor() {
    // Einnahmen aus Lexware haben keine Kategorie. Ausgeblendet darf das Feld auch nichts aufhalten.
    effect(() => {
      const { category } = this.form.controls;
      if (this.kind() === 'expenses') category.enable();
      else category.disable();
    });
  }

  collect(event: Event): void {
    event.preventDefault();
    const from = this.from();
    const to = this.to();
    if (!from || !to || this.blocked() || this.form.invalid) return;
    const kind = this.kind();
    const category = kind === 'expenses' ? this.form.controls.category.value.trim() : '';
    const supplier = this.form.controls.supplier.value.trim();
    void this.live.start('collectBinder', {
      binder: {
        from,
        to,
        kind,
        ...(category ? { category } : {}),
        ...(supplier ? { supplier } : {}),
      },
    });
  }
}
