/** Eine Hülle nur für Tests: derselbe Lexware-Bereich wie in der Anwendung, aber ohne Oberfläche. Der Test ist ihr Server und spricht über die Leitung zwischen den Prozessen mit ihr. */
import { app, BrowserWindow, safeStorage } from 'electron';
import { noSafeStore } from '../../desktop/access.ts';
import { LexwareArea } from '../../desktop/lexwareArea.ts';
import type { ToShell } from '../../src/server/accessStore.ts';

const say = (message: object) => process.send?.(message);
// Electron zeigte sonst ein Fenster mit dem Fehler und wartete auf einen Klick.
for (const event of ['uncaughtException', 'unhandledRejection'] as const) process.on(event, (error: unknown) => { console.error(error); app.exit(1); });
app.on('window-all-closed', () => {});
process.once('disconnect', () => { app.exit(); });
void app.whenReady().then(async () => {
  app.dock?.hide();
  const window = new BrowserWindow({ width: 1600, height: 950, show: false });
  await window.loadURL('about:blank');
  const area = new LexwareArea(() => window, (lexware) => say({ lexware }), (shown) => say({ shown }), () => (noSafeStore() ? undefined : safeStorage));
  process.on('message', (message: ToShell | { place: Parameters<LexwareArea['place']>[0] } | { click: { x: number; y: number } } | { closeExtra: true } | { quit: true }) => {
    if ('lexware' in message) void area.receive(message.lexware);
    else if ('place' in message) area.place(message.place);
    else if ('closeExtra' in message) area.closeExtra();
    else if ('quit' in message) app.quit();
    else if ('click' in message) {
      // So kommt auch ein echter Klick des Nutzers an.
      const view = window.contentView.children.filter((c) => c.getVisible()).at(-1) as Electron.WebContentsView | undefined;
      for (const type of ['mouseDown', 'mouseUp'] as const) view?.webContents.sendInputEvent({ type, ...message.click, button: 'left', clickCount: 1 });
    }
  });
  say({ ready: true });
});
