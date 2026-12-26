import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Connection } from './data/connection';
import { SetupPage } from './features/setup/setup';
import { Shell } from './shell/shell';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, SetupPage, Shell],
  template: `
    @if (connection.ready()) {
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

  constructor() {
    void this.connection.load();
  }
}
