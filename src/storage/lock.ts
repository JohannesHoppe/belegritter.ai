import { DatabaseSync } from 'node:sqlite';

/**
 * Lässt je Datenverzeichnis nur einen Belegritter arbeiten. Zwei zugleich hielten die laufende Buchung des anderen für einen Absturz und trügen sie als gescheitert ein.
 * Gehalten wird die Sperre von einer geöffneten Datenbank: Stürzt das Programm ab, gibt das Betriebssystem sie frei.
 */
export function holdLock(path: string): { close(): void } {
  const db = new DatabaseSync(`${path}.sperre`, { timeout: 0 });
  try {
    db.exec('BEGIN EXCLUSIVE');
    return db;
  } catch (error) {
    db.close();
    if (!/locked|busy/i.test((error as Error).message)) throw error;
    throw new Error('Der Belegritter läuft schon, vielleicht in einem anderen Fenster oder auf der Kommandozeile. Beende ihn dort und starte dann noch einmal.');
  }
}
