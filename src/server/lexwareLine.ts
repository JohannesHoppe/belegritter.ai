/** Der Weg vom Server zum Lexware, das die Desktop-Hülle im Fenster zeigt (`desktop/lexwareArea.ts`). Die Nachrichten von Playwright gehen darüber wie über ein Kabel, an das sonst niemand herankommt. */
import type { LexwareOrder, OpenLexware, Transport } from '../core/lexwareLine.ts';
import type { FromShell, Shell } from './accessStore.ts';

let lines = 0;

export function lexwareIn(shell: Shell): OpenLexware {
  return async (profile, visible, fleeting) => {
    const line = ++lines, tell = (order: LexwareOrder) => { shell.postMessage({ lexware: order }); };
    const transport: Transport = { send: (message) => { tell({ line, do: 'send', message }); }, close: () => { void end('leave'); } };
    let opened: (found: boolean) => void = () => {}, failed: (error: Error) => void = () => {}, gone: () => void = () => {};
    const open = new Promise<boolean>((resolve, reject) => { opened = resolve; failed = reject; }), ended = new Promise<void>((resolve) => { gone = resolve; });
    const hear = ({ data }: { data: FromShell }) => {
      if (typeof data === 'string' || !('lexware' in data) || !('line' in data.lexware) || data.lexware.line !== line) return;
      const news = data.lexware;
      // Playwright ordnet jede Nachricht erst ein, bevor es die nächste versteht. Kämen mehrere auf einen Schlag, hörte es von einer Seite, die es noch nicht kennt, und wartete danach ewig auf sie.
      if ('heard' in news) setImmediate(() => transport.onmessage?.(news.heard));
      else if ('opened' in news) opened(news.opened);
      else if ('problem' in news) failed(new Error(news.problem));
      else { shell.off('message', hear); setImmediate(() => { gone(); transport.onclose?.(); }); }
    };
    shell.on('message', hear);
    let asked = false;
    const end = (how: 'leave' | 'close') => { if (!asked) { asked = true; tell({ line, do: how }); } return ended; };
    tell({ line, do: 'open', profile, visible, fleeting });
    return { found: await open, transport, end };
  };
}
