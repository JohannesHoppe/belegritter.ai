import { Component, inject, input } from '@angular/core';
import { MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

/**
 * Rahmen einer Sheet-Komponente: Titel und Schließen oben, Inhalt in der Mitte, Aktionen unten an
 * fester Stelle (`[sheet-actions]`, Abbrechen links, Speichern rechts). Die Sheet-Komponente legt
 * ihr `<form>` UM den Rahmen, damit Enter im Feld absendet.
 */
@Component({
  selector: 'ui-sheet-frame',
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  templateUrl: './ui-sheet-frame.html',
  styleUrl: './ui-sheet-frame.scss',
  // Ohne diese Zeile zeigt der Browser den Titel zusätzlich als Hinweis unter der Maus.
  host: { '[attr.title]': 'null' },
})
export class UiSheetFrame {
  private readonly ref = inject(MatDialogRef, { optional: true });

  readonly title = input.required<string>();
  readonly hint = input<string>('');

  close(): void {
    this.ref?.close();
  }
}
