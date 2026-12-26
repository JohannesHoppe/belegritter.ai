import { Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { RouterLink } from '@angular/router';
import { Books } from '../../data/books';
import { euro } from '../../shared/format';
import { AnswerButtons } from './answer-buttons';

/** So viele Zeilen einer Frage stehen hier. Alles zeigt sie im Gespräch. */
const LINES = 4;

/** Alles, was auf den Nutzer wartet, an einer Stelle. Im Gespräch rutscht eine offene Frage sonst nach oben weg. */
@Component({
  selector: 'app-waiting',
  imports: [AnswerButtons, MatIconModule, RouterLink],
  template: `
    @if (questions().length > 0 || receipts() > 0) {
      <h3 class="overline">Wartet auf dich</h3>
      <ul class="plain-list" data-testid="waiting">
        @for (m of questions(); track m.id) {
          <li class="card">
            <p class="text">{{ m.text }}</p>
            @if (m.sales; as sales) {
              <p class="small">{{ sales.customer }}, {{ euro(sales.grossCents) }}</p>
            }
            @if (m.items; as items) {
              <ul class="small lines">
                @for (item of items.slice(0, lines); track $index) {
                  <li class="line">{{ item }}</li>
                }
                @if (items.length > lines) {
                  <li>und {{ items.length - lines }} weitere Zeilen im Gespräch</li>
                }
              </ul>
            }
            <app-answer-buttons [message]="m" />
          </li>
        }
        @if (receipts(); as count) {
          <li>
            <a class="icon-text" routerLink="/rueckfragen" data-testid="waiting-receipts">
              <mat-icon class="icon-18" svgIcon="question" aria-hidden="true" />
              {{ count === 1 ? 'Eine Rückfrage' : count + ' Rückfragen' }} zu deinen Belegen
            </a>
          </li>
        }
      </ul>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 8px;
    }

    :host:empty {
      display: none;
    }

    h3 {
      margin: 0;
    }

    ul {
      display: grid;
      gap: 8px;
    }

    .card {
      display: grid;
      gap: 8px;
      padding: 12px;
      border-radius: var(--mat-sys-corner-medium);
      background: var(--mat-sys-tertiary-container);
      overflow-wrap: anywhere;
    }

    .text,
    .small {
      margin: 0;
      white-space: pre-line;
    }

    .lines {
      gap: 4px;
      padding-left: 20px;
    }

    /* Einen langen Mailtext liest man im Gespräch. */
    .line {
      overflow: hidden;
      max-height: 2lh;
    }
  `,
})
export class Waiting {
  private readonly books = inject(Books);
  readonly lines = LINES;
  readonly euro = euro;
  readonly questions = computed(() => this.books.chat.waiting());
  readonly receipts = computed(() => this.books.overview.value()?.open.questions ?? 0);
}
