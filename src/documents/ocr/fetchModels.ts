/** Lädt die Modelle einmalig, aufgerufen mit dem Zielordner. */
import { loadModels } from './loadModels.ts';

const directory = process.argv[2];
if (!directory) throw new Error('Aufruf: npm run modelle -- <Ordner>');
await loadModels(directory, { step: async (file, _position, _count, work) => { await work(); console.log(`${file}: geladen`); } });
console.log('Die Texterkennung ist vollständig.');
