import { Component, computed, inject, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import type { ChatMessage } from '@protocol';
import { Live } from '../../data/live';

/** Ja und Nein zu einer Frage aus dem Gespräch. Der Ja-Knopf nennt, was dann geschieht. */
@Component({
  selector: 'app-answer-buttons',
  imports: [MatButtonModule],
  template: `
    <button type="button" matButton data-testid="chat-no" (click)="answer(false)">Nein</button>
    @if (message().yesAlso; as also) {
      <button
        type="button"
        matButton="outlined"
        data-testid="chat-yes-also"
        [disabled]="!!blocked()"
        [attr.title]="blocked() || null"
        [attr.aria-description]="blocked() || null"
        (click)="answer(true, true)"
      >
        {{ also }}
      </button>
    }
    <button
      type="button"
      matButton="filled"
      data-testid="chat-yes"
      [disabled]="!!blocked()"
      [attr.title]="blocked() || null"
      [attr.aria-description]="blocked() || null"
      (click)="answer(true)"
    >
      {{ message().yes }}
    </button>
  `,
  styles: `
    :host {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
  `,
})
export class AnswerButtons {
  private readonly live = inject(Live);
  readonly message = input.required<ChatMessage>();
  /** Läuft gerade etwas, stellt sich das Freigegebene an. Das ist kein Grund zu sperren. */
  readonly blocked = computed(() => this.live.blockedToAsk());

  answer(yes: boolean, also = false): void {
    void this.live.answerChat(this.message().id, yes, also);
  }
}
