import { Component, DestroyRef, computed, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { SalesPreview } from '@protocol';
import type { Observable } from 'rxjs';
import { Api, errorCode, errorMessage } from '../../data/api';
import { Live } from '../../data/live';
import { SalesPreviewView } from '../shared/sales-preview';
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
    SalesPreviewView,
    UiSheetFrame,
  ],
  templateUrl: './sales-sheet.html',
})
export class SalesSheet {
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<SalesSheet>>(UiSheetRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly live = inject(Live);
  private open = true;
  readonly blocked = computed(() => (this.pending() ? '' : this.live.blockedFor(true)));
  readonly text = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S.{3,}\S/)],
  });
  readonly pending = signal(false);
  readonly error = signal('');
  readonly preview = signal<SalesPreview | null>(null);
  /** Nach einem Versuch gilt die Vorschau nicht mehr, auch wenn er scheiterte. */
  readonly spent = signal(false);

  constructor() {
    this.destroyRef.onDestroy(() => (this.open = false));
  }

  submit(event: Event): void {
    event.preventDefault();
    if (this.pending()) return;
    const preview = this.preview();
    if (!preview) {
      this.text.markAsTouched();
      if (this.text.invalid) return;
      const draft = this.api.draftSales(this.text.value.trim());
      this.run(draft.pipe(takeUntilDestroyed(this.destroyRef)), (p) => {
        this.spent.set(false);
        this.preview.set(p);
      });
    } else if (!this.spent() && !this.blocked()) {
      this.spent.set(true);
      this.run(this.api.createSales(preview.draft), () => {
        const what = preview.kind === 'invoice' ? 'Die Rechnung' : 'Das Angebot';
        this.toast.success(`${what} liegt als Entwurf in Lexware.`);
        if (this.open) this.ref.close();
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

  /** Angelegt wird auch nach dem Schließen zu Ende. Das Ergebnis kommt dann nur noch als Meldung. */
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
        // Lief gerade etwas anderes, hat der Server den Entwurf nicht angerührt.
        if (errorCode(e) === 'busy') this.spent.set(false);
        if (this.open) this.error.set(errorMessage(e));
        else this.toast.error(errorMessage(e));
      },
    });
  }
}
