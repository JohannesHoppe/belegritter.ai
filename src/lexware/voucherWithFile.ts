import { explain } from '../core/words.ts';
import { certainlyNot, type PublicApi } from './publicApi.ts';
import type { Assigned } from './transactions.ts';
import { voucherByNumber } from './trip.ts';

export interface PaperFile { bytes: Uint8Array<ArrayBuffer>; name: string; type: string }

/** Legt einen Beleg an und hängt seine Datei daran. Steht er nach einer Unterbrechung schon da, hängt er nur sie an. */
export async function bookWithFile(api: Pick<PublicApi, 'get' | 'post' | 'attach'>, number: string, begun: boolean, voucher: object, file: PaperFile): Promise<Assigned> {
  let written = begun;
  try {
    const id = (await voucherByNumber(api, number))?.id ?? (await api.post<{ id: string }>('/vouchers', { ...voucher, voucherNumber: number })).id;
    written = true;
    await api.attach(id, file.bytes, file.name, file.type);
    return { outcome: 'done', detail: '' };
  } catch (error) {
    return { outcome: !written && certainlyNot(error) ? 'failed' : 'unclear', detail: explain(error) };
  }
}
