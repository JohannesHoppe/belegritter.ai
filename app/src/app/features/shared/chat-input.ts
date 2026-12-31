import { Component, DestroyRef, inject, output, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { firstValueFrom, type Observable } from 'rxjs';
import type { Idea } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { InboxFiles, receiptFiles } from '../../data/inbox-files';
import { Microphone } from './microphone';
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
  providers: [Microphone],
  templateUrl: './chat-input.html',
  styleUrl: './chat-input.scss',
})
export class ChatInput {
  private readonly api = inject(Api);
  private readonly books = inject(Books);
  private readonly toast = inject(UiToast);

  readonly sent = output<void>();
  readonly ideas = this.books.chat.ideas;
  readonly text = new FormControl(this.books.chat.draft(), { nonNullable: true });
  readonly sending = signal(false);
  private readonly files = inject(InboxFiles);
  readonly accept = receiptFiles;

  readonly microphone = inject(Microphone);
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
    this.text.valueChanges
      .pipe(takeUntilDestroyed())
      .subscribe((text) => this.books.chat.draft.set(text));
  }

  /** Das Gesagte kommt hinter das, was schon im Feld steht. Abschicken bleibt beim Nutzer, falls ein Wort falsch ankam. */
  async speak(): Promise<void> {
    if (this.microphone.state() === 'listening') return this.microphone.finish();
    const heard = await this.microphone.listen();
    if (heard) this.text.setValue([this.text.value.trim(), heard].filter(Boolean).join(' '));
  }

  submit(event: Event): void {
    event.preventDefault();
    void this.say();
  }

  /** Die Eingabetaste schickt ab, mit Umschalt beginnt sie eine neue Zeile. */
  enter(event: Event): void {
    const key = event as KeyboardEvent;
    if (key.shiftKey || key.isComposing) return;
    this.submit(event);
  }

  press(idea: Idea): Promise<void> {
    return this.send(this.api.press({ press: idea.press }));
  }

  /** Die Dateien kommen in den Belegordner. Ob sie zu Lexware sollen, fragt danach das Gespräch. */
  async attach(picker: HTMLInputElement): Promise<void> {
    this.sending.set(true);
    const { added, problems } = await this.files.add(picker);
    this.sending.set(false);
    if (problems.length) this.toast.error(problems.join(' '));
    if (added > 0) await this.send(this.api.press({ press: 'uploadReceipts' }));
  }

  private async say(): Promise<void> {
    const text = this.text.value.trim();
    if (text) await this.send(this.api.say(text), text);
  }

  /** Bei einem Fehler bleibt der Satz stehen. Ein Vorschlag rührt nicht an, was der Nutzer gerade schreibt. */
  private async send(request: Observable<void>, text?: string): Promise<void> {
    if (this.sending()) return;
    this.sending.set(true);
    try {
      await firstValueFrom(request);
      const { draft } = this.books.chat;
      if (this.text.value.trim() === text) this.text.setValue('');
      // Wechselt der Nutzer sofort die Seite, gibt es dieses Feld nicht mehr, den Entwurf aber schon.
      if (draft().trim() === text) draft.set('');
      this.books.reload(['chat']);
      if (!this.gone) this.sent.emit();
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.sending.set(false);
    }
  }
}
