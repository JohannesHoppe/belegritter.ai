/** Das Menü des Fensters und das Symbol neben der Uhr. Ohne eigenes Menü zeigte Electron eins für Entwickler, auf Englisch. */
import { join } from 'node:path';
import { app, Menu, nativeImage, Tray, type MenuItemConstructorOptions } from 'electron';

const quit: MenuItemConstructorOptions = { label: 'Beenden', accelerator: 'CommandOrControl+Q', click: () => { app.quit(); } };
const line: MenuItemConstructorOptions = { type: 'separator' };

export function windowMenu(): Menu {
  const mac = process.platform === 'darwin';
  return Menu.buildFromTemplate([
    { label: 'Belegritter', submenu: [
      ...(mac ? [{ role: 'hide' as const, label: 'Belegritter ausblenden' }, { role: 'hideOthers' as const, label: 'Andere ausblenden' }, line] : []),
      { role: 'close', label: 'Fenster schließen' },
      quit,
    ] },
    // Auf dem Mac gehen Kopieren und Einfügen mit der Tastatur nur, wenn sie im Menü stehen.
    { label: 'Bearbeiten', submenu: [
      { role: 'undo', label: 'Rückgängig' }, { role: 'redo', label: 'Wiederholen' }, line,
      { role: 'cut', label: 'Ausschneiden' }, { role: 'copy', label: 'Kopieren' }, { role: 'paste', label: 'Einfügen' }, { role: 'selectAll', label: 'Alles auswählen' },
    ] },
    { label: 'Ansicht', submenu: [
      { role: 'zoomIn', label: 'Größer' }, { role: 'zoomOut', label: 'Kleiner' }, { role: 'resetZoom', label: 'Normale Größe' }, line,
      { role: 'togglefullscreen', label: 'Ganzer Bildschirm' },
    ] },
  ]);
}

/** Läuft er ohne Fenster weiter, findet ihn der Nutzer hier. Auf dem Mac steht er dafür schon im Dock. Liefert, womit das Symbol wieder verschwindet. */
export function besideClock(open: () => void): () => void {
  if (process.platform === 'darwin') return () => {};
  const picture = nativeImage.createFromPath(join(import.meta.dirname, '..', 'app', 'dist', 'browser', 'logo-klein.png'));
  const symbol = new Tray(picture.resize({ width: 32, height: 32 }));
  symbol.setToolTip('belegritter.ai');
  symbol.setContextMenu(Menu.buildFromTemplate([{ label: 'Belegritter öffnen', click: open }, quit]));
  symbol.on('click', open);
  return () => { symbol.destroy(); };
}
