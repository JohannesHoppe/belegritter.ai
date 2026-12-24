import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import type { Answer } from '@protocol';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { day, euro } from '../../shared/format';
import { UiEmptyState } from '../../ui/empty-state/ui-empty-state';
import { UiPage } from '../../ui/page/ui-page';
import { UiToast } from '../../ui/toast/ui-toast';
import { LoadError } from '../shared/load-error';
import { Shares } from '../shared/shares';

/** Rückfragen, eine nach der anderen. „Später“ stellt eine Frage nur für jetzt hinten an. */
@Component({
  selector: 'app-questions',
  imports: [
    MatButtonModule,
    MatIconModule,
    MatProgressBarModule,
    LoadError,
    Shares,
    UiEmptyState,
    UiPage,
  ],
  templateUrl: './questions.html',
  styleUrl: './questions.scss',
})
export class QuestionsPage {
  readonly books = inject(Books);
  readonly live = inject(Live);
  private readonly toast = inject(UiToast);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  readonly euro = euro;
  readonly day = day;

  /** Beantwortete Fragen verschwinden sofort, auch wenn die neue Liste noch unterwegs ist. */
  private readonly answered = signal<readonly number[]>([]);
  /** Zurückgestellte Fragen in der Reihenfolge, in der sie wiederkommen. */
  private readonly postponed = signal<readonly number[]>([]);
  readonly sending = signal<Answer['answer'] | null>(null);

  readonly queue = computed(() => {
    const answered = this.answered();
    const postponed = this.postponed();
    return (this.books.questions.value() ?? [])
      .filter((q) => !answered.includes(q.id))
      .sort((a, b) => postponed.indexOf(a.id) - postponed.indexOf(b.id));
  });
  readonly current = computed(() => this.queue()[0]);

  readonly bookBlocked = computed(() => (this.sending() ? '' : this.live.blockedFor(true)));
  readonly leaveBlocked = computed(() => (this.sending() ? '' : this.live.blockedFor(false)));

  async answer(id: number, answer: Answer['answer']): Promise<void> {
    if (this.sending()) return;
    this.sending.set(answer);
    const ok = await this.live.answer(id, answer);
    this.sending.set(null);
    if (!ok) return;
    this.answered.update((ids) => [...ids, id]);
    this.toast.success(
      answer === 'book' ? 'Gebucht und nachgesehen.' : 'In Ordnung, den übernimmst du.',
    );
    this.focusNext();
  }

  later(id: number): void {
    this.postponed.update((ids) => [...ids.filter((i) => i !== id), id]);
    this.focusNext();
  }

  /** Die nächste Frage bekommt den Fokus, damit Tastatur und Screenreader dort weitermachen. */
  private focusNext(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }
}
