/**
 * Der Gerätespeicher (`localStorage`) oder null, wenn der Browser ihn sperrt: Bei blockierten
 * Websitedaten (Safari „Alle Cookies blockieren“) wirft schon der Zugriff auf
 * `localStorage` einen SecurityError. Die App läuft dann ohne Gerätespeicher weiter.
 */
export function deviceStorage(): Storage | null {
  try {
    return localStorage;
  } catch {
    return null;
  }
}

/**
 * Werte, die der Gerätespeicher nicht nehmen konnte (gesperrt oder voll): sie gelten bis zum
 * Neuladen und gehen beim Lesen dem Gerätespeicher vor, der dann einen älteren Stand trüge.
 */
const memory = new Map<string, string | null>();

/** Liest einen Wert aus dem Gerätespeicher; null, wenn er fehlt oder der Speicher gesperrt ist. */
export function readStored(key: string): string | null {
  if (memory.has(key)) return memory.get(key) ?? null;
  try {
    return deviceStorage()?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/**
 * Schreibt einen Wert in den Gerätespeicher, `null` entfernt ihn. Ein gesperrter oder voller
 * Speicher lässt den Wert nur für diese Sitzung gelten; ein älterer Wert dort wird entfernt, damit
 * er nach dem Neuladen nicht wieder auftaucht . Liefert, ob
 * der Wert im Gerätespeicher steht und so das Neuladen übersteht.
 */
export function writeStored(key: string, value: string | null): boolean {
  const storage = deviceStorage();
  try {
    if (!storage) throw new Error('Gerätespeicher gesperrt');
    if (value === null) storage.removeItem(key);
    else storage.setItem(key, value);
    memory.delete(key);
    return true;
  } catch {
    memory.set(key, value);
    try {
      storage?.removeItem(key);
    } catch {
      // Auch Entfernen gesperrt: es bleibt beim Wert im Arbeitsspeicher.
    }
    return false;
  }
}
