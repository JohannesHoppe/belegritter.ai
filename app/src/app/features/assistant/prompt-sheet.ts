import { Component, ElementRef, computed, effect, inject, signal, viewChild } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { toSignal } from '@angular/core/rxjs-interop';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { UiToast } from '../../ui/toast/ui-toast';

/** Der Startprompt: vorausgefüllt und frei änderbar. Zurück zum Standard geht immer. */
@Component({
  selector: 'app-prompt-sheet',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatProgressBarModule,
    UiSheetFrame,
  ],
  templateUrl: './prompt-sheet.html',
})
export class PromptSheet {
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<PromptSheet>>(UiSheetRef);

  readonly text = new FormControl('', { nonNullable: true });
  private readonly typed = toSignal(this.text.valueChanges, { initialValue: '' });
  readonly usual = signal<string | undefined>(undefined);
  readonly isUsual = computed(() => this.typed() === this.usual());
  readonly pending = signal(false);
  readonly error = signal('');
  private readonly field = viewChild<ElementRef<HTMLTextAreaElement>>('field');

  constructor() {
    // Gelesen wird von oben. Der Browser spränge sonst ans Ende des Textes.
    effect(() => this.field()?.nativeElement.setSelectionRange(0, 0));
    void this.run(async () => {
      const { text, usual } = await firstValueFrom(this.api.prompt());
      this.usual.set(usual);
      this.text.setValue(text);
    });
  }

  /** Setzt nur das Feld zurück. Gespeichert wird erst mit dem Knopf. */
  reset(): void {
    this.text.setValue(this.usual() ?? '');
  }

  close(): void {
    this.ref.close();
  }

  async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.pending() || this.usual() === undefined) return;
    await this.run(async () => {
      await firstValueFrom(this.api.savePrompt(this.text.value));
      this.toast.success('Die Anweisungen gelten ab deiner nächsten Nachricht.');
      this.ref.close();
    });
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.pending.set(true);
    this.error.set('');
    try {
      await work();
    } catch (error) {
      this.error.set(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
