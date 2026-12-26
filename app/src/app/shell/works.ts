import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { Work } from '@protocol';
import { Live, workTitle } from '../data/live';
import { clock } from '../shared/format';
import { StopButton } from './stop-button';

/** Was gerade läuft und was als Nächstes kommt, mit dem großen Stopp-Knopf darüber. Ein Bild je Aufgabe verrät, ob ein fester Ablauf arbeitet oder ein KI-Agent. */
@Component({
  selector: 'app-works',
  imports: [MatButtonModule, MatIconModule, MatProgressBarModule, StopButton],
  template: `
    @if (live.paused()) {
      <p class="box-title" role="status" data-testid="paused">Angehalten</p>
      <p class="muted small note">
        In Lexware beginnt nichts Neues. Ändere in Ruhe selbst, was du ändern willst. Danach fängt
        ein unterbrochener Auftrag noch einmal an, und Fertiges bleibt fertig.
      </p>
    }
    <app-stop-button class="large" />
    @if (live.paused()) {
      <button type="button" matButton data-testid="discard" (click)="live.discard()">
        Alles verwerfen
      </button>
    }

    @if (live.now().length > 0) {
      <h3 class="overline">{{ live.paused() ? 'Unterbrochen' : 'Läuft gerade' }}</h3>
      <ul class="plain-list" data-testid="works-now">
        @for (work of live.now(); track work.id) {
          <li class="work" [attr.data-by]="work.by">
            <mat-icon [svgIcon]="icon(work)" aria-hidden="true" />
            <div class="grow">
              <p class="name">{{ title(work) }}</p>
              <p class="muted small note">
                {{ kind(work) }}
                @if (live.paused()) {
                  <span>macht nach „Weiter“ weiter</span>
                } @else if (work.stopping) {
                  <span>hält an, der laufende Schritt geht noch zu Ende</span>
                } @else {
                  <span>seit {{ clock(work.since) }} Uhr</span>
                }
              </p>
              @if (!work.stopping && !live.paused()) {
                <mat-progress-bar mode="indeterminate" [attr.aria-label]="title(work)" />
              }
            </div>
            <button
              type="button"
              matIconButton
              [disabled]="work.stopping && !live.paused()"
              [attr.aria-label]="'Nur das abbrechen: ' + title(work)"
              title="Nur das abbrechen"
              data-testid="work-cancel"
              (click)="live.cancel(work.id)"
            >
              <mat-icon svgIcon="close" aria-hidden="true" />
            </button>
          </li>
        }
      </ul>
    }

    @if (live.next().length > 0) {
      <h3 class="overline">Als Nächstes</h3>
      <ol class="plain-list" data-testid="works-next">
        @for (work of live.next(); track work.id) {
          <li class="work" [attr.data-by]="work.by">
            <mat-icon [svgIcon]="icon(work)" aria-hidden="true" />
            <p class="grow name">{{ title(work) }}</p>
            <button
              type="button"
              matIconButton
              [attr.aria-label]="'Zurücknehmen: ' + title(work)"
              title="Zurücknehmen"
              data-testid="work-withdraw"
              (click)="live.cancel(work.id)"
            >
              <mat-icon svgIcon="close" aria-hidden="true" />
            </button>
          </li>
        }
      </ol>
    }
  `,
  styles: `
    :host {
      display: grid;
      gap: 8px;
    }

    h3,
    .name,
    .note {
      margin: 0;
    }

    .work {
      display: flex;
      align-items: center;
      gap: 12px;
      padding: 4px 0;
    }

    .work > mat-icon {
      flex: none;
      color: var(--mat-sys-on-surface-variant);
    }

    .work[data-by='agent'] > mat-icon {
      color: var(--mat-sys-primary);
    }

    .name {
      overflow-wrap: anywhere;
    }

    mat-progress-bar {
      margin-top: 4px;
    }
  `,
})
export class Works {
  readonly live = inject(Live);
  readonly clock = clock;
  readonly title = workTitle;

  icon(work: Work): string {
    return work.by === 'agent' ? 'agent' : 'code';
  }

  kind(work: Work): string {
    return work.by === 'agent'
      ? `KI-Agent${work.model ? ` mit ${work.model}` : ''},`
      : 'Fester Ablauf,';
  }
}
