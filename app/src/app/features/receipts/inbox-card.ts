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
        <p class="muted">
          Leg Belege als PDF, JPG, PNG oder E-Rechnung (XML) in diesen Ordner. Wählst du sie hier
          aus, kommt eine Kopie hinein.
        </p>
        <p class="path">{{ inbox.folder }}</p>
        <div data-testid="inbox-state">
          @if (inbox.waiting.length) {
            <p>{{ waiting() }}</p>
            <ul>
              @for (name of inbox.waiting.slice(0, shown); track name) {
                <li>{{ name }}</li>
              }
              @if (inbox.waiting.length > shown) {
                <li>und {{ inbox.waiting.length - shown }} weitere</li>
              }
            </ul>
            <p class="muted">
              Beim Hochladen kommt jeder Beleg einmal zu Lexware. Danach verschiebe ich die Datei in
              den Unterordner „erledigt“. Gelöscht wird nichts, und was nicht ankommt, bleibt hier
              liegen.
              @if (books.stage() === 'work') {
                Sehe ich regelmäßig nach, lade ich neue Dateien auch von selbst hoch.
              }
            </p>
          } @else {
            <p>Gerade liegt nichts Neues darin.</p>
          }
        </div>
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
          @if (inbox.movable) {
            <button
              type="button"
              matButton
              [disabled]="adding()"
              data-testid="inbox-move"
              (click)="move()"
            >
              Anderen Ordner nehmen
            </button>
          }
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

    .path,
    li {
      overflow-wrap: anywhere;
    }

    ul {
      margin: 4px 0 12px;
      padding-left: 20px;
    }
  `,
})
export class InboxCard {
  readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);

  readonly adding = signal(false);
  /** Mehr Namen machten die Karte zu lang. */
  readonly shown = 5;
  readonly waiting = computed(() =>
    plural(
      this.books.inbox.value()?.waiting.length ?? 0,
      'Datei ist noch nicht in Lexware:',
      'Dateien sind noch nicht in Lexware:',
    ),
  );

  /** Was im bisherigen Ordner liegt, bleibt dort. Das muss der Nutzer wissen. */
  async move(): Promise<void> {
    const before = this.books.inbox.value();
    this.adding.set(true);
    try {
      const { folder } = await firstValueFrom(this.api.moveInbox());
      if (folder === before?.folder) return;
      const left = before?.waiting.length
        ? ` ${plural(before.waiting.length, 'Datei liegt', 'Dateien liegen')} noch im bisherigen Ordner, verschieb sie bitte selbst.`
        : '';
      this.toast.success(`Deine Belege kommen jetzt aus ${folder}.${left}`);
    } catch (error) {
      this.toast.error(errorMessage(error));
    } finally {
      this.adding.set(false);
      this.books.inbox.reload();
    }
  }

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
