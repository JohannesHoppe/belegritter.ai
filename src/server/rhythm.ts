import type { Subscription } from './subscription.ts';
import { dayOf } from '../core/day.ts';
import { euro } from '../core/decide.ts';
import { morningLines } from '../core/morning.ts';
import { nudgesFor } from '../core/nudges.ts';
import { rateId } from '../core/taxPlan.ts';
import { count, explain } from '../core/words.ts';
import type { RhythmStore } from '../storage/rhythmStore.ts';
import { questionsToShow, type Chat } from './chat.ts';
import { Busy, type Live } from './live.ts';
import type { Workbench } from './workbench.ts';

export interface RhythmTools {
  store: RhythmStore;
  /** Fehlt, solange Belegritter nicht mit Lexware verbunden ist, und im Übungsbetrieb. */
  workbench: () => Pick<Workbench, 'round' | 'overview' | 'reports' | 'log' | 'transactions' | 'questions' | 'sources' | 'stage' | 'pitfalls' | 'missingTaxReceipts'> | undefined;
  chat: Pick<Chat, 'tell' | 'greet' | 'followUp' | 'suggest' | 'hint'>;
  live: Pick<Live, 'busy'>;
  everyMs: number;
  /** Testzeit und Abo. */
  subscription?: Pick<Subscription, 'refresh' | 'news' | 'over'>;
  now?: () => Date;
}

/** Vorher schläft der Nutzer vermutlich noch. Eine Meldung um Mitternacht wäre beim Aufstehen schon alt. */
const morningHour = 6;
const berlinHour = (at: Date) => Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Berlin', hour: '2-digit', hourCycle: 'h23' }).format(at));

/** Lässt Belegritter regelmäßig von sich aus nachsehen. Er darf dabei nie mehr als sonst und meldet sich nur, wenn es etwas zu sagen gibt. */
export class Rhythm {
  readonly #tools: RhythmTools;
  readonly #now: () => Date;
  #timer: NodeJS.Timeout | undefined;
  #running = false;
  #lastProblems = '';

  constructor(tools: RhythmTools) {
    this.#tools = tools;
    this.#now = tools.now ?? (() => new Date());
  }

