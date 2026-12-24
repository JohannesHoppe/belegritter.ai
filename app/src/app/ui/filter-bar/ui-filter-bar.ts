import { Component, computed, input } from '@angular/core';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { of, startWith, switchMap } from 'rxjs';

/**
 * Die eine Filterzeile über einer Liste: Suchfeld, daneben die Auswahlfelder der Fläche
 * (Standard-Slot, jedes mit der Kit-Klasse `.filter-field`), darunter die Anzahl der Treffer.
 *
 * Das Suchfeld gehört der Fläche, nicht der Zeile: sie übergibt ihr `FormControl` und behält damit
 * Entprellung, Zurücksetzen und die Frage, was gefiltert wird. `ui-data-list` benutzt denselben
 * Baustein, damit die Suche über einer Tabelle und die Suche über einer eigenen Darstellung
 * gleich aussehen und gleich zu bedienen sind.
 */
@Component({
  selector: 'ui-filter-bar',
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
  ],
  templateUrl: './ui-filter-bar.html',
  styleUrl: './ui-filter-bar.scss',
})
export class UiFilterBar {
  /** Ohne Control gibt es kein Suchfeld: die Zeile trägt dann nur Auswahlfelder und Anzahl. */
  readonly control = input<FormControl<string> | null>(null);
  readonly label = input<string>('Suchen');
  /** Beispiel-Eingabe, wo die Beschriftung allein nicht verrät, wonach sich suchen lässt. */
  readonly placeholder = input<string>('');
  readonly searchTestid = input<string>('list-search');
  /** Leer heißt: keine Zählzeile. */
  readonly countText = input<string>('');
  readonly countTestid = input<string>('list-count');

  private readonly value = toSignal(
    toObservable(this.control).pipe(
      switchMap((c) => (c ? c.valueChanges.pipe(startWith(c.value)) : of(''))),
    ),
    { initialValue: '' },
  );

  readonly hasText = computed(() => this.value().length > 0);

  resetSearch(): void {
    this.control()?.setValue('');
  }
}
