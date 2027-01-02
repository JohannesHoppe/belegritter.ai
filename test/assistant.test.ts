import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { z } from 'zod';
import { MockLanguageModelV4 } from 'ai/test';
import { addressesFormally, assistantWith, usualPrompt, type Past, type Steps, type Turn } from '../src/agent/assistant.ts';
import { TooLong } from '../src/agent/ledger.ts';
import { Aliases } from '../src/core/aliases.ts';
import { inventedIban } from '../testdaten/belege.ts';
import type { SalesWish } from '../src/core/salesDraft.ts';
import { tools } from '../src/agent/tools.ts';
import { proposals, type Proposal } from '../src/core/muted.ts';
import type { Order } from '../src/core/orders.ts';
import { guideText } from '../src/agent/guides.ts';
import { topicNames } from '../src/knowledge/topics.ts';
import { describeTools } from '../scripts/toolDocs.ts';
import { calculate } from '../src/core/calculate.ts';

const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
type Call = { tool: string; input: object };
type Reply = string | Call | Call[];
/** Ein gespieltes Modell. Es merkt sich, was es zu sehen bekam. */
function played(replies: Reply[]) {
  const seen: string[] = [];
  const model = new MockLanguageModelV4({
    doGenerate: async (options) => {
      seen.push(JSON.stringify({ prompt: options.prompt.filter((p) => p.role !== 'system'), choice: options.toolChoice }));
      const reply = replies[seen.length - 1] ?? 'Fertig.';
      return typeof reply === 'string' ? { content: [{ type: 'text', text: reply }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] }
        : { content: [reply].flat().map((c, n) => ({ type: 'tool-call' as const, toolCallId: `t${seen.length}-${n}`, toolName: c.tool, input: JSON.stringify(c.input) })), finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage, warnings: [] };
    },
  });
  return { seen, assistant: assistantWith(model) };
}
function turn(text: string, over: Partial<Turn> = {}): Turn {
  const aliases = new Aliases();
  aliases.learn([{ name: 'Zita Amboss', also: ['Amboss'] }]);
  return { today: '2026-12-26', before: [{ by: 'user', text }], aliases, relearn: async () => {}, run: async () => [], said: () => '', drafts: async () => ({ drafts: [], more: 0 }), pitfalls: async () => [], categories: async () => ['Porto', 'Telekommunikation'], rules: () => [], search: () => [], questions: { left: () => [], list: () => [], book: async () => [], bookUsual: async () => [], tell: async () => [], askAgain: () => 0, show: () => {}, leave: async () => ({ shown: [], open: 0 }), send: async () => [] }, results: () => [], plan: { keep: (steps) => steps, finish: () => [] }, works: { list: () => [], withdraw: () => '', accept: async () => [], goOn: () => '' }, followUps: { list: () => [], add: () => {}, remove: () => false }, signal: new AbortController().signal, ...over };
}
const send = { tool: 'beleg_verschicken', input: { auftrag: '[Person 1]', begruendung: '', art: 'angebot', kunde: '[Person 1]', nummer: 'AG-7' } };

test('Namen von Personen verlassen den Rechner nicht, die Kommandos bekommen die echten, Firmen stehen offen da', async () => {
  const ran: unknown[] = [], { seen, assistant } = played([send, 'Das Angebot für [Person 1] liegt bereit.']);
  const answer = await assistant(turn('Angebot für Zita Amboss, wie bei Burg Zinne GmbH, Ansprechpartner ist Herr Klinke, klinke@burg.example', { said: () => 'Schick es raus', run: async (order, title) => { ran.push([order, title]); return [{ text: 'Entwurf für Zita Amboss', items: ['Beratung: 100,00 €'], waiting: false }]; } }));
  assert.equal(answer, 'Das Angebot für Zita Amboss liegt bereit.');
  assert.deepEqual(ran, [[{ command: 'sendDocument', said: 'Schick es raus', name: 'Zita Amboss', number: 'AG-7', types: ['quotation'], what: 'kein Angebot' }, 'Verschicken: Zita Amboss']]);
  assert.equal(seen.length, 2);
  assert.match(seen[0]!, /Burg Zinne GmbH/);
  assert.doesNotMatch(seen.join(), /Amboss|Klinke|klinke/);
  assert.match(seen[1]!, /100,00/);
});

test('wen ein Werkzeug gerade erst gefunden hat, der ist schon in dessen Ergebnis geschützt', async () => {
  const look = { tool: 'offene_rechnungen', input: { name: '', nurNachsehen: false } }, aliases = new Aliases(), { seen, assistant } = played([look, 'Fertig.']);
  let read = false;
  await assistant(turn('Wer hat überwiesen?', { aliases, relearn: async () => { if (read) aliases.learn([{ name: 'Emil Tannenzapfen' }]); }, run: async () => { read = true; return [{ text: 'Emil Tannenzapfen, 120,00 €', waiting: false }]; } }));
  assert.match(seen[1]!, /120,00/);
  assert.doesNotMatch(seen.join(), /Tannenzapfen/);

  const failing = played([look, 'Fertig.']);
  await failing.assistant(turn('Wer?', { relearn: async () => { throw new Error('Lexware antwortet nicht.'); }, run: async () => [{ text: 'Emil Tannenzapfen', waiting: false }] }));
  assert.match(failing.seen[1]!, /nicht noch einmal auf/);
  assert.doesNotMatch(failing.seen.join(), /Tannenzapfen/, 'ohne neue Namen geht nichts hinaus');
});

test('auch Gedanken und Fehlermeldungen früherer Runden nennen keine Person', async () => {
  const { seen, assistant } = played(['Gern.']);
  const steps = [
    { role: 'assistant', content: [{ type: 'reasoning', text: 'Zita Amboss hat 120 € überwiesen.' }, { type: 'tool-call', toolCallId: 't1', toolName: 'offene_rechnungen', input: {} }] },
    { role: 'tool', content: [{ type: 'tool-result', toolCallId: 't1', toolName: 'offene_rechnungen', output: { type: 'error-text', value: 'Invalid input: Zita Amboss' } }] },
  ] as Steps;
  await assistant(turn('', { before: [{ by: 'user', text: 'Wer?' }, { steps }, { by: 'user', text: 'Und?' }] }));
  assert.match(seen[0]!, /120 € überwiesen/);
  assert.doesNotMatch(seen[0]!, /Amboss/);
});

test('frühere Schritte gehen als echte Aufrufe wieder mit, ohne Namen von Personen und gekürzt', async () => {
  const kept: Steps[] = [], first = played([send, 'Liegt bereit.']);
  await first.assistant(turn('Angebot für Zita Amboss', { keep: (steps) => kept.push(steps), run: async () => [{ text: `Entwurf für Zita Amboss ${'x'.repeat(5000)}`, waiting: false }] }));
  // Schon vor dem nächsten Schritt und noch einmal am Ende, beide Male dasselbe.
  assert.deepEqual(kept.map((k) => JSON.stringify(k)), Array(2).fill(JSON.stringify(kept[0])));
  assert.match(JSON.stringify(kept[0]), /Zita Amboss/, 'auf dem Rechner stehen die echten Namen');
  assert.doesNotMatch(JSON.stringify(kept[0]), /Liegt bereit/);

  const second = played(['Gern.']);
  await second.assistant(turn('', { before: [{ by: 'ritter', text: 'Guten Morgen!' }, { steps: kept[0]! }, { by: 'ritter', text: 'Liegt bereit.' }, { by: 'user', text: 'Danke' }] }));
  const { prompt } = JSON.parse(second.seen[0]!) as { prompt: { role: string }[] };
  assert.deepEqual(prompt.map((p) => p.role), ['assistant', 'user', 'assistant', 'tool', 'assistant', 'user']);
  assert.match(second.seen[0]!, /"toolName":"beleg_verschicken"/);
  assert.match(second.seen[0]!, /gekürzt, sieh bei Bedarf/);
  assert.doesNotMatch(second.seen[0]!, /Amboss/);
  const none = played(['Hallo.']);
  await none.assistant(turn('Hallo', { keep: () => assert.fail('ohne Aufruf gibt es nichts festzuhalten') }));
});

