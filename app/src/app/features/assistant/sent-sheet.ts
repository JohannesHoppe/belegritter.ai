import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { firstValueFrom } from 'rxjs';
import type { SentRow } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { dollars, moment } from '../../shared/format';
import { UiSheetFrame } from '../../ui/sheet/ui-sheet-frame';

const PAGE = 20;

/** Zum Nachlesen: jede Anfrage an den KI-Anbieter im Wortlaut. */
@Component({
  selector: 'app-sent-sheet',
  imports: [MatButtonModule, MatProgressBarModule, UiSheetFrame],
  templateUrl: './sent-sheet.html',
  styleUrl: './sent-sheet.scss',
})
export class SentSheet {
  private readonly api = inject(Api);

  readonly rows = signal<SentRow[] | undefined>(undefined);
  readonly error = signal('');
  readonly shown = signal(PAGE);
  readonly visible = computed(() => this.rows()?.slice(0, this.shown()) ?? []);
  readonly open = signal<{ id: number; text: string } | undefined>(undefined);
  readonly moment = moment;
  readonly dollars = dollars;

  constructor() {
    void this.load(async () => this.rows.set(await firstValueFrom(this.api.sentRequests())));
  }

  older(): void {
    this.shown.update((n) => n + PAGE);
  }

  async toggle(id: number): Promise<void> {
    if (this.open()?.id === id) {
      this.open.set(undefined);
      return;
    }
    await this.load(async () => {
      const { text } = await firstValueFrom(this.api.sentText(id));
      this.open.set({ id, text });
    });
  }

  private async load(work: () => Promise<void>): Promise<void> {
    this.error.set('');
    try {
      await work();
    } catch (error) {
      this.error.set(errorMessage(error));
    }
  }
}
