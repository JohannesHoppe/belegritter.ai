import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { openBrowser } from '../src/browser.ts';
import { standingIn, type StandingWish } from '../src/core/standing.ts';
import { showEntry } from '../src/flow/showReceipts.ts';
import { draftStanding, planStanding } from '../src/lexware/standingDraft.ts';
import { Logbook } from '../src/storage/logbook.ts';
import { full, FullLogbook, pending } from './fixtures/watchedLogbook.ts';

const today = '2026-12-25';
const read = (text: string) => standingIn(text, today, 'Hausverwaltung Zinne', 'büromiete');

test('Betrag, Rhythmus, erster Tag und Steuer stehen im Satz, und der erste Tag liegt immer in der Zukunft', () => {
  const cases: [string, Partial<StandingWish>][] = [
    ['850 € kommt jeden Monat am 1.', { label: 'Büromiete', cents: 85000, interval: 'monatlich', first: '2027-01-01' }],
    ['1.250,50 € monatlich', { cents: 125050, first: '2027-01-01' }],
    ['850 € jeden Monat am 31.', { first: '2026-12-31' }],
    ['850 € monatlich ab dem 31.1.2026', { first: '2026-12-31' }],
    ['850 € monatlich ab dem 30.11.2026', { first: '2026-12-30' }],
    ['90 € vierteljährlich ab 15.2.', { interval: 'vierteljährlich', first: '2027-02-15' }],
    ['90 € halbjährlich ab 1.3.2027 ohne Umsatzsteuer', { interval: 'halbjährlich', first: '2027-03-01', tax: 'Keine' }],
    ['90 € im Jahr zum 24.12. mit 19 %', { interval: 'jährlich', first: '2027-12-24', tax: '19%' }],
    ['20 € alle zwei Wochen ab 21.12.', { interval: '14 Tage', first: '2027-01-04' }],
    ['20 € jede Woche ab 21.12.', { interval: '7 Tage', first: '2026-12-28' }],
  ];
  for (const [text, expected] of cases) {
    const wish = read(text) as StandingWish;
    for (const [key, value] of Object.entries(expected)) assert.equal(wish[key as keyof StandingWish], value, `${text}: ${key}`);
    assert.ok(wish.first > today, text);
  }
});

test('fehlt etwas, fragt er genau danach', () => {
  assert.match(read('kommt jeden Monat') as string, /Wie hoch/);
  assert.match(read('850 € oder 900 € jeden Monat') as string, /genau einem Betrag/);
  assert.match(read('850 €') as string, /Wie oft/);
  assert.match(read('850 € monatlich ab 31.2.') as string, /Den Tag verstehe ich nicht/);
  assert.match(standingIn('850 € monatlich', today) as string, /An wen/);
  assert.match(standingIn('850 € monatlich', today, 'Zinne') as string, /Wofür/);
});

