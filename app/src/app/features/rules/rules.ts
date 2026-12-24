import { Component, inject } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { firstValueFrom } from 'rxjs';
import type { RuleRow } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiCol, UiRowActions } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiPage } from '../../ui/page/ui-page';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { LoadError } from '../shared/load-error';
import { RuleSheet } from './rule-sheet';

/** Die Regeln des Nutzers: sein Satz und daneben, wie Belegritter ihn versteht. */
@Component({
  selector: 'app-rules',
  imports: [MatButtonModule, MatIconModule, UiPage, UiDataList, UiCol, UiRowActions, LoadError],
  templateUrl: './rules.html',
})
export class RulesPage {
  readonly books = inject(Books);
  private readonly api = inject(Api);
  private readonly sheet = inject(UiSheet);
  private readonly ask = inject(UiConfirm);
  private readonly toast = inject(UiToast);

  readonly track = (r: RuleRow) => r.id;
  readonly searchFields = ['text', 'meaning'];

  create(): void {
    this.sheet.open(RuleSheet, null, { width: '520px' });
  }

  async remove(rule: RuleRow): Promise<void> {
    const yes = await this.ask.confirm({
      title: 'Regel löschen?',
      message: `„${rule.text}“\n\nBelegritter richtet sich ab dann nicht mehr danach. Schon gebuchte Belege bleiben, wie sie sind.`,
      confirmText: 'Regel löschen',
      type: 'danger',
    });
    if (!yes) return;
    try {
      await firstValueFrom(this.api.deleteRule(rule.id));
      this.toast.success('Die Regel ist gelöscht.');
    } catch (error) {
      this.toast.error(errorMessage(error));
    }
    this.books.rules.reload();
  }
}
