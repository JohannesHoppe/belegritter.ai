import { readFile } from 'node:fs/promises';
import type { Access, AccessStore } from './connection.ts';

/** Nachrichten an die Desktop-Hülle und ihre Antwort. Nur sie kommt an die Verschlüsselung des Betriebssystems. */
export type ToShell = { url: string } | { problem: string } | { access: 'read' } | { access: 'write'; value: Access };
export type FromShell = 'end' | { access?: Access; problem?: string };

export interface Shell {
  postMessage(message: ToShell): void;
  on(event: 'message', listener: (event: { data: FromShell }) => void): void;
  off(event: 'message', listener: (event: { data: FromShell }) => void): void;
}

/** Der Schlüssel liegt bei der Hülle, verschlüsselt mit den Mitteln des Betriebssystems. */
export function shellStore(shell: Shell): AccessStore {
  const ask = (message: ToShell) => new Promise<Access | undefined>((resolve, reject) => {
    const answered = ({ data }: { data: FromShell }) => {
      if (data === 'end') return;
      shell.off('message', answered);
      if (data.problem !== undefined) reject(new Error(data.problem));
      else resolve(data.access);
    };
    shell.on('message', answered);
    shell.postMessage(message);
  });
  return { read: () => ask({ access: 'read' }), write: async (value) => { await ask({ access: 'write', value }); } };
}

/** Der Schlüssel steht in einer Datei, die der Nutzer selbst angelegt hat. Belegritter ändert sie nie. */
export function fileStore(path: string): AccessStore {
  return {
    read: async () => ({ key: (await readFile(path, 'utf8')).trim(), organizationId: '' }),
    write: () => Promise.reject(new Error('Der Schlüssel kommt aus deiner eigenen Datei. Trag den neuen bitte dort ein, sonst fragt Belegritter beim nächsten Start wieder.')),
  };
}
