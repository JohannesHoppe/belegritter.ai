/** Der Einstieg: Dasselbe Programm ist die Hülle oder, als zweiter Prozess, das Lexware-Fenster. */
import { windowFlag } from '../src/core/browserFlags.ts';

await import(process.argv.includes(windowFlag) ? './lexwareWindow.ts' : './main.ts');
