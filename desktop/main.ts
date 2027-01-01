/** Die Hülle: ein Fenster für die Oberfläche und der Server als eigener Prozess. Fachlich entscheidet sie nichts. */
import { app, BrowserWindow, dialog, ipcMain, Menu, powerMonitor, powerSaveBlocker, safeStorage, session, shell, systemPreferences, utilityProcess, type UtilityProcess } from 'electron';
import { join } from 'node:path';
import type { FromShell, ToShell } from '../src/server/accessStore.ts';
import type { Place } from '../src/server/protocol.ts';
import { clearPhones, noSafeStore, readAccess, readPhones, writeAccess, writePhones } from './access.ts';
import { LexwareArea } from './lexwareArea.ts';
import { linuxAutostart } from './linuxAutostart.ts';
import { besideClock, windowMenu } from './menu.ts';
import { proxyFrom } from './proxy.ts';
import { Reachable } from './reachable.ts';

let server: UtilityProcess | undefined;
let window: BrowserWindow | undefined;
let ending = false;
let proxy = '';

/** So startet ihn das Betriebssystem beim Anmelden: ohne Fenster. */
const quietly = '--ohne-fenster';
const reachable = new Reachable({
  stayAwake: () => { const id = powerSaveBlocker.start('prevent-app-suspension'); return () => { powerSaveBlocker.stop(id); }; },
  onBattery: () => powerMonitor.isOnBatteryPower(),
  showRunning: () => besideClock(showWindow),
  // Aus dem Quelltext gestartet, trüge sich nur Electron selbst ein.
  startWithComputer: (on) => {
    if (!app.isPackaged) return;
    if (process.platform !== 'linux') app.setLoginItemSettings({ openAtLogin: on, args: [quietly] });
    else linuxAutostart(on, process.env['APPIMAGE'] ?? process.execPath, [quietly]).catch((error: unknown) => { console.error(`Kein Start mit dem Rechner: ${(error as Error).message}`); });
  },
});
const lexware = new LexwareArea(() => window, (news) => { server?.postMessage({ lexware: news } satisfies FromShell); }, (shown) => { if (window && !window.isDestroyed()) window.webContents.send('lexware', shown); }, () => (noSafeStore() ? undefined : safeStorage));
const showWindow = () => { window?.show(); window?.focus(); };
const startedByComputer = () => process.argv.includes(quietly) || (process.platform === 'darwin' && app.getLoginItemSettings().wasOpenedAtLogin);

/** Das Testkonto hat einen eigenen Schlüssel, damit er nie mit dem echten verwechselt wird. */
const accessPath = () => join(app.getPath('userData'), process.argv.includes('--testkonto') ? 'zugang-testkonto' : 'zugang');

/** Die gekoppelten Handys. Diese Datei darf im Notfall gelöscht werden, die andere nie. */
const phonesPath = () => `${accessPath()}-handys`;

async function answerAccess(child: UtilityProcess, message: Extract<ToShell, { id: number }>): Promise<void> {
  const { id } = message;
  let answer: FromShell;
  try {
    if ('phones' in message) {
      if (message.phones === 'clear') { clearPhones(phonesPath()); reachable.now(0); answer = { id }; }
      else if (message.phones === 'write') { await writePhones(phonesPath(), message.value); reachable.now(message.value.phones.length); answer = { id }; }
      else { const phones = await readPhones(phonesPath()); reachable.found(phones?.phones.length ?? 0); answer = phones ? { id, phones } : { id }; }
    } else if (message.access === 'write') { await writeAccess(accessPath(), message.value); answer = { id }; }
    else { const access = await readAccess(accessPath()); answer = access ? { id, access } : { id }; }
  } catch (error) {
    answer = { id, problem: (error as Error).message, ...(noSafeStore() ? { noSafeStore: true } : {}) };
  }
  child.postMessage(answer);
}

async function chooseFolder(child: UtilityProcess, now: string): Promise<void> {
  const options = { title: 'Ordner für deine Belege', buttonLabel: 'Diesen nehmen', defaultPath: now, properties: ['openDirectory' as const, 'createDirectory' as const] };
  const { filePaths } = await (window ? dialog.showOpenDialog(window, options) : dialog.showOpenDialog(options));
  child.postMessage({ chosen: filePaths[0] ?? '' } satisfies FromShell);
}

