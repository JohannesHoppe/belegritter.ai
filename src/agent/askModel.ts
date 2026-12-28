import { APICallError, NoObjectGeneratedError, NoOutputGeneratedError, RetryError } from 'ai';

/** Das Modell hat abgebrochen oder etwas Unbrauchbares geschickt. Den ersten Fall meldet das AI SDK erst beim Lesen von `output`. */
export const withoutAnswer = (error: unknown): boolean => NoObjectGeneratedError.isInstance(error) || NoOutputGeneratedError.isInstance(error);

/** Stellt eine Frage an das Modell und übersetzt, was dabei schiefgehen kann, in einen Satz für den Nutzer. */
export async function askModel<T>(question: () => Promise<T>): Promise<T> {
  try {
    return await question();
  } catch (error) {
    const cause = RetryError.isInstance(error) ? error.lastError : error;
    if (withoutAnswer(cause)) throw new Error('Das Modell hat keine brauchbare Antwort gegeben. Sag es bitte noch einmal mit einfacheren Worten.', { cause });
    if (cause instanceof DOMException && cause.name === 'TimeoutError') throw new Error('Das Modell braucht zu lange. Versuch es bitte gleich noch einmal.', { cause });
    if (APICallError.isInstance(cause)) {
      if (cause.statusCode === undefined) throw new Error('Dafür brauche ich eine KI, die mitdenkt. Richte bitte in der Übersicht deinen Assistenten ein.', { cause });
      if (cause.statusCode === 404) throw new Error('Das eingestellte Modell gibt es auf deinem Rechner noch nicht. Lade es bitte in dem Programm, in dem deine Modelle laufen.', { cause });
      throw new Error('Das Modell auf deinem Rechner meldet einen Fehler. Versuch es bitte noch einmal.', { cause });
    }
    throw error;
  }
}
