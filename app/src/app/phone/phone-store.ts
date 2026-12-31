import { Injectable } from '@angular/core';
import type { Computer, Pair } from '../../../../src/remote/phone';

export interface Paired {
  computer: Computer;
  own: Pair;
}

/** Ein begonnener Umzug in die App auf dem Startbildschirm. Der Rechner kann den Schlüssel schon angenommen haben, auch wenn seine Antwort nie ankam. */
export interface Move extends Paired {
  secret: string;
  /** Danach nimmt der Rechner den Code sicher nicht mehr an. */
  until: number;
}

const promised = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Der Speicher antwortet nicht.'));
  });

/** Was das Handy behält: seinen Rechner und das eigene Schlüsselpaar. In dieser Datenbank bleibt der geheime Teil auch für die Seite selbst unlesbar. */
@Injectable({ providedIn: 'root' })
export class PhoneStore {
  async read(): Promise<Paired | undefined> {
    return this.use('readonly', (store) => promised<Paired | undefined>(store.get('rechner')));
  }

  /** Mit der Kopplung ist auch ein begonnener Umzug erledigt, beides in einem Zug. */
  async write(paired: Paired): Promise<void> {
    await this.use('readwrite', async (store) => {
      await Promise.all([promised(store.put(paired, 'rechner')), promised(store.delete('umzug'))]);
    });
  }

  async readMove(): Promise<Move | undefined> {
    return this.use('readonly', (store) => promised<Move | undefined>(store.get('umzug')));
  }

  async writeMove(move: Move): Promise<void> {
    await this.use('readwrite', (store) => promised(store.put(move, 'umzug')));
  }

  async dropMove(): Promise<void> {
    await this.use('readwrite', (store) => promised(store.delete('umzug')));
  }

  /** Speichert das Schlüsselpaar zur Probe und liest es zurück. Geht das nicht, soll der Rechner von diesem Handy gar nicht erst erfahren. Gekoppelt ist ein Handy nur mit dem Eintrag `rechner`. */
  async tryOut(own: Pair): Promise<void> {
    try {
      await this.use('readwrite', (store) => promised(store.put(own, 'probe')));
      const kept = await this.use('readonly', (store) =>
        promised<Pair | undefined>(store.get('probe')),
      );
      if (!(kept?.privateKey instanceof CryptoKey) || kept.shared !== own.shared)
        throw new Error('Der Speicher gibt den Schlüssel nicht zurück.');
    } finally {
      await this.use('readwrite', (store) => promised(store.delete('probe')));
    }
  }

  private async use<T>(
    mode: IDBTransactionMode,
    work: (store: IDBObjectStore) => Promise<T>,
  ): Promise<T> {
    const open = indexedDB.open('belegritter', 1);
    open.onupgradeneeded = () => open.result.createObjectStore('handy');
    const database = await promised(open);
    try {
      return await work(database.transaction('handy', mode).objectStore('handy'));
    } finally {
      database.close();
    }
  }
}
