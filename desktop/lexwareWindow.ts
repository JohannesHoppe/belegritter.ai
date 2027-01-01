/** Das Lexware-Fenster als eigener Prozess. Es ist das Chromium, das in Electron ohnehin steckt: Niemand muss dafür einen bestimmten Browser haben. Bedient wird es von `src/browser.ts` über den Anschluss aus dem Aufruf. */
import { app, BrowserWindow, Menu, session } from 'electron';
import { join } from 'node:path';
import { bringBackSignIn, keepSignIn } from './keptSignIn.ts';
import { besideWork, hiddenFlag } from '../src/core/browserFlags.ts';

const hidden = process.argv.includes(hiddenFlag);
const webPreferences = { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false, backgroundThrottling: false, offscreen: hidden };

/** Was sich aus einer Seite heraus öffnet, etwa ein PDF, bekommt ein eigenes Fenster mit derselben Anmeldung. Arbeit nebenher bleibt unsichtbar. */
function watch(window: BrowserWindow): void {
  const contents = window.webContents;
  // Eine Adresszeile gibt es nicht. Auf wessen Seite der Nutzer sein Passwort eintippt, steht deshalb im Titel.
  window.on('page-title-updated', (event, title) => { event.preventDefault(); const { host } = new URL(contents.getURL()); window.setTitle(host ? `${title} (${host})` : title); });
  contents.setWindowOpenHandler(({ url }) => (/^(https:|blob:|about:blank)/.test(url) ? { action: 'allow', outlivesOpener: true, overrideBrowserWindowOptions: { width: 1280, height: 900, show: !hidden && !url.includes(besideWork), webPreferences } } : { action: 'deny' }));
  // Sind auf einer Seite noch Eingaben offen, bliebe Electron ohne ein Wort darauf stehen und ließe sich auch nicht schließen.
  contents.on('will-prevent-unload', (event) => { event.preventDefault(); });
  contents.on('did-create-window', watch);
}

app.commandLine.appendSwitch('lang', 'de');
// Zwei Fenster auf demselben Profil überschrieben einander die Anmeldung.
if (!app.requestSingleInstanceLock()) app.exit();
app.on('window-all-closed', () => { app.quit(); });
void app.whenReady().then(async () => {
  if (hidden) app.dock?.hide();
  Menu.setApplicationMenu(Menu.buildFromTemplate([...(process.platform === 'darwin' ? [{ role: 'appMenu' as const }] : []), { role: 'editMenu' }, { label: 'Ansicht', submenu: [{ role: 'reload' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }] }]));
  session.defaultSession.setUserAgent(session.defaultSession.getUserAgent(), 'de-DE,de,en-US,en');
  session.defaultSession.setSpellCheckerEnabled(false);
  // Mikrofon, Kamera und Standort braucht Lexware hier nicht.
  session.defaultSession.setPermissionRequestHandler((_contents, permission, allow) => { allow(permission === 'clipboard-sanitized-write'); });
  const { cookies } = session.defaultSession, file = join(app.getPath('userData'), 'anmeldung.json');
  await bringBackSignIn(cookies, file);
  const keep = () => keepSignIn(cookies, file).catch((error: unknown) => { console.error(`Die Anmeldung ließ sich nicht aufheben: ${(error as Error).message}`); });
  let soon: NodeJS.Timeout | undefined, kept = false;
  cookies.on('changed', () => { clearTimeout(soon); soon = setTimeout(() => void keep(), 500); });
  app.on('before-quit', (event) => {
    if (kept) return;
    event.preventDefault();
    clearTimeout(soon);
    void keep().then(() => { kept = true; app.quit(); });
  });
  // Erst jetzt gibt es eine Seite, und darauf wartet `src/browser.ts`.
  const window = new BrowserWindow({ width: 1280, height: 900, title: 'Lexware', show: !hidden, backgroundColor: '#ffffff', webPreferences });
  watch(window);
  await window.loadURL('about:blank');
});
