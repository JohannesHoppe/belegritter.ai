import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AboutStore } from '../src/server/aboutStore.ts';
import { referencesOf, referenceTo, sources, withSources } from '../src/knowledge/sources.ts';
import { topics, type Topic } from '../src/knowledge/topics.ts';
import { searchTopics } from '../src/knowledge/search.ts';
import { tips } from '../src/knowledge/tips.ts';
import { guestTaxes, guestTaxesFor, guestTaxOverview } from '../src/knowledge/guestTaxes.ts';
import { trades, tradeText, type Trade } from '../src/knowledge/trades.ts';

test('jedes Thema nennt seine Quellen, und jede Betriebsart bleibt kurz genug für jede Nachricht', () => {
  for (const [name, topic] of Object.entries<Topic>(topics)) {
    assert.ok(topic.sources.length > 0, name);
for (const source of topic.sources) assert.ok(Object.hasOwn(sources, source), `${name}: ${source} fehlt im Quellenverzeichnis`);
    assert.ok(topic.text.length < 900, `${name} ist zu lang`);
  }
  for (const [name, trade] of Object.entries<Trade>(trades)) {
    assert.ok(trade.everyday.length + trade.watch.length < 700, `${name} ist zu lang`);
    // Zahlen und Steuersätze brauchen eine Quelle und stehen deshalb nur in den Themen.
    assert.doesNotMatch(trade.everyday + trade.watch, /\d|%|€/, name);
  }
  assert.equal(tradeText([]), '');
  assert.match(tradeText(['friseur', 'kurse']), /^Betriebsart Friseur.*Trinkgeld.*\nBetriebsart Kurse/);
});

test('jede Quelle hat einen Namen, einen Stand und eine Adresse oder eine Nummer in unserer Wissensdatenbank', () => {
  const used = new Set(Object.values<Topic>(topics).flatMap((t) => t.sources));
  for (const id of Object.keys(sources)) {
    assert.ok(used.has(id), `${id} benutzt niemand`);
    const { label, address, read } = referenceTo(id);
    assert.match(label, /^((?:Art\. \d+ )?§ \d+[a-z]? [A-Z][A-Za-zÜ]+\d?( [IVX]+| 20\d\d)?|Anlage \d UStG|Lexware-Hilfe: .{5,}|Interne Recherche Nr\. [AU]\d+|[A-Z][^:]+: .{5,})$/, id);
    assert.match(read, /^20\d\d-[01]\d-[0-3]\d$/, id);
    if (id.startsWith('intern/')) assert.equal(address, undefined); else assert.match(address ?? '', /^https:\/\/(www\.gesetze-im-internet\.de|help\.lexware\.de|finanzen\.hessen\.de|amtliche-handbuecher\.bundesfinanzministerium\.de|lsth\.bundesfinanzministerium\.de|datenbank\.nwb\.de|lexetius\.com|keyset\.cloud|informationsportal\.de|eur-lex\.europa\.eu|www\.)/, id);
  }
  assert.equal(referenceTo('548227-was-sind-bewirtungskosten').address, 'https://help.lexware.de/de-form/articles/548227-was-sind-bewirtungskosten');
  assert.deepEqual(referenceTo('ustg_1980/__12'), { label: '§ 12 UStG', address: 'https://www.gesetze-im-internet.de/ustg_1980/__12.html', read: sources['ustg_1980/__12']!.read });
  assert.deepEqual(referencesOf(['reise_ausland']).filter((r) => r.form).map((r) => r.address), ['https://app.sv-meldeportal.de/']);
  assert.deepEqual(referencesOf(['anlage_buchung', 'anlage_buchung', 'gibt-es-nicht']).map((r) => r.label.slice(0, 13)), ['Lexware-Hilfe', 'Lexware-Hilfe', 'Interne Reche']);
});

test('kennt diese Fassung eine Betriebsart nicht, bleiben die übrigen Angaben', () => {
  assert.deepEqual(new AboutStore({ own: JSON.stringify({ trades: ['raumfahrt', 'laden'], text: 'Dazu Reparaturen.' }) }).now, { trades: ['laden'], text: 'Dazu Reparaturen.' });
});

