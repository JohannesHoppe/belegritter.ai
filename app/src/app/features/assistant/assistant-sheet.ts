import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { AssistantSetup } from '@protocol';
import { Books } from '../../data/books';
import { UiSheetRef } from '../../ui/sheet/ui-sheet';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';
import { UiToast } from '../../ui/toast/ui-toast';
import { AssistantChoice } from './assistant-choice';

/** Den Assistenten später einrichten oder das Modell wechseln. */
@Component({
  selector: 'app-assistant-sheet',
  imports: [MatButtonModule, AssistantChoice, UiSheetFrame],
  templateUrl: './assistant-sheet.html',
})
export class AssistantSheet {
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);
  private readonly ref = inject<UiSheetRef<AssistantSheet>>(UiSheetRef);
  readonly setup = this.books.assistant.value;

  close(): void {
    this.ref.close();
  }

  done(setup: AssistantSetup): void {
    this.books.assistant.reload();
    if (!setup.message) this.toast.success('Der Assistent ist da. Schreib ihm im Gespräch.');
    this.close();
  }
}