/** Die Liste und die Maske wie in Lexware: Die Maske liegt in einem eigenen Rahmen, und zuoberst bietet das Feld an, einen neuen Lieferanten zu speichern. */
const listPage = (rows: string[][]) => `<!doctype html><meta charset="utf-8"><h1>Dauerbelege</h1><div id="app"></div><script>
if (location.hash.endsWith('/new')) app.innerHTML = '<iframe src="/capsa/voucher-template/editor/" style="width:900px;height:900px"></iframe>';
else { const rows = ${JSON.stringify(rows)}; const all = rows.map((r, i) => ({ r, i })); let from = 0; window.draw = () => { app.innerHTML = rows.length ? all.slice(from, from + 10).map(({ r, i }) => '<div role="row" data-id="' + i + '">' + ['templateStatus', 'contact', 'name', 'executionInterval', 'initialExecutionDate'].map((f, n) => '<div data-field="' + f + '">' + r[n] + '</div>').join('') + '</div>').join('') + '<p>' + (from + 1) + '–' + Math.min(from + 10, rows.length) + ' von ' + rows.length + '</p><button aria-label="Zur nächsten Seite" onclick="next()">›</button>' : '<button>Neuen Dauerbeleg anlegen</button>'; }; window.next = () => { from += 10; draw(); }; draw(); }
onmessage = async (e) => { await fetch('/speichern', { method: 'POST', body: JSON.stringify(e.data) }); app.innerHTML = ''; };
</script>`;
const editorPage = ({ status = 'offen', supplier = 'Hausverwaltung Zinne GmbH' } = {}) => `<!doctype html><meta charset="utf-8"><style>[hidden]{display:none}</style><label><input type="checkbox">Kein Bilddokument verwenden</label>
<div><label for="s">Lieferant</label><input id="s"><div id="so"></div></div>
<div><label>Belegtyp</label><div><div role="combobox" tabindex="0">Ausgabe</div></div></div>
<div><label>Status Einzelbeleg</label><div><div role="combobox" tabindex="0">${status}</div></div></div>
<label>Vertragsnummer<input id="n"></label>
<div role="group" aria-label="Erste Ausführung"><span role="spinbutton" tabindex="0" id="day">TT.MM.JJJJ</span><input id="d" tabindex="-1"></div>
<div><label>Zahlintervall</label><div><div role="combobox" tabindex="0" id="i">monatlich</div></div></div><div id="io"></div>
<label for="b">Bezeichnung</label><input id="b"><label for="k">Konto</label><input id="k"><div id="ko"></div>
<div><label>Steuer</label><div><div role="combobox" tabindex="0" id="t">-</div></div></div><div id="to"></div>
<label for="g">Gesamtbetrag inkl. Steuer in EUR</label><input id="g"><button id="save">Entwurf speichern</button><button>Speichern + Aktivieren</button><script>
const offer = (box, texts, pick) => { box.replaceChildren(...texts.map((t) => { const o = document.createElement('div'); o.setAttribute('role', 'option'); o.innerText = t; o.onclick = () => { box.replaceChildren(); pick(t.split('\\n')[0]); }; return o; })); };
s.oninput = () => { offer(so, ['"' + s.value + '"\\nAls Lieferant speichern'], () => { s.value = 'FALSCH'; }); setTimeout(() => offer(so, ['"' + s.value + '"\\nAls Lieferant speichern', ...['${supplier}', 'Zinnhandel Eins', 'Zinnhandel Zwei'].filter((n) => n.includes(s.value)).map((n) => n + '\\n70003')], (v) => { s.value = v; }), 200); };
let digits = ''; day.onclick = () => { digits = ''; day.focus(); }; day.onkeydown = (e) => { digits += e.key; if (digits.length === 8) d.value = digits.slice(0, 2) + '.' + digits.slice(2, 4) + '.' + digits.slice(4); };
i.onclick = () => offer(io, ['7 Tage', '14 Tage', 'monatlich', 'vierteljährlich', 'halbjährlich', 'jährlich'], (v) => { i.innerText = v; });
const accounts = [['Miete (unbewegliche Wirtschaftsgüter) (6310)', 'Miete (unbewegliche Wirtschaftsgüter), Büromiete', '19%'], ['Garagenmiete (6550)', 'Garagenmiete', '19%']];
k.oninput = () => offer(ko, accounts.filter((a) => (a[0] + a[1]).toLowerCase().includes(k.value.toLowerCase())).map((a) => a[0] + '\\n' + a[1]), (v) => { k.value = v; t.innerText = accounts.find((a) => a[0] === v)[2]; });
t.onclick = () => offer(to, ['19%', '7%', 'Keine'], (v) => { t.innerText = v; });
save.onclick = () => parent.postMessage([s.value, b.value, i.innerText, d.value, t.innerText, g.value, n.value], '*');
</script>`;

