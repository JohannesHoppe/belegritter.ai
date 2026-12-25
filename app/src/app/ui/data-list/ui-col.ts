import { Directive, TemplateRef, inject, input } from '@angular/core';

/**
 * Rolle einer Spalte in der Daten-Liste:
 * - `primary`: der Titel der Zeile (Telefon: erste Zeile, Desktop: hervorgehoben)
 * - `secondary`: zweite Zeile am Telefon, normale Spalte am Desktop
 * - `meta`: rechts am Telefon (kurze Werte wie ein Betrag), normale Spalte am Desktop
 * - `default`: nur am Desktop sichtbar
 */
export type UiColRole = 'primary' | 'secondary' | 'meta' | 'default';

/**
 * Spalte einer `ui-data-list`: `<ng-template uiCol="name" label="Name" role="primary" let-item>`.
 * Die Vorlage rendert den Zellinhalt, die Liste entscheidet je Breite, wo er steht.
 */
@Directive({ selector: 'ng-template[uiCol]' })
export class UiCol {
  readonly key = input.required<string>({ alias: 'uiCol' });
  readonly label = input<string>('');
  readonly role = input<UiColRole>('default');
  readonly align = input<'start' | 'end'>('start');
  /** CSS-Breite der Desktop-Spalte, z. B. '8rem'; leer = automatisch. */
  readonly width = input<string>('');
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * Bild am Anfang jeder Zeile einer `ui-data-list`: `<ng-template uiRowLead let-item>`. Es darf ein
 * Knopf sein und steht am Telefon deshalb neben der Zeile, nicht darin.
 */
@Directive({ selector: 'ng-template[uiRowLead]' })
export class UiRowLead {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
}

/**
 * Zeilen-Aktionen einer `ui-data-list`: `<ng-template uiRowActions let-item>`.
 * Am Telefon stehen sie neben einer bedienbaren Zeile und in einer Anzeige-Zeile, am Desktop in der
 * letzten Spalte. `phone` = false blendet
 * sie am Telefon aus; eine bedienbare Zeile zeigt dort dann den Weiter-Pfeil, und die Aktionen
 * liegen in der Unterseite oder im Sheet, das der Zeilen-Tipp öffnet.
 */
@Directive({ selector: 'ng-template[uiRowActions]' })
export class UiRowActions {
  readonly template = inject<TemplateRef<unknown>>(TemplateRef);
  readonly phone = input<boolean>(true);
}
