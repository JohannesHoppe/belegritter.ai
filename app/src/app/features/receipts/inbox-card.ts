import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { plural } from '../../shared/plural';
import { UiToast } from '../../ui/toast/ui-toast';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';

/** Der Weg neuer Belege zu Lexware: in den Ordner legen oder hier auswählen, dann hochladen. */
@Component({
  selector: 'app-inbox-card',
  imports: [MatButtonModule, MatIconModule, JobButton, LoadError],
  template: `
    <app-load-error [source]="books.inbox" what="Die neuen Belege im Ordner" />
    @if (books.inbox.value(); as inbox) {
      <section class="card" aria-labelledby="inbox-title" data-testid="inbox">
        <h2 id="inbox-title" class="box-title">Neue Belege</h2>
        <p class="muted" data-testid="inbox-state">
          {{ state() }} Leg PDF, JPG, PNG oder E-Rechnungen (XML) in den Ordner
          <span class="path">{{ inbox.folder }}</span>
          oder wähle sie hier aus.
        </p>
        <div class="cluster">
          <button
            type="button"
            matButton="outlined"
            [disabled]="adding()"
            data-testid="inbox-choose"
            (click)="picker.click()"
          >
            <mat-icon svgIcon="add" aria-hidden="true" />
            Dateien auswählen
          </button>
          <input
            #picker
            type="file"
            multiple
            hidden
            accept=".pdf,.jpg,.jpeg,.png,.xml"
            data-testid="inbox-files"
            (change)="add(picker)"
          />
          @if (inbox.waiting.length) {
            <app-job-button job="uploadReceipts" />
          }
        </div>
      </section>
    }
  `,
  styles: `
    .card {
      margin-bottom: 24px;
    }

    .path {
      overflow-wrap: anywhere;
      color: var(--mat-sys-on-surface);
    }
  `,
})
export class InboxCard {
  readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);

  readonly adding = signal(false);
  readonly state = computed(() => {
    const count = this.books.inbox.value()?.waiting.length ?? 0;
    return count === 0
      ? 'Gerade wartet nichts.'
      : `${plural(count, 'Datei wartet', 'Dateien warten')} auf das Hochladen.`;
  });

  /** Eine Datei nach der anderen; eine abgelehnte hält die übrigen nicht auf. */
  async add(picker: HTMLInputElement): Promise<void> {
    const files = [...(picker.files ?? [])];
    // Sonst löst dieselbe Auswahl beim nächsten Mal nichts aus.
    picker.value = '';
    this.adding.set(true);
    const problems: string[] = [];
    for (const file of files) {
      try {
        await firstValueFrom(this.api.addToInbox(file));
      } catch (error) {
        problems.push(errorMessage(error));
      }
    }
    this.adding.set(false);
    this.books.inbox.reload();
    if (problems.length) this.toast.error(problems.join(' '));
  }
}