test('Dauerbeleg: ein ausgeschriebener Monat legt den ersten Tag fest', () => {
  const first = (text: string) => (standingIn(`${text} 50 €`, '2026-12-25', 'Burgbau', 'Miete') as StandingWish).first;
  assert.equal(first('jährlich am 15. März'), '2027-03-15');
  assert.equal(first('monatlich ab März'), '2027-03-01');
  assert.equal(first('monatlich ab 15.2.'), '2027-02-15');
  assert.equal(first('monatlich ab Mai 2027'), '2027-05-01');
});

test('Dauerbeleg: Maske ausfüllen, zeigen, nach dem Ja als Entwurf speichern und nachsehen', async (t) => {
  const dir = await mkdtemp(join(tmpdir(), 'belegritter-'));
  const browser = await openBrowser({ visible: false, profileDir: join(dir, 'profil') });
  t.after(async () => { await browser.close(); await rm(dir, { recursive: true, force: true, maxRetries: 5 }); });
  const rows: string[][] = [], saved: string[][] = [];
  const pendingAtSave: number[] = [];
  let lost = false, editor = editorPage(), change = (row: string[]) => row;
  await browser.context.route('**/*', (route) => {
    const { pathname } = new URL(route.request().url());
    if (pathname === '/speichern') {
      const values = route.request().postDataJSON() as string[];
      saved.push(values);
      pendingAtSave.push(pending(logbook));
      if (!lost) rows.push(change(['Entwurf', ...values.slice(0, 4)]));
      return route.fulfill({ body: '' });
    }
    return route.fulfill({ contentType: 'text/html', body: pathname.startsWith('/capsa/') ? editor : listPage(rows) });
  });
  const page = browser.context.pages()[0]!;
  let logbook = new Logbook(':memory:');
  t.after(() => logbook.close());
  const wish = (text: string, supplier = 'Hausverwaltung Zinne', label = 'Büromiete') => standingIn(text, today, supplier, label) as StandingWish;

  const plan = await planStanding(page, wish('1.250,50 € vierteljährlich ab 15.2.'));
  assert.deepEqual([plan.supplier, plan.account, plan.tax], ['Hausverwaltung Zinne GmbH', 'Miete (unbewegliche Wirtschaftsgüter) (6310)', '19%']);
  assert.deepEqual([saved, logbook.list()], [[], []], 'Die Vorschau speichert nichts');
  await assert.rejects(planStanding(page, wish('850 € monatlich', 'Hausverwaltung Zinne', 'Miete')), /mehrere Kategorien: Miete.*Garagenmiete/);
  await assert.rejects(planStanding(page, wish('850 € monatlich', 'Zinnhandel')), /mehrere Kontakte: Zinnhandel Eins, Zinnhandel Zwei/);
  await assert.rejects(planStanding(page, wish('850 € monatlich', 'Unbekannt')), /nicht in deinen Kontakten/);

  const user = { kind: 'user', device: 'desktop' } as const;
  await assert.rejects(draftStanding(page, logbook, plan, user, '2027-02-15'), /nicht mehr in der Zukunft/);
  assert.deepEqual([saved, logbook.list()], [[], []]);
  await assert.rejects(draftStanding(page, new FullLogbook(), plan, user, today), full);
  assert.deepEqual(saved, [], 'ohne Eintrag im Logbuch speichert er nichts');
  assert.deepEqual(await draftStanding(page, logbook, plan, user, today), { outcome: 'done', detail: '' });
  assert.deepEqual(pendingAtSave, [1], 'die Absicht steht im Logbuch, bevor er speichert');
  assert.deepEqual(saved, [['Hausverwaltung Zinne GmbH', 'Büromiete', 'vierteljährlich', '15.02.2027', '19%', '1250,50', 'Büromiete 2027']]);
  assert.match(showEntry(logbook.list()[0]!), /Büromiete, 1\.250,50.€[^]*Dauerbeleg als Entwurf angelegt, Miete/);
  await assert.rejects(draftStanding(page, logbook, plan, user, today), /gibt es schon/);
  await assert.rejects(planStanding(page, plan), /gibt es schon/);
  // Lexware zeigt zehn auf einer Seite. Auch auf der zweiten fällt ein doppelter auf.
  rows.unshift(...Array.from({ length: 10 }, (_, i) => ['Entwurf', `Lieferant ${i}`, 'Miete', 'monatlich', '01.03.2027']));
  await assert.rejects(planStanding(page, plan), /gibt es schon/);
  assert.equal(saved.length, 1);

  // Der Entwurf taucht nie auf: Das bleibt unklar und wird nicht wiederholt.
  lost = true;
  const garage = await planStanding(page, wish('90 € monatlich ohne Umsatzsteuer', 'Hausverwaltung Zinne', 'Garagenmiete'));
  assert.equal(garage.tax, 'Keine');
  assert.equal((await draftStanding(page, logbook, garage, user, today, 0)).outcome, 'unclear');
  await assert.rejects(draftStanding(page, logbook, garage, user, today, 0), /eben schon versucht/);
  assert.equal(saved.length, 2);
  lost = false;

  // Lexware füllt die Maske anders aus als vor dem Ja, oder es würde jeden einzelnen Beleg anders buchen: Dann speichert er nicht.
  rows.length = 0;
  const entries = logbook.list().length;
  editor = editorPage({ supplier: 'Hausverwaltung Zinne GmbH & Co. KG' });
  await assert.rejects(draftStanding(page, logbook, plan, user, today), /inzwischen anders aus als vor deinem Ja/);
  editor = editorPage({ status: 'bezahlt' });
  await assert.rejects(draftStanding(page, logbook, plan, user, today), /Status Einzelbeleg/);
  assert.deepEqual([saved.length, logbook.list().length], [2, entries]);
  editor = editorPage();

  // Steht danach etwas anderes in der Liste als gewollt, ist es kein Erfolg.
  for (const [what, wrong] of [['Stand', (r: string[]) => ['Aktiv', ...r.slice(1)]], ['Rhythmus', (r: string[]) => [...r.slice(0, 3), 'monatlich', r[4]!]], ['erster Tag', (r: string[]) => [...r.slice(0, 4), '16.02.2027']]] as const) {
    rows.length = 0;
    change = wrong;
    // Jeder Durchgang beginnt ohne Vorgeschichte, denn ein ungeklärter Versuch hält den nächsten auf.
    logbook = new Logbook(':memory:');
    const { outcome, detail } = await draftStanding(page, logbook, plan, user, today, 0);
    assert.equal(outcome, 'unclear', what);
    assert.match(detail, /nicht so in der Liste/, what);
  }
});

test('Rhythmus, Tag, Betrag und Steuer auch in anderen Worten', () => {
  const wish = (text: string) => read(text) as StandingWish;
  assert.equal(wish('dreimonatlich 50 €').interval, 'vierteljährlich');
  assert.equal(wish('zweimal im Jahr 50 €').interval, 'halbjährlich');
  assert.equal(wish('einmal im Monat 50 €').interval, 'monatlich');
  assert.equal(wish('alle 2 Wochen 50 €').interval, '14 Tage');
  for (const odd of ['zweimonatlich 50 €', 'zweijährlich 50 €', 'zweimal im Monat 50 €', 'alle 5 Wochen 50 €', 'alle zwei Jahre 50 €']) assert.match(read(odd) as string, /Wie oft/, odd);
  assert.equal(wish('monatlich 1 200 €').cents, 120000);
  assert.equal(wish('Miete 2. Etage monatlich am 15. 50 €').first, '2027-01-15');
  for (const none of ['ohne MwSt', 'ohne USt.', 'keine Umsatzsteuer']) assert.equal(wish(`monatlich 50 € ${none}`).tax, 'Keine', none);
});
