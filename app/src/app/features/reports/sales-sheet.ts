import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { SalesPreview } from '@protocol';
import type { Observable } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { day, euro } from '../../shared/format';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { UiToast } from '../../ui/toast/ui-toast';

/** Eine Rechnung oder ein Angebot aus einem Satz. Erst nach dem Ja zur Vorschau entsteht in Lexware ein Entwurf. */
@Component({
  selector: 'app-sales-sheet',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    UiSheetFrame,
  ],
  templateUrl: './sales-sheet.html',
  styleUrl: './sales-sheet.scss',
})
export class SalesSheet {
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<SalesSheet>>(UiSheetRef);
  private readonly destroyRef = inject(DestroyRef);
  readonly euro = euro;
  readonly day = day;

  readonly text = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S.{3,}\S/)],
  });
  readonly pending = signal(false);
  readonly error = signal('');
  readonly preview = signal<SalesPreview | null>(null);
  /** Nach einem Versuch gilt die Vorschau nicht mehr, auch wenn er scheiterte. */
  readonly spent = signal(false);

  submit(event: Event): void {
    event.preventDefault();
    if (this.pending()) return;
    const preview = this.preview();
    if (!preview) {
      this.text.markAsTouched();
      if (this.text.invalid) return;
      this.run(this.api.draftSales(this.text.value.trim()), (p) => {
        this.spent.set(false);
        this.preview.set(p);
      });
    } else if (!this.spent()) {
      this.spent.set(true);
      this.run(this.api.createSales(preview.draft), () => {
        const what = preview.kind === 'invoice' ? 'Die Rechnung' : 'Das Angebot';
        this.toast.success(`${what} liegt als Entwurf in Lexware.`);
        this.ref.close();
      });
    }
  }

  edit(): void {
    this.error.set('');
    this.preview.set(null);
  }

  close(): void {
    this.ref.close();
  }

  amount(quantity: number): string {
    return quantity.toLocaleString('de-DE');
  }

  basis({ prices }: SalesPreview): string {
    return prices === 'net' ? 'netto' : prices === 'gross' ? 'brutto' : '';
  }

  private run<T>(call: Observable<T>, done: (value: T) => void): void {
    this.pending.set(true);
    this.error.set('');
    call.pipe(takeUntilDestroyed(this.destroyRef)).subscribe({
      next: (value) => {
        this.pending.set(false);
        done(value);
      },
      error: (e: unknown) => {
        this.pending.set(false);
        this.error.set(errorMessage(e));
      },
    });
  }
}
