import { Component, DOCUMENT, Injectable, inject } from '@angular/core';
import {
  MAT_DIALOG_DATA,
  MatDialog,
  MatDialogModule,
  MatDialogRef,
  MatDialogState,
} from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';

/**
 * Gewicht der Frage, sichtbar am Bestätigen-Knopf: `primary` gefüllt (harmlos, nur eine
 * Rückversicherung), `warning` tonal in Tertiär-Farbe (umkehrbar, aber folgenreich),
 * `danger` rot (unumkehrbar).
 */
export type UiConfirmType = 'primary' | 'warning' | 'danger';

export interface UiConfirmOptions {
  title: string;
  message: string;
  confirmText?: string;
  cancelText?: string;
  type?: UiConfirmType;
  /** Kurzform für `type: 'danger'`; `type` hat Vorrang. */
  danger?: boolean;
}

interface UiConfirmData {
  title: string;
  message: string;
  confirmText: string;
  cancelText: string;
  type: UiConfirmType;
}

/** Die offene Frage: ihr Dialog, das Ziel der Fokus-Rückgabe und ihre Zusage. */
interface PendingConfirm {
  readonly ref: MatDialogRef<UiConfirmDialog, boolean>;
  /** Element, von dem aus die Frage ausgelöst wurde; bekommt den Fokus zurück. */
  readonly focusOrigin: HTMLElement | null;
  /** Löst die Zusage auf, und zwar genau einmal, egal wie der Dialog schließt. */
  settle(answer: boolean): void;
}

/** Bestätigen-dann-Aktion: ein zentrierter Dialog, auf allen Breiten gleich. */
@Component({
  selector: 'ui-confirm-dialog',
  imports: [MatDialogModule, MatButtonModule],
  templateUrl: './ui-confirm-dialog.html',
  styleUrl: './ui-confirm-dialog.scss',
})
export class UiConfirmDialog {
  readonly data = inject<UiConfirmData>(MAT_DIALOG_DATA);
  private readonly ref = inject<MatDialogRef<UiConfirmDialog, boolean>>(MatDialogRef);

  confirm(): void {
    this.ref.close(true);
  }

  cancel(): void {
    this.ref.close(false);
  }
}

@Injectable({ providedIn: 'root' })
export class UiConfirm {
  private readonly dialog = inject(MatDialog);
  private readonly doc = inject(DOCUMENT);

  /** Die eine Frage, die gerade auf dem Schirm liegt; null, solange keine offen ist. */
  private pending: PendingConfirm | null = null;

  /**
   * Fragt nach und liefert `true`, sobald bestätigt wurde. Es liegt immer höchstens eine Frage auf
   * dem Schirm: eine noch offene Vorgängerin wird verworfen (ihre Zusage löst mit `false` auf, ihr
   * Dialog schließt), bevor die neue öffnet, damit kein `await` hängen bleibt. Eine schon
   * beantwortete Vorgängerin, deren Dialog nur noch ausblendet, behält ihre echte Antwort.
   */
  confirm(options: UiConfirmOptions): Promise<boolean> {
    // Das Fokus-Ziel der Vorgängerin wandert mit, sonst gäbe die neue den Fokus an den
    // bereits entfernten Dialog zurück statt an die auslösende Stelle.
    const superseded = this.pending;
    const focusOrigin = superseded ? superseded.focusOrigin : this.focusedElement();
    this.dismissPending();

    const data: UiConfirmData = {
      title: options.title,
      message: options.message,
      confirmText: options.confirmText ?? 'Bestätigen',
      cancelText: options.cancelText ?? 'Abbrechen',
      type: options.type ?? (options.danger ? 'danger' : 'primary'),
    };
    const ref = this.dialog.open<UiConfirmDialog, UiConfirmData, boolean>(UiConfirmDialog, {
      data,
      width: '440px',
      maxWidth: 'calc(100vw - 32px)',
      autoFocus: 'dialog',
      role: 'alertdialog',
      restoreFocus: focusOrigin ?? true,
    });

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const pending: PendingConfirm = {
        ref,
        focusOrigin,
        settle: (answer) => {
          if (settled) {
            return;
          }
          settled = true;
          if (this.pending === pending) {
            this.pending = null;
          }
          resolve(answer);
        },
      };
      this.pending = pending;
      // Deckt jeden Weg nach draußen ab: beide Knöpfe, Escape und den Klick auf den Hintergrund.
      ref.afterClosed().subscribe((result) => pending.settle(result === true));
    });
  }

  /**
   * Verwirft eine noch offene Frage: Zusage auf `false`, Dialog zu.
   *
   * Ein Dialog, der bereits schließt, bleibt unangetastet: seine Antwort steht fest und erreicht die
   * Zusage über `afterClosed()`, das erst nach der Ausblend-Animation feuert. Ihn zu verwerfen würde
   * ein beantwortetes „Ja" durch ein `false` überschreiben, und auf dem Schirm stapeln kann er sich
   * ohnehin nicht mehr.
   */
  private dismissPending(): void {
    const pending = this.pending;
    if (!pending) {
      return;
    }
    this.pending = null;
    if (pending.ref.getState() !== MatDialogState.OPEN) {
      return;
    }
    pending.settle(false);
    pending.ref.close(false);
  }

  private focusedElement(): HTMLElement | null {
    return focusReturnTarget(this.doc);
  }
}

/**
 * Wohin der Fokus nach der Frage zurückkehrt: an das Element, das sie ausgelöst hat. Kam sie aus
 * einem Menü (⋯ > „Entfernen“), ist das der Knopf, der das Menü geöffnet hat; der Menüeintrag ist
 * beim Schließen der Frage längst aus dem Dokument verschwunden.
 */
export function focusReturnTarget(doc: Document): HTMLElement | null {
  const active = doc.activeElement;
  if (!(active instanceof HTMLElement) || active === doc.body) return null;
  const menu = active.closest('[role="menu"]');
  if (menu?.id) {
    const trigger = Array.from(doc.querySelectorAll<HTMLElement>('[aria-controls]')).find(
      (el) => el.getAttribute('aria-controls') === menu.id,
    );
    if (trigger) return trigger;
  }
  return active;
}
