import { Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule, Validators } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { UiToast } from '../../ui/toast/ui-toast';

/** Den Assistenten einrichten. Wohin das Gespräch geht, steht über dem Schlüssel; der Knopf ist das Ja dazu. */
@Component({
  selector: 'app-assistant-sheet',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    UiSheetFrame,
  ],
  templateUrl: './assistant-sheet.html',
  styleUrl: './assistant-sheet.scss',
})
export class AssistantSheet {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<AssistantSheet>>(UiSheetRef);

  readonly key = new FormControl('', {
    nonNullable: true,
    validators: [Validators.required, Validators.pattern(/^\s*[\x21-\x7e]{10,500}\s*$/)],
  });
  readonly pending = signal(false);
  readonly error = signal('');

  close(): void {
    this.ref.close();
  }

  async submit(event: Event): Promise<void> {
    event.preventDefault();
    this.key.markAsTouched();
    if (this.pending() || this.key.invalid) return;
    this.pending.set(true);
    this.error.set('');
    try {
      const setup = await firstValueFrom(
        this.api.connectAssistant({ key: this.key.value.trim(), agreed: true }),
      );
      this.books.assistant.reload();
      if (!setup.message) this.toast.success('Der Assistent ist da. Schreib ihm im Gespräch.');
      this.ref.close();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
