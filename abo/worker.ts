/**
 * Die Auskunft zum Abo, eine Funktion bei Cloudflare. Nur sie kennt den geheimen Schlüssel von Stripe, deshalb steckt sie nicht in der Anwendung.
 * Sie speichert nichts: Die zufällige Nummer der Installation steht bei Stripe am Abo, und danach sucht sie.
 */
export interface Env {
  /** Ein eingeschränkter Schlüssel: Bezahlseiten anlegen, Abos lesen, sonst nichts. */
  STRIPE_KEY: string;
  PRICE_MONTH: string;
  PRICE_YEAR: string;
  /** Der Steuersatz von 19 %, der auf den Preis kommt. */
  TAX_RATE: string;
  /** Das Kundenportal von Stripe: Rechnungen laden und kündigen. */
  PORTAL: string;
}

interface Found { data: { status: string; latest_invoice?: { status: string } | null; items: { data: { current_period_start: number; current_period_end: number }[] } }[] }

const installation = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const day = (seconds: number) => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date(seconds * 1000));
const headers = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Content-Type-Options': 'nosniff' };
const says = (text: string, status = 200) => new Response(text, { status, headers: { ...headers, 'Content-Type': 'text/plain; charset=utf-8' } });

async function stripe(path: string, env: Env, get: typeof fetch, form?: Record<string, string>): Promise<unknown> {
  const answer = await get(`https://api.stripe.com/v1/${path}`, {
    method: form ? 'POST' : 'GET', headers: { Authorization: `Bearer ${env.STRIPE_KEY}`, 'Stripe-Version': '2025-03-31.basil' },
    ...(form ? { body: new URLSearchParams(form) } : {}), signal: AbortSignal.timeout(8000),
  });
  if (!answer.ok) throw new Error(`Stripe antwortet mit ${answer.status}.`);
  return answer.json();
}

/** So lange braucht eine Lastschrift höchstens, bis feststeht, ob sie geklappt hat. */
const debitSeconds = 21 * 86_400;

/** Der letzte bezahlte Tag. Scheitert die Verlängerung, läuft der neue Zeitraum bei Stripe schon, bezahlt ist aber nur der alte. Ist die letzte Rechnung noch offen, gilt das Abo nur, bis die Lastschrift entschieden ist. */
export function paidUntil({ data }: Found): string | undefined {
  const ends = data.flatMap(({ status, items, latest_invoice: invoice }) => items.data.flatMap((item) =>
    status === 'active' || status === 'trialing' ? [invoice?.status === 'open' ? Math.min(item.current_period_end, item.current_period_start + debitSeconds) : item.current_period_end] : status === 'past_due' ? [item.current_period_start] : []));
  return ends.length > 0 ? day(Math.max(...ends)) : undefined;
}

export async function answer(request: Request, env: Env, get: typeof fetch = fetch): Promise<Response> {
  const url = new URL(request.url), id = url.searchParams.get('id') ?? '';
  if (request.method !== 'GET') return says('Das geht hier nicht.', 405);
  if (url.pathname === '/danke') return says('Danke! Geh zurück zum Belegritter und klicke dort auf „Ich habe bezahlt“.');
  if (url.pathname === '/verwalten') return Response.redirect(env.PORTAL, 303);
  const price = url.pathname === '/monat' ? env.PRICE_MONTH : url.pathname === '/jahr' ? env.PRICE_YEAR : undefined;
  if (!price && url.pathname !== '/stand') return says('Das gibt es hier nicht.', 404);
  // Die Nummer kommt in eine Suchanfrage. Nur die genaue Form einer Nummer darf dort hinein.
  if (!installation.test(id)) return says('Bitte öffne diese Seite aus dem Belegritter heraus.', 400);
  try {
    const found = await stripe(`subscriptions/search?${new URLSearchParams({ query: `metadata['installation']:'${id}'`, 'expand[]': 'data.latest_invoice' })}`, env, get) as Found;
    if (!price) return Response.json({ paidUntil: paidUntil(found) }, { headers });
    // Läuft schon ein Abo oder wartet eines auf die Zahlung, käme sonst ein zweites dazu. Im Kundenportal lässt es sich bezahlen und fortsetzen.
    if (found.data.some(({ status }) => ['active', 'trialing', 'past_due', 'unpaid'].includes(status))) return Response.redirect(env.PORTAL, 303);
    const session = await stripe('checkout/sessions', env, get, {
      mode: 'subscription', locale: 'de', 'line_items[0][price]': price, 'line_items[0][quantity]': '1', 'line_items[0][tax_rates][0]': env.TAX_RATE,
      'subscription_data[metadata][installation]': id, billing_address_collection: 'required', 'tax_id_collection[enabled]': 'true',
      success_url: `${url.origin}/danke`, cancel_url: 'https://belegritter.ai/#preis',
    }) as { url: string };
    return Response.redirect(session.url, 303);
  } catch (error) {
    // Die Meldung nennt nur, was Stripe geantwortet hat, nie Schlüssel oder Nummer.
    console.error(error instanceof Error ? error.message : 'Unbekannter Fehler');
    return says('Das hat gerade nicht geklappt. Versuch es bitte in ein paar Minuten noch einmal.', 502);
  }
}

export default { fetch: (request: Request, env: Env): Promise<Response> => answer(request, env) };