/** Was keinen richtigen Platz beschreibt, nimmt Lexware aus dem Bild. */
function placeFrom(given: unknown): Place | null {
  const { x, y, width, height } = (given ?? {}) as Partial<Place>;
  return [x, y, width, height].every((n) => typeof n === 'number' && Number.isFinite(n)) && width! > 0 && height! > 0 ? { x: x!, y: y!, width: width!, height: height! } : null;
}

/** Nur beim Mitschnitt fragt der Server danach (docs/mitschnitt.md). Ist das Fenster gerade nicht zu sehen, gibt es kein Bild. */
async function showInterface(child: UtilityProcess, picture: number): Promise<void> {
  try {
    const image = await window?.webContents.capturePage();
    if (image && !image.isEmpty()) child.postMessage({ picture, jpeg: image.toJPEG(70) } satisfies FromShell);
  } catch (error) { console.error(`Kein Bild der Oberfläche: ${(error as Error).message}`); }
}

/** Wohin sich ein Handy verbindet, steht in der ausgelieferten Fassung fest. Sonst könnte ein anderes Programm den Belegritter so starten, dass Handys über einen fremden Vermittler laufen. */
function serverEnv(): NodeJS.ProcessEnv {
  // Virenscanner und Firmennetze tragen eigene Zertifikate im System ein. Node sieht dort sonst nicht nach und käme gar nicht ins Netz.
  const own = { NODE_USE_SYSTEM_CA: '1', BELEGRITTER_PROXY: proxy };
  if (!app.isPackaged) return { ...process.env, ...own };
  // Windows unterscheidet dabei nicht zwischen großen und kleinen Buchstaben.
  return { ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !['BELEGRITTER_VERMITTLER', 'BELEGRITTER_HANDY'].includes(name.toUpperCase()))), ...own };
}

/** Fragt das Betriebssystem nach dem Weg ins Netz und sagt dem Server, wenn er sich geändert hat. Dafür geht nichts an diese Adresse. */
async function lookForProxy(): Promise<void> {
  const now = proxyFrom(await session.defaultSession.resolveProxy('https://belegritter.ai/').catch(() => ''));
  if (now === proxy) return;
  proxy = now;
  server?.postMessage({ proxy } satisfies FromShell);
}

/** Startet den Server und wartet auf die Adresse der Oberfläche. */
function startServer(): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(join(import.meta.dirname, '..', 'src', 'server', 'main.ts'), process.argv.filter((a) => a.startsWith('--testkonto') || a === '--unsichtbar' || (a === '--mitschnitt' && !app.isPackaged)), { serviceName: 'Belegritter', env: serverEnv() });
    server = child;
    child.on('message', (message: ToShell) => {
      if ('url' in message) resolve(message.url);
      else if ('problem' in message) reject(new Error(message.problem));
      else if ('picture' in message) void showInterface(child, message.picture);
      else if ('choose' in message) void chooseFolder(child, message.choose);
      else if ('lexware' in message) void lexware.receive(message.lexware);
      else if ('front' in message) { window?.show(); app.focus({ steal: true }); window?.focus(); }
      else void answerAccess(child, message);
    });
    child.once('exit', () => {
      server = undefined;
      void lexware.release();
      reject(new Error('Der Belegritter konnte nicht starten. Öffne ihn bitte noch einmal. Hilft das nicht, starte deinen Rechner neu.'));
      if (window && !ending) void open();
    });
  });
}

