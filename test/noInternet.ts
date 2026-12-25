/** Kein Test spricht mit dem Internet. Jede Verbindung, die den Rechner verlassen würde, scheitert hier. Der Browser für die nachgebauten Seiten ist ein eigenes Programm und davon nicht erfasst. */
import net from 'node:net';

const local = /^(localhost|127\.\d+\.\d+\.\d+|::1|::ffff:127\.\d+\.\d+\.\d+)$/i;
const connect = net.Socket.prototype.connect;
net.Socket.prototype.connect = function (this: net.Socket, ...args: unknown[]) {
  // Node reicht seine Angaben je nach Aufrufer schon in eine Liste verpackt weiter.
  const [first, second] = (Array.isArray(args[0]) ? args[0] : args) as unknown[];
  const options: { host?: string | undefined; path?: string } = typeof first === 'object' && first !== null ? first : typeof first === 'string' && Number.isNaN(Number(first)) ? { path: first } : { host: typeof second === 'string' ? second : undefined };
  const host = options.host ?? 'localhost';
  if (!options.path && !local.test(host)) throw new Error(`Ein Test wollte ins Internet: ${host}`);
  return Reflect.apply(connect, this, args) as net.Socket;
} as typeof connect;
