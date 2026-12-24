import { Component, inject, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { UiToast } from '../../ui/toast/ui-toast';

/** Das eine Feld für jede Aufgabe, dazu Sätze zum Antippen. */
@Component({
  selector: 'app-chat-input',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './chat-input.html',
  styleUrl: './chat-input.scss',
})
export class ChatInput {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);

  readonly sent = output<void>();
  readonly ideas = this.books.chat.ideas;
  readonly text = new FormControl('', { nonNullable: true });
  readonly sending = signal(false);

  submit(event: Event): void {
    event.preventDefault();
    void this.say(this.text.value);
  }

  /** Die Eingabetaste schickt ab, mit Umschalt beginnt sie eine neue Zeile. */
  enter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    this.submit(event);
  }

  /** Bei einem Fehler bleibt der Satz stehen. */
  async say(sentence: string): Promise<void> {
    const text = sentence.trim();
    if (!text || this.sending()) return;
    this.sending.set(true);
    try {
      await firstValueFrom(this.api.say(text));
      // Ein Vorschlag darf nicht löschen, was der Nutzer gerade schreibt.
      if (this.text.value.trim() === text) this.text.reset();
      this.books.reload(['chat']);
      this.sent.emit();
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.sending.set(false);
    }
  }
}
