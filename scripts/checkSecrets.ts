/**
 * Findet offensichtliche Geheimnisse und private Daten, bevor sie im öffentlichen Repo landen.
 * Aufruf: node scripts/checkSecrets.ts
 *
 * Ein grüner Lauf ersetzt den Blick auf den Diff nicht: Namen, Beträge und Rechnungsnummern erkennt kein Muster.
 * Gemeldet wird nur die Fundstelle, nie der Fund, denn die Ausgabe steht im öffentlichen Protokoll der CI.
 *
 * Namen, die nie im Repo stehen dürfen, liest das Skript aus `private/sperrliste.txt`, einer je Zeile. Die Datei bleibt auf dem eigenen Rechner, denn die Liste wäre selbst schon die Preisgabe.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { forcedFiles, isException, projectFiles, readText, report, stagedVersions, type Finding } from './files.ts';

const forbiddenFiles = /(^|\/)(\.env(\.(?!example$)[^/]*)?|\.npmrc|\.netrc|id_(rsa|ed25519|ecdsa)|cookies[^/]*\.(json|txt|sqlite))$|\.(pem|key|p12|pfx|jks|keystore|db|db-wal|sqlite3?|har|local)$/i;

const patterns: [RegExp, string][] = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY/, 'privater Schlüssel'],
  [/\b(sk|rk|pk)[-_](ant|proj|live|test|or)[-_][\w-]{16,}/, 'API-Schlüssel'],
  [/\b(gh[pousr]_\w{30,}|github_pat_\w{30,}|npm_\w{30,}|glpat-[\w-]{18,})/, 'Zugriffstoken'],
  [/\b(AKIA|ASIA)[A-Z0-9]{16}\b|\bAIza[\w-]{30,}|\bxox[abprs]-[\w-]{10,}/, 'Schlüssel eines Cloud-Dienstes'],
  [/\beyJ[\w-]{10,}\.eyJ[\w-]{10,}\./, 'Sitzungstoken (JWT)'],
  [/\bBearer +[\w.~+/-]{24,}/, 'Zugriffstoken im Kopf einer Anfrage'],
  [/(api[_-]?key|secret|token|passwor[dt]|kennwort)\w*["']?\s*[:=]\s*["'`][\w+/=.-]{20,}["'`]/i, 'fest eingetragenes Geheimnis'],
  // Ohne Anführungszeichen, wie in `.env` und YAML. Nur mit Ziffer, sonst träfe es jeden langen Namen im Code.
  [/(api[_-]?key|secret|token|passwor[dt]|kennwort)\w*\s*[:=]\s*(?=[A-Za-z_-]*\d)[\w+/-]{24,}={0,2}\s*$/i, 'fest eingetragenes Geheimnis'],
  [/\/\/[^\s/:@"'`]+:[^\s/@"'`$]{3,}@/, 'Adresse mit Zugangsdaten'],
  [/(\/Users\/|\/home\/|[A-Z]:\\{1,2}Users\\{1,2})(?!runner\b|Shared\b|Public\b)[\p{L}\d]/u, 'Pfad mit Benutzername'],
];

const mail = /[\w.%+-]+@([a-z\d-]+(?:\.[a-z\d-]+)*\.[a-z]{2,})\b/gi;
/** Für Beispiele reservierte Domains (RFC 2606), die anonymen Adressen von GitHub und Bilder in doppelter Auflösung (`bild@2x.png`). */
const harmlessDomain = /^2x\.png$|(^|\.)(example\.(com|net|org)|example|test|invalid|localhost|users\.noreply\.github\.com)$/i;

/** Lizenztexte anderer bleiben wörtlich, samt der Adresse ihrer Urheber. */
const license = /(^|\/)(LICEN[CS]E|OFL)[^/]*$/;

const ibanLength: Record<string, number> = { DE: 22, AT: 20, CH: 21, LI: 21, LU: 20, NL: 18, BE: 16, FR: 27, IT: 27, ES: 24, PL: 28, DK: 18, CZ: 24, IE: 22, LT: 20 };
/** Das Musterbeispiel für Österreich aus dem öffentlichen IBAN-Verzeichnis. */
const publicExample = 'AT611904300234573201';
/** Nur gültige IBANs zählen. Die erfundene Bankleitzahl 12345678 steht in `testdaten/belege.ts`. */
function hasRealIban(line: string): boolean {
  // Der Blick nach vorn verbraucht nichts: Auch eine IBAN direkt hinter einer erfundenen wird geprüft.
  // Belegtexte trennen die Gruppen auch mit geschützten Leerzeichen oder Strichen.
  for (const match of line.toUpperCase().replace(/(?<=[A-Z\d])[\u00a0\u202f\u2009-](?=[A-Z\d])/g, ' ').matchAll(/(?<![A-Z\d])(?=(([A-Z]{2})\d{2}(?: ?[A-Z\d]){11,30}))/g)) {
    const iban = match[1]!.replaceAll(' ', '').slice(0, ibanLength[match[2]!] ?? 0);
    if (iban === '' || iban.length !== ibanLength[match[2]!] || /^DE\d{2}12345678/.test(iban) || iban === publicExample) continue;
    const digits = (iban.slice(4) + iban.slice(0, 4)).replace(/[A-Z]/g, (c) => String(c.charCodeAt(0) - 55));
    if (BigInt(digits) % 97n === 1n) return true;
  }
  return false;
}

