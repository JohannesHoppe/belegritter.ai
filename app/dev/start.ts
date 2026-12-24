/** Startet den gespielten Server und die Entwicklungsansicht zusammen; endet eins, endet beides. */
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const node = (...args: string[]) => spawn(process.execPath, args, { cwd: root, stdio: 'inherit' });

const both = [
  node('dev/server.ts'),
  node(
    'node_modules/@angular/cli/bin/ng.js',
    'serve',
    '--host=127.0.0.1',
    '--port=4310',
    '--proxy-config=dev/proxy.conf.json',
    ...process.argv.slice(2),
  ),
];
const stop = () => both.forEach((child) => child.kill());
both.forEach((child) => child.on('exit', stop));
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