async function open(quiet = false): Promise<void> {
  try {
    const url = await startServer();
    const { origin } = new URL(url);
    if (!window) {
      window = new BrowserWindow({
        width: 1440, height: 900, minWidth: 380, minHeight: 500, title: 'belegritter.ai', show: false, backgroundColor: '#ffffff',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true, spellcheck: false, preload: join(import.meta.dirname, 'preload.cjs') },
      });
      window.once('closed', () => { window = undefined; });
      window.on('close', (event) => { if (reachable.needed && !ending) { event.preventDefault(); window?.hide(); } });
      // Windows fährt herunter. Der angefangene Schritt bekommt die Zeit, die Windows noch lässt.
      window.on('session-end', () => { app.quit(); });
      window.once('ready-to-show', () => { if (!quiet) window?.show(); });
      const { webContents } = window;
      // Im Fenster erscheint nur die eigene Oberfläche. Andere Seiten öffnen sich im Browser des Nutzers.
      const outside = (target: string) => { if (new URL(target).protocol === 'https:') void shell.openExternal(target); };
      webContents.setWindowOpenHandler(({ url: target }) => { outside(target); return { action: 'deny' }; });
      webContents.on('will-navigate', (event) => {
        if (new URL(event.url).origin === new URL(webContents.getURL()).origin) return;
        event.preventDefault();
        outside(event.url);
      });
      // Nur das Mikrofon, nur für die eigene Oberfläche, und nur nach einem Klick darauf. macOS fragt den Nutzer zusätzlich selbst.
      const ours = (from: string) => URL.canParse(from) && new URL(from).origin === new URL(webContents.getURL()).origin;
      webContents.session.setPermissionCheckHandler((_contents, permission, from, details) => permission === 'media' && details.mediaType === 'audio' && ours(from));
      webContents.session.setPermissionRequestHandler((_contents, permission, allow, details) => {
        const onlySound = permission === 'media' && 'mediaTypes' in details && details.mediaTypes?.join() === 'audio' && ours(details.requestingUrl);
        if (!onlySound) return allow(false);
        if (process.platform !== 'darwin') return allow(true);
        void systemPreferences.askForMediaAccess('microphone').then(allow, () => allow(false));
      });
    }
    await window.loadURL(url);
    if (new URL(window.webContents.getURL()).origin !== origin) throw new Error('Die Oberfläche ließ sich nicht öffnen. Starte den Belegritter bitte noch einmal.');
  } catch (error) {
    if (ending) return;
    dialog.showErrorBox('belegritter.ai', (error as Error).message);
    app.quit();
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let again = false;
  /** Das Beenden wartet auf den angefangenen Schritt. Wer in dieser Zeit neu startet, bekommt danach ein neues Fenster. */
  const reopen = () => {
    if (!ending) { showWindow(); return; }
    if (!again) { again = true; app.relaunch(); }
  };
  app.on('second-instance', reopen);
  // Auf dem Mac meldet sich so ein Klick auf das Symbol im Dock.
  app.on('activate', reopen);
  // Nur die eigene Oberfläche darf Lexware verschieben. In den Lexware-Seiten selbst gibt es diesen Weg nicht.
  const fromUs = (event: Electron.IpcMainEvent | Electron.IpcMainInvokeEvent) => event.sender === window?.webContents && event.senderFrame === window.webContents.mainFrame;
  ipcMain.on('lexware-platz', (event, place: unknown) => { if (fromUs(event)) lexware.place(placeFrom(place)); });
  ipcMain.on('lexware-extra-zu', (event) => { if (fromUs(event)) lexware.closeExtra(); });
  ipcMain.handle('lexware-bild', (event) => (fromUs(event) ? lexware.picture() : ''));
  ipcMain.on('lexware-stand', (event) => { if (fromUs(event)) event.sender.send('lexware', lexware.shown); });
  app.on('window-all-closed', () => app.quit());
  // Der Server beendet erst den angefangenen Schritt und schließt das Lexware-Fenster.
  app.on('before-quit', (event) => {
    if (!server) return;
    event.preventDefault();
    if (ending) return;
    ending = true;
    server.once('exit', () => app.quit());
    server.postMessage('end' satisfies FromShell);
  });
  // Die Rechtschreibprüfung lüde ihr Wörterbuch bei Google.
  void app.whenReady().then(() => {
    Menu.setApplicationMenu(windowMenu());
    session.defaultSession.setSpellCheckerEnabled(false);
    powerMonitor.on('on-ac', () => { reachable.power(); });
    powerMonitor.on('on-battery', () => { reachable.power(); });
    // Die alte Verbindung ist nach dem Schlaf tot, sieht aber noch eine Weile offen aus.
    powerMonitor.on('resume', () => { void lookForProxy().then(() => server?.postMessage('awake' satisfies FromShell)); });
    // Ein Ereignis dafür kennt Electron nicht.
    setInterval(() => { void lookForProxy(); }, 60_000);
    return lookForProxy().then(() => open(startedByComputer()));
  });
}
