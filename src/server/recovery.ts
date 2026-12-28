import { setTimeout as sleep } from 'node:timers/promises';
import { isOffline, oneOrMany } from '../core/words.ts';
import { settle, type Settled, type SettleTools } from '../flow/settle.ts';
import { NotSignedIn } from '../lexware/transactions.ts';
import { failedAfterMs, type AnyEntry } from '../storage/logbook.ts';
import { type Live } from './live.ts';
import { isStop, Stopped } from '../lexware/publicApi.ts';

export interface RecoveryTools extends SettleTools { live: Live; /** Wartet, bis der Nutzer angemeldet ist. */ signIn: () => Promise<void>; /** Pausen beim Nachsehen, die letzte gilt weiter. */ pausesMs?: number[]; /** Was so lange fehlt, kam nicht an. */ giveUpMs?: number }

const usualPausesMs = [2000, 5000, 10_000, 20_000];

/** Verschickt oder storniert wird nur auf ein ausdrückliches Ja, auch beim zweiten Versuch. */
export const neverAlone = (entry: AnyEntry): boolean => 'mail' in entry || 'cancelled' in entry;

/** Archivieren, Fertigstellen, Löschen und das Ändern eines Entwurfs oder Kontakts sehen vor jedem Versuch selbst nach, was in Lexware steht. Ein zweites Mal richtet dort nichts an, und Lexware zeigt sie sofort. */
const harmlessTwice = (entry: AnyEntry): boolean => 'archiving' in entry || 'finished' in entry || 'deleted' in entry || 'cashCancelled' in entry || 'marked' in entry || 'seriesChange' in entry || 'draftChange' in entry || ('contactEdit' in entry && entry.contactEdit.id !== undefined);
const shortlyMs = 30_000;
/** Dauert das Nachsehen länger, erfährt der Nutzer, worauf er wartet. */
const tellAfterMs = 20_000;

/**
 * Nach einer Unterbrechung: erst nachsehen, dann entscheiden. Unterbrechen kann der Nutzer, aber auch das Internet, eine Störung bei Lexware oder eine abgelaufene Anmeldung.
 * Hat der Nutzer angehalten, geschieht nichts, bis er weitermachen lässt. Sonst wartet Belegritter, bis es wieder geht, und klärt es selbst.
 */
export class Recovery {
  readonly #tools: RecoveryTools;
  #missed = false;
  constructor(tools: RecoveryTools) { this.#tools = tools; }

  /** Ob seit der letzten Frage etwas sicher nicht ankam und gefahrlos noch einmal hinausgehen darf. */
  takeMissed(): boolean { const missed = this.#missed; this.#missed = false; return missed; }

  /** Für einen Eintrag, dessen Ausgang unklar ist. Ohne Antwort bleibt er unklar. */
  async clear(id: number): Promise<Settled | undefined> {
    const { live, logbook } = this.#tools, entry = logbook.entry(id);
    if (!entry) return undefined;
    const byUser = live.wasCut;
    if (!byUser && !live.troubled && !isOffline(entry.detail ?? '')) return undefined;
    if (byUser && !await live.continued()) return undefined;
    let found: Settled | undefined;
    try {
      found = await live.step('local', `Ich sehe nach, ob das noch in Lexware angekommen ist: ${entry.subject}.`, () => this.#look(entry));
    } catch (error) {
      if (isStop(error) || live.stopping) return undefined;
      live.note('local', `Das Nachsehen ging nicht: ${entry.subject}.`, 'failed');
    }
    if (found?.outcome === 'done') live.tell(`Nachgesehen: „${entry.subject}“ ist in Lexware angekommen. Das wiederhole ich nicht.`);
    else if (found?.outcome === 'failed') {
      if (neverAlone(entry)) live.tell(`Nachgesehen: „${entry.subject}“ ist in Lexware nicht angekommen. So etwas wiederhole ich nie von selbst. Sag mir bitte, wenn ich es noch einmal versuchen soll.`);
      else this.#missed = true;
    } else if (!live.stopping) live.tell(`Ob „${entry.subject}“ noch in Lexware angekommen ist, kann ich nicht sicher sagen. Ich wiederhole es deshalb nicht. Sieh bitte dort nach und sag im Logbuch, wie es ausging.`);
    return found;
  }

  /** Lexware zeigt manches erst nach Minuten. Bis dahin sieht er immer wieder nach. */
  async #look(entry: AnyEntry): Promise<Settled | undefined> {
    const { live, pausesMs = usualPausesMs, giveUpMs = harmlessTwice(entry) ? shortlyMs : failedAfterMs } = this.#tools, given = Date.parse(entry.at) + giveUpMs, began = Date.now();
    let told = false;
    for (let i = 0; ; i++) {
      live.mayContinue();
      try {
        // Ist die Frist um, zählt dieses Nachsehen endgültig.
        const over = Date.now() > given, found = await settle(entry, this.#tools, over ? Date.parse(entry.at) + failedAfterMs + 1 : Date.now());
        if (found?.outcome !== 'unclear' || over) return found;
        if (!told && giveUpMs > shortlyMs && Date.now() - began > tellAfterMs) {
          told = true;
          live.tell(`„${entry.subject}“ sehe ich in Lexware noch nicht. Dort erscheint manches erst nach Minuten, deshalb sehe ich noch bis zu ${oneOrMany(Math.max(1, Math.ceil((given - Date.now()) / 60_000)), 'eine Minute', 'Minuten')} lang nach, bevor ich es wiederhole. So entsteht nichts doppelt.`);
        }
      } catch (error) {
        if (!await this.overcome(error)) throw error;
      }
      await sleep(pausesMs[Math.min(i, pausesMs.length - 1)], undefined, { signal: live.signal }).catch(() => { throw new Stopped(); });
    }
  }

  /** Wartet ab, was von selbst vergeht oder was der Nutzer beheben kann. Falsch heißt: Warten hilft hier nicht. */
  async overcome(error: unknown): Promise<boolean> {
    const { live, api, signIn, pausesMs = usualPausesMs } = this.#tools;
    if (live.stopping) return false;
    if (error instanceof NotSignedIn) {
      live.tell('Lexware will, dass du dich anmeldest. Mach das bitte im Lexware-Fenster. Danach mache ich von selbst weiter.');
      await signIn();
      return true;
    }
    if (!isOffline(error)) return false;
    // Diese Anfrage kommt erst zurück, wenn Lexware wieder antwortet.
    await api.get('/profile');
    // Das Fenster findet manchmal erst einen Augenblick später zurück ins Netz.
    await sleep(pausesMs[0], undefined, { signal: live.signal }).catch(() => { throw new Stopped(); });
    return true;
  }
}