test('die Suche findet Themen auch mit Tippfehlern und in Alltagsworten, und erfindet nichts', () => {
  const asked: [string, string][] = [
    ['Warum darf ich die 19 % Mehrwertsteuer auf der Versicherung nicht abziehen?', 'versicherungen'], ['Unterschied Materialeinkauf und Wareneinkauf', 'material_oder_ware'], ['Kann ich das Essen für meine Aushilfe absetzen?', 'personal_essen'], ['Die IHK will Geld von mir, wie buche ich den Beitrag?', 'ihk_beitrag'], ['Ich verdiene dieses Jahr viel weniger, kann ich die Vorauszahlungen senken lassen?', 'vorauszahlung_senken'], ['Wie viel Mehrwertsteuer hat ein Latte mit Hafermilch?', 'essen_steuersatz'], ['Ich hab Brot an die Tafel gespendet, muss ich da was buchen?', 'ware_spenden'], ['Ich nehm mir manchmal Ware für zuhause mit, ist das schlimm?', 'ware_fuer_zuhause'], ['Muss ich für die Stuhlmiete Umsatzsteuer berechnen?', 'stuhlmiete'], ['Waschmaschine absetzen', 'anschaffungen'], ['Eine Kundin will ihr Geld für die Färbung zurück, ich geb es ihr bar', 'kunde_geld_zurueck'], ['Mein Azubi hat Farbe mit seinem eigenen Geld bezahlt, was mach ich damit?', 'auslagen_mitarbeiter'], ['bewirtunsbeleg', 'bewirtung'],
    ['Kann ich meinen Labtop sofort abschreiben?', 'abschreibung'], ['Knöllchen', 'keine_ausgabe'], ['Sofortabschreibung Grenze 800 Euro', 'anschaffungen'], ['Abschreibung Schere Stuhl Friseursalon', 'anschaffungen'], ['Kann ich den Urlaub mit meiner Familie absetzen, wenn ich dort eine andere Bäckerei besuche?', 'reise_gemischt'], ['Ich hänge an die Messe noch drei Tage Urlaub dran, zählt der Flug?', 'reise_gemischt'], ['Logo entworfen, 7 oder 19 Prozent?', 'design_steuersatz'], ['Mein Kunde hat die KSK von meiner Rechnung abgezogen, darf der das?', 'ksk_abzug'], ['Abbuchung von der Künstlersozialkasse, ist mein Beitrag absetzbar?', 'ksk_selbst'], ['Muss ich für den Grafiker, der meinen Flyer macht, etwas an die KSK zahlen?', 'kuenstlersozialabgabe'], ['Mein Jahr läuft echt mies, was kann ich machen damit ich weniger ans Finanzamt zahlen muss?', 'vorauszahlung_senken'], ['Ich hab kaum Aufträge und das Geld wird knapp', 'vorauszahlung_senken'], ['Gewerbesteur ab wann', 'gewerbesteuer'], ['Blumen für eine Kundin', 'geschenke'], ['Rechnung von Google aus Irland', 'leistung_ausland'],
    ['Krankenkasse will Nachzahlung', 'krankenkasse_selbst'], ['zu viel Umsatz als Kleingewerbe', 'kleinunternehmer_wechsel'], ['muss ich Steuern zurücklegen', 'steuer_ruecklage'], ['10 Tage Regel', 'zehn_tage'], ['Umsatzsteuer beim Elektroauto privat', 'firmenwagen'], ['Ab wann brauche ich eine Registrierkasse?', 'kassenpflicht'], ['Ist die offene Ladenkasse bald verboten?', 'kassenpflicht'], ['Jahreswechsel', 'jahreswechsel'], ['Fehler R010', 'xrechnung_fehler'], ['Steuerberater einladen', 'steuerberater_zugang'],
    ['Kommt mein Steuerbescheid noch mit der Post?', 'steuerbescheid_postfach'], ['Wie lange kann ich gegen den Bescheid Einspruch einlegen?', 'steuerbescheid_postfach'], ['Kann ich das Finanzamt in Raten bezahlen?', 'steuer_stunden'],
    ['Kann ich das Trinkgeld beim Geschäftsessen absetzen?', 'bewirtung'],
    ['Muss ich überhaupt eine Umsatzsteuervoranmeldung abgeben?', 'voranmeldung_wer'], ['Wie buche ich die Einkommensteuervorauszahlung?', 'steuern_buchen'], ['In welche Kategorie gehört die Gewerbesteuer?', 'steuern_buchen'], ['Kann ich die Gewerbesteuer von meinem Privatkonto bezahlen?', 'steuern_privatkonto'], ['Ich habe die Gewerbesteuer vom privaten Konto überwiesen', 'steuern_privatkonto'],
    ['Soll ich eine Statusfeststellung beantragen?', 'scheinselbststaendig'],
    ['Wie prüfe ich die USt-IdNr von meinem Kunden in Österreich?', 'ustid_pruefen'],
    ['Muss ich für das Trinkgeld von meinen Leuten Steuern zahlen?', 'trinkgeld'],
    ['Ich hab 380 Euro bar fürs Heckenschneiden bekommen, brauche ich da eine Rechnung?', 'rechnung_privatkunde'], ['Muss ich einem Privatkunden eine Rechnung schreiben?', 'rechnung_privatkunde'], ['Mein Rasenmäher hat 950 Euro gekostet, kann ich den ganz absetzen?', 'anschaffungen'],
  ];
  for (const [question, topic] of asked) assert.equal(searchTopics(question)[0], topic, question);
  assert.ok(searchTopics('Ich kann die Steuern gerade nicht zahlen').includes('steuer_stunden'), 'es passt so gut wie die Zahlung vor Silvester');
  for (const nonsense of ['Wie wird das Wetter morgen?', 'Rezept für Apfelkuchen', 'warum ist das so', '?']) assert.deepEqual(searchTopics(nonsense), [], nonsense);
  assert.ok(tips.every((t) => t.topic in topics));
  assert.equal(tips.find((t) => t.when.test('Werbung 1.200,00 €'))?.topic, 'kuenstlersozialabgabe');
  assert.equal(tips.find((t) => t.when.test('Übernachtungskosten 89,00 €'))?.topic, undefined, 'ein Hotel in Deutschland braucht keinen Hinweis');
});

