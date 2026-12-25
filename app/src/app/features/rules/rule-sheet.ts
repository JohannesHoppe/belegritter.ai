import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { Observable } from 'rxjs';
import type { RuleDraft, RuleRow } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { UI_SHEET_DATA, UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { UiToast } from '../../ui/toast/ui-toast';

export type RuleSheetResult = 'saved' | 'remove';

/**
 * Eine Regel anlegen oder ändern, in zwei Schritten: Der Nutzer schreibt seinen Satz, Belegritter sagt, wie er ihn
 * versteht, und erst nach dem Ja wird gespeichert. Schließen bricht das Übersetzen ab,
 * Speichern läuft zu Ende.
 */
@Component({
  selector: 'app-rule-sheet',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    UiSheetFrame,
  ],
  templateUrl: './rule-sheet.html',
  styleUrl: './rule-sheet.scss',
})
export class RuleSheet {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<RuleSheet, RuleSheetResult>>(UiSheetRef);
  /** Die Regel, an deren Stelle die neue tritt. */
  readonly changing = inject<RuleRow | null>(UI_SHEET_DATA);

  readonly text = new FormControl(this.changing?.text ?? '', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S[^]{3,}\S/)],
  });
  readonly pending = signal(false);
  readonly error = signal('');
  readonly draft = signal<RuleDraft | null>(null);
  readonly duplicate = computed(() => this.draft()?.sameAs !== undefined);

  private readonly destroyRef = inject(DestroyRef);
  private open = true;

  constructor() {
    this.destroyRef.onDestroy(() => (this.open = false));
  }

  submit(event: Event): void {
    event.preventDefault();
    if (this.pending()) return;
    const draft = this.draft();
    if (draft) this.save(draft);
    else this.translate();
  }

  edit(): void {
    this.error.set('');
    this.draft.set(null);
  }

  close(): void {
    this.ref.close();
  }

  /** Nachgefragt und gelöscht wird auf der Seite, damit nicht zwei Dialoge übereinander liegen. */
  remove(): void {
    this.ref.close('remove');
  }

  private translate(): void {
    this.text.markAsTouched();
    if (this.text.invalid) return;
    const draft = this.api.draftRule(this.text.value.trim());
    this.run(draft.pipe(takeUntilDestroyed(this.destroyRef)), (d) => this.draft.set(d));
  }

  private save(draft: RuleDraft): void {
    if (this.duplicate()) return;
    this.run(this.api.saveRule({ draft: draft.draft, replaces: this.changing?.id }), () => {
      this.books.rules.reload();
      this.toast.success('Die Regel gilt ab jetzt.');
      if (this.open) this.ref.close('saved');
    });
  }

  private run<T>(call: Observable<T>, done: (value: T) => void): void {
    this.pending.set(true);
    this.error.set('');
    call.subscribe({
      next: (value) => {
        this.pending.set(false);
        done(value);
      },
      error: (e: unknown) => {
        this.pending.set(false);
        if (this.open) this.error.set(errorMessage(e));
        else this.toast.error(errorMessage(e));
      },
    });
  }
}
