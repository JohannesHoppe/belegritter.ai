/**
 * Übersetzt, was das Betriebssystem über den Weg ins Netz sagt, etwa `PROXY 10.0.0.1:8080; DIRECT`, in eine Adresse. Leer heißt: ohne Umweg.
 * SOCKS kann Node nicht, dort bleibt es beim direkten Weg.
 */
export function proxyFrom(said: string): string {
  for (const way of said.split(';').map((part) => part.trim())) {
    if (/^DIRECT$/i.test(way)) return '';
    const [, kind, at] = /^(PROXY|HTTPS)\s+(\S+)$/i.exec(way) ?? [];
    if (kind && at) return `${kind.toUpperCase() === 'HTTPS' ? 'https' : 'http'}://${at}`;
  }
  return '';
}
