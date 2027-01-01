import { Component, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LexwareView } from './data/lexware-view';
import { Connection } from './data/connection';
import { NewerVersion } from './phone/newer-version';
import { ON_PHONE } from './phone/on-phone';
import { PhoneGate } from './phone/phone-gate';
import { PhoneLink } from './phone/phone-link';
import { SetupPage } from './features/setup/setup';
import { LexwarePanel } from './shell/lexware-panel';
import { Shell } from './shell/shell';

@Component({
  selector: 'app-root',
  imports: [LexwarePanel, PhoneGate, RouterOutlet, SetupPage, Shell],
  template: `
    @if (onPhone && (link.installing() || !(link.state() === 'open' && connection.ready()))) {
      <app-phone-gate />
    } @else if (connection.ready()) {
      <app-shell><router-outlet /></app-shell>
    } @else {
      <div class="start" [class.start--beside]="lexware.shown()">
        <main>
          @defer {
            <app-setup />
          }
        </main>
        @if (lexware.shown()) {
          <app-lexware-panel plain />
        }
      </div>
    }
  `,
  styles: `
    /* Beim Einrichten meldet sich der Nutzer in Lexware an und liest daneben, wie es weitergeht. Ist es
       dafür zu schmal, steht Lexware darunter. */
    .start--beside {
      display: grid;
      grid-template: minmax(0, 1fr) / minmax(0, 2fr) minmax(0, 3fr);
      height: 100dvh;
      background: var(--mat-sys-surface-container-low);

      main {
        overflow-y: auto;
        background: var(--mat-sys-surface);
      }
    }

    @media (max-width: 1023.98px) {
      .start--beside {
        grid-template: minmax(0, 1fr) minmax(0, 2fr) / minmax(0, 1fr);
      }
    }
  `,
})
export class App {
  readonly connection = inject(Connection);
  readonly onPhone = inject(ON_PHONE);
  readonly link = inject(PhoneLink);
  readonly lexware = inject(LexwareView);
  /** Bringt nach dem Neuladen zurück, was angefangen im Feld stand. */
  private readonly newer = inject(NewerVersion);

  constructor() {
    if (!this.onPhone) void this.connection.load();
    else {
      void this.link.begin();
      effect(() => {
        if (this.link.state() === 'open') untracked(() => void this.start());
      });
    }
  }

  /** Reißt die Leitung ab, bevor der Rechner das erste Mal geantwortet hat, verbindet sich das Handy von selbst neu. Danach kümmert sich `Live` darum. */
  private async start(): Promise<void> {
    await this.connection.load();
    if (this.connection.lost()) await this.link.lose();
  }
}
