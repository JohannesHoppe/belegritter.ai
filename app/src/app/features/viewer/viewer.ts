import { Injectable, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import type { Viewable } from '@protocol';
import { NewerVersion } from '../../phone/newer-version';
import type { ViewerDialog } from './viewer-dialog';

/** Öffnet Belege und Umsätze im Großen, gleich ob der Nutzer tippt oder im Gespräch danach fragt. Es ist immer höchstens einer offen. */
@Injectable({ providedIn: 'root' })
export class Viewer {
  private readonly dialog = inject(MatDialog);
  private readonly newer = inject(NewerVersion);
  private turn = 0;
  private current: MatDialogRef<ViewerDialog> | null = null;

  /** Das Fenster lädt erst hier. Es enthält selbst Knöpfe, die diesen Dienst brauchen, und fest eingebunden lüden sich beide im Kreis. */
  async open(what: Viewable): Promise<void> {
    const turn = ++this.turn;
    const loaded = await import('./viewer-dialog').catch(() => undefined);
    if (turn !== this.turn) return;
    if (!loaded) return this.newer.openWindow();
    const { ViewerDialog } = loaded;
    this.current?.close();
    const ref = this.dialog.open<ViewerDialog, Viewable>(ViewerDialog, {
      data: what,
      autoFocus: 'dialog',
      // Ein Beleg braucht den ganzen Platz. Zu einem Umsatz gibt es nur wenige Zeilen.
      ...(what.kind === 'document'
        ? {
            width: '100vw',
            maxWidth: '100vw',
            height: '100dvh',
            maxHeight: '100dvh',
            panelClass: 'ui-sheet-full',
          }
        : { width: '640px', maxWidth: '96vw' }),
    });
    this.current = ref;
    ref.afterClosed().subscribe(() => {
      if (this.current === ref) this.current = null;
    });
  }
}
