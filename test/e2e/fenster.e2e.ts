/** Die Prüfungen aus `test/browser.test.ts` mit dem Lexware-Fenster, das die Anwendung selbst mitbringt. `BELEGRITTER_PROGRAMM` nennt das Programm, sonst läuft der Quelltext. */
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { windowFlag } from '../../src/core/browserFlags.ts';

const packed = process.env['BELEGRITTER_PROGRAMM'];
process.env['BELEGRITTER_FENSTER'] = JSON.stringify(packed ? [packed, windowFlag] : [createRequire(import.meta.url)('electron'), join(import.meta.dirname, '..', '..'), windowFlag]);
await import('../browser.test.ts');
