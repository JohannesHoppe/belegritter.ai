import { setTimeout as sleep } from 'node:timers/promises';
import type { PhoneAccess } from '../remote/host.ts';

/** Wo die gekoppelten Handys liegen. Getrennt von allen anderen Zugängen, damit sich diese Datei im Notfall löschen lässt. */
export interface PhoneStore {
  read(): Promise<PhoneAccess | undefined>;
  write(phones: PhoneAccess): Promise<void>;
  /** Braucht weder Schlüsselbund noch Platz auf der Festplatte. Ein Schreiben, das noch läuft, legt danach nichts mehr ab. */
  clear(): Promise<void>;
}

/** Dieser Rechner hat keinen sicheren Speicher. Ein neuer Versuch hilft nicht. */
export class NoSafeStore extends Error {}

/** Merkt sich die Handys nur, bis der Belegritter endet. */
export function memoryPhones(): PhoneStore {
  let kept: PhoneAccess | undefined;
  return { read: () => Promise.resolve(kept), write: (phones) => { kept = phones; return Promise.resolve(); }, clear: () => { kept = undefined; return Promise.resolve(); } };
}

/** Das Schreiben hat zu lange gedauert. Fertig werden könnte es trotzdem noch. */
class TooSlow extends Error {}

/**
 * Speichert die Handys, eins nach dem anderen. Ein entferntes Handy darf nie zurückkommen, auch nicht nach einem Neustart.
 * Lässt sich die Liste ohne es nicht speichern, wird sie deshalb gelöscht. Die übrigen Handys kommen von selbst wieder hinein, sobald das Speichern gelingt.
 */
export class PhoneKeeper {
  readonly #store: PhoneStore; readonly #retryMs: number; readonly #limitMs: number;
  #turn: Promise<unknown> = Promise.resolve();
  /** Ein Handy ist entfernt, das steht aber noch nicht in der Datei. Liefert, was hineingehört. */
  #behind: (() => PhoneAccess) | undefined;
  #timer: NodeJS.Timeout | undefined;

  /** `limitMs`: So lange darf ein Schreiben dauern. Ein Schlüsselbund, der auf sein Kennwort wartet, soll nichts aufhalten. */
  constructor(store: PhoneStore, { retryMs = 30_000, limitMs = 60_000 }: { retryMs?: number | undefined; limitMs?: number | undefined } = {}) { this.#store = store; this.#retryMs = retryMs; this.#limitMs = limitMs; }

  read(): Promise<PhoneAccess | undefined> { return this.#store.read(); }

  /** `next` wird erst gelesen, wenn alles davor erledigt ist. `saved` läuft, bevor etwas anderes an die Reihe kommt. `before` ist der Stand, der sonst weiter gilt. */
  save(next: () => PhoneAccess, saved: () => void, before: () => PhoneAccess): Promise<void> {
    return this.#inTurn(async () => {
      const behind = this.#behind;
      try { await this.#write(next()); } catch (error) {
        // Sonst stünde nach einem Neustart ein Handy darin, das der Nutzer für nicht gekoppelt hält.
        if (error instanceof TooSlow) this.forget(before);
        throw error;
      }
      if (this.#behind === behind) this.#behind = undefined;
      saved();
    });
  }

  /** Ein Handy ist entfernt. Scheitert etwas, geht es still weiter, bis es gelingt. */
  forget(rest: () => PhoneAccess): void { this.#behind = rest; void this.#catchUp(rest); }

  /** Vor dem Beenden: Was noch nicht in der Datei steht, bekommt einen Augenblick, danach wird sie gelöscht. */
  async end(waitMs = 2_000): Promise<void> {
    clearTimeout(this.#timer);
    if (this.#behind) await Promise.race([this.#turn, sleep(waitMs)]);
    if (this.#behind) await this.#clear();
    clearTimeout(this.#timer);
  }

  #inTurn(work: () => Promise<void>): Promise<void> {
    const done = this.#turn.then(work);
    this.#turn = done.catch(() => undefined);
    return done;
  }

  #catchUp(rest: () => PhoneAccess): Promise<void> {
    return this.#inTurn(async () => {
      // Inzwischen erledigt, oder ein späteres Entfernen kümmert sich darum.
      if (this.#behind !== rest) return;
      const phones = rest();
      let done: boolean;
      if (phones.phones.length === 0) done = await this.#clear();
      else {
        done = await this.#write(phones).then(() => true, () => false);
        if (!done) { console.error('Die gekoppelten Handys ließen sich nicht speichern.'); await this.#clear(); }
      }
      if (this.#behind !== rest) return;
      if (done) { this.#behind = undefined; return; }
      clearTimeout(this.#timer);
      this.#timer = setTimeout(() => { void this.#catchUp(rest); }, this.#retryMs);
      this.#timer.unref();
    });
  }

  async #write(phones: PhoneAccess): Promise<void> {
    const late = new AbortController();
    try {
      await Promise.race([this.#store.write(phones), sleep(this.#limitMs, undefined, { signal: late.signal }).then(() => { throw new TooSlow('Das Speichern dauert zu lange.'); })]);
    } finally { late.abort(); }
  }

  #clear(): Promise<boolean> {
    return this.#store.clear().then(() => true, (error: unknown) => { console.error('Die Datei der gekoppelten Handys ließ sich nicht löschen:', error instanceof Error ? error.message : ''); return false; });
  }
}
