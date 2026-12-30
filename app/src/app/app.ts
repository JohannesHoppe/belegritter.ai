import { Component, effect, inject, untracked } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Connection } from './data/connection';
import { NewerVersion } from './phone/newer-version';
import { ON_PHONE } from './phone/on-phone';
import { PhoneGate } from './phone/phone-gate';
import { PhoneLink } from './phone/phone-link';
import { SetupPage } from './features/setup/setup';
import { Shell } from './shell/shell';

@Component({
  selector: 'app-root',
  imports: [PhoneGate, RouterOutlet, SetupPage, Shell],
  template: `
    @if (onPhone && (link.installing() || !(link.state() === 'open' && connection.ready()))) {
      <app-phone-gate />
    } @else if (connection.ready()) {
      <app-shell><router-outlet /></app-shell>
    } @else {
      <main>
        @defer {
          <app-setup />
        }
      </main>
    }
  `,
})
export class App {
  readonly connection = inject(Connection);
  readonly onPhone = inject(ON_PHONE);
  readonly link = inject(PhoneLink);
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
