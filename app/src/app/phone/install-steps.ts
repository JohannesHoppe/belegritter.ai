import { NgTemplateOutlet } from '@angular/common';
import { Component, DOCUMENT, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { PhoneLink } from './phone-link';

/** Wo Safari das Teilen versteckt, wechselt von iOS zu iOS. Eine Anleitung, die nicht zum eigenen iPhone passt, hilft niemandem. */
export function shareMenu(agent: string): 'lines' | 'dots' | 'share' {
  const safari = Number(/iPhone.*Version\/(\d+)/.exec(agent)?.[1] ?? 0);
  return safari >= 27 ? 'lines' : safari === 26 ? 'dots' : 'share';
}

/** Nach dem Koppeln: Schritt für Schritt auf den Startbildschirm. Dort ist der Belegritter gleich verbunden. */
@Component({
  selector: 'app-install-steps',
  imports: [MatButtonModule, NgTemplateOutlet],
  template: `
    <h1>Geschafft, wir sind verbunden</h1>
    <p>
      Leg mich noch auf deinen Startbildschirm. Dann hast du mich immer zur Hand, und ich kann mich
      melden, wenn ich dich brauche.
    </p>
    <ol data-testid="install">
      @if (menu !== 'share') {
        <li>
          Tippe unten
          @if (menu === 'lines') {
            links neben der Adresse auf
            <svg viewBox="0 0 24 24" role="img" aria-label="die drei Striche">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
          } @else {
            rechts auf
            <svg viewBox="0 0 24 24" role="img" aria-label="die drei Punkte">
              <path class="dots" d="M5 12h.01M12 12h.01M19 12h.01" />
            </svg>
          }
        </li>
      }
      <li>Tippe auf <ng-container [ngTemplateOutlet]="share" /> <strong>Teilen</strong></li>
      @if (menu !== 'share') {
        <li>Tippe auf <strong>Mehr anzeigen</strong></li>
      }
      <li>
        Tippe auf <strong>Zum Home-Bildschirm</strong> und dann auf <strong>Hinzufügen</strong>
      </li>
      <li>Öffne mich auf deinem Startbildschirm</li>
    </ol>
    <button type="button" matButton data-testid="install-later" (click)="link.later()">
      Später
    </button>
    <ng-template #share>
      <svg viewBox="0 0 24 24" aria-hidden="true">
        <path d="M8 9H5v12h14V9h-3M12 15V2M8 6l4-4 4 4" />
      </svg>
    </ng-template>
  `,
  styles: `
    h1 {
      margin: 32px 0 16px;
      font: var(--mat-sys-headline-small);
    }

    ol {
      display: grid;
      gap: 16px;
      margin: 24px 0;
      padding-left: 24px;
    }

    svg {
      width: 22px;
      height: 22px;
      vertical-align: -5px;
      fill: none;
      stroke: currentColor;
      stroke-width: 2;
      stroke-linecap: round;
    }

    .dots {
      stroke-width: 4;
    }
  `,
})
export class InstallSteps {
  readonly link = inject(PhoneLink);
  readonly menu = shareMenu(inject(DOCUMENT).defaultView?.navigator.userAgent ?? '');
}
