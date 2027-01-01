/** Das Einzige, was die Oberfläche von der Hülle bekommt: den Platz für Lexware melden und erfahren, was dort zu sehen ist. Der Vertrag ist `ShellWindow` in `src/server/protocol.ts`. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('belegritter', {
  place: (place) => { ipcRenderer.send('lexware-platz', place); },
  closeExtra: () => { ipcRenderer.send('lexware-extra-zu'); },
  picture: () => ipcRenderer.invoke('lexware-bild'),
  onLexware: (listener) => {
    ipcRenderer.on('lexware', (_event, shown) => { listener(shown); });
    ipcRenderer.send('lexware-stand');
  },
});
