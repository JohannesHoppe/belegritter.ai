import { readFile } from 'node:fs/promises';
import type { Account } from '../src/lexware/transactions.ts';
import { PublicApi, type PublicApiOptions } from '../src/lexware/publicApi.ts';

/** Der einzige Weg, auf dem Testcode an Lexware kommt. Jedes andere Konto als das des Übungsbetriebs wird abgelehnt. */
export async function openTestAccount(options: PublicApiOptions = {}): Promise<PublicApi> {
  const keyFile = process.env.BELEGRITTER_TESTKONTO_KEY_FILE;
  if (!keyFile) throw new Error('BELEGRITTER_TESTKONTO_KEY_FILE nennt die Datei mit dem API-Schlüssel des Testkontos.');
  const api = new PublicApi((await readFile(keyFile, 'utf8')).trim(), options);
  const { companyName } = await api.get<{ companyName: string }>('/profile');
  if (companyName !== 'Elektro Ritterberg') throw new Error('Das ist nicht das Testkonto. Abgebrochen, nichts verändert.');
  return api;
}

/** Für `checkAccount`: Fenster und Schlüssel müssen beide zum Testkonto gehören. */
export const testAccount = (api: Pick<PublicApi, 'get'>): Promise<Account> => api.get<Account>('/profile');
