import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { UI_SHEET_DATA, UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';

export interface SentenceTopic {
  title: string;
  intro: string;
  label: string;
  placeholder: string;
  /** Was schon im Feld steht. */
  text?: string;
  /** Macht aus dem Geschriebenen den Satz fürs Gespräch, damit der Assistent weiß, worum es geht. */
  ask: (text: string) => string;
  /** Beschriftung eines Knopfs, der das Vorhandene löscht. */
  remove?: string;
}
export type SentenceResult = 'remove';

/** Ein Feld mit Anleitung für jemanden, der nicht weiß, wie er anfangen soll. Der Satz geht ins Gespräch, dort antwortet der Assistent und fragt vor jeder Änderung. */
@Component({
  selector: 'app-sentence-sheet',
  imports: [ReactiveFormsModule, MatButtonModule, MatFormFieldModule, MatInputModule, UiSheetFrame],
  templateUrl: './sentence-sheet.html',
})
export class SentenceSheet {
  private readonly api = inject(Api);
  private readonly router = inject(Router);
  private readonly ref = inject<UiSheetRef<SentenceSheet, SentenceResult>>(UiSheetRef);
  readonly topic = inject<SentenceTopic>(UI_SHEET_DATA);

  readonly text = new FormControl(this.topic.text ?? '', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/\S[^]{3,}\S/)],
  });
  readonly pending = signal(false);
  readonly error = signal('');

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.text.markAsTouched();
    if (this.pending() || this.text.invalid) return;
    this.pending.set(true);
    this.error.set('');
    try {
      await firstValueFrom(this.api.say(this.topic.ask(this.text.value.trim())));
      this.ref.close();
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }

  close(): void {
    this.ref.close();
  }

  /** Nachgefragt und gelöscht wird auf der Seite, damit nicht zwei Dialoge übereinander liegen. */
  remove(): void {
    this.ref.close('remove');
  }
}
