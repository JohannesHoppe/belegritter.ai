import { APICallError, NoObjectGeneratedError, RetryError } from 'ai';

/** Stellt eine Frage an das Modell und übersetzt, was dabei schiefgehen kann, in einen Satz für den Nutzer. */
export async function askModel<T>(question: () => Promise<T>): Promise<T> {
  try {
    return await question();
  } catch (error) {
    const cause = RetryError.isInstance(error) ? error.lastError : error;
    if (NoObjectGeneratedError.isInstance(cause)) throw new Error('Das Modell auf deinem Rechner hat keine brauchbare Antwort gegeben. Sag es bitte noch einmal mit einfacheren Worten.', { cause });
    if (cause instanceof DOMException && cause.name === 'TimeoutError') throw new Error('Das Modell auf deinem Rechner braucht zu lange. Versuch es bitte noch einmal, wenn dein Rechner weniger zu tun hat.', { cause });
    if (APICallError.isInstance(cause)) {
      if (cause.statusCode === undefined) throw new Error('Ich erreiche das Modell auf deinem Rechner nicht. Starte bitte das Programm, in dem es läuft, etwa Ollama.', { cause });
      if (cause.statusCode === 404) throw new Error('Das eingestellte Modell gibt es auf deinem Rechner noch nicht. Lade es bitte in dem Programm, in dem deine Modelle laufen.', { cause });
      throw new Error('Das Modell auf deinem Rechner meldet einen Fehler. Versuch es bitte noch einmal.', { cause });
    }
    throw error;
  }
}
