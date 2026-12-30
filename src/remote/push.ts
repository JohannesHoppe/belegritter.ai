/**
 * Klopft beim Handy an, wenn der Belegritter auf den Nutzer wartet. Der Rechner schickt die Nachricht selbst an den Push-Dienst, den der Browser des Handys nennt (Apple, Google, Mozilla, Microsoft).
 * Der Dienst sieht nur Verschlüsseltes (RFC 8291). Der Vermittler ist nicht beteiligt.
 */
import { randomBytes } from 'node:crypto';
import { toBytes, toText } from './channel.ts';

/** Was der Browser des Handys nach der Erlaubnis herausgibt. */
export interface PushAddress { endpoint: string; /** Der öffentliche Schlüssel des Browsers. */ p256dh: string; /** Das gemeinsame Geheimnis. */ auth: string }
/** Der Ausweis dieses Rechners beim Push-Dienst. Das Handy bindet seine Erlaubnis an den öffentlichen Teil. */
export interface PushKey { secret: string; shared: string }

type Bytes = Uint8Array<ArrayBuffer>;
const text = (value: string): Bytes => new TextEncoder().encode(value);
const join = (...parts: Uint8Array[]): Bytes => new Uint8Array(Buffer.concat(parts));

/** Das Handy nennt die Adresse. Ohne diese Liste könnte es den Rechner dazu bringen, irgendwohin zu schicken. */
const services = ['web.push.apple.com', 'fcm.googleapis.com', 'updates.push.services.mozilla.com', '.push.services.mozilla.com', '.notify.windows.com', '.push.apple.com'];
export function isPushService(endpoint: string): boolean {
  if (!URL.canParse(endpoint)) return false;
  const { protocol, hostname, port, username } = new URL(endpoint);
  return protocol === 'https:' && port === '' && username === '' && services.some((s) => s.startsWith('.') ? hostname.endsWith(s) : hostname === s);
}

export async function newPushKey(): Promise<PushKey> {
  const { privateKey, publicKey } = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
  return { secret: toText(new Uint8Array(await crypto.subtle.exportKey('pkcs8', privateKey))), shared: toText(new Uint8Array(await crypto.subtle.exportKey('raw', publicKey))) };
}

async function derive(secret: Bytes, salt: Bytes, info: Bytes, bytes: number): Promise<Bytes> {
  const key = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveBits']);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, bytes * 8));
}

const newSender = () => crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);

/** Verschlüsselt nach RFC 8291. `sender` und `salt` sind immer frisch, nur der Test gibt sie vor. */
export async function sealPush(message: string, { p256dh, auth }: PushAddress, { sender, salt = new Uint8Array(randomBytes(16)) }: { sender?: CryptoKeyPair; salt?: Bytes } = {}): Promise<Bytes> {
  const pair = sender ?? await newSender(), theirs = toBytes(p256dh);
  const peer = await crypto.subtle.importKey('raw', theirs, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const own = new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey));
  const common = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: peer }, pair.privateKey, 256));
  const secret = await derive(common, toBytes(auth), join(text('WebPush: info\0'), theirs, own), 32);
  const key = await crypto.subtle.importKey('raw', await derive(secret, salt, text('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
  const iv = await derive(secret, salt, text('Content-Encoding: nonce\0'), 12);
  // Die 2 markiert das letzte Stück.
  const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, join(text(message), new Uint8Array([2]))));
  const size = new Uint8Array(4);
  new DataView(size.buffer).setUint32(0, 4096);
  return join(salt, size, new Uint8Array([own.length]), own, sealed);
}

/** Der Ausweis nach RFC 8292. Apple lehnt ihn ab, wenn `sub` keine erreichbare Adresse nennt oder er länger als einen Tag gilt. */
export async function pushPass(endpoint: string, { secret, shared }: PushKey, now = Date.now()): Promise<string> {
  const part = (value: object) => toText(text(JSON.stringify(value)));
  const said = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: new URL(endpoint).origin, exp: Math.floor(now / 1000) + 12 * 3600, sub: 'https://belegritter.ai' })}`;
  const key = await crypto.subtle.importKey('pkcs8', toBytes(secret), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  return `vapid t=${said}.${toText(new Uint8Array(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, text(said))))}, k=${shared}`;
}

/** `gone`: Der Nutzer hat die Erlaubnis zurückgenommen, die Adresse gilt nicht mehr. */
export async function sendPush(message: string, address: PushAddress, key: PushKey, { fetch: get = fetch }: { fetch?: typeof fetch } = {}): Promise<'sent' | 'gone' | 'failed'> {
  if (!isPushService(address.endpoint)) return 'gone';
  const answer = await get(address.endpoint, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(20_000), body: await sealPush(message, address),
    // Nach einem Tag ist die Frage alt. `Topic` ersetzt eine noch nicht zugestellte Nachricht, statt sie zu stapeln.
    headers: { 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', TTL: '86400', Topic: 'belegritter', Urgency: 'normal', Authorization: await pushPass(address.endpoint, key) },
  }).catch(() => undefined);
  await answer?.body?.cancel();
  return answer?.ok ? 'sent' : answer && [404, 410].includes(answer.status) ? 'gone' : 'failed';
}
