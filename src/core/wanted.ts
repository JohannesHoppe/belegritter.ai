/** Damit meldet sich das Programm bei der KI. Es steht wie ein Satz des Nutzers im Gespräch, ist aber keiner. */
const fromProgram = /^\((?:Hinweis|Meldung) vom Belegritter/;
/** Ein Auftrag von vor vielen Nachrichten gilt nicht mehr. */
const recent = 10;
const words = (text: string) => ` ${(text.toLowerCase().match(/[\p{L}\d]+/gu) ?? []).join(' ')} `;

/** Ob der Nutzer das, was die KI als seinen Auftrag anführt, vor Kurzem wirklich geschrieben hat. Ob es ein Auftrag war, beurteilt die KI: Am Satzbau lässt sich das nicht ablesen, „Kannst du sie bitte mahnen?“ ist einer. */
export function reallySaid(quote: string, byUser: readonly string[]): boolean {
  const wanted = words(quote);
  return wanted.trim() !== '' && byUser.filter((text) => !fromProgram.test(text)).slice(-recent).some((text) => words(text).includes(wanted));
}
