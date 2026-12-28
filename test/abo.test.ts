import assert from 'node:assert/strict';
import { test } from 'node:test';
import { answer, paidUntil, type Env } from '../abo/worker.ts';
import { Subscription } from '../src/server/subscription.ts';

const env: Env = { STRIPE_KEY: 'geheim-fuer-den-test', PRICE_MONTH: 'monatspreis', PRICE_YEAR: 'jahrespreis', TAX_RATE: 'neunzehn', PORTAL: 'https://portal.example.com/' };
const at = (date: string) => Date.parse(date) / 1000;
type Status = 'active' | 'past_due' | 'canceled' | 'incomplete';
interface Sold { installation: string; price: string; status: Status; from: string; to: string }

/** Ein nachgestelltes Stripe: Wer bezahlt, hat danach ein Abo mit der Nummer seiner Installation. */
function fakeStripe() {
  const sold: Sold[] = [], asked: { path: string; key: string | null; form: URLSearchParams }[] = [];
  let down = false;
  const get = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = new URL(String(input)), form = new URLSearchParams(String(init?.body ?? ''));
    asked.push({ path: url.pathname, key: new Headers(init?.headers).get('authorization'), form });
    if (down) return Response.json({ error: { message: 'Schlüssel geheim-fuer-den-test ist gesperrt' } }, { status: 500 });
    if (url.pathname === '/v1/checkout/sessions') return Response.json({ url: `https://checkout.example.com/${form.get('line_items[0][price]')}` });
    const id = /^metadata\['installation'\]:'([^']+)'$/.exec(url.searchParams.get('query') ?? '')?.[1];
    return Response.json({ data: sold.filter((s) => s.installation === id).map(({ status, from, to }) => ({ status, items: { data: [{ current_period_start: at(from), current_period_end: at(to) }] } })) });
  }) as typeof fetch;
  return { get, sold, asked, fail: () => { down = true; } };
}
const id = '00000000-0000-4000-8000-000000000001';
const visit = (path: string, get: typeof fetch) => answer(new Request(`https://abo.example.com${path}`), env, get);

test('vom Testende bis zur Verlängerung: bestellen, bezahlen, weiterarbeiten, kündigen', async () => {
  const { get, sold, asked } = fakeStripe(), store = { own: undefined as string | undefined };
  let today = '2027-01-01';
  const subscription = new Subscription({ store, shop: 'https://abo.example.com', today: () => today, fetch: async (url, init) => answer(new Request(String(url), init), env, get) });
  assert.equal(subscription.state?.kind, 'trial');
  today = '2027-02-01';
  assert.ok(subscription.over);

  const { month } = subscription.notice!, page = await answer(new Request(month), env, get);
  assert.deepEqual([page.status, page.headers.get('location')], [303, 'https://checkout.example.com/monatspreis']);
  const ordered = asked.find((a) => a.path.endsWith('/sessions'))!, installation = ordered.form.get('subscription_data[metadata][installation]')!;
  assert.equal(installation, new URL(month).searchParams.get('id'));
  assert.equal(ordered.form.get('line_items[0][tax_rates][0]'), 'neunzehn');

  subscription.ordered();
  await subscription.refresh();
  assert.ok(subscription.over, 'die Bezahlseite nur zu öffnen, reicht nicht');
  sold.push({ installation, price: 'monatspreis', status: 'active', from: '2027-02-01T10:00:00Z', to: '2027-03-01T10:00:00Z' });
  await subscription.refresh();
  assert.equal(subscription.state?.kind, 'paid');

  today = '2027-03-02';
  Object.assign(sold[0]!, { from: '2027-03-01T10:00:00Z', to: '2027-04-01T10:00:00Z' });
  await subscription.refresh();
  assert.match(store.own!, /2027-04-01/);

  today = '2027-04-10';
  sold[0]!.status = 'canceled';
  await subscription.refresh();
  assert.match(subscription.over!, /Abo ist abgelaufen/);
});

test('eine gescheiterte Verlängerung zählt nicht als bezahlt, und der Tag gilt in Deutschland', () => {
  const one = (status: Status, from: string, to: string) => ({ status, items: { data: [{ current_period_start: at(from), current_period_end: at(to) }] } });
  assert.equal(paidUntil({ data: [one('past_due', '2027-03-01T10:00:00Z', '2027-04-01T10:00:00Z')] }), '2027-03-01');
  assert.equal(paidUntil({ data: [one('active', '2027-01-31T23:30:00Z', '2027-02-28T23:30:00Z')] }), '2027-03-01');
  const debit = { ...one('active', '2027-02-01T10:00:00Z', '2028-02-01T10:00:00Z'), latest_invoice: { status: 'open' } };
  assert.equal(paidUntil({ data: [debit] }), '2027-02-22', 'die Lastschrift ist noch nicht entschieden');
  assert.equal(paidUntil({ data: [{ ...debit, latest_invoice: { status: 'paid' } }] }), '2028-02-01');
  assert.equal(paidUntil({ data: [one('incomplete', '2027-03-01T10:00:00Z', '2027-04-01T10:00:00Z')] }), undefined);
  assert.equal(paidUntil({ data: [one('canceled', '2026-03-01T10:00:00Z', '2027-03-01T10:00:00Z'), one('active', '2027-03-05T10:00:00Z', '2028-03-05T10:00:00Z')] }), '2028-03-05');
});

test('nimmt nur echte Nummern an und verrät bei einer Störung nichts', async (t) => {
  const { get, asked, fail } = fakeStripe(), errors: unknown[] = [];
  for (const wrong of ['', 'x', `${id}' OR status:'active`, `${id}0`]) assert.equal((await visit(`/stand?id=${encodeURIComponent(wrong)}`, get)).status, 400, wrong);
  assert.equal((await visit(`/etwas?id=${id}`, get)).status, 404);
  assert.deepEqual(asked, []);
  assert.deepEqual(await (await visit(`/stand?id=${id}`, get)).json(), {});
  assert.equal((await visit('/verwalten', get)).headers.get('location'), env.PORTAL);
  assert.equal((await visit(`/jahr?id=${id}`, get)).headers.get('location'), 'https://checkout.example.com/jahrespreis');

  t.mock.method(console, 'error', (text: unknown) => { errors.push(text); });
  fail();
  const broken = await visit(`/stand?id=${id}`, get);
  assert.equal(broken.status, 502);
  assert.doesNotMatch(`${await broken.text()} ${errors.join()}`, /geheim|00000000/);
});

test('wartet schon ein Abo auf seine Zahlung, kommt kein zweites dazu', async () => {
  const { get, sold, asked } = fakeStripe();
  sold.push({ installation: id, price: 'monatspreis', status: 'past_due', from: '2027-03-01T10:00:00Z', to: '2027-04-01T10:00:00Z' });
  assert.equal((await visit(`/monat?id=${id}`, get)).headers.get('location'), env.PORTAL);
  assert.ok(!asked.some((a) => a.path.includes('checkout')));
  sold[0]!.status = 'canceled';
  assert.equal((await visit(`/monat?id=${id}`, get)).headers.get('location'), 'https://checkout.example.com/monatspreis');
});
