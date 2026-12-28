import { explain } from './words.ts';
/** Was auf einem Knopf steht, den Belegritter in Lexware nie drückt: Es löscht, schließt ab, verschickt oder übermittelt etwas und lässt sich nicht zurücknehmen. */
const buttons = [
  // Setzt die Seite einen Knopf in Großbuchstaben, wird aus ß ein SS.
  /übermitteln|übertragen/i, /festschreib/i, /^aktivieren$/i, /^verstanden$/i, /bereitstellen$/i, /^daten bestätigen$/i, /saldenvorträge aktualisieren/i, /stimme zu/i, /stornieren|storno/i, /löschen|entfernen/i, /^ablehnen$/i, /^speichern$/i, /weiter zur vorschau/i, /fertigstellen/i, /abschlie(ß|ss)en( \+.*)?$/i,
  /(?<!\p{L})(ver|ab)?senden$|(ver|ab)schicken$/iu, /überweis(en|ung)|bezahlen$/i, /kaufen$|bestellen$|kostenpflichtig|abonnieren|tarif/i,
];
/** Häkchen und Schalter tragen auch Namen von Lieferanten und Belegen, deshalb zählen hier nur eindeutige Worte. */
const switches = [/festschreib/i, /stimme zu/i, /richtigkeit|richtig und vollständig/i];

/** Links, Reiter und Auswahlzeilen tragen oft Namen aus der Buchhaltung. Verboten ist nur, was allein aus einem solchen Wort besteht. */
const links = [/^(jetzt |ja, )?(löschen|entfernen|übermitteln|übertragen|festschreiben|stornieren|(ver|ab)?senden|(ver|ab)schicken|überweisen|bezahlen)$/i];
/** Eine Vorlage bleibt in Lexware liegen, bis der Nutzer sie selbst übermittelt. Bei der Bank kommt davon nichts an. */
const harmless = /^überweisung (vorbereiten|speichern)$/i;
const forbidden = { button: buttons, switch: switches, link: links };

/** Der Klick fand nicht statt. In Lexware ist nichts geschehen. */
export class NeverPressed extends Error {}

/** Wie ein abgebrochener Schritt ausging: Ohne Klick ist sicher nichts geschehen, sonst bleibt es offen. */
export const brokenOff = (error: unknown): { outcome: 'failed' | 'unclear'; detail: string } => ({ outcome: error instanceof NeverPressed ? 'failed' : 'unclear', detail: explain(error) });

const folded = (words: string) => words.toLowerCase().replaceAll('ß', 'ss');
let permitted: string | undefined;
/**
 * Erlaubt für die Dauer von `work` genau einen Knopf, der sonst gesperrt ist. Nur für Schritte, denen der Nutzer in diesem einen Fall zugestimmt hat, oder die selbst noch nichts auslösen.
 * Im Fenster arbeitet immer nur eine Aufgabe, deshalb kann keine andere davon profitieren.
 */
export async function permitting<T>(words: string, work: () => Promise<T>): Promise<T> {
  permitted = folded(words);
  try { return await work(); } finally { permitted = undefined; }
}

/** Eine zweite Sicherung neben dem Code, der nur bekannte Knöpfe sucht: Trifft er durch einen Fehler doch einen verbotenen, kommt es nicht zum Klick. */
export function neverPress({ kind, words }: { kind: keyof typeof forbidden; words: string[] }): string | undefined {
  return words.map((w) => w.replace(/\s+/g, ' ').trim()).find((w) => !harmless.test(w) && folded(w) !== permitted && forbidden[kind].some((p) => p.test(w)));
}
