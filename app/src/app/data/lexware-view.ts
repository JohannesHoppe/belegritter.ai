import { DOCUMENT, DestroyRef, Injectable, computed, effect, inject, signal } from '@angular/core';
import type { LexwareShown, Place, ShellWindow } from '@protocol';

/**
 * Das echte Lexware im Fenster der Desktop-Anwendung. Die Hülle legt es über die Oberfläche, genau auf
 * den Platz, den diese freihält. Deshalb verdeckte es auch jeden Dialog: Solange etwas darüber liegen
 * muss, steht dort ein Bild davon.
 */
@Injectable({ providedIn: 'root' })
export class LexwareView {
  private readonly document = inject(DOCUMENT);
  private readonly shell = (
    this.document.defaultView as (Window & { belegritter?: ShellWindow }) | null
  )?.belegritter;

  /** Was gerade zu sehen ist; `null`, solange Lexware nicht offen ist, im Browser und am Handy immer. */
  readonly shown = signal<LexwareShown | null>(null);
  private readonly place = signal<Place | null>(null);
  private readonly overlaid = signal(false);
  /** Beim Ziehen am Rand finge Lexware die Maus ab, sobald sie darüber gerät. */
  readonly dragging = signal(false);
  private readonly covered = computed(() => this.overlaid() || this.dragging());
  /** Das Bild, das solange an seiner Stelle steht. */
  readonly picture = signal<string | null>(null);

  constructor() {
    const { shell } = this;
    if (!shell) return;
    shell.onLexware((shown) => this.shown.set(shown));
    effect(() => {
      const place = this.place();
      if (!this.covered()) {
        shell.place(place);
        this.picture.set(null);
        return;
      }
      if (this.picture() !== null) return;
      void shell.picture().then((picture) => {
        if (!this.covered()) return;
        this.picture.set(picture);
        shell.place(null);
      });
    });
    const look = () => this.overlaid.set(this.somethingAbove());
    const watch = new MutationObserver(() => requestAnimationFrame(look));
    watch.observe(this.document.body, { childList: true, subtree: true });
    inject(DestroyRef).onDestroy(() => watch.disconnect());
  }

  /** `null`, wenn die Oberfläche keinen Platz mehr freihält. */
  hold(place: Place | null): void {
    const now = this.place();
    if (
      place &&
      now &&
      (['x', 'y', 'width', 'height'] as const).every((side) => place[side] === now[side])
    )
      return;
    this.place.set(place);
  }

  closeExtra(): void {
    this.shell?.closeExtra();
  }

  private somethingAbove(): boolean {
    const place = this.place();
    if (!place) return false;
    // Dialoge dunkeln alles ab. Ein Menü stört nur, wenn es wirklich bis über Lexware reicht.
    if (this.document.querySelector('.cdk-overlay-dark-backdrop')) return true;
    return [...this.document.querySelectorAll('.cdk-overlay-pane')].some((pane) => {
      const { left, right, top, bottom } = pane.getBoundingClientRect();
      return (
        right > left &&
        bottom > top &&
        right > place.x &&
        left < place.x + place.width &&
        bottom > place.y &&
        top < place.y + place.height
      );
    });
  }
}
