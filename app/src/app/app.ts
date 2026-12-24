import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Live } from './data/live';
import { Shell } from './shell/shell';

@Component({
  selector: 'app-root',
  imports: [RouterOutlet, Shell],
  template: `<app-shell><router-outlet /></app-shell>`,
})
export class App {
  constructor() {
    inject(Live).connect();
  }
}
