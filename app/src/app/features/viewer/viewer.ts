import { Injectable, inject } from '@angular/core';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import type { Viewable } from '@protocol';
import { ViewerDialog } from './viewer-dialog';

/** Öffnet Belege und Umsätze im Großen, gleich ob der Nutzer tippt oder im Gespräch danach fragt. Es ist immer höchstens einer offen. */
@Injectable({ providedIn: 'root' })
export class Viewer {
  private readonly dialog = inject(MatDialog);
  private current: MatDialogRef<ViewerDialog> | null = null;

  open(what: Viewable): void {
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
