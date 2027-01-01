import { Component, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

/** Der eine Leerzustand: Icon, Titel, Hinweis, optional eine Aktion (`[empty-action]`). */
@Component({
  selector: 'ui-empty-state',
  imports: [MatIconModule],
  templateUrl: './ui-empty-state.html',
  styleUrl: './ui-empty-state.scss',
  // Ohne diese Zeile zeigt der Browser den Titel zusätzlich als Hinweis unter der Maus.
  host: { '[attr.title]': 'null' },
})
export class UiEmptyState {
  readonly icon = input<string>('list');
  /** Optionale Illustration statt des neutralen Icons. */
  readonly image = input<string>('');
  readonly title = input.required<string>();
  readonly hint = input<string>('');
  readonly testid = input<string>('empty-state');
}
