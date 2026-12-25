import { mkdir } from 'node:fs/promises';
import { dirname } from 'node:path';
import { openBrowser } from './browser.ts';
import { parseSettings, storagePaths } from './settings.ts';
import { holdLock } from './storage/lock.ts';

const LEXWARE_URL = 'https://app.lexware.de/';

const settings = parseSettings(process.argv.slice(2));
if (!settings.visible) throw new Error('Die Anmeldung braucht ein sichtbares Fenster.');

// Läuft Belegritter schon, meldet sich der Nutzer in dessen Fenster an. Dieses hier lüde ihm dort die Seite neu.
const { database } = storagePaths(settings.trial);
await mkdir(dirname(database), { recursive: true, mode: 0o700 });
const lock = holdLock(database);
const { context, closed } = await openBrowser(settings);
const page = context.pages()[0] ?? (await context.newPage());
await page.goto(LEXWARE_URL);
console.log('Bitte im geöffneten Fenster bei Lexware Office anmelden und das Fenster danach schließen.');
console.log('Der Belegritter liest das Passwort nicht und speichert es nicht.');
await closed;
lock.close();
console.log('Fenster geschlossen. Die Sitzung liegt nur im eigenen Browser-Profil auf diesem Rechner.');
