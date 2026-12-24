import { Component, inject } from '@angular/core';
import type { LogRow } from '@protocol';
import { Books } from '../../data/books';
import { moment } from '../../shared/format';
import { UiCol } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiPage } from '../../ui/page/ui-page';
import { LoadError } from '../shared/load-error';

const OUTCOMES: Record<LogRow['outcome'], { label: string; chip: string }> = {
  done: { label: 'Erledigt', chip: 'chip-accent' },
  failed: { label: 'Nicht geklappt', chip: 'chip-error' },
  unclear: { label: 'Unklar', chip: 'chip-warn' },
};

/** Jede Änderung in Lexware, dauerhaft und nur zum Nachlesen. */
@Component({
  selector: 'app-log',
  imports: [UiPage, UiDataList, UiCol, LoadError],
  templateUrl: './log.html',
  styleUrl: './log.scss',
})
export class LogPage {
  readonly books = inject(Books);
  readonly moment = moment;

  readonly track = (e: LogRow) => e.id;
  readonly searchFields = ['subject', 'change', 'reason', 'detail', 'rules'];

  outcome(entry: LogRow): { label: string; chip: string } {
    return OUTCOMES[entry.outcome];
  }
}
