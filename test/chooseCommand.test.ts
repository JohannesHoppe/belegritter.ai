import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chooseCommand } from '../src/agent/chooseCommand.ts';
import { localModel } from '../src/agent/localModel.ts';
import { asksForMore, cancelReason, knownSentence, wantsStop } from '../src/core/commands.ts';
import { playedModel, sentTo } from './fixtures/playedModel.ts';

test('Sätze aus der Liste und ein Halt brauchen kein Modell', () => {
  assert.deepEqual(knownSentence('wer schuldet mir geld'), { command: 'openInvoices' });
  assert.equal(knownSentence('Schreib eine Rechnung an die Schmiede Amboss über drei Stunden Beratung zu je 90 €'), undefined);
  assert.deepEqual(['Stopp!', 'halt', 'Hör auf', 'Halt die Rechnung zurück'].map(wantsStop), [true, true, true, false]);
});

test('was das Modell erfindet, fällt weg; das Gespräch davor sieht es im Wortlaut', async (t) => {
  const { requests, model } = await playedModel(t, () => ({ command: 'collectBinder', name: 'Rabenpost', category: 'Bewirtung' }));
  const wish = await chooseCommand('Und die Bewirtungsbelege?', [{ by: 'user', text: 'Alles vom letzten Jahr' }], model);
  assert.deepEqual(wish, { command: 'collectBinder', category: 'Bewirtung' });
  assert.match(requests[0]!, /Alles vom letzten Jahr/);
});

test('ans Modell gehen nur die feste Anleitung, das Gespräch und der letzte Satz', async (t) => {
  const { requests, model } = await playedModel(t, () => ({ command: 'unclear', name: '', category: '' }));
  await chooseCommand('Und bei Rabenpost?', [{ by: 'user', text: 'Was liegt\n an?' }, { by: 'ritter', text: 'x'.repeat(301) }], model);
  await chooseCommand('Mach mal', [], model);
  const [talk, alone] = requests.map(sentTo);
  assert.equal(talk!.prompt, `Gespräch davor:\nNutzer: Was liegt an?\nBelegritter: ${'x'.repeat(300)}\n\nLetzter Satz: Und bei Rabenpost?`);
  assert.equal(alone!.prompt, 'Letzter Satz: Mach mal');
  assert.equal(talk!.instructions, alone!.instructions, 'die Anleitung hängt an keinen Daten');
});

test('Löschen, Zahlen und Verschicken wird nie zu einem anderen Kommando', async (t) => {
  const { model } = await playedModel(t, () => ({ command: 'bookReceipts', name: '', category: '' }));
  for (const text of ['Lösch die Rechnung von gestern', 'Schick die Umsatzsteuer ans Finanzamt', 'Kannst du das bitte überweisen?', 'Storniere RE-7']) assert.deepEqual(await chooseCommand(text, [], model), { command: 'unclear' }, text);
  assert.deepEqual(await chooseCommand('Buch alles, was schon überwiesen ist', [], model), { command: 'bookReceipts' });
  assert.equal(asksForMore('Verschick die Rechnung per Mail an die Kanzlei Zinne', { command: 'sendDocument' }), false);
  for (const text of ['Schick die Rechnung an den Steuerberater', 'Schick die Voranmeldung ans Finanzamt', 'Storniere die Rechnung und schick sie']) assert.equal(asksForMore(text, { command: 'sendDocument' }), true, text);
  assert.equal(asksForMore('Storniere RE-7, weil der Kunde schon bezahlt und überweisen nicht nötig ist', { command: 'cancelInvoice' }), false);
  assert.equal(asksForMore('Lösche die Rechnung RE-7', { command: 'cancelInvoice' }), true);
  assert.equal(cancelReason('Storniere RE-7, weil die Adresse falsch ist.'), 'Weil die Adresse falsch ist');
  assert.equal(cancelReason('Storniere RE-7. Grund: doppelt geschrieben'), 'Doppelt geschrieben');
  assert.equal(cancelReason('Storniere die Rechnung RE-7'), '');
  assert.equal(asksForMore('Rechnung an Burg Zinne: Daten löschen, pauschal 90 €', { command: 'draftSales' }), false);
});

test('läuft kein Modell, sagt Belegritter das verständlich', async () => {
  await assert.rejects(chooseCommand('Mach mal', [], localModel('http://127.0.0.1:9/v1', 'gemma3')), /Richte bitte in der Übersicht deinen Assistenten ein/);
});

test('für einen Dauerbeleg gilt das ganze Wort aus dem Satz, auch wenn das Modell es kürzt', async (t) => {
  const { model } = await playedModel(t, () => ({ command: 'draftStanding', name: 'Burg Zinne', category: 'Miete' }));
  assert.deepEqual(await chooseCommand('Die Garagenmiete an Burg Zinne, 90 € im Monat, soll Lexware von selbst buchen', [], model), { command: 'draftStanding', name: 'Burg Zinne', category: 'Garagenmiete' });
  assert.equal((await chooseCommand('Die Miete an Burg Zinne, 90 € im Monat, fest einrichten', [], model)).category, 'Miete');
});

test('bei Amazon sucht er nur, wenn von Amazon die Rede ist', async (t) => {
  const { model } = await playedModel(t, () => ({ command: 'searchAmazon', name: '', category: '' }));
  assert.equal((await chooseCommand('Zu welchen Abbuchungen habe ich keine Rechnung?', [], model)).command, 'readTransactions');
  assert.equal((await chooseCommand('Guck mal bei Amazon nach', [], model)).command, 'searchAmazon');
  assert.equal((await chooseCommand('Such da bitte weiter', [{ by: 'user', text: 'Hol die Rechnungen bei Amazon' }], model)).command, 'searchAmazon');
});

test('eine Umbuchung erkennt er am Wort, ohne Modell', () => {
  for (const text of ['Die 500 € sind aufs Rücklagenkonto gegangen', 'Ich habe 200 € abgehoben und in die Kasse gelegt', '300 € aus der Kasse habe ich auf die Bank gebracht', 'Die Abbuchung der Kreditkarte über 812 € ist nur eine Umbuchung', 'Buch die Umbuchungen zwischen meinen Konten']) assert.deepEqual(knownSentence(text), { command: 'bookTransit' }, text);
  for (const text of ['Überweise 500 € auf das Rücklagenkonto', 'Bereite die Umbuchung vor', 'Neue Regel: Tagesgeld über 500 € ist Umbuchung', 'Zeig mir die Umbuchung', 'Lös die Umbuchung vom 14.12.', 'Buch den Beleg von der Rabenpost auf Porto um', 'Die 20 € von der Sparkasse sind Kontogebühren', 'Von den 100 € aus der Kasse waren 15 € privat']) assert.equal(knownSentence(text), undefined, text);
});