const uuid = /\b[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}\b/gi;
/** Kennungen in Lexware sind UUIDs. Erfundene bestehen aus höchstens vier verschiedenen Ziffern. */
const hasRealId = (line: string) => [...line.matchAll(uuid)].some(([id]) => new Set(id.toLowerCase().replaceAll('-', '')).size > 4);

/** Hinein sieht das Skript in Binärdateien nicht. Deshalb dürfen sie nur dort liegen, wo die der Oberfläche und die veröffentlichten Muster hingehören. */
const pictureFolders = /^(app\/dev\/frames|app\/public|desktop\/resources|docs\/bilder|landing\/(assets|ds\/fonts)|testdaten\/fremd)\//;
export const isKnownPicture = (path: string) => pictureFolders.test(path);

export const isForbiddenFile = (path: string) => forbiddenFiles.test(path);

/** Veröffentlichte Musterrechnungen bleiben unverändert, samt ihrer erfundenen Adressen und IBANs. Sie gelten nur mit genau dieser Prüfsumme; Schlüssel, Kennungen und die Sperrliste zählen auch dort. */
export function checkSecrets(path: string, text: string, names: string[] = [], published = false): Finding[] {
  const plain = (text: string) => text.normalize('NFC').toLowerCase();
  const lower = names.map(plain);
  return text.split(/\r?\n/).flatMap((line, i) => {
    if (isException(line)) return [];
    const messages = patterns.filter(([pattern]) => pattern.test(line)).map(([, message]) => message);
    if (!published && !license.test(path) && [...line.matchAll(mail)].some((m) => !harmlessDomain.test(m[1]!))) messages.push('E-Mail-Adresse: in Beispielen example.com verwenden');
    if (lower.some((name) => plain(line).includes(name))) messages.push('steht auf der eigenen Sperrliste');
    if (!published && hasRealIban(line)) messages.push('gültige IBAN: in Beispielen `inventedIban` verwenden');
    if (hasRealId(line)) messages.push('Kennung (UUID): in Beispielen 00000000-0000-4000-8000-000000000001 verwenden');
    return messages.map((message) => ({ path, line: i + 1, message }));
  });
}

const samples = 'testdaten/fremd/e-rechnung/';
const sums = (root: string) => new Map(readFileSync(join(root, samples, 'SHA256SUMS'), 'utf8').trim().split('\n').map((l) => [samples + l.slice(66), l.slice(0, 64)]));

if (import.meta.main) {
  const files = projectFiles();
  const root = join(import.meta.dirname, '..');
  const known = sums(root);
  const isSample = (path: string, content: Buffer) => known.has(path) && createHash('sha256').update(content).digest('hex') === known.get(path);
  const isPublished = (path: string) => isSample(path, readFileSync(join(root, path)));
  const list = join(root, 'private', 'sperrliste.txt');
  const blocked = existsSync(list) ? readFileSync(list, 'utf8').split(/\r?\n/).map((name) => name.trim()).filter(Boolean) : [];
  if (blocked.length === 0 && !process.env.CI) console.log('Hinweis: Ohne private/sperrliste.txt bleiben Namen ungeprüft.');
  const pictures = files.filter((path) => readText(path) === undefined);
  const wrongFiles = [
    ...pictures.filter((path) => !isPublished(path) && !isKnownPicture(path)).map((path) => ({ path, line: 1, message: 'Bild oder andere Binärdatei an unerwarteter Stelle: Ist es ein echter Beleg?' })),
    ...files.flatMap((path) => checkSecrets(path, path, blocked).map((f) => ({ ...f, message: `Dateiname: ${f.message}` }))),
    ...files.filter(isForbiddenFile).map((path) => ({ path, line: 1, message: 'Datei dieser Art gehört nicht ins Repo' })),
    ...forcedFiles().map((path) => ({ path, line: 1, message: 'versioniert, obwohl .gitignore sie ausschließt' })),
  ];
  const contents = files.filter((path) => !/(^|\/)package-lock\.json$/.test(path)).flatMap((path) => checkSecrets(path, readText(path) ?? '', blocked, isPublished(path)));
  const staged = stagedVersions().filter(({ path }) => !/(^|\/)package-lock\.json$/.test(path)).flatMap(({ path, content, text }): Finding[] => [
    ...(text === undefined && !isSample(path, content) && !isKnownPicture(path) ? [{ path, line: 1, message: 'Bild oder andere Binärdatei an unerwarteter Stelle: Ist es ein echter Beleg?' }] : []),
    ...(isForbiddenFile(path) ? [{ path, line: 1, message: 'Datei dieser Art gehört nicht ins Repo' }] : []),
    ...checkSecrets(path, text ?? '', blocked, isSample(path, content)),
  ].map((f) => ({ ...f, message: `vorgemerkt mit git add: ${f.message}` })));
  report('Geheimnisse', [...wrongFiles, ...contents, ...staged], files.length);
}
