import { Component, computed, inject, signal } from '@angular/core';
import { MatButton } from '@angular/material/button';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../data/api';
import { Books } from '../data/books';
import { Live } from '../data/live';
import { UiConfirm } from '../ui/confirm/ui-confirm';
import { UiToast } from '../ui/toast/ui-toast';

/** Der Schalter zwischen *Nur ansehen* und *Arbeiten*. Er nennt, was nach dem Klick gilt. */
@Component({
  selector: 'app-stage-switch',
  imports: [MatButton],
  template: `
    <button
      type="button"
      matButton="outlined"
      data-testid="mode-switch"
      [title]="
        live.blockedFor(false) ||
        (reading() ? '' : 'Danach ändert der Belegritter nichts mehr in Lexware.')
      "
      [disabled]="!!live.blockedFor(false) || pending()"
      (click)="switch()"
    >
      {{ reading() ? 'Arbeiten lassen' : 'Nur ansehen' }}
    </button>
  `,
  styles: `
    /* Der Knopf steht auf wechselnden Grundfarben und übernimmt deren Schriftfarbe. */
    button:not(:disabled) {
      border-color: currentcolor;
      color: inherit;
    }
  `,
})
export class StageSwitch {
  readonly live = inject(Live);
  private readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly ask = inject(UiConfirm);
  private readonly toast = inject(UiToast);
  readonly pending = signal(false);
  readonly reading = computed(() => this.books.stage() === 'read');

  /** Nur die Freigabe fragt nach. Zurück zu *Nur ansehen* kann nichts schaden. */
  async switch(): Promise<void> {
    const mode = this.reading() ? 'work' : 'read';
    if (
      mode === 'work' &&
      !(await this.ask.confirm({
        title: `In „${this.books.overview.value()?.companyName}“ arbeiten?`,
        message:
          'Der Belegritter lädt dann Belege hoch, bucht und verknüpft in diesem Lexware-Konto. Selbstständig erledigt er nur, was du ihm erlaubt hast, sonst fragt er dich. Festgeschriebene Buchungen lassen sich nicht zurücknehmen.',
        confirmText: 'Arbeiten lassen',
        type: 'warning',
      }))
    )
      return;
    this.pending.set(true);
    try {
      await firstValueFrom(this.api.setMode(mode));
      this.books.overview.patch({ stage: mode });
      this.books.reload(['overview', 'reports']);
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.pending.set(false);
    }
  }
}
