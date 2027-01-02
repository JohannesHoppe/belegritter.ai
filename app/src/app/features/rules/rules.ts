import { Component, computed, inject, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleChange, MatSlideToggleModule } from '@angular/material/slide-toggle';
import { Router } from '@angular/router';
import { Observable, firstValueFrom } from 'rxjs';
import type { NoteRow, RuleRow, SuggestionRow } from '@protocol';
import { Api, errorMessage } from '../../data/api';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { moment } from '../../shared/format';
import { UiConfirm } from '../../ui/confirm/ui-confirm';
import { UiCol, UiRowActions } from '../../ui/data-list/ui-col';
import { UiDataList } from '../../ui/data-list/ui-data-list';
import { UiPage } from '../../ui/page/ui-page';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { JobButton } from '../shared/job-button';
import { LoadError } from '../shared/load-error';
import { SentenceSheet, type SentenceResult, type SentenceTopic } from '../shared/sentence-sheet';

/** Die Regeln des Nutzers, was Belegritter ihm als Regel vorschlägt und der Merkzettel aus dem Gespräch. */
@Component({
  selector: 'app-rules',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatSlideToggleModule,
    UiPage,
    UiDataList,
    UiCol,
    UiRowActions,
    JobButton,
    LoadError,
  ],
  templateUrl: './rules.html',
})
export class RulesPage {
  readonly books = inject(Books);
  private readonly live = inject(Live);
  private readonly api = inject(Api);
  private readonly sheet = inject(UiSheet);
  private readonly ask = inject(UiConfirm);
  private readonly toast = inject(UiToast);

  readonly view = signal<'rules' | 'suggestions' | 'notes'>(
    inject(Router).url.endsWith('#merkzettel') ? 'notes' : 'rules',
  );
  readonly views = computed(() => {
    const count = this.books.suggestions.value()?.length ?? 0;
    return [
      { key: 'rules', label: 'Deine Regeln' },
      { key: 'suggestions', label: count ? `Vorschläge (${count})` : 'Vorschläge' },
      { key: 'notes', label: 'Merkzettel' },
    ] as const;
  });

  readonly track = (r: RuleRow) => r.id;
  readonly trackSuggestion = (s: SuggestionRow) => s.id;
  readonly trackNote = (n: NoteRow) => n.id;
  readonly moment = moment;
  readonly searchFields = ['text', 'meaning'];

  constructor() {
    this.books.needs('rules', 'suggestions', 'notes');
  }

  create(): void {
    this.openSheet(null);
  }

  async change(rule: RuleRow): Promise<void> {
    const result = await firstValueFrom(this.openSheet(rule).afterClosed());
    if (result === 'remove') await this.remove(rule);
  }

  /** Bis die Liste neu geladen ist, steht ein beantworteter Vorschlag noch da. */
  readonly answered = signal<ReadonlySet<number>>(new Set());

  async trust(rule: RuleRow, { checked, source }: MatSlideToggleChange): Promise<void> {
    const done = checked
      ? 'Der Belegritter bucht danach jetzt ohne Rückfrage.'
      : 'Der Belegritter zeigt dir jetzt wieder jeden Treffer.';
    if (!(await this.run(this.api.trustRule(rule.id, checked), done))) source.checked = !checked;
    this.books.rules.reload();
  }

  private async remove(rule: RuleRow): Promise<void> {
    const yes = await this.ask.confirm({
      title: 'Regel löschen?',
      message: `„${rule.text}“\n\nDer Belegritter richtet sich ab dann nicht mehr danach. Schon gebuchte Belege bleiben, wie sie sind. Zurücknehmen lässt sich das nicht.`,
      confirmText: 'Regel löschen',
      type: 'danger',
    });
    if (!yes) return;
    const removed = await this.run(this.api.deleteRule(rule.id), 'Die Regel ist gelöscht.');
    this.books.reload(['rules', 'suggestions']);
    if (removed) await this.offerReview();
  }

  async answer(suggestion: SuggestionRow, accept: boolean): Promise<void> {
    if (this.answered().has(suggestion.id)) return;
    this.answered.update((ids) => new Set(ids).add(suggestion.id));
    const done = await this.run(
      this.api.answerSuggestion(suggestion.id, accept),
      accept ? 'Die Regel gilt ab jetzt.' : 'Das schlage ich dir nicht mehr vor.',
    );
    if (!done) {
      this.answered.update((ids) => new Set([...ids].filter((id) => id !== suggestion.id)));
    }
    this.books.reload(['rules', 'suggestions']);
  }

  async forget(note: NoteRow): Promise<void> {
    const yes = await this.ask.confirm({
      title: 'Vom Merkzettel löschen?',
      message: `„${note.text}“\n\nIm Gespräch bleibt dein Satz stehen. Zurücknehmen lässt sich das nicht.`,
      confirmText: 'Löschen',
      type: 'danger',
    });
    if (!yes) return;
    await this.run(this.api.deleteNote(note.id), 'Der Eintrag ist gelöscht.');
    this.books.reload(['notes']);
  }

  private openSheet(rule: RuleRow | null) {
    const topic: SentenceTopic = {
      title: rule ? 'Regel ändern' : 'Neue Regel',
      intro:
        'Schreib auf, was der Belegritter sich merken soll, so wie du es jemandem erklären würdest. Im Gespräch zeigt er dir, wie er dich verstanden hat.',
      label: 'Deine Regel',
      placeholder: 'Tankquittungen unter 10 € sind immer privat.',
      ask: (text) =>
        rule
          ? `Ändere die Regel „${rule.text}“. Neu soll sie heißen: ${text}`
          : `Neue Regel: ${text}`,
      ...(rule ? { text: rule.text, remove: 'Regel löschen' } : {}),
    };
    return this.sheet.open<SentenceSheet, SentenceTopic, SentenceResult>(SentenceSheet, topic, {
      width: '520px',
    });
  }

  /** War die alte Regel falsch, sind es auch ihre Buchungen. Berichtigt wird erst über die Rückfragen. */
  private async offerReview(): Promise<void> {
    if (this.live.blocked('reviewBookings')) return;
    const yes = await this.ask.confirm({
      title: 'Gebuchte Belege abgleichen?',
      message:
        'Der Belegritter kann nachsehen, welche seiner Buchungen nicht mehr zu deinen Regeln passen. Er fragt dich dann zu jeder einzeln und ändert vorher nichts.',
      confirmText: 'Buchungen abgleichen',
      type: 'primary',
    });
    if (yes) await this.live.start('reviewBookings');
  }

  private async run(call: Observable<unknown>, done: string): Promise<boolean> {
    try {
      await firstValueFrom(call);
      this.toast.success(done);
      return true;
    } catch (error) {
      this.toast.error(errorMessage(error));
      return false;
    }
  }
}
