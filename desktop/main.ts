/** Die Hülle: ein Fenster für die Oberfläche und der Server als eigener Prozess. Fachlich entscheidet sie nichts. */
import { app, BrowserWindow, dialog, shell, utilityProcess, type UtilityProcess } from 'electron';
import { join } from 'node:path';

let server: UtilityProcess | undefined;
let window: BrowserWindow | undefined;
let ending = false;

/** Startet den Server und wartet auf die Adresse der Oberfläche. */
function startServer(): Promise<string> {
  return new Promise((resolve, reject) => {
    const child = utilityProcess.fork(join(import.meta.dirname, '..', 'src', 'server', 'main.ts'), process.argv.filter((a) => a.startsWith('--testkonto') || a === '--unsichtbar'), { serviceName: 'Belegritter' });
    server = child;
    child.on('message', (message: { url: string } | { problem: string }) => 'url' in message ? resolve(message.url) : reject(new Error(message.problem)));
    child.once('exit', () => {
      server = undefined;
      reject(new Error('Belegritter konnte nicht starten.'));
      if (window && !ending) void open();
    });
  });
}

async function open(): Promise<void> {
  try {
    const url = await startServer();
    const { origin } = new URL(url);
    if (!window) {
      window = new BrowserWindow({
        width: 1440, height: 900, minWidth: 380, minHeight: 500, title: 'Belegritter', show: false, backgroundColor: '#f7f7ea',
        webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true, webSecurity: true },
      });
      window.once('closed', () => { window = undefined; });
      window.once('ready-to-show', () => window?.show());
      const { webContents } = window;
      // Im Fenster erscheint nur die eigene Oberfläche. Andere Seiten öffnen sich im Browser des Nutzers.
      const outside = (target: string) => { if (new URL(target).protocol === 'https:') void shell.openExternal(target); };
      webContents.setWindowOpenHandler(({ url: target }) => { outside(target); return { action: 'deny' }; });
      webContents.on('will-navigate', (event) => {
        if (new URL(event.url).origin === new URL(webContents.getURL()).origin) return;
        event.preventDefault();
        outside(event.url);
      });
      webContents.session.setPermissionRequestHandler((_contents, _permission, allow) => allow(false));
    }
    await window.loadURL(url);
    if (new URL(window.webContents.getURL()).origin !== origin) throw new Error('Die Oberfläche ließ sich nicht öffnen.');
  } catch (error) {
    if (ending) return;
    dialog.showErrorBox('Belegritter', (error as Error).message);
    app.quit();
  }
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { window?.show(); window?.focus(); });
  app.on('window-all-closed', () => app.quit());
  // Der Server beendet erst den angefangenen Schritt und schließt das Lexware-Fenster.
  app.on('before-quit', (event) => {
    if (!server) return;
    event.preventDefault();
    if (ending) return;
    ending = true;
    server.once('exit', () => app.quit());
    server.postMessage('end');
  });
  void app.whenReady().then(open);
}
