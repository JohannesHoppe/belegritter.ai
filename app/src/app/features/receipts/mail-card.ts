import { Component, computed, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import type { MailSetup } from '@protocol';
import { Api } from '../../data/api';
import { Books } from '../../data/books';
import { ON_PHONE } from '../../phone/on-phone';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';
import { sender } from '../shared/sender';

/** Das Postfach, in dem Belegritter nach fehlenden Belegen sucht. */
@Component({
  selector: 'app-mail-card',
  imports: [MatButtonModule, MatIconModule, JobButton, LoadError],
  templateUrl: './mail-card.html',
  styleUrl: './mail-card.scss',
})
export class MailCard {
  readonly books = inject(Books);
  private readonly api = inject(Api);
  readonly onPhone = inject(ON_PHONE);

  /** Im Übungsbetrieb gibt es kein Postfach, und ohne Zugang bei Google auch nicht. */
  readonly mail = computed(() => {
    const mail = this.books.stage() === 'practice' ? null : this.books.mail.value();
    // Verbinden lässt es sich nur am Rechner, denn dort geht die Seite von Google auf.
    const usable = mail?.state !== 'unavailable' && (!this.onPhone || mail?.state === 'on');
    return usable ? mail : null;
  });
  private readonly sender = sender(this.books.mail);
  readonly pending = this.sender.pending;

  /** Ein Klick genügt: Die Seite von Google geht gleich im Browser auf. */
  async connect(): Promise<void> {
    const setup = await this.sender.send(this.api.connectMail());
    if (setup?.state === 'waiting') window.open(setup.url, '_blank', 'noopener,noreferrer');
  }

  disconnect(): Promise<MailSetup | undefined> {
    return this.sender.send(this.api.disconnectMail());
  }
}