test('bricht es mittendrin ab, ist festgehalten, was der Assistent schon getan hat', async () => {
  const kept: Steps[] = [];
  let asked = 0;
  const assistant = assistantWith(new MockLanguageModelV4({ doGenerate: async () => {
    if (++asked === 2) throw new Error('Verbindung weg');
    return { content: [{ type: 'tool-call', toolCallId: 't1', toolName: 'kategorien', input: '{}' }], finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage, warnings: [] };
  } }));
  await assert.rejects(assistant(turn('Hilfe', { keep: (steps) => kept.push(steps) })), /Verbindung weg/);
  assert.deepEqual(kept.at(-1)?.map((m) => m.role), ['assistant', 'tool']);
});

test('das Ende ist zum Zwischenspeichern markiert, die Marke wandert mit, und was bleibt, hat eine eigene', async () => {
  const marked: number[][] = [];
  const assistant = assistantWith(new MockLanguageModelV4({ doGenerate: async ({ prompt }) => {
    marked.push(prompt.flatMap((m, i) => (m.role !== 'system' && m.providerOptions?.anthropic ? [i - prompt.length] : [])));
    return marked.length < 4 ? { content: [{ type: 'tool-call', toolCallId: `t${marked.length}`, toolName: 'kategorien', input: '{}' }], finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage, warnings: [] } : { content: [{ type: 'text', text: 'Fertig.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
  } }));
  await assistant(turn('Hilfe'));
  assert.deepEqual(marked, [[-1], [-1], [-1], [-1]]);
  // Hinweis und Plan fehlen in der nächsten Runde. Was davor steht, findet sie nur mit eigener Marke wieder.
  marked.length = 0;
  await assistant(turn('', { before: [{ by: 'user', text: 'Hilfe' }, { by: 'ritter', text: 'Gern.' }, { by: 'user', text: '(Hinweis)' }, { by: 'user', text: '(Plan)' }], passing: 2 }));
  assert.deepEqual(marked, [[-3, -1], [-5, -1], [-7, -1], [-9, -1]]);
});

test('ein zu langes Gespräch versucht er einmal ohne den Anfang, aber nicht, wenn er schon etwas getan hat', async () => {
  const sizes: number[] = [], before = Array.from({ length: 10 }, (_, i) => ({ by: i % 2 ? 'ritter' as const : 'user' as const, text: `Nachricht ${i}` }));
  const model = (failsAt: number[]) => assistantWith(new MockLanguageModelV4({ doGenerate: async ({ prompt }) => {
    sizes.push(prompt.filter((m) => m.role !== 'system').length);
    if (failsAt.includes(sizes.length)) throw new TooLong('zu lang');
    return sizes.length === 1 ? { content: [{ type: 'tool-call', toolCallId: 't1', toolName: 'kategorien', input: '{}' }], finishReason: { unified: 'tool-calls', raw: 'tool_use' }, usage, warnings: [] } : { content: [{ type: 'text', text: 'Fertig.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] };
  } }));
  assert.equal(await model([1])(turn('', { before: [...before, { by: 'user', text: 'Und jetzt?' }] })), 'Fertig.');
  assert.deepEqual(sizes, [11, 5]);
  sizes.length = 0;
  await assert.rejects(model([2])(turn('', { before })), TooLong);
  assert.equal(sizes.length, 2);
  // Ohne Frage des Nutzers genügt zur Not das neue Ergebnis allein.
  const arrived = [{ text: '3 Belege gebucht', waiting: false }];
  sizes.length = 0;
  assert.equal(await model([1, 2])(turn('', { before: [...before, { by: 'user', text: '(Hinweis)' }], passing: 1, arrived })), 'Fertig.');
  assert.deepEqual(sizes.length, 3);
  assert.ok(sizes[2]! < sizes[1]!);
  sizes.length = 0;
  await assert.rejects(model([1, 2])(turn('', { before: [...before, { by: 'user', text: 'Und jetzt?' }] })), TooLong);
});

/** Antwortet der Reihe nach und merkt sich, was es zu lesen bekam. */
function replying(...replies: { text?: string; tool?: string; cut?: true }[]) {
  const seen: { role: string; text: string }[][] = [];
  const assistant = assistantWith(new MockLanguageModelV4({ doGenerate: async ({ prompt }) => {
    seen.push(prompt.filter((m) => m.role !== 'system').map((m) => ({ role: m.role, text: JSON.stringify(m.content) })));
    const { text = '', tool, cut } = replies[seen.length - 1]!;
    return { content: tool ? [{ type: 'tool-call', toolCallId: `t${seen.length}`, toolName: tool, input: '{}' }] : [{ type: 'text', text }], finishReason: tool ? { unified: 'tool-calls', raw: 'x' } : cut ? { unified: 'length', raw: 'x' } : { unified: 'stop', raw: 'x' }, usage, warnings: [] };
  } }));
  return { assistant, seen };
}

test('bleibt eine Antwort aus oder ist sie abgeschnitten, fragt er einmal nach und weiß dabei noch, was er schon getan hat', async () => {
  const kept: Steps[] = [], silent = replying({ tool: 'kategorien' }, { text: '' }, { tool: 'kategorien' }, { text: 'Es sind zwei.' });
  assert.equal(await silent.assistant(turn('Welche Kategorien gibt es?', { keep: (steps) => kept.push(steps) })), 'Es sind zwei.');
  assert.deepEqual(silent.seen[2]!.map((m) => m.role), ['user', 'assistant', 'tool', 'user']);
  assert.match(silent.seen[2]!.at(-1)!.text, /keine Antwort/);
  assert.deepEqual(kept.at(-1)!.map((m) => m.role), ['assistant', 'tool', 'assistant', 'tool'], 'beide Hälften bleiben festgehalten');
  const long = replying({ text: 'Zuerst', cut: true }, { text: 'Kurz und gut.' });
  assert.equal(await long.assistant(turn('Hilfe')), 'Kurz und gut.');
  assert.match(long.seen[1]!.at(-1)!.text, /kürzer und vollständig/);
});

test('siezt das Modell, schreibt es die Antwort noch einmal mit du, und Zahlen und Quellen bleiben dabei gleich', async () => {
  const formal = 'Bis 952 € können Sie es sofort absetzen. [Quelle: anschaffungen]', casual = 'Bis 952 € kannst du es sofort absetzen. [Quelle: anschaffungen]';
  const { assistant, seen } = replying({ tool: 'kategorien' }, { text: formal }, { text: casual });
  assert.equal(await assistant(turn('Hilfe')), casual);
  assert.deepEqual(seen[2]!.map((m) => m.role), ['user', 'assistant', 'tool', 'assistant', 'user']);
  assert.match(seen[2]!.at(-1)!.text, /duze ihn/);
  // Eine andere Zahl, eine fehlende Quelle, immer noch ein „Sie“ oder ein Werkzeug statt einer Antwort: Dann gilt die erste.
  for (const reply of [{ text: casual.replace('952', '800') }, { text: casual.replace(/ \[.*/, '') }, { text: formal }, { tool: 'kategorien' }]) assert.equal(await replying({ text: formal }, reply).assistant(turn('Hilfe')), formal);
  // Ein Brief an jemand anderen behält sein „Sie“, und wer es im eigenen Startprompt verlangt, bekommt es. Beides ohne eine zweite Anfrage.
  const letter = replying({ text: 'Sehr geehrte Frau Muster,\n\nvielen Dank für Ihre Nachricht.' });
  assert.match(await letter.assistant(turn('Schreib der Kundin')), /für Ihre Nachricht/);
  let times = 0;
  const own = assistantWith(new MockLanguageModelV4({ doGenerate: async () => { times++; return { content: [{ type: 'text', text: formal }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] }; } }), () => 'Du siezt den Nutzer immer.');
  assert.equal(await own(turn('Hilfe')), formal);
  assert.deepEqual([letter.seen.length, times], [1, 1]);
  // Ruft der Nutzer beim Umschreiben etwas dazwischen, bleibt es ungelesen und kommt danach dran.
  const calls = [[], ['Und storniere RE-5']], late = replying({ text: formal }, { text: casual });
  assert.equal(await late.assistant(turn('Hilfe', { overheard: () => calls.shift() ?? [] })), casual);
  assert.deepEqual(calls, [['Und storniere RE-5']]);
  let asked = 0;
  const failing = assistantWith(new MockLanguageModelV4({ doGenerate: async () => { asked += 1; if (asked > 1) throw new Error('Verbindung weg'); return { content: [{ type: 'text', text: formal }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] }; } }));
  assert.equal(await failing(turn('Hilfe')), formal);
  for (const text of ['Wohin sind Sie gefahren?', 'Abgeben müssen Sie sie selbst.', 'Das Trinkgeld, das Gäste Ihren Angestellten geben', 'Es läuft bei Ihnen durch die Kasse.']) assert.ok(addressesFormally(text), text);
  for (const text of ['Die Rechnung ist da. Sie liegt als Entwurf in Lexware.', 'Im Text steht „Bitte überweisen Sie 20 €“.', 'Ich frage sie und ihre Kollegin.', 'Zwei Belege: Ihre Beträge sind gleich.']) assert.ok(!addressesFormally(text), text);
});

test('ruft der Nutzer etwas dazwischen, liest er es beim nächsten Schritt, und auch bei einem zweiten Versuch', async () => {
  const calls = [[], ['Aber ohne die für Zita Amboss'], [], [], []];
  const { assistant, seen } = replying({ tool: 'kategorien' }, { tool: 'kategorien' }, { text: '' }, { text: 'Ohne.' });
  assert.equal(await assistant(turn('Zita Amboss will die Kategorien', { overheard: () => calls.shift()! })), 'Ohne.');
  assert.deepEqual(seen.map((s) => s.map((m) => m.role[0]).join('')), ['u', 'uatu', 'uatuat', 'uatatuu']);
  assert.match(seen[1]!.at(-1)!.text, /Aber ohne die für/);
  assert.doesNotMatch(JSON.stringify(seen), /Amboss/);
});

test('eine abgeschnittene Antwort und zu viele Schritte sehen nicht wie fertig aus', async () => {
  const cut = assistantWith(new MockLanguageModelV4({ doGenerate: async () => ({ content: [{ type: 'text', text: 'Zuerst' }], finishReason: { unified: 'length', raw: 'max_tokens' }, usage, warnings: [] }) }));
  assert.match(await cut(turn('Hilfe')), /^Zuerst …\n\nHier ist mir die Antwort abgeschnitten/);
  const { assistant, seen } = played(Array.from({ length: 30 }, () => ({ tool: 'kategorien', input: {} })));
  assert.match(await assistant(turn('Hilfe')), /^Das sind viele Schritte auf einmal/);
  assert.equal(seen.length, 16);
});

test('was das Modell sich selbst dazudenkt, geht als Hinweis an die Frage, Gerechnetes und Nachgesehenes nicht', async () => {
  const trip = (kilometer: number) => ({ tool: 'fahrt_eintragen', input: { kilometer, tag: '2026-12-25', fahrzeug: 'eigenes_auto', zurEigenenArbeitsstaette: false, strecke: 'Büro nach Musterstadt', uhrzeit: '', anlass: 'Kundentermin', einlage: 'ohne' } });
  const notes = async (text: string, ...replies: Call[]) => {
    const got: unknown[] = [], { assistant } = played([...replies, 'Gut.']);
    await assistant(turn(text, { run: async (_order, _title, unheard) => { got.push(unheard); return []; } }));
    return got;
  };
  assert.deepEqual(await notes('Ich war gestern beim Kunden in Musterstadt', trip(412)), [['Strecke 412 km']]);
  assert.deepEqual(await notes('Ich war gestern beim Kunden, 206 km hin und zurück das Doppelte', trip(206)), [undefined]);
  assert.deepEqual(await notes('Gestern Kundentermin, einfach 206 km', { tool: 'rechnen', input: { aufgabe: '206 * 2' } }, trip(412)), [undefined]);
});

test('was Kunden trifft, geht auf Wunsch des Nutzers oder als begründeter Vorschlag', async () => {
  const cancel = (auftrag: string, begruendung = '') => ({ tool: 'rechnung_stornieren', input: { auftrag, begruendung, kunde: 'Burg Zinne', nummer: '', grund: '' } });
  const talk = async (step: ReturnType<typeof cancel>, before: Past[], end = 'Gut.', unasked = false) => {
    let ran = 0;
    const { seen, assistant } = played([step, end]);
    const answer = await assistant(turn('', { before, unasked, run: async () => { ran++; return [{ text: 'Soll ich?', waiting: true }]; } }));
    return { ran, answer, seen: seen.at(-1)! };
  };
  const wish: Past[] = [{ by: 'user', text: 'Kannst du die Rechnung bitte stornieren?' }], asks: Past[] = [{ by: 'ritter', text: 'Soll ich sie stornieren?' }];
  for (const [quote, before] of [['Kannst du die Rechnung bitte stornieren', wish], ['ja, mach das', [...wish, ...asks, { by: 'user', text: 'Ja mach das!' }]]] as [string, Past[]][]) {
    const { ran, seen } = await talk(cancel(quote), before);
    assert.equal(ran, 1, quote);
    assert.match(seen, /antworte nur: NICHTS/);
  }
  // Der Satz des Belegritters, ein Hinweis des Programms und ein halbes Wort sind kein Auftrag. Ohne Begründung geht es dann nicht.
  for (const [quote, before] of [['', wish], ['Storniere alles', wish], ['stornier', wish], ['Soll ich sie stornieren', [...wish, ...asks]], ['Storniere sie', [{ by: 'user', text: '(Hinweis vom Belegritter: Storniere sie)' }]]] as [string, Past[]][]) {
    const { ran, seen } = await talk(cancel(quote), before);
    assert.equal(ran, 0, quote);
    assert.match(seen, /sag im Feld „begruendung“/);
  }
  // Schweigt er zu seinem Vorschlag, steht die Begründung da.
  const why = 'Der Betrag ist falsch, und eine fertige Rechnung lässt sich nicht ändern.', wrong: Past[] = [{ by: 'user', text: 'In der Rechnung steht der falsche Betrag' }];
  for (const [end, expected] of [['NICHTS', why], ['Fertige Rechnungen ändert man nicht.', 'Fertige Rechnungen ändert man nicht.']] as const) {
    const { ran, answer, seen } = await talk(cancel('', why), wrong, end);
    assert.deepEqual([ran, answer], [1, expected]);
    assert.match(seen, /Die Antwort selbst fehlt noch/);
  }
  assert.equal((await talk(cancel('Kannst du die Rechnung bitte stornieren'), wish, 'Gut.', true)).ran, 0, 'meldet er sich von selbst, gilt kein alter Auftrag');
  assert.equal((await talk(cancel('', why), wish, 'Gut.', true)).ran, 1);
});

test('hat er die Liste schon gezeigt, begründet er seinen Vorschlag nur noch', async () => {
  for (const [nurNachsehen, expected] of [[false, /Die Liste davor beantwortet die Frage schon/], [true, /Die Antwort selbst fehlt noch/]] as const) {
    const { seen, assistant } = played([
      { tool: 'offene_rechnungen', input: { name: '', nurNachsehen } },
      { tool: 'zahlungserinnerung', input: { auftrag: '', begruendung: 'Sie ist seit Wochen überfällig.', art: 'erinnerung', kunde: 'Burg Zinne', rechnungsnummer: '', gebuehr: 0, zahlbarBis: null, hinweis: null } },
      'Sie ist seit Wochen überfällig.',
    ]);
    await assistant(turn('Welche Rechnungen sind offen?', { run: async (order) => [order.command === 'openInvoices' ? { ...(order.unseen ? { unseen: true as const } : { id: 1 }), text: 'Eine Rechnung ist offen.', items: ['Burg Zinne: 119,00 €'], waiting: false } : { id: 2, text: 'Soll ich?', waiting: true }] }));
    assert.match(seen.at(-1)!, expected);
  }
});

test('eine Liste aus dem Hintergrund beantwortet die Frage von eben nicht', async () => {
  const { seen, assistant } = played([
    { tool: 'offene_rechnungen', input: { name: '', nurNachsehen: true } },
    { tool: 'zahlungserinnerung', input: { auftrag: '', begruendung: 'Sie ist seit Wochen überfällig.', art: 'erinnerung', kunde: 'Burg Zinne', rechnungsnummer: '', gebuehr: 0, zahlbarBis: null, hinweis: null } },
    'Sie ist seit Wochen überfällig.',
  ]);
  await assistant(turn('Hat Burg Zinne schon bezahlt?', { arrived: [{ id: 7, text: '3 Belege geprüft.', items: ['Turmfunk'], waiting: false }], run: async (order) => [order.command === 'openInvoices' ? { unseen: true as const, text: 'Eine Rechnung ist offen.', items: ['Burg Zinne: 119,00 €'], waiting: false } : { id: 2, text: 'Soll ich?', waiting: true }] }));
  assert.match(seen.at(-1)!, /Die Antwort selbst fehlt noch/);
});

test('abgestellte Vorschläge lässt der Code nicht durch, einen Auftrag schon', async () => {
  const step = (auftrag: string) => ({ tool: 'zahlungserinnerung', input: { auftrag, begruendung: 'Die Rechnung ist seit Wochen überfällig.', art: 'erinnerung', kunde: 'Burg Zinne', rechnungsnummer: '', gebuehr: 0, zahlbarBis: null, hinweis: null } });
  let muted: Proposal[] = [];
  const mutes = { list: () => muted, set: (what: Proposal, off: boolean) => { muted = off ? [...muted, what] : muted.filter((m) => m !== what); } };
  const ranFor = async (first: unknown, text: string, unasked = false) => {
    let ran = 0;
    const { seen, assistant } = played([first as ReturnType<typeof step>, 'Gut.']);
    await assistant(turn(text, { mutes, unasked, run: async () => { ran++; return [{ text: 'Soll ich?', waiting: true }]; } }));
    return [ran, seen] as const;
  };
  assert.equal((await ranFor(step(''), 'Hat sie bezahlt?'))[0], 1);
  await ranFor({ tool: 'vorschlaege_abstellen', input: { was: ['erinnerung'], wieder: false } }, 'Hör auf, mir immer Mahnungen vorzuschlagen');
  assert.deepEqual(muted, ['erinnerung']);
  const [ran, seen] = await ranFor(step(''), 'Hat sie bezahlt?');
  assert.equal(ran, 0);
  assert.match(seen.at(-1)!, /nicht vorgeschlagen bekommen/);
  assert.equal((await ranFor(step(''), 'Hinweis', true))[0], 0);
  assert.equal((await ranFor(step('Schick ihr eine Mahnung'), 'Schick ihr eine Mahnung!'))[0], 1);
  await ranFor({ tool: 'vorschlaege_abstellen', input: { was: ['erinnerung'], wieder: true } }, 'Schlag sie wieder vor');
  assert.equal((await ranFor(step(''), 'Hat sie bezahlt?'))[0], 1);
});

test('bei offenen Rechnungen steht der nächste Schritt am Ergebnis, außer er ist abgestellt', async () => {
  for (const [muted, expected] of [[[], true], [['storno'], true], [['erinnerung'], false]] as [Proposal[], boolean][]) {
    const { seen, assistant } = played([{ tool: 'offene_rechnungen', input: { name: '', nurNachsehen: true } }, 'Gut.']);
    await assistant(turn('Hat jeder bezahlt?', { mutes: { list: () => muted, set: () => {} }, run: async () => [{ text: 'Überfällig: Burg Zinne.', waiting: false }] }));
    assert.equal(/als Vorschlag die Erinnerung/.test(seen.at(-1)!), expected, muted.join());
    assert.match(seen.at(-1)!, /leg stattdessen mit „zahlung_zuordnen“/, 'das Zuordnen bleibt');
    assert.equal(/nicht angeboten bekommen/.test(seen.at(-1)!.split('tool-result')[1]!), muted.length > 0);
  }
});

test('jeder abstellbare Vorschlag gehört zu einem Werkzeug, das seinen Vorschlag begründen muss', () => {
  for (const { tools: names } of Object.values(proposals)) for (const name of names) assert.equal(tools[name]?.justified, true, name);
});

test('von einer langen Liste bekommt das Modell den Anfang und die Zahl', async () => {
  const { seen, assistant } = played([send, 'Gut.']);
  await assistant(turn('Schick Zita Amboss das Angebot', { run: async () => [{ id: 1, text: 'Das habe ich gemacht:', items: Array.from({ length: 75 }, (_, i) => `Zeile ${i + 1}.`), waiting: false }] }));
  assert.match(seen[1]!, /"Zeile 60\."\],"gekuerzt":"Du siehst 60 von 75 Zeilen, der Nutzer sieht alle\."/);
});

test('passt mehreres, erfährt das Modell den Zustand und die Möglichkeiten', async () => {
  const { seen, assistant } = played([send, 'Welches meinst du?']);
  await assistant(turn('Schick Zita Amboss das Angebot', { run: async () => [{ text: 'Welches Angebot meinst du?', items: ['AG-7', 'AG-8'], waiting: false, lacks: 'several' }] }));
  assert.match(seen[1]!, /"zeilen":\["AG-7","AG-8"\],"stand":"mehrere passen, der Nutzer hat es nicht gesehen"/);
});

test('was im Hintergrund fertig wurde, steht ohne eigenen Schritt als Ergebnis eines Werkzeugs da, ohne Namen von Personen', async () => {
  const kept: Steps[] = [], { seen, assistant } = played(['Alles gebucht.']);
  let received = 0;
  const before: Past[] = [{ by: 'user', text: 'Buch die Belege' }, { by: 'ritter', text: 'Läuft.' }, { by: 'user', text: '(Hinweis: fertig)' }];
  await assistant(turn('', { before, passing: 1, arrived: [{ text: '3 Belege gebucht, auch der von Zita Amboss', waiting: false }], received: () => { received++; }, keep: (steps) => kept.push(steps) }));
  assert.deepEqual([seen.length, received], [1, 1]);
  const { prompt } = JSON.parse(seen[0]!) as { prompt: { role: string }[] };
  assert.deepEqual(prompt.map((p) => p.role), ['user', 'assistant', 'user', 'assistant', 'tool', 'user'], 'der Hinweis steht zuletzt');
  assert.match(seen[0]!, /3 Belege gebucht/);
  assert.doesNotMatch(seen[0]!, /Amboss/);
  assert.doesNotMatch(seen[0]!, /steht schon genau so/, 'ohne Nachricht im Gespräch hat der Nutzer es nicht gelesen');
  assert.deepEqual(kept.at(-1)!.map((m) => m.role), ['assistant', 'tool'], 'auch später weiß er es noch');
  assert.match(JSON.stringify(kept.at(-1)), /Zita Amboss/);
});

test('ein neues Ergebnis ist schon mit dem ersten Werkzeugaufruf gespeichert, falls der Nutzer dann anhält', async () => {
  const kept: Steps[] = [], { assistant } = played([{ tool: 'kategorien', input: {} }, 'Fertig.']);
  let before = '';
  await assistant(turn('(Hinweis)', { arrived: [{ text: 'mehrere passen', waiting: false }], keep: (steps) => kept.push(steps), categories: async () => { before = JSON.stringify(kept); return []; } }));
  assert.match(before, /mehrere passen/);
});

test('wartet der Nutzer auf eine Antwort, genügt Schweigen nicht, und das Wort dafür liest er nie', async () => {
  const again = played(['NICHTS', 'Die Frage steht schon oben.']);
  assert.equal(await again.assistant(turn('Buch alles', { due: () => true })), 'Die Frage steht schon oben.');
  assert.doesNotMatch(await played(['NICHTS', 'NICHTS.']).assistant(turn('Buch alles', { due: () => true })), /NICHTS/);
  const quiet = played(['NICHTS']);
  assert.deepEqual([await quiet.assistant(turn('(Hinweis)', { due: () => false })), quiet.seen.length], ['NICHTS', 1]);
});

test('antwortet das Modell nicht, gilt das Ergebnis als nicht angekommen', async () => {
  const assistant = assistantWith(new MockLanguageModelV4({ doGenerate: async () => { throw new Error('Verbindung weg'); } }));
  await assert.rejects(assistant(turn('Hilfe', { arrived: [{ text: '3 Belege gebucht', waiting: false }], received: () => assert.fail('nichts ist angekommen'), keep: () => assert.fail('nichts ist geschehen') })), /Verbindung weg/);
});

test('was erst fertig wird, während er arbeitet, holt er sich', async () => {
  const { seen, assistant } = played([{ tool: 'ergebnis_abholen', input: {} }, 'NICHTS']);
  await assistant(turn('(Hinweis)', { results: () => [{ id: 4, text: '3 Belege gebucht', waiting: false }] }));
  assert.match(seen[1]!, /"text":"3 Belege gebucht","stand":"steht schon genau so im Gespräch/, 'damit er es nicht wiederholt');
});

test('wartet eine Frage auf den Nutzer, läuft kein weiteres Kommando daran vorbei', async () => {
  let ran = 0;
  const { seen, assistant } = played([[send, send], 'Sag Ja, dann verschicke ich es.']);
  assert.equal(await assistant(turn('Angebot an Zita Amboss schreiben und verschicken', { run: async () => { ran++; return [{ text: 'Soll ich?', waiting: true }]; } })), 'Sag Ja, dann verschicke ich es.');
  assert.equal(ran, 1);
  assert.match(seen[1]!, /Eine Frage wartet noch/);
  assert.match(seen[1]!, /"choice":\{"type":"none"\}/);
});

test('ruft ein Modell trotz Verbots noch ein Werkzeug auf, bleibt die Frage stehen und nichts Englisches erscheint', async () => {
  let ran = 0;
  const { assistant } = played([send, send]);
  assert.equal(await assistant(turn('Angebot an Zita Amboss verschicken', { run: async () => { ran++; return [{ text: 'Soll ich?', waiting: true }]; } })), '');
  assert.equal(ran, 1);
});

test('ein Angebot mit Agenda kommt Feld für Feld an, Unvollständiges geht zurück', async () => {
  const wishes: SalesWish[] = [], input = { art: 'angebot', kunde: 'Burg Zinne GmbH', positionen: [{ bezeichnung: 'Workshop', beschreibung: 'Tag 1: Grundlagen\nTag 2: Übungen', menge: 2, einheit: 'Tag', preisJeEinheit: 1500, steuersatz: '7' }, { bezeichnung: 'Stornokosten', beschreibung: '', menge: 1, einheit: '', preisJeEinheit: 60, steuersatz: '0' }], leistungstag: null, leistungsende: null, zahlungsziel: 14, skonto: { prozent: 2, tage: 7 }, preise: 'netto', rabattProzent: 0, einleitung: 'Guten Tag, [Person 1],', schluss: '' };
  const { seen, assistant } = played([{ tool: 'entwurf', input: { ...input, positionen: [{ ...input.positionen[0]!, preisJeEinheit: 0 }] } }, { tool: 'entwurf', input }, 'Passt es so?']);
  await assistant(turn('Angebot für Zita Amboss', { run: async (order) => { if (order.command === 'draftSales' && 'wish' in order) wishes.push(order.wish); return [{ text: 'Soll ich?', waiting: true }]; } }));
  assert.match(seen[1]!, /Menge und Preis über 0/);
  assert.deepEqual(wishes, [{ kind: 'quotation', customer: 'Burg Zinne GmbH', terms: { days: 14, discount: { percent: 2, days: 7 } }, prices: 'net', introduction: 'Guten Tag, Zita Amboss,', items: [{ name: 'Workshop', description: 'Tag 1: Grundlagen\nTag 2: Übungen', quantity: 2, unit: 'Tag', unitCents: 150000, taxPercent: 7 }, { name: 'Stornokosten', quantity: 1, unit: 'pauschal', unitCents: 6000, taxPercent: 0 }] }]);
});

test('ein Preis mit Bruchteilen eines Cents geht mit einem Vorschlag zurück, statt gerundet auf der Rechnung zu landen', async () => {
  const change = (preisJeEinheit: number) => ({ tool: 'entwurf_aendern', input: { kennung: 'invoice/d1/4', aendern: [{ nummer: 1, menge: null, preisJeEinheit, rabattProzent: null }], streichen: [], neu: [], gesamtrabatt: { art: 'bleibt', wert: 0 } } });
  const { seen, assistant } = played([change(0.085), change(1.15), 'Gut.']), orders: Order[] = [];
  await assistant(turn('Ändere den Preis', { run: async (order) => { orders.push(order); return []; } }));
  assert.match(JSON.stringify(seen), /geht nicht auf ganze Cent auf/);
  assert.deepEqual(orders.map((o) => o.command === 'changeDraft' && o.fields?.change[0]!.unitCents), [115]);
});

test('rechnen, Datum und ältere Nachrichten', async () => {
  const { seen, assistant } = played([{ tool: 'rechnen', input: { aufgabe: '3 * 1.250,00 + 2 * 180 * 0,30' } }, { tool: 'datum', input: { tag: '2026-12-26', tage: 14 } }, { tool: 'gespraech', input: { wort: 'Fahrt' } }, 'Gut.']);
  await assistant(turn('Und?', { search: () => [{ by: 'ritter', text: 'Fahrt zu Amboss' }] }));
  assert.match(seen[1]!, /3\.858/);
  assert.match(seen[2]!, /2027-01-09.*Samstag/);
  assert.match(seen[3]!, /Du: Fahrt zu \[Person 1\]/);
});

test('der Taschenrechner kennt deutsche Zahlen und lehnt alles andere ab', () => {
  for (const [task, result] of [['1.234,56 * 2', 2469.12], ['100 - 7,5%', 99.925], ['(2+3)×4', 20], ['-3 + 5', 2], ['0.3 * 100', 30], ['0,1 + 0,2', 0.3], ['1190 / 1,19', 1000], ['1250 + 1250*0.035', 1293.75], ['0.125*100', 12.5], ['1250*0.0375', 46.875], ['1250.125 * 2', 2500.25], ['1.035 + 1', 1036]] as const) assert.equal(calculate(task), result, task);
  for (const task of ['', '1/0', '2 +', 'process.exit()', '(1+2', '3 4']) assert.throws(() => calculate(task), /kann ich nicht ausrechnen/, task);
});

test('Platzhalter bleiben im Gespräch gleich und kommen auch verändert zurück', () => {
  const aliases = new Aliases();
  aliases.learn([{ name: 'Zita Amboss', also: ['Amboss'] }]);
  const hidden = aliases.hide(`Zita Amboss, das Angebot, AMBOSS, RE-1007, ${inventedIban('0000000001')}`);
  assert.equal(hidden, '[Person 1], das Angebot, [Person 1], RE-1007, [Konto 1]');
  assert.equal(aliases.show('Person 1 und [Person 1], nicht Person 12'), 'Zita Amboss und Zita Amboss, nicht Person 12');
  // Was ein Werkzeug bekommt, kann in Lexware landen.
  assert.deepEqual(['Schulung Person 1 und Person 2', 'Schulung für [Person 1]', 'Person 1'].map((text) => aliases.fill(text)), ['Schulung Person 1 und Person 2', 'Schulung für Zita Amboss', 'Zita Amboss']);
});

test('eine Wiedervorlage braucht einen Tag in der Zukunft und behält den echten Namen', async () => {
  const kept: [string, string][] = [], { seen, assistant } = played([{ tool: 'wiedervorlage', input: { tag: '2026-12-26', text: 'Angebot nachfassen' } }, { tool: 'wiedervorlage', input: { tag: '2027-01-09', text: '[Person 1] wegen AG-7 fragen' } }, { tool: 'wiedervorlagen', input: { streichen: 3 } }, 'Gut.']);
  await assistant(turn('Frag Zita Amboss in zwei Wochen', { followUps: { add: (day, text) => { kept.push([day, text]); }, list: () => [{ id: 4, day: '2027-01-09', text: 'Amboss fragen' }], remove: (id) => id === 3 } }));
  assert.match(seen[1]!, /in der Zukunft/);
  assert.deepEqual(kept, [['2027-01-09', 'Zita Amboss wegen AG-7 fragen']]);
  assert.match(seen[3]!, /gestrichen.*true.*\[Person 1\] fragen/);
});

test('zurückgenommen wird genau das, was der Nutzer meint', async () => {
  const gone: string[] = [], { seen, assistant } = played([{ tool: 'offen', input: {} }, { tool: 'zuruecknehmen', input: { kennung: 'A7' } }, 'Die Erinnerung mache ich nicht.']);
  const works = { list: () => [{ id: 'A7', text: 'Zahlungserinnerung an Zita Amboss', state: 'steht an' }], withdraw: (id: string) => { gone.push(id); return 'Zurückgenommen.'; }, accept: async () => [], goOn: () => '' };
  assert.equal(await assistant(turn('Die Erinnerung an Zita Amboss doch nicht', { works })), 'Die Erinnerung mache ich nicht.');
  assert.deepEqual(gone, ['A7']);
  assert.match(seen[1]!, /A7.*Person 1.*steht an/);
});

test('eine Rückfrage geht er mit dem Nutzer durch: Die Namen bleiben hier, und nach dem Vorlegen wartet er', async () => {
  const booked: unknown[] = [], left: unknown[] = [];
  const { seen, assistant } = played([{ tool: 'rueckfragen', input: { beleg: 0 } }, { tool: 'rueckfrage_lassen', input: { nummern: [3, 3], erledigt: true } }, [{ tool: 'rueckfrage_buchen', input: { nummer: 4, kategorie: '', aufteilung: [], anlass: 'Angebot für [Person 1]', teilnehmer: '[Person 1], ich', keinDoppelter: false } }, { tool: 'rueckfrage_buchen', input: { nummer: 5, kategorie: 'Porto', aufteilung: [{ nummer: 2, kategorie: 'Miete' }], anlass: '', teilnehmer: '', keinDoppelter: true } }], 'Passt das so?']);
  const questions: Turn['questions'] = {
    left: () => [{ question: 2, supplier: 'Trockenbau Mauerwerk', number: 'TM-77', reason: 'Das machst du selbst.' }], list: () => [{ id: 3, supplier: 'Rabenpost', number: 'RP-1', date: '2026-12-02', grossCents: 1249, doubts: ['Dafür steht „Zita Amboss“ auf dem Beleg.'], remarks: ['2 % Skonto, vereinbart mit Zita Amboss'], proposal: [{ category: 'Porto', grossCents: 1249, taxPercent: 19 }] }, { id: 4, supplier: 'Gasthof Fallgitter', doubts: ['Es fehlt der Anlass.'], needsMeal: true }],
    book: async (id, answer) => { booked.push([id, answer]); return [{ text: 'Soll ich diesen Beleg so buchen?', waiting: true }]; }, send: async () => [], tell: async () => [], askAgain: () => 0, show: () => {}, leave: async (ids, finished) => { left.push(ids, finished); return { shown: [], open: 1 }; }, bookUsual: async () => [],
  };
  assert.equal(await assistant(turn('Lass uns die Belege durchgehen', { questions })), 'Passt das so?');
  assert.match(seen[1]!, /12,49 €.*\[Person 1\].*2 % Skonto, vereinbart mit \[Person 1\].*Porto, 12,49 € mit 19 % Umsatzsteuer.*Anlass und Teilnehmer/);
  assert.doesNotMatch(seen.join(), /Zita/);
  assert.deepEqual([left, booked], [[[3], true], [[4, { meal: { occasion: 'Angebot für Zita Amboss', guests: 'Zita Amboss, ich' } }]]]);
  assert.match(seen[3]!, /wartet noch auf den Nutzer.*"choice":\{"type":"none"\}/);
});

test('der eigene Startprompt ersetzt den mitgelieferten ab der nächsten Nachricht, die Werkzeuge kennt das Modell trotzdem, und Namen von Personen gehen nicht hinaus', async () => {
  const systems: string[] = [];
  let own: string | undefined;
  const assistant = assistantWith(new MockLanguageModelV4({ doGenerate: async ({ prompt }) => { systems.push(prompt.flatMap((p) => (p.role === 'system' ? [p.content] : [])).join()); return { content: [{ type: 'text', text: 'Gut.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] }; } }), () => own);
  await assistant(turn('Hallo'));
  own = 'Sprich wie ein Ritter. Meine Chefin ist Zita Amboss.';
  await assistant(turn('Hallo'));
  assert.ok(systems[0]!.startsWith(usualPrompt));
  assert.match(systems[1]!, /^Sprich wie ein Ritter\. Meine Chefin ist \[Person 1\]\.\n\nAnleitungen:\n- Wenn [^]*\n\nHeute ist der 2026-12-26\. Der letzte Monat ist 2026-11, das letzte Quartal geht von 2026-07 bis 2026-09\. Das laufende Quartal begann mit 2026-10\.$/);
  for (const s of systems) assert.match(s, /Heute ist der 2026-12-26/);
});

test('was der Nutzer über seinen Betrieb schreibt, geht mit jeder Nachricht mit, aber ohne Namen von Personen', async () => {
  const seen: string[] = [];
  const assistant = assistantWith(new MockLanguageModelV4({ doGenerate: async ({ prompt }) => { seen.push(JSON.stringify(prompt)); return { content: [{ type: 'text', text: 'Gut.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] }; } }));
  await assistant(turn('Hallo', { business: 'Betriebsart Laden: Jeden Tag ein Kassenabschluss.', mutes: { list: () => ['erinnerung'], set: () => {} }, about: 'Ich führe den Laden mit Zita Amboss.' }));
  assert.match(seen[0]!, /Betriebsart Laden: Jeden Tag.*So beschreibt der Nutzer seinen Betrieb: Ich führe den Laden mit \[Person 1\]\./);
  assert.match(seen[0]!, /schlage dir Zahlungserinnerungen und Mahnungen nicht mehr von mir aus vor/);
  assert.doesNotMatch(seen[0]!, /Zita/);
});

test('jedes Werkzeug mit denselben Angaben ergibt denselben Auftrag, und Unmögliches geht mit einem Hinweis zurück', async () => {
  const taken: Order[] = [], aliases = new Aliases(), reach = { ...turn(''), aliases, said: () => 'So.', run: async (order: Order) => { taken.push(order); return []; } };
  const use = async (name: string, input: object) => { taken.length = 0; await tools[name]!.run(input, reach); const { said, ...order } = taken[0]!; assert.equal(said, 'So.'); return order; };
  const place = { email: '', telefon: '', mobil: false, strasse: '', plz: '', ort: '', webseite: '' }, keep = { menge: null, preisJeEinheit: null, rabattProzent: null };
  for (const [name, input, order] of [
    ['starten', { auftrag: 'belege_buchen', nurNachsehen: false }, { command: 'bookReceipts' }],
    ['beleg_kategorie_aendern', { lieferant: 'Rabenpost', nummer: '', tag: null, betrag: 12.49, kategorie: 'Porto', anlass: '', teilnehmer: '' }, { command: 'rebook', name: 'Rabenpost', cents: [1249], category: 'Porto' }],
    ['beleg_kategorie_aendern', { lieferant: 'Weinstube', nummer: '', tag: null, betrag: null, kategorie: 'Bewirtung', anlass: 'Projektstart', teilnehmer: 'Mira Falk und ich' }, { command: 'rebook', name: 'Weinstube', category: 'Bewirtung', meal: { occasion: 'Projektstart', guests: 'Mira Falk und ich' } }],
    ['angebot_beantwortet', { kunde: 'Burg Zinne', nummer: '', antwort: 'abgelehnt' }, { command: 'markQuote', name: 'Burg Zinne', as: 'rejected' }],
    ['forderung_ausbuchen', { kunde: 'Burg Zinne', nummer: 'RE-1007', grund: 'Insolvenz' }, { command: 'writeOff', name: 'Burg Zinne', number: 'RE-1007', reason: 'Insolvenz' }],
    ['kreditrate_aufteilen', { name: 'Burgbank', tag: '2026-12-14', zinsen: 45.2 }, { command: 'splitLoan', name: 'Burgbank', day: '2026-12-14', cents: [4520] }],
    ['privat_aufteilen', { name: 'Tankstelle', tag: '2026-12-14', privat: 15 }, { command: 'splitPrivate', name: 'Tankstelle', day: '2026-12-14', cents: [1500] }],
    ['umsatzsteuer_vorbereiten', { nurNachsehen: false, vonMonat: '2026-10', bisMonat: '2026-12' }, { command: 'prepareVat', period: { from: '2026-10', to: '2026-12' } }],
    ['monat_auswerten', { nurNachsehen: false, monat: '' }, { command: 'readMonth' }],
    ['geld_vorschau', { nurNachsehen: false }, { command: 'showOutlook' }],
    ['steuerbuchungen_pruefen', { nurNachsehen: false, jahr: 2026 }, { command: 'reviewTaxes', period: { from: '2026-01', to: '2026-12' } }],
    ['zeitraum_auswerten', { nurNachsehen: false, vonMonat: '2026-07', bisMonat: '2026-12', name: '', kategorie: '' }, { command: 'sumPeriod', period: { from: '2026-07', to: '2026-12' } }],
    ['zeitraum_auswerten', { nurNachsehen: false, vonMonat: '2026-01', bisMonat: '2026-12', name: '', kategorie: 'Miete' }, { command: 'sumPeriod', period: { from: '2026-01', to: '2026-12' }, category: 'Miete' }],
    ['tageseinnahmen', { tag: '2026-12-24', bar: { mit7Prozent: 231, mit19Prozent: 0, ohneSteuersatz: 0, trinkgeldMitarbeiter: 5 }, karte: { mit7Prozent: 0, mit19Prozent: 0, ohneSteuersatz: 0, trinkgeldMitarbeiter: 0 }, kartenanbieter: '', abrechnung: false, wofuer: 'Zehnerkarte' }, { command: 'bookTakings', takings: { date: '2026-12-24', cash: { at19: 0, at7: 23100, untaxed: 0, tips: 500 }, card: { at19: 0, at7: 0, untaxed: 0, tips: 0 }, provider: '', note: 'Zehnerkarte' } }],
    ['kasse_eintragen', { art: 'privat_eingelegt', name: '', nummer: '', betrag: 50, am: null }, { command: 'cashEntry', move: 'in', cents: [5000] }],
    ['serie_aendern', { kunde: 'Burg Zinne', betrag: null, weiterAb: null }, { command: 'changeSeries', name: 'Burg Zinne' }],
    ['serienrechnung', { kunde: 'Burg Zinne', nummer: '', neueste: true, rhythmus: 'monatlich', ab: '2027-02-01', bis: '2027-12-31' }, { command: 'seriesInvoice', name: 'Burg Zinne', newest: true, wish: { interval: 'monatlich', first: '2027-02-01', last: '2027-12-31' } }],
    ['zahlungserinnerung', { art: 'mahnung', kunde: '', rechnungsnummer: 'RE-1007', gebuehr: 5, zahlbarBis: null, hinweis: null }, { command: 'remind', number: 'RE-1007', wish: { kind: 'dunning', feeCents: 500, payUntil: '2027-01-09' } }],
    ['zahlungserinnerung', { art: 'erinnerung', kunde: '', rechnungsnummer: 'RE-1007', gebuehr: 0, zahlbarBis: null, hinweis: ' Den Abzug tragen Sie selbst ' }, { command: 'remind', number: 'RE-1007', wish: { kind: 'reminder', feeCents: 0, note: 'Den Abzug tragen Sie selbst.' } }],
    ['kontakt_anlegen', { name: 'Burg Zinne', rolle: 'kunde', art: 'firma', anrede: 'keine', ...place, strasse: 'Am Wall 3', plz: '12345', ort: 'Musterstadt' }, { command: 'addContact', name: 'Burg Zinne', role: 'customer', facts: { address: { street: 'Am Wall 3', zip: '12345', city: 'Musterstadt' } } }],
    ['entwurf_wie_letztes_mal', { art: 'angebot', kunde: 'Burg Zinne', kundeIstNeu: false, vorlageVon: '', aendern: [{ bezeichnung: 'Workshop', ...keep, menge: 3 }], streichen: [], neu: [], gesamtrabatt: { art: 'bleibt', wert: 0 }, leistungstag: '2026-12-01', leistungsende: '2026-12-20', ...place }, { command: 'draftLikeLast', kind: 'quotation', customer: 'Burg Zinne', isNew: false, facts: {}, serviceDay: '2026-12-01', serviceUntil: '2026-12-20', changes: { change: [{ item: 'Workshop', quantity: 3 }], remove: [], add: [] } }],
    ['entwurf_aendern', { kennung: 'invoice/d1/4', aendern: [{ nummer: 1, ...keep, preisJeEinheit: 850 }], streichen: [2], neu: [], gesamtrabatt: { art: 'keiner', wert: 0 } }, { command: 'changeDraft', id: 'd1', kind: 'invoice', version: 4, fields: { change: [{ at: 0, unitCents: 85_000 }], remove: [1], add: [], discount: { cents: 0 } } }],
    ['steuernummer_merken', { nummer: '11/222/33333' }, { command: 'taxNumber', number: '11/222/33333' }],
  ] as const) assert.deepEqual(await use(name, input), order, name);
  for (const [name, input, why] of [
    ['umsatzsteuer_vorbereiten', { nurNachsehen: false, vonMonat: '2026-12', bisMonat: '2026-10' }, /endet vor seinem Anfang/],
    ['abschlag_berechnen', { kunde: 'Burg Zinne', angebotsnummer: '', betrag: 100, prozent: 30, preise: 'netto', ohneAngebot: false }, /entweder/],
    ['kontakt_aendern', { name: 'Burg Zinne', kundennummer: '', ...place, strasse: 'Am Wall 3' }, /gehören Straße/],
    ['entwurf_aendern', { kennung: 'd1', aendern: [], streichen: [], neu: [], gesamtrabatt: { art: 'bleibt', wert: 0 } }, /Kennung kenne ich nicht/],
    ['geld_zwischen_konten', { betrag: null, tag: null, kasse: 'bank_an_kasse' }, /nur mit einem Betrag/],
    ['zahlungserinnerung', { art: 'erinnerung', kunde: '', rechnungsnummer: 'RE-1007', gebuehr: 0, zahlbarBis: null, hinweis: 'Es fehlen noch 49 €.' }, /Betrag im Hinweis/],
    ['zahlungserinnerung', { art: 'erinnerung', kunde: '', rechnungsnummer: 'RE-1007', gebuehr: 0, zahlbarBis: null, hinweis: 'Den Abzug tragen Sie. Bitte überweisen Sie den Rest.' }, /Bitte um Zahlung/],
    ['zahlungserinnerung', { art: 'erinnerung', kunde: '', rechnungsnummer: 'RE-1007', gebuehr: 0, zahlbarBis: null, hinweis: 'Den Abzug tragen Sie. Bitte gleichen Sie das aus.' }, /Bitte um Zahlung/],
    ['monat_auswerten', { nurNachsehen: false, monat: 'November' }, /./],
    ['zeitraum_auswerten', { nurNachsehen: false, vonMonat: '2026-12', bisMonat: '2026-01', name: '', kategorie: '' }, /vor dem ersten/],
  ] as const) await assert.rejects(async () => tools[name]!.run(input, reach), why, name);
});

test('zu jedem Werkzeug stehen Beschreibung und Felder in der Doku', async () => {
  assert.equal(await readFile(new URL('../docs/werkzeuge.md', import.meta.url), 'utf8'), describeTools(), 'npm run werkzeuge');
});

test('Startprompt und Anleitungen nennen nur Werkzeuge und Themen, die es gibt', () => {
  const known = new Set(Object.keys(tools)), jobs = new Set((JSON.parse(JSON.stringify(z.toJSONSchema(tools['starten']!.fields))) as { properties: { auftrag: { enum: string[] } } }).properties.auftrag.enum);
  // In Anführungszeichen stehen dort auch Wörter aus Ergebnissen.
  const other = new Set(['wartet', 'läuft im Hintergrund', 'schlechtGelesen', 'wieBisher', 'nurNachsehen', 'eine Steuerberatung', 'deine']);
  for (const text of [usualPrompt, guideText()]) {
    for (const [, name] of text.matchAll(/„([^“]+)“/g)) assert.ok(known.has(name!) || other.has(name!), name);
    for (const [name] of text.matchAll(/(?<![„\p{L}_])[a-z]+(?:_[a-z]+)+/gu)) assert.ok(jobs.has(name) || known.has(name) || topicNames.some((topic) => topic === name), name);
  }
});

test('eine offene Grenze bleibt offen, und eine Abbuchung mit Minus wird trotzdem gefunden', async () => {
  const ran: unknown[] = [], empty = { name: '', nummer: '', tag: null, betrag: null, arten: [], nurEntwuerfe: false, nurNeuester: false, oeffnen: false, nurNachsehen: false };
  const { assistant } = played([
    { tool: 'beleg_zeigen', input: { ...empty, vonMonat: '2026-03', bisMonat: '' } }, { tool: 'beleg_zeigen', input: { ...empty, vonMonat: '', bisMonat: '2026-03' } },
    { tool: 'umsatz_zeigen', input: { name: 'Turmfunk', tag: null, betrag: -39.9, nurNeuester: false, oeffnen: false, nurNachsehen: false } }, 'Gut.',
  ]);
  await assistant(turn('Belege seit März', { run: async (order) => { ran.push('period' in order ? order.period : 'cents' in order ? order.cents : undefined); return []; } }));
  assert.deepEqual(ran, [{ from: '2026-03', to: '9999-12' }, { from: '0000-01', to: '2026-03' }, [3990]]);
});
