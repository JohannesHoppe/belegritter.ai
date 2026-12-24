import { Injectable, Injector, inject } from '@angular/core';
import { ComponentType } from '@angular/cdk/portal';
import { MAT_DIALOG_DATA, MatDialog, MatDialogRef } from '@angular/material/dialog';
import { UiBreakpoints } from '../breakpoints';

/** Daten-Token für Sheet-Komponenten: `inject<MeineDaten>(UI_SHEET_DATA)`. */
export const UI_SHEET_DATA = MAT_DIALOG_DATA;
/** Referenz auf das offene Sheet (schließen mit Ergebnis): `inject<UiSheetRef<Me, R>>(UiSheetRef)`. */
export { MatDialogRef as UiSheetRef };

/**
 * Am Desktop beginnt die Tastatur im ersten Feld des Sheets, nicht auf dem ×-Knopf im Kopf: wer
 * ein Sheet öffnet und lostippt, schreibt ins Feld, und eine Leertaste schließt nichts. Ohne Feld
 * nimmt sie das erste Bedienelement im Inhalt, dann die Knopfzeile. Am Telefon bleibt der Fokus
 * im Kopf, damit sich die Bildschirmtastatur nicht ungefragt öffnet.
 */
const SHEET_FIRST_FIELD =
  '.frame-body :is(input:not([type=hidden]), textarea, select, mat-select, button, a[href]), ' +
  '.frame-actions button';

/**
 * Das eine Formular-Idiom des Kits: ein Sheet. Auf dem Desktop als Seitenblatt rechts, auf dem
 * Telefon bildschirmfüllend. Beides ist derselbe Dialog, nur die Maße unterscheiden sich. Die
 * Sheet-Komponente rahmt ihren Inhalt mit `ui-sheet-frame`.
 */
@Injectable({ providedIn: 'root' })
export class UiSheet {
  private readonly dialog = inject(MatDialog);
  private readonly bp = inject(UiBreakpoints);

  /**
   * `injector`: der Injector der aufrufenden Komponente, damit das Sheet routen-lokale Services
   * erreicht. Ohne Angabe gilt der Root-Injector.
   */
  open<C, D, R = unknown>(
    component: ComponentType<C>,
    data: D,
    opts: { width?: string; injector?: Injector } = {},
  ): MatDialogRef<C, R> {
    const ref = this.bp.phone()
      ? this.dialog.open<C, D, R>(component, {
          data,
          injector: opts.injector,
          width: '100vw',
          maxWidth: '100vw',
          height: '100dvh',
          maxHeight: '100dvh',
          panelClass: 'ui-sheet-full',
          autoFocus: 'first-tabbable',
        })
      : this.dialog.open<C, D, R>(component, {
          data,
          injector: opts.injector,
          width: opts.width ?? '460px',
          maxWidth: '100vw',
          height: '100dvh',
          maxHeight: '100dvh',
          position: { top: '0', right: '0' },
          panelClass: 'ui-sheet-side',
          autoFocus: SHEET_FIRST_FIELD,
        });
    // Zoneless läuft die erste Änderungserkennung des Sheet-Inhalts erst im nächsten Tick. Bis dahin
    // stehen die Felder schon im DOM, aber die Formular-Direktiven sind noch nicht verdrahtet: Text,
    // der in diesem Fenster getippt wird, ginge verloren. Deshalb die
    // Bindungen sofort aufsetzen.
    ref.componentRef?.changeDetectorRef.detectChanges();
    return ref;
  }
}
