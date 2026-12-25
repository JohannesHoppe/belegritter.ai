/** Was auf einem Knopf steht, den Belegritter in Lexware nie drückt. Warum, steht in docs/ablaeufe.md. */
const buttons = [
  /übermitteln/i, /festschreib/i, /^aktivieren$/i, /stimme zu/i, /stornieren|storno/i, /löschen/i, /^speichern$/i, /weiter zur vorschau/i, /(fertigstellen|abschließen)$/i,
  /(?<!\p{L})(ver)?senden$|verschicken$/iu, /überweis(en|ung)|bezahlen$/i, /kaufen$|bestellen$|kostenpflichtig|abonnieren|tarif/i,
];
/** Häkchen und Schalter tragen auch Namen von Lieferanten und Belegen, deshalb zählen hier nur eindeutige Worte. */
const switches = [/festschreib/i, /stimme zu/i, /richtigkeit|richtig und vollständig/i];

/** Eine zweite Sicherung neben dem Code, der nur bekannte Knöpfe sucht: Trifft er durch einen Fehler doch einen verbotenen, kommt es nicht zum Klick. */
export function neverPress({ kind, words }: { kind: 'button' | 'switch'; words: string[] }): string | undefined {
  return words.map((w) => w.replace(/\s+/g, ' ').trim()).find((w) => (kind === 'button' ? buttons : switches).some((p) => p.test(w)));
}
