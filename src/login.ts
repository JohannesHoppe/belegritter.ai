import { openBrowser } from './browser.ts';
import { parseSettings } from './settings.ts';

const LEXWARE_URL = 'https://app.lexware.de/';

const settings = parseSettings(process.argv.slice(2));
if (!settings.visible) throw new Error('Die Anmeldung braucht ein sichtbares Fenster.');

const context = await openBrowser(settings);
const closed = new Promise<void>((resolve) => context.once('close', () => resolve()));
const page = context.pages()[0] ?? (await context.newPage());
await page.goto(LEXWARE_URL);
console.log('Bitte im geöffneten Fenster bei Lexware Office anmelden und das Fenster danach schließen.');
console.log('Der Belegritter liest das Passwort nicht und speichert es nicht.');
await closed;
console.log('Fenster geschlossen. Die Sitzung liegt nur im eigenen Browser-Profil auf diesem Rechner.');
