/**
 * Viele Tests prüfen, was geschieht, wenn in Lexware etwas ausbleibt. Die nachgebauten Seiten liegen auf demselben Rechner und antworten sofort, deshalb wartet der Browser in `npm test` nur wenige Sekunden auf das, was nicht kommt.
 * Für die Anwendung und für alle Tests am Testkonto gelten die vollen Fristen. Fristen, die das Programm selbst an der Uhr abliest, bleiben, wie sie sind.
 */
import { registerHooks } from 'node:module';
import { setTimeout as sleep } from 'node:timers/promises';
import { chromium } from 'playwright-core';

/** Kürzer wartet er nie, damit ein langsamer Rechner nicht für eine fehlende Antwort gehalten wird, und länger bringt auf demselben Rechner nichts. Bei GitHub teilen sich viele einen Rechner, dort gilt das Doppelte. */
const slower = process.env['CI'] ? 2 : 1, least = 2000 * slower, most = 3000 * slower;
export const shortened = (timeout: number): number => Math.min(timeout, most, Math.max(least, timeout / 5));

interface Connection { sendMessageToServer(object: unknown, method: string, params: unknown, options: { timeout?: number }): Promise<unknown> }
const { _connection: connection } = chromium as unknown as { _connection?: Connection };
if (typeof connection?.sendMessageToServer !== 'function') throw new Error('Playwright nimmt Fristen jetzt an einer anderen Stelle entgegen. Passe test/shortWaits.ts an.');
const send = connection.sendMessageToServer.bind(connection);
/** Worauf der Browser an einer Seite wartet. Ihn zu starten und zu beenden darf dauern. */
const waits = new Set(['waitForSelector', 'waitForFunctionExpression', 'click', 'fill', 'check', 'uncheck', 'hover', 'innerText', 'textContent', 'getAttribute', 'inputValue', 'evaluateExpression', 'selectOption', 'setInputFiles', 'press', 'type', 'dispatchEvent', 'expect']);
connection.sendMessageToServer = (object, method, params, options) => send(object, method, params, waits.has(method) && options.timeout ? { ...options, timeout: shortened(options.timeout) } : options);

/** Hier sieht das Programm nur wiederholt nach, ob sich auf der Seite etwas getan hat. Öfter hinsehen prüft dasselbe. Wo der Takt selbst zählt, etwa bei der Public API oder beim Rollen durch lange Listen, bleibt er echt. */
const onlyLooking = /\/src\/lexware\/(bankSync|downPayment|prepareTransfer|sendSales)\.ts$/;
const between = (ms = 0, ...rest: [value?: unknown, options?: object]) => sleep(Math.min(ms, Math.max(50 * slower, ms / 5)), ...rest);
Object.assign(globalThis, { [Symbol.for('belegritter.pause')]: between });
const pauses = `data:text/javascript,${encodeURIComponent("export const setTimeout = globalThis[Symbol.for('belegritter.pause')];")}`;
registerHooks({ resolve: (name, context, next) => (name === 'node:timers/promises' && onlyLooking.test(context.parentURL ?? '') ? { url: pauses, shortCircuit: true } : next(name, context)) });
