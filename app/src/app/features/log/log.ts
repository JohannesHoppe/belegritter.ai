import { Component, inject } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { Router } from '@angular/router';
import type { LogRow } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { glued, moment } from '../../shared/format';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiCol } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiPage } from '../../ui/page/ui-page';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { LoadError } from '../shared/load-error';
import { SentenceSheet, type SentenceTopic } from '../shared/sentence-sheet';

const OUTCOMES: Record<LogRow['outcome'], { label: string; chip: string }> = {
  done: { label: 'Erledigt', chip: 'chip-done' },
  failed: { label: 'Nicht geklappt', chip: 'chip-error' },
  unclear: { label: 'Unklar', chip: 'chip-warn' },
};

const BY: Record<LogRow['by'], string> = {
  user: 'von dir bestätigt',
  rule: 'nach deiner Regel',
  match: 'weil alles eindeutig passte',
};

/** Jede Änderung in Lexware, dauerhaft. Zu sagen bleibt nur, wie eine unklare ausging. */
@Component({
  selector: 'app-log',
  imports: [MatButtonModule, UiPage, UiDataList, UiCol, LoadError],
  templateUrl: './log.html',
  styleUrl: './log.scss',
})
export class LogPage {
  readonly books = inject(Books);
  readonly live = inject(Live);
  private readonly ask = inject(UiConfirm);
  private readonly sheet = inject(UiSheet);
  private readonly api = inject(Api);
  private readonly toast = inject(UiToast);
  private readonly router = inject(Router);
  readonly moment = moment;
  readonly glued = glued;

  readonly track = (e: LogRow) => e.id;
  readonly searchText = (e: LogRow) =>
    [e.subject, e.change, e.reason, e.detail, ...(e.rules ?? []), moment(e.at)]
      .filter(Boolean)
      .join(' ');

  by(entry: LogRow): string {
    return BY[entry.by];
  }

  outcome(entry: LogRow): { label: string; chip: string } {
    return OUTCOMES[entry.outcome];
  }

  /** Umgebucht wird im Gespräch, erst nach dem Ja. */
  rebook(entry: LogRow): void {
    const topic: SentenceTopic = {
      title: 'Wohin gehört dieser Beleg?',
      intro: `${entry.subject}. Im Gespräch zeige ich dir dann, wie ich ihn umbuche.`,
      label: 'Dein Satz',
      placeholder: 'Das war Büromaterial.',
      ask: (text) => `Der Beleg ${entry.subject} ist falsch gebucht. Buch ihn um: ${text}`,
    };
    this.sheet.open(SentenceSheet, topic, { width: '560px' });
  }

  /** Im Gespräch steht vor dem Ja, was danach in der Kasse ist. */
  async cancelCash({ id }: LogRow): Promise<void> {
    try {
      await firstValueFrom(this.api.press({ press: 'cancelCash', entry: id }));
      await this.router.navigateByUrl('/');
    } catch (error) {
      this.toast.error(errorMessage(error));
    }
  }

  async settle(entry: LogRow, happened: boolean): Promise<void> {
    const yes = await this.ask.confirm({
      title: happened ? 'Ist die Änderung angekommen?' : 'Ist die Änderung nicht angekommen?',
      message: `${entry.subject}\n${entry.change}\n\n${
        happened
          ? 'Der Belegritter hält sie dann für erledigt.'
          : 'Der Belegritter darf es dann noch einmal versuchen. Steht sie doch in Lexware, ist sie danach womöglich doppelt.'
      } Zurücknehmen lässt sich deine Antwort nicht.`,
      confirmText: happened ? 'Ist angekommen' : 'Ist nicht angekommen',
      type: 'warning',
    });
    if (yes) await this.live.settleEntry(entry.id, happened);
  }
}