  /** Sieht jede Minute nach, ob eine Runde fällig ist. So holt er nach, was im Ruhezustand des Rechners ausfiel. */
  start(): void { this.#timer = setInterval(() => { void this.tick(); }, 60_000); }
  stop(): void { clearInterval(this.#timer); }

  async tick(): Promise<void> {
    const { store, live, everyMs } = this.#tools;
    const workbench = this.#tools.workbench();
    const now = this.#now(), since = now.getTime() - Date.parse(store.lastRound ?? '');
    // Lässt sich die Datenbank gerade nicht lesen, bleibt die Wiedervorlage liegen und kommt in der nächsten Minute.
    if (workbench && !this.#running && !live.busy && berlinHour(now) >= morningHour) try { this.#tools.chat.followUp(); } catch (error) { console.error(`Die Wiedervorlage ging nicht: ${(error as Error).name}`); }
    // Was der Nutzer gerade tut, geht vor. Ist die Uhr zurückgestellt, zählt die letzte Runde nicht.
    if (!workbench || this.#running || live.busy || (since >= 0 && since < everyMs)) return;
    this.#running = true;
    try {
      store.beginRound(now.toISOString());
      const { subscription } = this.#tools;
      // Ohne Internet gilt weiter, was zuletzt bezahlt war. Die nächste Runde fragt wieder, und so lange bleibt eine Woche Luft.
      try { await subscription?.refresh(); } catch (error) { console.error(`Das Abo ließ sich nicht prüfen: ${(error as Error).name}`); }
      const news = subscription?.news();
      if (news) this.#tools.chat.tell({ text: news, page: 'overview' });
      if (subscription?.over) return;
      const { ok, stopped, text, problems, asked, signedOut } = await workbench.round();
      if (stopped) return;
      const trouble = [...new Set(ok ? problems : [text, ...problems])];
      // Dasselbe Problem jede Stunde zu melden, hilft niemandem.
      if (trouble.length > 0 && trouble.join('\n') !== this.#lastProblems) this.#tools.chat.tell({ text: ok ? 'Beim Nachsehen ging nicht alles glatt:' : 'Ich wollte gerade nach neuen Belegen und Umsätzen sehen, aber es ging nicht:', items: trouble, state: 'failed', page: 'log' });
      this.#lastProblems = trouble.join('\n');
      if (signedOut) this.#tools.chat.tell({ text: 'Bei Lexware bist du nicht angemeldet, deshalb kann ich nicht nach deinen Umsätzen sehen. Melde dich bitte einmal an, dann mache ich das wieder von selbst.', page: 'overview' });
      if (!ok) return;
      if (!this.#report(workbench, now) && asked > 0) this.#tools.chat.tell({ text: `Beim Nachsehen ${asked === 1 ? 'ist eine Rückfrage' : `sind ${asked} Rückfragen`} dazugekommen.`, show: questionsToShow(workbench.questions().slice(-asked)), page: 'questions' });
      this.#suggest(workbench, now);
      await this.#warn(workbench, now);
    } catch (error) {
      // Kam ihm der Nutzer im selben Augenblick zuvor, ist die nächste Runde früh genug.
      if (error instanceof Busy) return;
      const text = explain(error);
      // Bei voller Festplatte lässt sich auch die Meldung nicht festhalten. Die Ausgabe nennt nur die Art des Fehlers, denn sein Text kann Angaben aus Belegen enthalten.
      try { if (text !== this.#lastProblems) this.#tools.chat.tell({ text: `Ich wollte gerade nach neuen Belegen und Umsätzen sehen, aber es ging nicht: ${text}`, state: 'failed' }); this.#lastProblems = text; } catch { console.error(`Die Runde ist gescheitert (${error instanceof Error ? error.name : 'unbekannt'}).`); }
    } finally {
      this.#running = false;
    }
  }

  /** Höchstens eine Frage am Tag und jede nur einmal. Wer mehr will, fragt nach überfälligen Rechnungen oder offenen Angeboten. */
  #suggest(workbench: Pick<Workbench, 'reports' | 'transactions' | 'sources' | 'stage' | 'missingTaxReceipts'>, now: Date): void {
    const { store, chat } = this.#tools, today = dayOf(now);
    if (workbench.stage !== 'work' || berlinHour(now) < morningHour || store.nudgedOn(today)) return;
    const open = nudgesFor({ today, taxes: workbench.missingTaxReceipts().map(rateId), invoices: workbench.reports().invoices, sources: workbench.sources('invoice'), transactions: workbench.transactions() }).filter((n) => !store.nudged(n.key));
    if (open.length > 0) chat.suggest(open, (key, asked) => { store.nudge(key, asked ? today : undefined); });
  }

  /** Sagt rechtzeitig, was sonst erst mit dem Bescheid auffällt. Je Fallstrick und Jahr nur einmal. */
  async #warn(workbench: Pick<Workbench, 'pitfalls'>, now: Date): Promise<void> {
    const { store, chat } = this.#tools;
    if (berlinHour(now) < morningHour || store.hintedOn(dayOf(now))) return;
    const next = (await workbench.pitfalls()).find((p) => !store.hinted(p.key));
    if (next) chat.hint(next);
  }

  /** Einmal am Tag, und nur, wenn sich seit der letzten Meldung etwas geändert hat. */
  #report(workbench: Pick<Workbench, 'overview' | 'reports' | 'log' | 'transactions'>, now: Date): boolean {
    const { store, chat } = this.#tools, last = store.lastReport;
    if (berlinHour(now) < morningHour || (last && dayOf(last.at) === dayOf(now))) return false;
    const { open, missing, paidTwice } = workbench.overview(), transactions = workbench.transactions();
    const overdue = workbench.reports().invoices.filter((i) => i.daysOverdue > 0);
    const alone = workbench.log().filter((e) => e.by !== 'user' && !e.uploaded && e.outcome === 'done' && (!last || e.at > last.at));
    const booked = alone.filter((e) => e.by === 'rule' && e.receipt).length, payments = alone.length - booked;
    const items = morningLines({ booked, payments, questions: open.questions, receipts: open.receipts, toConfirm: transactions.filter((t) => t.confirm).length, withoutReceipt: transactions.filter((t) => t.missing).length, overdue: { count: overdue.length, text: euro(overdue.reduce((sum, i) => sum + i.openCents, 0)) }, missing: [...missing.map((m) => m.message), ...paidTwice] });
    const text = items.join('\n');
    // Seit Beginn der Runde ist einiges gebucht. Mit dem früheren Zeitpunkt zählte es morgen noch einmal.
    store.reported(this.#now().toISOString(), text);
    // Was er allein gebucht hat, ist immer neu, auch wenn der Satz derselbe ist.
    if (items.length === 0 || (alone.length === 0 && text === last?.text)) return false;
    chat.greet({ text: 'Das ist heute offen:', items, page: open.questions > 0 ? 'questions' : 'overview' });
    return true;
  }
}
