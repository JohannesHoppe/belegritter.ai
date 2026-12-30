import { createPublicKey, createECDH, createDecipheriv, hkdfSync, verify } from 'node:crypto';
import type { PushAddress } from '../../src/remote/push.ts';

const bytes = (text: string) => Buffer.from(text, 'base64url');

/** Ein Push-Dienst samt Browser. Er ist so streng wie die echten: Ein falscher Ausweis bekommt 403, und die Nachricht muss sich öffnen lassen. */
export function pushService(origin = 'https://web.push.apple.com') {
  const browser = createECDH('prime256v1'), auth = Buffer.alloc(16, 7);
  browser.generateKeys();
  const address: PushAddress = { endpoint: `${origin}/probe`, p256dh: browser.getPublicKey('base64url'), auth: auth.toString('base64url') };
  const shown: string[] = [], refused: string[] = [];
  let status = 201;

  const check = (headers: Headers): string | undefined => {
    const [, head, body, signature, shared] = /^vapid t=([\w-]+)\.([\w-]+)\.([\w-]+), k=([\w-]+)$/.exec(headers.get('Authorization') ?? '') ?? [];
    if (!head || !body || !signature || !shared) return 'kein Ausweis';
    const point = bytes(shared), claims = JSON.parse(bytes(body).toString()) as { aud?: string; exp?: number; sub?: string }, now = Date.now() / 1000;
    const key = createPublicKey({ format: 'jwk', key: { kty: 'EC', crv: 'P-256', x: point.subarray(1, 33).toString('base64url'), y: point.subarray(33).toString('base64url') } });
    if (!verify('sha256', Buffer.from(`${head}.${body}`), { key, dsaEncoding: 'ieee-p1363' }, bytes(signature))) return 'falsche Unterschrift';
    if (claims.aud !== origin) return 'falscher Empfänger';
    if (!claims.exp || claims.exp <= now || claims.exp > now + 86_400) return 'falsche Frist';
    if (!/^(https:\/\/|mailto:[^@]+@)[\w-]+(\.[\w-]+)*\.(?!local\b)[a-z]{2,}$/.test(claims.sub ?? '')) return 'falscher Absender';
    if (!/^\d+$/.test(headers.get('TTL') ?? '')) return 'keine Lebensdauer';
    return headers.get('Content-Encoding') === 'aes128gcm' ? undefined : 'falsche Verschlüsselung';
  };

  const open = (packet: Buffer): string => {
    const salt = packet.subarray(0, 16), length = packet[20]!, theirs = packet.subarray(21, 21 + length), sealed = packet.subarray(21 + length);
    const secret = Buffer.from(hkdfSync('sha256', browser.computeSecret(theirs), auth, Buffer.concat([Buffer.from('WebPush: info\0'), browser.getPublicKey(), theirs]), 32));
    const part = (info: string, size: number) => Buffer.from(hkdfSync('sha256', secret, salt, `Content-Encoding: ${info}\0`, size));
    const cipher = createDecipheriv('aes-128-gcm', part('aes128gcm', 16), part('nonce', 12));
    cipher.setAuthTag(sealed.subarray(-16));
    return Buffer.concat([cipher.update(sealed.subarray(0, -16)), cipher.final()]).toString().replace(/\u0002\0*$/, '');
  };

  return {
    address, shown, refused,
    /** So antwortet er von jetzt an. */
    answer: (next: number) => { status = next; },
    fetch: (async (_url: string | URL | Request, init?: RequestInit) => {
      const no = check(new Headers(init?.headers));
      if (no) { refused.push(no); return new Response('{"reason":"BadJwtToken"}', { status: 403 }); }
      if (status === 201) shown.push(open(Buffer.from(init!.body as Uint8Array)));
      return new Response(null, { status });
    }) as typeof fetch,
  };
}
