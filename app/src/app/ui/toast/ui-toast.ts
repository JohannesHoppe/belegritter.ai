import { Injectable, computed, inject, signal } from '@angular/core';
import { LexwareView } from '../../data/lexware-view';
import { MatSnackBar, MatSnackBarRef, TextOnlySnackBar } from '@angular/material/snack-bar';

export type UiToastKind = 'info' | 'success' | 'warning' | 'error';

/** Standzeit und Aussehen je Art. */
interface UiToastStyle {
  /** Standzeit in Millisekunden. */
  duration: number;
  /** Zusätzliche Panel-Klasse aus dem Theme; fehlt sie, bleibt die Snackbar neutral. */
  panelClass?: string;
  /** Ob die Snackbar einen Schließen-Knopf trägt. */
  closable: boolean;
}

/**
 * Standzeit steigt mit dem Gewicht: Erfolg und Hinweis verschwinden schnell, die Warnung steht
 * länger, der Fehler am längsten. Wer länger steht, trägt einen Schließen-Knopf, damit man in Ruhe
 * lesen und ihn danach selbst wegräumen kann.
 */
const TOAST_STYLES: Record<UiToastKind, UiToastStyle> = {
  info: { duration: 5000, closable: false },
  success: { duration: 5000, closable: false },
  warning: { duration: 8000, panelClass: 'ui-toast-warning', closable: true },
  error: { duration: 12000, panelClass: 'ui-toast-error', closable: true },
};

/**
 * Die eine Rückmeldung des Kits: eine Snackbar unten in der Mitte. Erfolg und Hinweis bleiben
 * neutral und kurz, die Warnung steht länger in den Tertiärfarben, der Fehler am längsten in Rot;
 * Warnung und Fehler tragen einen Schließen-Knopf.
 */
@Injectable({ providedIn: 'root' })
export class UiToast {
  private readonly snack = inject(MatSnackBar);
  private readonly lexware = inject(LexwareView);
  private readonly failure = signal<MatSnackBarRef<TextOnlySnackBar> | null>(null);
  /** Ob gerade ein Fehler zu lesen ist. */
  readonly failing = computed(() => this.failure() !== null);

  show(
    message: string,
    opts: { kind?: UiToastKind; action?: string; duration?: number } = {},
  ): MatSnackBarRef<TextOnlySnackBar> {
    const style = TOAST_STYLES[opts.kind ?? 'info'];
    return this.snack.open(message, opts.action ?? (style.closable ? 'Schließen' : undefined), {
      duration: opts.duration ?? style.duration,
      panelClass: style.panelClass ? ['ui-toast', style.panelClass] : ['ui-toast'],
      // Rechts läge Lexware darüber.
      horizontalPosition: this.lexware.shown() ? 'start' : 'center',
      verticalPosition: 'bottom',
    });
  }

  success(message: string): void {
    this.show(message, { kind: 'success' });
  }

  info(message: string): void {
    this.show(message, { kind: 'info' });
  }

  warning(message: string): void {
    this.show(message, { kind: 'warning' });
  }

  error(message: string): void {
    const shown = this.show(message, { kind: 'error' });
    this.failure.set(shown);
    shown.afterDismissed().subscribe(() => this.failure.update((f) => (f === shown ? null : f)));
  }
}
