import { NgTemplateOutlet } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Connection } from '../data/connection';
import { InstallSteps } from './install-steps';
import { PhoneLink } from './phone-link';

/** Was das Handy zeigt, solange es nicht mit dem Rechner verbunden ist. */
@Component({
  selector: 'app-phone-gate',
  imports: [InstallSteps, NgTemplateOutlet, MatButtonModule, MatProgressBarModule],
  template: `
    <span class="brand"><img src="logo.webp" alt="" width="40" height="40" />belegritter.ai</span>
    @if (link.installing()) {
      <app-install-steps />
    } @else {
      @switch (link.state()) {
        @case ('new') {
          <h1>Kopple dein Handy</h1>
          @if (link.message()) {
            <p class="banner-warn" role="status">{{ link.message() }}</p>
          }
          <p>
            Öffne den Belegritter an deinem Rechner. In der Übersicht findest du „Dein Handy“. Tippe
            dort auf „Handy koppeln“ und halte die Kamera auf den QR-Code.
          </p>
          @if (link.iPhone === 'app') {
            <p>Dieses Symbol kannst du löschen, du bekommst dann ein neues.</p>
          }
        }
        @case ('confirm') {
          <h1>Dieses Handy koppeln?</h1>
          <p>
            Stimm nur zu, wenn du den QR-Code gerade selbst an deinem Rechner gescannt hast. Hat dir
            jemand einen Link geschickt, brich bitte ab.
          </p>
          @if (link.offer()?.replaces) {
            <p class="banner-warn" role="status" data-testid="pair-replaces">
              Dieses Handy ist schon mit einem anderen Rechner gekoppelt. Diese Verbindung wird
              ersetzt.
            </p>
          }
          <div class="choice">
            <button
              type="button"
              matButton="filled"
              data-testid="pair-accept"
              (click)="link.accept()"
            >
              Handy koppeln
            </button>
            <button type="button" matButton data-testid="pair-decline" (click)="link.decline()">
              Abbrechen
            </button>
          </div>
        }
        @case ('outdated') {
          <h1>Handy und Rechner passen gerade nicht zusammen</h1>
          <p role="status">{{ link.message() }}</p>
          <button type="button" matButton="filled" (click)="again()">Noch einmal versuchen</button>
        }
        @case ('compare') {
          <h1>Vergleiche die Zahl</h1>
          <p class="number" role="status" data-testid="pair-number">{{ link.number() }}</p>
          <p>
            Steht an deinem Rechner dieselbe Zahl? Dann bestätige sie dort. Steht dort eine andere,
            lehne bitte ab.
          </p>
        }
        @case ('away') {
          <h1>Dein Rechner antwortet nicht</h1>
          @if (link.iPhone === 'browser') {
            <p>Hast du mich auf deinen Startbildschirm gelegt? Dann öffne mich bitte dort.</p>
          }
          <p role="status">{{ link.message() }}</p>
          <p>
            Hilft das nicht, kopple dein Handy in der Übersicht am Rechner neu.
            @if (link.iPhone === 'app') {
              Dieses Symbol kannst du dann löschen, du bekommst ein neues.
            }
          </p>
          <button type="button" matButton="filled" (click)="again()">Noch einmal versuchen</button>
        }
        @case ('open') {
          @if (connection.pending() || !(connection.setup() || connection.error())) {
            <ng-container [ngTemplateOutlet]="connecting" />
          } @else {
            <h1>Erst an den Rechner, bitte</h1>
            <p role="status">
              {{
                connection.error() || 'Dort ist der Belegritter noch nicht mit Lexware verbunden.'
              }}
            </p>
            <button type="button" matButton="filled" (click)="connection.load()">
              Noch einmal versuchen
            </button>
          }
        }
        @default {
          <ng-container [ngTemplateOutlet]="connecting" />
        }
      }
    }
    <ng-template #connecting>
      <h1>Ich verbinde dich mit deinem Rechner</h1>
      <mat-progress-bar mode="indeterminate" aria-label="Die Verbindung wird aufgebaut" />
    </ng-template>
  `,
  styles: `
    :host {
      display: block;
      padding: 32px 24px;
    }

    .brand {
      display: flex;
      align-items: center;
      gap: 12px;
      font: var(--mat-sys-title-large);
    }

    .number {
      margin: 0 0 16px;
      font: var(--mat-sys-display-medium);
      font-variant-numeric: tabular-nums;
    }

    .choice {
      display: flex;
      flex-wrap: wrap;
      gap: 12px;
      margin-top: 24px;
    }

    h1 {
      margin: 32px 0 16px;
      font: var(--mat-sys-headline-small);
    }
  `,
})
export class PhoneGate {
  readonly link = inject(PhoneLink);
  readonly connection = inject(Connection);

  again(): void {
    this.link.state.set('connecting');
    void this.link.begin();
  }
}
