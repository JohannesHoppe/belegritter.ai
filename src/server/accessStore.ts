import { readFile } from 'node:fs/promises';
import type { Access, AccessStore } from './connection.ts';

/** Nachrichten an die Desktop-Hülle und ihre Antwort. Nur sie kommt an die Verschlüsselung des Betriebssystems. */
export type ToShell = { url: string } | /** Das eigene Fenster nach vorn holen, weil der Nutzer dort etwas entscheiden soll. */ { front: true } | { problem: string } | { access: 'read' } | { access: 'write'; value: Access } | /** Der Nutzer soll einen Ordner aussuchen. Vorgeschlagen ist dieser. */ { choose: string } | /** Nur beim Mitschnitt: bitte ein Bild der Oberfläche unter dieser Nummer. */ { picture: number };
export type FromShell = 'end' | { access?: Access; problem?: string } | /** Der ausgesuchte Ordner. Leer, wenn der Nutzer keinen wollte. */ { chosen: string } | { picture: number; jpeg: Uint8Array };

export interface Shell {
  postMessage(message: ToShell): void;
  on(event: 'message', listener: (event: { data: FromShell }) => void): void;
  off(event: 'message', listener: (event: { data: FromShell }) => void): void;
}

/** Der Schlüssel liegt bei der Hülle, verschlüsselt mit den Mitteln des Betriebssystems. */
export function shellStore(shell: Shell): AccessStore {
  const ask = (message: ToShell) => new Promise<Access | undefined>((resolve, reject) => {
    const answered = ({ data }: { data: FromShell }) => {
      if (data === 'end' || 'jpeg' in data || 'chosen' in data) return;
      shell.off('message', answered);
      if (data.problem !== undefined) reject(new Error(data.problem));
      else resolve(data.access);
    };
    shell.on('message', answered);
    shell.postMessage(message);
  });
  return { read: () => ask({ access: 'read' }), write: async (value) => { await ask({ access: 'write', value }); } };
}

/** Lässt den Nutzer im gewohnten Fenster seines Betriebssystems einen Ordner aussuchen. */
export function askForFolder(shell: Shell, now: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const answered = ({ data }: { data: FromShell }) => {
      if (data === 'end' || !('chosen' in data)) return;
      shell.off('message', answered);
      resolve(data.chosen || undefined);
    };
    shell.on('message', answered);
    shell.postMessage({ choose: now });
  });
}

/** Der Schlüssel steht in einer Datei, die der Nutzer selbst angelegt hat. Belegritter ändert sie nie. Ohne Datei fragt er bei jedem Start. */
export function fileStore(path?: string): AccessStore {
  return {
    async read() {
      const key = path && await readFile(path, 'utf8').catch((error: NodeJS.ErrnoException) => { if (error.code === 'ENOENT') return ''; throw error; });
      return key ? { key: key.trim(), organizationId: '' } : undefined;
    },
    write: () => Promise.reject(new Error('So gestartet, merkt sich der Belegritter den Schlüssel nicht und fragt beim nächsten Start wieder.')),
  };
}

/** Merkt sich etwas nur, bis der Belegritter endet. Danach ist alles vergessen. */
export function memoryStore(): AccessStore {
  let kept: Access | undefined;
  return { read: () => Promise.resolve(kept), write: (value) => { kept = value; return Promise.resolve(); } };
}
