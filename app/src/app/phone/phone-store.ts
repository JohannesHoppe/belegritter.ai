import { Injectable } from '@angular/core';
import type { Computer, Pair } from '../../../../src/remote/phone';

export interface Paired {
  computer: Computer;
  own: Pair;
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

  async write(paired: Paired): Promise<void> {
    await this.use('readwrite', (store) => promised(store.put(paired, 'rechner')));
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
