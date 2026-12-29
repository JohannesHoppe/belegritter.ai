import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom, type Observable } from 'rxjs';
import type { MailSetup } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { ON_PHONE } from '../../phone/on-phone';
import { UiToast } from '../../ui/toast/ui-toast';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';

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
  private readonly toast = inject(UiToast);
  readonly onPhone = inject(ON_PHONE);

  /** Im Übungsbetrieb gibt es kein Postfach, und ohne Zugang bei Google auch nicht. */
  readonly mail = computed(() => {
    const mail = this.books.stage() === 'practice' ? null : this.books.mail.value();
    // Verbinden lässt es sich nur am Rechner, denn dort geht die Seite von Google auf.
    const usable = mail?.state !== 'unavailable' && (!this.onPhone || mail?.state === 'on');
    return usable ? mail : null;
  });
  readonly pending = signal(false);

  /** Ein Klick genügt: Die Seite von Google geht gleich im Browser auf. */
  async connect(): Promise<void> {
    const setup = await this.send(this.api.connectMail());
    if (setup?.state === 'waiting') window.open(setup.url, '_blank', 'noopener,noreferrer');
  }

  disconnect(): Promise<MailSetup | undefined> {
    return this.send(this.api.disconnectMail());
  }

  private async send(request: Observable<MailSetup>): Promise<MailSetup | undefined> {
    if (this.pending()) return undefined;
    this.pending.set(true);
    try {
      return await firstValueFrom(request);
    } catch (error) {
      this.toast.error(errorMessage(error));
      return undefined;
    } finally {
      this.pending.set(false);
      this.books.mail.reload();
    }
  }
}
