/** Lädt die erfundenen Belege in das Testkonto. Schreibt nur, wenn das Konto dem Übungsbetrieb gehört. */
import { readFile } from 'node:fs/promises';
import { basename } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { createReceipts } from './erzeugen.ts';

const API = 'https://api.lexware.io/v1';
const keyFile = process.env.BELEGRITTER_TESTKONTO_KEY_FILE;
if (!keyFile) throw new Error('BELEGRITTER_TESTKONTO_KEY_FILE nennt die Datei mit dem API-Schlüssel des Testkontos.');
const headers = { Authorization: `Bearer ${(await readFile(keyFile, 'utf8')).trim()}`, Accept: 'application/json' };

async function call(path: string, init: RequestInit = {}): Promise<any> {
  await sleep(600); // höchstens 2 Anfragen je Sekunde, mit Puffer
  const res = await fetch(API + path, { ...init, headers, signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`${init.method ?? 'GET'} ${path}: HTTP ${res.status} ${(await res.text()).slice(0, 300)}`);
  return res.json();
}

const profile = await call('/profile');
if (profile.companyName !== 'Elektro Ritterberg') throw new Error('Das ist nicht das Testkonto. Nichts hochgeladen.');
const existing = await call('/voucherlist?voucherType=any&voucherStatus=any&size=1');
if (existing.totalElements > 0) throw new Error(`Das Testkonto enthält schon ${existing.totalElements} Belege. Nichts hochgeladen.`);

for (const path of await createReceipts()) {
  const body = new FormData();
  body.append('type', 'voucher');
  body.append('file', new Blob([await readFile(path)], { type: 'application/pdf' }), basename(path));
  console.log(basename(path), JSON.stringify(await call('/files', { method: 'POST', body })));
}
