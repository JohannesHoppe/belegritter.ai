/** Läuft als eigener Prozess ohne Rechte, siehe pdfText.ts. Liest ein PDF von der Standardeingabe und schreibt seinen Text und seine angehängten XML-Dateien als JSON. */
import { buffer } from 'node:stream/consumers';
import { readPdf } from './readPdf.ts';

process.stdout.write(JSON.stringify(await readPdf(new Uint8Array(await buffer(process.stdin)))));
