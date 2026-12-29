/**
 * Der verschlüsselte Kanal zwischen Handy und Rechner. Beide Seiten benutzen diese Datei, darum importiert sie nichts und braucht nur WebCrypto.
 *
 * Jede Seite hat ein dauerhaftes Schlüsselpaar und je Verbindung ein frisches. Der Sitzungsschlüssel entsteht aus drei Schlüsselvereinbarungen:
 * frisch mit frisch, damit ein später gestohlener Schlüssel alte Verbindungen nicht öffnet, und je einmal frisch mit dauerhaft, damit sich beide Seiten ausweisen.
 * Beim Koppeln fließt zusätzlich das einmalige Geheimnis aus dem QR-Code ein. Wer nur vermittelt, kennt keinen dieser Schlüssel.
 */
export type Side = 'phone' | 'computer';
export interface Pair { readonly privateKey: CryptoKey; /** Der öffentliche Teil, wie er übertragen wird. */ readonly shared: string }

const curve = { name: 'ECDH', namedCurve: 'P-256' } as const;
const textOf = new TextEncoder(), readText = new TextDecoder('utf-8', { fatal: true });
/** Trennt diesen Kanal von jeder anderen Verwendung derselben Schlüssel und von späteren Fassungen. */
const label = 'belegritter.ai handy 1';

export const toText = (bytes: Uint8Array): string => btoa(Array.from(bytes, (b) => String.fromCharCode(b)).join('')).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
export function toBytes(text: string): Uint8Array<ArrayBuffer> {
  if (!/^[\w-]*$/.test(text)) throw new Error('Das ist kein Schlüssel.');
  return Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
}
export const randomText = (bytes = 32): string => toText(crypto.getRandomValues(new Uint8Array(bytes)));

/** `keep`: Der Rechner muss seinen dauerhaften Schlüssel speichern können. Im Browser des Handys bleibt er unlesbar. */
export async function newPair(keep = false): Promise<Pair> {
  const pair = await crypto.subtle.generateKey(curve, keep, ['deriveBits']);
  return { privateKey: pair.privateKey, shared: toText(new Uint8Array(await crypto.subtle.exportKey('raw', pair.publicKey))) };
}

async function agree(mine: CryptoKey, theirs: string): Promise<Uint8Array> {
  const key = await crypto.subtle.importKey('raw', toBytes(theirs), curve, false, []);
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: key }, mine, 256));
}

export interface Meeting { side: Side; /** Das dauerhafte Schlüsselpaar dieser Seite. */ own: Pair; /** Das frische für diese Verbindung, nie zweimal benutzt. */ fresh: Pair; peer: { own: string; fresh: string }; /** Nur beim Koppeln: das Geheimnis aus dem QR-Code. */ secret?: string }

/** Verschlüsselt der Reihe nach. Fehlt ein Paket, kommt eines doppelt oder ist eines verändert, geht der Kanal nicht weiter. */
export class Channel {
  readonly #send: CryptoKey; readonly #receive: CryptoKey;
  /** Sechs Ziffern, die beide Seiten aus denselben Schlüsseln errechnen und nie übertragen. Beim Koppeln vergleicht der Nutzer sie auf beiden Geräten. */
  readonly number: string;
  #sent = 0; #received = 0; #broken = false;
  /** Pakete öffnen sich nacheinander, auch wenn sie gleichzeitig eintreffen. */
  #turn: Promise<unknown> = Promise.resolve();

  private constructor(send: CryptoKey, receive: CryptoKey, number: string) { this.#send = send; this.#receive = receive; this.number = number; }

  static async open({ side, own, fresh, peer, secret = '' }: Meeting): Promise<Channel> {
    const phone = side === 'phone';
    const parts = [await agree(fresh.privateKey, peer.fresh), ...(phone ? [await agree(fresh.privateKey, peer.own), await agree(own.privateKey, peer.fresh)] : [await agree(own.privateKey, peer.fresh), await agree(fresh.privateKey, peer.own)])];
    const together = new Uint8Array(96);
    parts.forEach((part, i) => { together.set(part, i * 32); });
    // Alle vier öffentlichen Schlüssel gehen ein: Vertauscht unterwegs jemand einen, kommen zwei verschiedene Sitzungsschlüssel heraus.
    const all = phone ? [own.shared, fresh.shared, peer.own, peer.fresh] : [peer.own, peer.fresh, own.shared, fresh.shared];
    const base = await crypto.subtle.importKey('raw', together, 'HKDF', false, ['deriveKey', 'deriveBits']);
    const use = (what: string) => ({ name: 'HKDF', hash: 'SHA-256', salt: toBytes(secret), info: textOf.encode([label, what, ...all].join('|')) });
    const key = (from: Side, usage: 'encrypt' | 'decrypt') => crypto.subtle.deriveKey(use(from), base, { name: 'AES-GCM', length: 256 }, false, [usage]);
    const digits = new DataView(await crypto.subtle.deriveBits(use('zahl'), base, 64)).getBigUint64(0) % 1_000_000n;
    return new Channel(await key(side, 'encrypt'), await key(phone ? 'computer' : 'phone', 'decrypt'), String(digits).padStart(6, '0'));
  }

  async seal(text: string): Promise<Uint8Array<ArrayBuffer>> {
    return new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce(this.#sent++) }, this.#send, textOf.encode(text)));
  }

  unseal(packet: Uint8Array<ArrayBuffer>): Promise<string> {
    const next = this.#turn.then(async () => {
      if (this.#broken) throw new Error('Die Verbindung ist nicht mehr sicher.');
      try {
        const text = readText.decode(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: nonce(this.#received) }, this.#receive, packet));
        this.#received++;
        return text;
      } catch (cause) { this.#broken = true; throw new Error('Die Verbindung ist nicht mehr sicher.', { cause }); }
    });
    this.#turn = next.catch(() => undefined);
    return next;
  }
}

/** Die laufende Nummer des Pakets. Jede Richtung hat ihren eigenen Schlüssel, darum kommt nie dieselbe Nummer zweimal unter einem Schlüssel vor. */
function nonce(count: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(12);
  new DataView(bytes.buffer).setBigUint64(4, BigInt(count));
  return bytes;
}
