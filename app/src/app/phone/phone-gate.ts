import { NgTemplateOutlet } from '@angular/common';
import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { Connection } from '../data/connection';
import { PhoneLink } from './phone-link';

/** Was das Handy zeigt, solange es nicht mit dem Rechner verbunden ist. */
@Component({
  selector: 'app-phone-gate',
  imports: [NgTemplateOutlet, MatButtonModule, MatProgressBarModule],
  template: `
    <span class="brand"><img src="logo.webp" alt="" width="40" height="40" />belegritter.ai</span>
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
      }
      @case ('away') {
        <h1>Dein Rechner antwortet nicht</h1>
        <p role="status">{{ link.message() }}</p>
        <p>Hilft das nicht, kopple dein Handy in der Übersicht am Rechner neu.</p>
        <button type="button" matButton="filled" (click)="again()">Noch einmal versuchen</button>
      }
      @case ('open') {
        @if (connection.pending() || !(connection.setup() || connection.error())) {
          <ng-container [ngTemplateOutlet]="connecting" />
        } @else {
          <h1>Erst an den Rechner, bitte</h1>
          <p role="status">
            {{ connection.error() || 'Dort ist der Belegritter noch nicht mit Lexware verbunden.' }}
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
