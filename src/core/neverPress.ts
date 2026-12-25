/** Was auf einem Knopf steht, den Belegritter in Lexware nie drückt. Warum, steht in docs/ablaeufe.md. */
const buttons = [
  // Setzt die Seite einen Knopf in Großbuchstaben, wird aus ß ein SS.
  /übermitteln|übertragen/i, /festschreib/i, /^aktivieren$/i, /stimme zu/i, /stornieren|storno/i, /löschen|entfernen/i, /^ablehnen$/i, /^speichern$/i, /weiter zur vorschau/i, /fertigstellen/i, /abschlie(ß|ss)en$/i,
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

/** Eine zweite Sicherung neben dem Code, der nur bekannte Knöpfe sucht: Trifft er durch einen Fehler doch einen verbotenen, kommt es nicht zum Klick. */
export function neverPress({ kind, words }: { kind: keyof typeof forbidden; words: string[] }): string | undefined {
  return words.map((w) => w.replace(/\s+/g, ' ').trim()).find((w) => !harmless.test(w) && forbidden[kind].some((p) => p.test(w)));
}
