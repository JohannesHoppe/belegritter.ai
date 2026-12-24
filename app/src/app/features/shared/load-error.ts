import { Component, input } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { Loaded } from '../../data/books';

/** Der Ladefehler über einer Liste, mit dem Weg, es noch einmal zu versuchen. */
@Component({
  selector: 'app-load-error',
  imports: [MatButtonModule],
  template: `
    @if (source().failed()) {
      <div class="banner-error" role="alert" data-testid="load-error">
        {{ what() }} konnten nicht geladen werden.
        <button type="button" matButton (click)="source().reload()">Erneut versuchen</button>
      </div>
    }
  `,
})
export class LoadError {
  readonly source = input.required<Loaded<unknown>>();
  /** Mehrzahl mit Artikel, z. B. „Die Belege“. */
  readonly what = input.required<string>();
}
