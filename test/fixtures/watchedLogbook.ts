import { Logbook } from '../../src/storage/logbook.ts';

/** So viele Einträge haben noch kein Ergebnis. Steht im Moment des Schreibens einer da, kam die Absicht zuerst. */
export const pending = (logbook: Logbook): number => logbook.list().filter((e) => e.outcome === undefined).length;

/** Nimmt keinen Eintrag an, etwa weil die Festplatte voll ist. Dann darf auch in Lexware nichts geschehen. */
export class FullLogbook extends Logbook {
  constructor() { super(':memory:'); }
  override intend(): never { throw new Error('Die Festplatte ist voll.'); }
}
export const full = /Festplatte ist voll/;