test('zu Kurtaxe und Bettensteuer findet er den Ort, auch in einem ganzen Satz', () => {
  const at = (question: string) => guestTaxesFor(question)?.map((t) => `${t.place}: ${t.kind}`);
  assert.deepEqual(at('Kurtaxe Binz'), ['Binz: Kurtaxe']);
  assert.deepEqual(at('Was kostet die Kurabgabe in Prora?'), ['Binz: Kurtaxe'], 'auch unter dem Ortsteil');
  assert.deepEqual(at('Hotel in Berlin, wie hoch ist die Übernachtungssteuer?'), ['Berlin: Bettensteuer']);
  assert.deepEqual(at('Bettensteuer Frankfurt'), ['Frankfurt am Main: Kurtaxe'], 'der Tourismusbeitrag ist ein Beitrag, gefragt wird trotzdem oft nach der Steuer');
  assert.deepEqual(at('Kurtaxe Fulda'), ['Fulda: Kurtaxe'], 'derselbe Beitrag steht nicht zweimal da');
  assert.deepEqual(at('Was ist der Unterschied zwischen Kurtaxe und Bettensteuer?'), []);
  assert.deepEqual(guestTaxOverview('Bettensteuer in Bayern?').Bayern?.bettensteuer, []);
  assert.ok(Object.keys(guestTaxOverview('Wo gibt es Bettensteuer?')).length >= 15);
  assert.ok(JSON.stringify(guestTaxOverview('Wo gibt es Bettensteuer?')).length < 2500);
  assert.deepEqual(at('City Tax Köln'), ['Köln: Bettensteuer']);
  assert.deepEqual(at('Kurtaxe Cuxhaven'), ['Cuxhaven: Kurtaxe', 'Cuxhaven: Bettensteuer'], 'dort gibt es beides');
  assert.deepEqual(at('Kurtaxe Husum'), ['Husum: keine']);
  assert.deepEqual(at('Kurtaxe in Hintertupfingen'), [], 'unbekannt ist nicht dasselbe wie keine');
  assert.equal(at('Hotelrechnung aus Berlin buchen'), undefined);
  for (const [question, place] of [['Kurtaxe Travemünde', 'Lübeck-Travemünde'], ['Kurtaxe in Titisee', 'Titisee-Neustadt'], ['Kurtaxe Garmisch?', 'Garmisch-Partenkirchen'], ['Kurtaxe in Sankt Peter-Ording', 'St. Peter-Ording'], ['Kurtaxe Schönau am Königssee', 'Schönau a. Königssee'], ['Kurtaxe Lübbenau', 'Lübbenau/Spreewald'], ['Kurtaxe Bad Neuenahr', 'Bad Neuenahr-Ahrweiler'], ['Kurtaxe Wyk', 'Wyk auf Föhr'], ['Kurtaxe in Waren', 'Waren (Müritz)'], ['Kurtaxe Waren', 'Waren (Müritz)'], ['Bettensteuer in Essen', 'Essen'], ['Essen: Bettensteuer?', 'Essen']] as const) assert.deepEqual(guestTaxesFor(question)?.map((t) => t.place), [place], question);
  for (const question of ['Wir waren in Hintertupfingen, was ist mit Kurtaxe?', 'Zählt die Kurtaxe zum Essen?', 'Hotel im Norden, Kurtaxe?']) assert.deepEqual(at(question), [], question);
});

