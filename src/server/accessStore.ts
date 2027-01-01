import { readFile } from 'node:fs/promises';
import type { LexwareNews, LexwareOrder } from '../core/lexwareLine.ts';
import type { PhoneAccess } from '../remote/host.ts';
import type { Access, AccessStore } from './connection.ts';
import { NoSafeStore, type PhoneStore } from './phoneStore.ts';

type Question = { access: 'read' } | { access: 'write'; value: Access } | { phones: 'read' | 'clear' } | { phones: 'write'; value: PhoneAccess };
/** Nachrichten an die Desktop-Hülle und ihre Antwort. Nur sie kommt an die Verschlüsselung des Betriebssystems. */
export type ToShell = { url: string } | /** Das eigene Fenster nach vorn holen, weil der Nutzer dort etwas entscheiden soll. */ { front: true } | { problem: string } | /** Die Zugänge und, getrennt davon, die gekoppelten Handys. */ (Question & { id: number }) | /** Der Nutzer soll einen Ordner aussuchen. Vorgeschlagen ist dieser. */ { choose: string } | /** Nur beim Mitschnitt: bitte ein Bild der Oberfläche unter dieser Nummer. */ { picture: number } | { lexware: LexwareOrder };
export type FromShell = 'end' | /** Der Rechner ist aus dem Ruhezustand zurück. */ 'awake' | /** Der Weg ins Netz hat sich geändert, etwa vom Büro nach Hause. Leer heißt: ohne Proxy. */ { proxy: string } | /** Die Antwort auf die Anfrage mit dieser Nummer. */ { id: number; access?: Access; phones?: PhoneAccess; problem?: string; /** Einen sicheren Speicher gibt es hier nicht. */ noSafeStore?: true } | /** Der ausgesuchte Ordner. Leer, wenn der Nutzer keinen wollte. */ { chosen: string } | { picture: number; jpeg: Uint8Array } | { lexware: LexwareNews };

export interface Shell {
  postMessage(message: ToShell): void;
  on(event: 'message', listener: (event: { data: FromShell }) => void): void;
  off(event: 'message', listener: (event: { data: FromShell }) => void): void;
}

let asked = 0;
const ask = (shell: Shell, question: Question) => new Promise<{ access?: Access; phones?: PhoneAccess }>((resolve, reject) => {
  const id = ++asked;
  const answered = ({ data }: { data: FromShell }) => {
    if (typeof data === 'string' || !('id' in data) || data.id !== id) return;
    shell.off('message', answered);
    if (data.problem !== undefined) reject(data.noSafeStore ? new NoSafeStore(data.problem) : new Error(data.problem));
    else resolve(data);
  };
  shell.on('message', answered);
  shell.postMessage({ ...question, id });
});

/** Der Schlüssel liegt bei der Hülle, verschlüsselt mit den Mitteln des Betriebssystems. */
export const shellStore = (shell: Shell): AccessStore => ({
  read: async () => (await ask(shell, { access: 'read' })).access, write: async (value) => { await ask(shell, { access: 'write', value }); },
});

/** Ebenso die gekoppelten Handys, in ihrer eigenen Datei. */
export const shellPhones = (shell: Shell): PhoneStore => ({
  read: async () => (await ask(shell, { phones: 'read' })).phones, write: async (value) => { await ask(shell, { phones: 'write', value }); }, clear: async () => { await ask(shell, { phones: 'clear' }); },
});

/** Lässt den Nutzer im gewohnten Fenster seines Betriebssystems einen Ordner aussuchen. */
export function askForFolder(shell: Shell, now: string): Promise<string | undefined> {
  return new Promise((resolve) => {
    const answered = ({ data }: { data: FromShell }) => {
      if (typeof data === 'string' || !('chosen' in data)) return;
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
