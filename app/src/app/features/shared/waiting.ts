import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { toSignal } from '@angular/core/rxjs-interop';
import { Router, RouterLink } from '@angular/router';
import { map } from 'rxjs';
import { Books } from '../../data/books';
import { euro, glued } from '../../shared/format';
import { plural } from '../../shared/plural';
import { scrollToView } from '../../shared/scroll';
import { ShellState } from '../../shell/shell-state';
import { AnswerButtons } from './answer-buttons';

/** So viele Zeilen einer Frage stehen hier. Alles zeigt sie im Gespräch. */
const LINES = 4;

/** Alles, was auf den Nutzer wartet, an einer Stelle. Im Gespräch rutscht eine offene Frage sonst nach oben weg. */
@Component({
  selector: 'app-waiting',
  imports: [AnswerButtons, MatButtonModule, MatIconModule, RouterLink],
  template: `
    @if (questions().length > 0 || receipts() > 0) {
      <h3 class="overline">Wartet auf dich</h3>
      <ul class="plain-list" data-testid="waiting">
        @for (m of questions(); track m.id) {
          <li class="card">
            @if (inTalk(m.id)) {
              <p class="text brief" [id]="'wartet-' + m.id">{{ glued(m.text) }}</p>
              <button
                matButton="outlined"
                type="button"
                class="jump"
                data-testid="waiting-jump"
                [attr.aria-describedby]="'wartet-' + m.id"
                (click)="jump(m.id)"
              >
                Zur Frage
                <mat-icon iconPositionEnd svgIcon="arrow_forward" aria-hidden="true" />
              </button>
            } @else {
              <p class="text">{{ glued(m.text) }}</p>
              @if (m.sales; as sales) {
                <p class="small">{{ sales.customer }}, {{ euro(sales.grossCents) }}</p>
              }
              @if (m.items; as items) {
                <ul class="small lines">
                  @for (item of items.slice(0, lines); track $index) {
                    <li class="line">{{ glued(item) }}</li>
                  }
                  @if (items.length > lines) {
                    <li>
                      und {{ plural(items.length - lines, 'weitere Zeile', 'weitere Zeilen') }} im
                      Gespräch
                    </li>
                  }
                </ul>
              }
              <app-answer-buttons [message]="m" />
            }
          </li>
        }
        @if (receipts(); as count) {
          <li>
            <a matButton="outlined" routerLink="/rueckfragen" data-testid="waiting-receipts">
              <mat-icon svgIcon="question" aria-hidden="true" />
              {{ plural(count, 'Rückfrage', 'Rückfragen') }} zu deinen Belegen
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

    .jump {
      justify-self: start;
    }

    /* Ganz steht die Frage daneben im Gespräch. Hier genügt, worum es geht. */
    .brief {
      display: -webkit-box;
      overflow: hidden;
      -webkit-box-orient: vertical;
      -webkit-line-clamp: 2;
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
  private readonly shell = inject(ShellState);
  readonly lines = LINES;
  readonly euro = euro;
  readonly plural = plural;
  readonly glued = glued;
  readonly questions = computed(() => this.books.chat.waiting());
  /** Auf der Gesprächsseite steht die Frage mit ihren Knöpfen schon da. Hier genügt dann der Weg dorthin. */
  private readonly address = toSignal(inject(Router).events.pipe(map(() => location.pathname)), {
    initialValue: location.pathname,
  });
  inTalk(id: number): boolean {
    return this.address() === '/' && this.books.chat.messages().some((m) => m.id === id);
  }
  jump(id: number): void {
    const message = document.getElementById(`nachricht-${id}`);
    // Als Schublade verdeckt die Live-Spalte das Gespräch.
    if (!this.shell.liveBeside()) this.shell.setLive(false);
    scrollToView(message, 'center');
    message?.querySelector('button')?.focus({ preventScroll: true });
  }
  readonly receipts = computed(() => this.books.overview.value()?.open.questions ?? 0);
}
