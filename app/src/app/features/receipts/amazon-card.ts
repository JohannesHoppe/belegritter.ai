import { Component, computed, inject } from '@angular/core';
import { Books } from '../../data/books';
import { JobButton } from '../shared/job-button';

/** Rechnungen aus dem eigenen Konto bei Amazon. */
@Component({
  selector: 'app-amazon-card',
  imports: [JobButton],
  template: `
    @if (shown()) {
      <section class="card" aria-labelledby="amazon-title" data-testid="amazon">
        <h2 id="amazon-title" class="box-title">Rechnungen von Amazon</h2>
        <p class="muted">
          Fehlt zu einer Abbuchung von Amazon der Beleg, hole ich die Rechnung aus deinen
          Bestellungen. Du meldest dich dazu im Fenster selbst bei Amazon an.
        </p>
        <app-job-button job="searchAmazon" />
      </section>
    }
  `,
  styleUrl: './mail-card.scss',
})
export class AmazonCard {
  private readonly books = inject(Books);

  /** Im Übungsbetrieb gibt es kein Konto bei Amazon. */
  readonly shown = computed(() => {
    const stage = this.books.stage();
    return stage !== undefined && stage !== 'practice';
  });
}
