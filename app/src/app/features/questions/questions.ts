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
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import { ActivatedRoute } from '@angular/router';
import type { Answer, Meal, QuestionRow } from '@protocol';
import { Books } from '../../data/books';
import { Live } from '../../data/live';
import { Talk } from '../../data/talk';
import { day, euro } from '../../shared/format';
import { UiEmptyState } from '../../ui/empty-state/ui-empty-state';
import { UiPage } from '../../ui/page/ui-page';
import { UiSheet } from '../../ui/sheet/ui-sheet';
import { UiToast } from '../../ui/toast/ui-toast';
import { SentenceSheet, type SentenceTopic } from '../shared/sentence-sheet';
import { LoadError } from '../shared/load-error';
import { Shares } from '../shared/shares';
import { ShowButton } from '../viewer/show-button';

const NO_MEAL: Meal = { occasion: '', guests: '' };

/** Rückfragen, eine nach der anderen. „Später“ stellt eine Frage nur für jetzt hinten an. */
@Component({
  selector: 'app-questions',
  imports: [
    MatButtonModule,
    MatFormFieldModule,
    MatIconModule,
    MatInputModule,
    MatProgressBarModule,
    ShowButton,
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
  private readonly talk = inject(Talk);
  private readonly toast = inject(UiToast);
  private readonly sheet = inject(UiSheet);
  private readonly injector = inject(Injector);
  private readonly heading = viewChild<ElementRef<HTMLElement>>('heading');

  readonly euro = euro;
  readonly day = day;

  /** Beantwortete Fragen verschwinden sofort, auch wenn die neue Liste noch unterwegs ist. */
  private readonly answered = signal<readonly number[]>([]);
  /** Zurückgestellte Fragen in der Reihenfolge, in der sie wiederkommen. */
  private readonly postponed = signal<readonly number[]>([]);
  /** Wer einen schwer lesbaren Beleg ablesen könnte. */
  readonly reader = computed(() => {
    const setup = this.books.assistant.value();
    return setup?.state === 'on' ? setup : undefined;
  });
  readonly sending = signal<Answer['answer'] | 'read' | null>(null);

  /** Der Beleg, dessen Frage vorn steht: aus dem Link hierher, gerade abgelesen oder gerade gescheitert. Seine Frage bekommt bei jedem Versuch eine neue Nummer. */
  private readonly first = signal(inject(ActivatedRoute).snapshot.queryParamMap.get('beleg'));

  readonly queue = computed(() => {
    const first = this.first();
    const answered = this.answered();
    const postponed = this.postponed();
    return (this.books.questions.value() ?? [])
      .filter((q) => !answered.includes(q.id))
      .sort(
        (a, b) =>
          Number(b.receipt === first) - Number(a.receipt === first) ||
          postponed.indexOf(a.id) - postponed.indexOf(b.id),
      );
  });
  readonly current = computed(() => this.queue()[0]);
  /** Im Gespräch wartet zu diesem Beleg schon ein Vorschlag auf ein Ja. */
  readonly inChat = computed(() =>
    this.talk.waiting().some((m) => m.show?.some((s) => s.id === this.current()?.receipt)),
  );
  readonly counter = computed(() => {
    const queue = this.queue();
    if (queue.length === 1) return 'Die letzte offene Frage';
    const later = queue.filter((q) => this.postponed().includes(q.id)).length;
    return `Noch ${queue.length} Fragen${later ? `, ${later} davon für später` : ''}`;
  });

  /** Anlass und Teilnehmer gehören zu genau einem Beleg. Scheitert das Buchen, stehen sie noch da. */
  private readonly meals = signal<Readonly<Record<string, Meal>>>({});
  readonly meal = computed(() => this.meals()[this.current()?.receipt ?? ''] ?? NO_MEAL);
  setMeal(receipt: string, change: Partial<Meal>): void {
    this.meals.update((all) => ({ ...all, [receipt]: { ...this.meal(), ...change } }));
  }

  readonly bookBlocked = computed(() => {
    if (this.sending()) return '';
    const blocked = this.live.blockedFor(true);
    if (blocked || !this.current()?.needsMeal) return blocked;
    return Math.min(this.meal().occasion.trim().length, this.meal().guests.trim().length) < 3
      ? 'Trag noch Anlass und Teilnehmer ein, dann kann ich buchen.'
      : '';
  });
  readonly leaveBlocked = computed(() => (this.sending() ? '' : this.live.blockedFor(false)));

  async answer(
    { id, receipt, needsMeal }: QuestionRow,
    answer: Answer['answer'],
    finished = false,
  ): Promise<void> {
    if (this.sending()) return;
    const { occasion, guests } = this.meal();
    this.first.set(receipt);
    this.sending.set(answer);
    const meal =
      answer === 'book' && needsMeal
        ? { meal: { occasion: occasion.trim(), guests: guests.trim() } }
        : {};
    const ok = await this.live.answer(id, {
      answer,
      ...(finished ? { finished: true } : {}),
      ...meal,
    });
    this.sending.set(null);
    if (!ok) return;
    this.answered.update((ids) => [...ids, id]);
    this.toast.success(
      answer === 'book'
        ? 'Gebucht und nachgesehen.'
        : finished
          ? 'Abgehakt, den buche ich nicht.'
          : 'In Ordnung, den übernimmst du.',
    );
    this.focusNext();
  }

  /** Der Nutzer hat für genau diesen Beleg zugestimmt. Danach steht dieselbe Frage mit den neuen Angaben da. */
  async readAgain({ id, receipt }: QuestionRow): Promise<void> {
    if (this.sending()) return;
    this.sending.set('read');
    const read = await this.live.readAgain(id);
    this.sending.set(null);
    if (!read) return;
    // Kam nichts Neues heraus, steht dieselbe Frage noch da und braucht weiter eine Antwort.
    if (read.question !== id) this.answered.update((ids) => [...ids, id]);
    this.first.set(receipt);
    this.toast.success('Abgelesen. Vergleich die Angaben bitte mit dem Beleg.');
    this.focusNext();
  }

  /** Weiß der Nutzer es besser, erklärt er es im Gespräch. Dort kommt der neue Vorschlag. */
  explain(q: QuestionRow): void {
    const which = [
      `von ${q.supplier}`,
      q.number && `Nr. ${q.number}`,
      q.grossCents !== undefined && `über ${euro(q.grossCents)}`,
    ];
    const topic: SentenceTopic = {
      title: 'Was hast du da gekauft?',
      intro: 'Ein kurzer Satz genügt. Im Gespräch zeige ich dir dann, wie ich den Beleg buche.',
      label: 'Dein Satz',
      placeholder: 'Das sind Kugelschreiber mit unserem Logo, also Werbung.',
      ask: (text) => `Zur Rückfrage beim Beleg ${which.filter(Boolean).join(', ')}: ${text}`,
    };
    this.sheet.open(SentenceSheet, topic, { width: '560px' });
  }

  later(id: number): void {
    this.first.set(null);
    this.postponed.update((ids) => [...ids.filter((i) => i !== id), id]);
    this.focusNext();
  }

  /** Die nächste Frage bekommt den Fokus, damit Tastatur und Screenreader dort weitermachen. */
  private focusNext(): void {
    afterNextRender(() => this.heading()?.nativeElement.focus(), { injector: this.injector });
  }
}