test('jeder Ort hat einen Stand, eine Art und einen Satz', () => {
  assert.ok(new Set(guestTaxes.map((t) => t.place)).size > 370);
  for (const t of guestTaxes) {
    assert.match(t.checked, /^20\d\d-[01]\d-[0-3]\d$/, t.place);
    assert.ok(t.kind === 'keine' ? (t.notes ?? []).length > 0 : t.name && t.rates.length > 0 && t.rates.every((r) => /\d|An- und/.test(r) || r.length > 20), t.place);
    assert.ok(JSON.stringify(t).length < 9000, `${t.place} ist zu lang`);
  }
  assert.deepEqual(guestTaxes.filter((t) => t.place === 'Hannover').map((t) => t.kind), ['Bettensteuer']);
});

test('die Quellenzeile wird auch ohne Klammern zu Quellen, alles andere bleibt im Text', () => {
  for (const line of ['[Quelle: material_oder_ware]', 'Quelle: material_oder_ware', 'Quellen: material_oder_ware, bewirtung']) {
    const { text, sources: list = [] } = withSources(`Ware verkaufst du weiter.\n\n${line}`);
    assert.equal(text, 'Ware verkaufst du weiter.', line);
    assert.ok(list.length > 0, line);
  }
  assert.deepEqual(withSources('Die Rechnung bleibt bestehen. Quelle: storno_gast\n\nNimm also ein Storno.').text, 'Die Rechnung bleibt bestehen.\n\nNimm also ein Storno.');
  assert.deepEqual(withSources('Dazu habe ich nichts.\nQuelle: keine'), { text: 'Dazu habe ich nichts.' });
  for (const own of ['Das steht im Brief.\nQuelle: finanzamt', 'Die Quelle: bewirtung steht mitten im Satz und bleibt.']) assert.deepEqual(withSources(own), { text: own });
});

test('zur Statusfeststellung rät er nicht, er warnt vor einem schlechten Ausgang', () => {
  assert.match(topics.scheinselbststaendig.text, /Vorsicht damit: Sie kann gegen euch ausgehen/);
  assert.doesNotMatch(topics.scheinselbststaendig.text, /Gewissheit|am besten im ersten Monat/i);
});
