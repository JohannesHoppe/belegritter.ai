import { Component, input } from '@angular/core';

/** Spaltenbreite: `narrow` (720px) für Lese-Seiten, `default` (1200px) für Listen und Übersichten. */
export type UiPageWidth = 'narrow' | 'default';

/**
 * Seitenkopf des Kits: Titel, optional Untertitel, rechts genau eine Primäraktion
 * (`[page-actions]`). Der Inhalt folgt darunter.
 */
@Component({
  selector: 'ui-page',
  templateUrl: './ui-page.html',
  styleUrl: './ui-page.scss',
  // Ohne diese Zeile zeigt der Browser den Titel zusätzlich als Hinweis unter der Maus.
  host: { '[attr.title]': 'null' },
})
export class UiPage {
  readonly title = input.required<string>();
  readonly subtitle = input<string>('');
  readonly width = input<UiPageWidth>('default');
}
