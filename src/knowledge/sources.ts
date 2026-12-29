import { searchTopics } from './search.ts';
import { topics, type Reference, type Topic } from './topics.ts';

/** Woher ein Thema stammt. `read` ist der Tag, an dem die Quelle zuletzt gelesen und mit dem Text verglichen wurde: Gesetze und Hilfeseiten ändern sich, deshalb steht er bei jeder Antwort dabei. `npm run quellen` meldet, was alt oder verschwunden ist. */
export interface Source { read: string; title?: string }

/** Gesetze stehen mit ihrem Pfad bei gesetze-im-internet.de da, Artikel der Lexware-Hilfe mit ihrer Nummer. `intern/A36` verweist auf unsere eigene Wissensdatenbank, wenn es dazu nichts Öffentliches gibt. */
export const sources: Readonly<Record<string, Source>> = {
  'ao_1977/__89': { read: '2026-12-28' },
  'estg/__10': { read: '2026-12-28' },
  'estg/__19': { read: '2026-12-28' },
  'ksvg/__24': { read: '2026-12-28' },
  'ksvg/__25': { read: '2026-12-28' },
  'ksvg/__27': { read: '2026-12-28' },
  'aufag/__1': { read: '2026-12-28' },
  'aufag/__2': { read: '2026-12-28' },
  'aufag/__9': { read: '2026-12-28' },
  'https://www.kuenstlersozialkasse.de/unternehmen-und-verwerter/faq-unternehmen-und-verwerter': { read: '2026-12-28', title: 'Künstlersozialkasse: Fragen von Unternehmen' },
  'estg/__3b': { read: '2026-12-28' },
  'estg/__40': { read: '2026-12-28' },
  'ustdv_1980/__33': { read: '2026-12-28' },
  'ustdv_1980/__46': { read: '2026-12-29' },
  'ustdv_1980/__48': { read: '2026-12-29' },
  'ustg_1980/__14b': { read: '2026-12-28' },
  'ao_1977/__141': { read: '2026-12-27' },
  'https://www.deutsche-rentenversicherung.de/DRV/DE/Rente/Ausland/Arbeiten-im-Ausland/arbeiten-im-ausland_node.html': { read: '2026-12-28', title: 'Deutsche Rentenversicherung: Arbeiten im Ausland' },
  'https://www.bundesfinanzhof.de/de/presse/pressemeldungen/detail/kein-betriebsausgabenabzug-fuer-buergerliche-kleidung/': { read: '2026-12-28', title: 'Bundesfinanzhof: Kein Betriebsausgabenabzug für bürgerliche Kleidung' },
  'https://www.deutsche-rentenversicherung.de/SharedDocs/FAQ/a1_bescheinigung/a1_bescheinigung_faq_dienstreise': { read: '2026-12-28', title: 'Deutsche Rentenversicherung: A1-Bescheinigung bei Dienstreisen' },
  'https://www.ihk-muenchen.de/magazin/solo-selbststaendige/international/': { read: '2026-12-28', title: 'IHK München: A1-Bescheinigung' },
  'https://www.deutsche-rentenversicherung.de/SharedDocs/Downloads/DE/Fachliteratur_Kommentare_Gesetzestexte/A1-Bescheinigung-kurzfristig.pdf?__blob=publicationFile&v=1': { read: '2026-12-28', title: 'Bundesarbeitsministerium: A1-Bescheinigung bei kurzen Geschäftsreisen (2019)' },
  'https://www.gtai.de/de/trade/eu/recht/reform-a1-2030642': { read: '2026-12-28', title: 'Germany Trade & Invest: Reform der A1-Bescheinigung' },
  'sgb_4/__106': { read: '2026-12-28' },
  'ao_1977/__146a': { read: '2026-12-28' },
  'ao_1977/__146': { read: '2026-12-27' },
  'ao_1977/__108': { read: '2026-12-29' },
  'ao_1977/__152': { read: '2026-12-27' },
  'ao_1977/__240': { read: '2026-12-27' },
  'estg/__11': { read: '2026-12-27' },
  'estg/__12': { read: '2026-12-27' },
  'estg/__18': { read: '2026-12-27' },
  'estg/__3': { read: '2026-12-28' },
  'estg/__32a': { read: '2026-12-28' },
  'estg/__35': { read: '2026-12-27' },
  'estg/__37': { read: '2026-12-27' },
  'estg/__4': { read: '2026-12-28' },
  'estg/__6': { read: '2026-12-28' },
  'estg/__7': { read: '2026-12-27' },
  'estg/__7g': { read: '2026-12-28' },
  'estg/__8': { read: '2026-12-27' },
  'estg/__9': { read: '2026-12-27' },
  'gewstg/__11': { read: '2026-12-27' },
  'gewstg/__19': { read: '2026-12-27' },
  'gewstg/__2': { read: '2026-12-27' },
  'sgb_5/__10': { read: '2026-12-27' },
  'sgb_5/__240': { read: '2026-12-27' },
  'sgb_5/__5': { read: '2026-12-27' },
  'sgb_6/__190a': { read: '2026-12-27' },
  'sgb_6/__2': { read: '2026-12-27' },
  'sgb_6/__6': { read: '2026-12-27' },
  'ustg_1980/__10': { read: '2026-12-28' },
  'ustg_1980/__12': { read: '2026-12-27' },
  'ustg_1980/__13': { read: '2026-12-28' },
  'ustg_1980/__13b': { read: '2026-12-27' },
  'ustg_1980/__14': { read: '2026-12-28' },
  'ustg_1980/__14c': { read: '2026-12-27' },
  'ustg_1980/__15': { read: '2026-12-28' },
  'ustg_1980/__15a': { read: '2026-12-27' },
  'ustg_1980/__16': { read: '2026-12-27' },
  'ustg_1980/__17': { read: '2026-12-27' },
  'ustg_1980/__18': { read: '2026-12-27' },
  'ustg_1980/__18j': { read: '2026-12-27' },
  'ustg_1980/__19': { read: '2026-12-27' },
  'ustg_1980/__1a': { read: '2026-12-27' },
  'ustg_1980/__25a': { read: '2026-12-27' },
  'ustg_1980/__27': { read: '2026-12-28' },
  'ustg_1980/__3': { read: '2026-12-29' },
  'de_v/__8': { read: '2026-12-29' },
  'bgb/__622': { read: '2026-12-29' },
  'bgb/__623': { read: '2026-12-29' },
  'burlg/__7': { read: '2026-12-29' },
  'gewo/__109': { read: '2026-12-29' },
  'ustg_1980/__3a': { read: '2026-12-27' },
  'ustg_1980/__4': { read: '2026-12-27' },
  'versstg/__6': { read: '2026-12-27' },
  '547908-gwg-oder-abschreibungspflichtig': { read: '2026-12-26', title: 'GWG oder abschreibungspflichtig?' },
  '547918-geschenke-an-geschaftspartner-innen-und-kund-innen': { read: '2026-12-26', title: 'Geschenke an Geschäftspartner:innen und Kund:innen' },
  '547923-checkliste-zum-jahreswechsel-2026-27-fur-deine-buchhaltung': { read: '2026-12-26', title: 'Checkliste zum Jahreswechsel 2026/27 für deine Buchhaltung' },
  '547932-wie-buche-ich-gutscheine': { read: '2026-12-26', title: 'Wie buche ich Gutscheine?' },
  '547961-lexware-office-paypal-umsatze-zuordnen': { read: '2026-12-26', title: 'Lexware Office: PayPal-Umsätze zuordnen' },
  '547980-geleistete-anzahlungen': { read: '2026-12-26', title: 'Geleistete Anzahlungen' },
  '548117-verbuchung-von-lieferantenbelegen-mit-auslandischem-steuersatz': { read: '2026-12-26', title: 'Verbuchung von Lieferantenbelegen mit ausländischem Steuersatz' },
  '548146-geringwertige-wirtschaftsguter-gwg': { read: '2026-12-26', title: 'Geringwertige Wirtschaftsgüter (GWG)' },
  '548150-mein-unternehmen-ist-umsatzsteuerbefreit-kann-ich-die-anwendung-trotzdem-nutzen': { read: '2026-12-26', title: 'Mein Unternehmen ist umsatzsteuerbefreit. Kann ich die Anwendung trotzdem nutzen?' },
  '548165-festschreibung-richtig-gemacht': { read: '2026-12-26', title: 'Festschreibung richtig gemacht' },
  '548179-zahlungsbedingungen-und-skonto-in-lexware-office-hinterlegen': { read: '2026-12-26', title: 'Zahlungsbedingungen und Skonto in Lexware Office hinterlegen' },
  '548188-provisionsabrechnung': { read: '2026-12-26', title: 'Provisionsabrechnung' },
  '548191-preise-auf-belegen-brutto-netto-oder-umsatzsteuerfreie-rechnungen': { read: '2026-12-26', title: 'Preise auf Belegen: Brutto-, Netto- oder umsatzsteuerfreie Rechnungen' },
  '548200-rechnungen-und-entwurfe-in-lexware-office-loschen': { read: '2026-12-26', title: 'Rechnungen und Entwürfe in Lexware Office löschen' },
  '548207-wie-erfasse-ich-bewirtungskosten-als-ausgabe': { read: '2026-12-26', title: 'Wie erfasse ich Bewirtungskosten als Ausgabe?' },
  '548212-wie-erfasse-ich-bauleistungen-13b-als-einnahme': { read: '2026-12-26', title: 'Wie erfasse ich Bauleistungen §13b als Einnahme?' },
  '548213-der-innergemeinschaftliche-erwerb': { read: '2026-12-26', title: 'Der innergemeinschaftliche Erwerb' },
  '548214-wie-erfasse-ich-bauleistungen-13b-als-ausgabe': { read: '2026-12-26', title: 'Wie erfasse ich Bauleistungen §13b als Ausgabe?' },
  '548215-wie-erfasse-ich-fremdleistungen-13b-in-der-eu-als-ausgabe': { read: '2026-12-26', title: 'Wie erfasse ich Fremdleistungen §13b in der EU als Ausgabe?' },
  '548221-prozentmethode-oder-fahrtenbuch-bei-der-privaten-fahrzeugnutzung': { read: '2026-12-26', title: 'Prozentmethode oder Fahrtenbuch bei der privaten Fahrzeugnutzung?' },
  '548227-was-sind-bewirtungskosten': { read: '2026-12-26', title: 'Was sind Bewirtungskosten?' },
  '548232-was-ist-eine-bauleistung-13b': { read: '2026-12-26', title: 'Was ist eine Bauleistung §13b?' },
  '548234-was-sind-fremdleistungen-13b-ausserhalb-der-eu-drittland': { read: '2026-12-26', title: 'Was sind Fremdleistungen §13b außerhalb der EU (Drittland)?' },
  '548241-saldenvortrag-fur-bestandskonten': { read: '2026-12-26', title: 'Saldenvortrag für Bestandskonten' },
  '548245-was-ist-eine-abschlagsrechnung': { read: '2026-12-26', title: 'Was ist eine Abschlagsrechnung?' },
  '548278-kleinunternehmerregelung': { read: '2026-12-26', title: 'Kleinunternehmerregelung' },
  '548279-10-tage-regelung-bei-eur': { read: '2026-12-26', title: '10-Tage-Regelung bei EÜR' },
  '548344-die-grossten-buchhaltungs-irrtumer': { read: '2026-12-26', title: 'Die größten Buchhaltungs-Irrtümer' },
  '548346-wie-erfasse-ich-eine-erstattung': { read: '2026-12-26', title: 'Wie erfasse ich eine Erstattung?' },
  '548402-verpflegungsmehraufwand': { read: '2026-12-26', title: 'Verpflegungsmehraufwand' },
  '548511-one-stop-shop-verfahren-oss-uberblick-fur-umsatze-an-privatpersonen-im-eu-ausland': { read: '2026-12-26', title: 'One-Stop-Shop-Verfahren (OSS): Überblick für Umsätze an Privatpersonen im EU-Ausland' },
  '548554-differenzbesteuerung': { read: '2026-12-26', title: 'Differenzbesteuerung' },
  '548601-steuerberater-zugang-fur-deinen-account-einrichten': { read: '2026-12-26', title: 'Steuerberater-Zugang für deinen Account einrichten' },
  '548642-wie-erfasse-ich-eine-anlage-mit-bezug-zu-einem-beleg': { read: '2026-12-26', title: 'Wie erfasse ich eine Anlage mit Bezug zu einem Beleg?' },
  '548663-fahrtkosten-mit-dem-privaten-fahrzeug-buchen': { read: '2026-12-26', title: 'Fahrtkosten mit dem privaten Fahrzeug buchen' },
  '548673-wie-erfasse-ich-mein-darlehen-kredit-und-die-dazugehorige-tilgung': { read: '2026-12-26', title: 'Wie erfasse ich mein Darlehen/Kredit und die dazugehörige Tilgung?' },
  '548680-jahreswechsel-so-gehst-du-mit-rechnungsnummern-richtig-um': { read: '2026-12-26', title: 'Jahreswechsel: So gehst du mit Rechnungsnummern richtig um' },
  '548684-jahreswechsel-vs-jahresabschluss': { read: '2026-12-26', title: 'Jahreswechsel vs. Jahresabschluss' },
  '548698-hast-du-die-umsatzgrenze-fur-die-kleinunternehmerregelung-uberschritten': { read: '2026-12-26', title: 'Hast du die Umsatzgrenze für die Kleinunternehmerregelung überschritten?' },
  '548767-sofortabschreibung-bei-computer-und-zubehor': { read: '2026-12-26', title: 'Sofortabschreibung bei Computer und Zubehör' },
  '548776-wie-berichtige-ich-einen-beleg': { read: '2026-12-26', title: 'Wie berichtige ich einen Beleg?' },
  '548777-wie-buche-ich-meine-personalkosten-in-lexware-office': { read: '2026-12-26', title: 'Wie buche ich meine Personalkosten in Lexware Office?' },
  '548823-wie-wechsele-ich-die-abschreibungsmethode': { read: '2026-12-26', title: 'Wie wechsele ich die Abschreibungsmethode?' },
  '548862-eine-uberweisung-beim-erfassen-eines-belegs-vorbereiten-oder-direkt-ubermitteln': { read: '2026-12-26', title: 'Eine Überweisung beim Erfassen eines Belegs vorbereiten – oder direkt übermitteln' },
  '548869-uneinbringliche-forderungen-ausbuchen': { read: '2026-12-26', title: 'Uneinbringliche Forderungen ausbuchen' },
  '548900-zuordnungsvorschlage-fur-deine-bankumsatze': { read: '2026-12-26', title: 'Zuordnungsvorschläge für deine Bankumsätze' },
  '548916-auszahlungen-von-zahlungsdienstleistern-verbuchen-stripe-ebay-etsy-mollie-amazon-etc': { read: '2026-12-26', title: 'Auszahlungen von Zahlungsdienstleistern verbuchen (Stripe, eBay, Etsy, Mollie, Amazon etc.)' },
  '548933-saldenvortrag-fur-bankkonten-erfassen': { read: '2026-12-26', title: 'Saldenvortrag für Bankkonten erfassen' },
  '601480-registrierkasse-kassentagesabschluss-buchen-inklusive-kartenzahlungen-und-trinkgeld': { read: '2026-12-26', title: 'Registrierkasse: Kassentagesabschluss buchen (inklusive Kartenzahlungen und Trinkgeld)' },
  '661465-eine-schlussrechnung-in-lexware-office-erstellen-und-abschlage-verrechnen': { read: '2026-12-26', title: 'Eine Schlussrechnung in Lexware Office erstellen und Abschläge verrechnen' },
  '873365-das-richtige-buchungskonto-finden-per-kategorie-oder-stichwort': { read: '2026-12-26', title: 'Das richtige Buchungskonto finden – per Kategorie oder Stichwort' },
  '880193-haufige-fragen-zum-steuerberater-zugang': { read: '2026-12-26', title: 'Häufige Fragen zum Steuerberater-Zugang' },
  '884601-e-rechnung-2027-was-du-jetzt-tun-musst': { read: '2026-12-26', title: 'E-Rechnung 2027: Was du jetzt tun musst' },
  '886545-wann-brauchst-du-keine-e-rechnung-ausnahmen-von-der-e-rechnungspflicht': { read: '2026-12-26', title: 'Wann brauchst du keine E-Rechnung? Ausnahmen von der E-Rechnungspflicht' },
  '930554-stripe-verrechnungskonto-online-zahlungen-in-lexware-office-zuordnen': { read: '2026-12-26', title: 'Stripe Verrechnungskonto: Online-Zahlungen in Lexware Office zuordnen' },
  'https://finanzen.hessen.de/sites/finanzen.hessen.de/files/2026-04/steuerwegweiser_fuer_existenzgruender-stand_april_2026.pdf': { read: '2026-12-27', title: 'Finanzministerium Hessen: Steuerwegweiser für Existenzgründer' },
  'https://www.bundesgesundheitsministerium.de/beitraege': { read: '2026-12-27', title: 'Bundesgesundheitsministerium: Beiträge' },
  'https://www.ihk.de/chemnitz/recht-und-steuern/rechtsinformationen/arbeits-und-sozialrecht/rentenversicherungspflicht-arbeitnehmeraehnlicher-selbstaendiger-5369162': { read: '2026-12-27', title: 'IHK Chemnitz: Rentenversicherungspflicht arbeitnehmerähnlicher Selbstständiger' },
  'https://www.lexware.de/wissen/buchhaltung-finanzen/nachtraegliche-steuervorauszahlung/': { read: '2026-12-27', title: 'Lexware: Nachträgliche Steuervorauszahlung' },
  'https://www.lexware.de/wissen/gruendung/steuerfehler-diese-fehler-kommen-dich-teuer-zu-stehen/': { read: '2026-12-27', title: 'Lexware: Teure Steuerfehler' },
  'https://www.verbraucherzentrale.de/wissen/gesundheit-pflege/krankenversicherung/freiwillig-versichert-in-der-gesetzlichen-krankenkasse-das-muessen-sie-wissen-83661': { read: '2026-12-27', title: 'Verbraucherzentrale: Freiwillig versichert in der gesetzlichen Krankenkasse' },
  'https://keyset.cloud/kurtaxe/': { read: '2026-12-28', title: 'Keyset, keyset.cloud/kurtaxe: Satzungen je Ort' },
  'https://www.bundesverfassungsgericht.de/SharedDocs/Pressemitteilungen/DE/2022/bvg22-040.html': { read: '2026-12-28', title: 'Bundesverfassungsgericht: Übernachtungsteuer' },
  'https://www.gesetze-bayern.de/Content/Document/BayKAG-3': { read: '2026-12-28', title: 'Bayern: Art. 3 Kommunalabgabengesetz' },
  'https://www.rv.hessenrecht.hessen.de/perma?j=KAG_HE_!_13': { read: '2026-12-28', title: 'Hessen: § 13 Gesetz über kommunale Abgaben' },
  'https://www.steuerzahler.de/fileadmin/user_upload/Kommunaldatenbank/2026/Bettensteuer/Anhang_-_Bettensteuer.pdf': { read: '2026-12-28', title: 'Bund der Steuerzahler: Bettensteuer 2026' },
  'https://datenbank.nwb.de/Dokument/378652_15___2/': { read: '2026-12-29', title: 'Umsatzsteuer-Anwendungserlass, Abschnitt 15.2: Vorsteuerabzug' },
  'ustg_1980/anlage_2': { read: '2026-12-29' },
  'https://datenbank.nwb.de/Dokument/378652_12___16/': { read: '2026-12-29', title: 'Umsatzsteuer-Anwendungserlass, Abschnitt 12.16: Kurzfristige Vermietung' },
  '548924-doppelzahlung-von-belegen': { read: '2026-12-29', title: 'Doppelzahlung von Belegen' },
  '831839-leasing-in-der-buchhaltung-wem-gehort-dein-leasinggegenstand-steuerlich': { read: '2026-12-29', title: 'Leasing in der Buchhaltung' },
  'intern/A15': { read: '2026-12-27' },
  'intern/A36': { read: '2026-12-27' },
  'intern/A49': { read: '2026-12-27' },
  'intern/A58': { read: '2026-12-27' },
  'intern/U23': { read: '2026-12-27' },
  'intern/U24': { read: '2026-12-27' },
  'intern/U3': { read: '2026-12-27' },
  '548006-umgang-mit-fehlermeldungen-bei-der-ubertragung-von-xrechnungen': { read: '2026-12-26', title: 'Umgang mit Fehlermeldungen bei der Übertragung von XRechnungen' },
};

const laws: Record<string, string> = { ao_1977: 'AO', aufag: 'AAG', bgb: 'BGB', burlg: 'BUrlG', de_v: 'DEÜV', estg: 'EStG', gewo: 'GewO', gewstg: 'GewStG', ksvg: 'KSVG', sgb_4: 'SGB IV', sgb_5: 'SGB V', sgb_6: 'SGB VI', ustdv_1980: 'UStDV', ustg_1980: 'UStG', versstg: 'VersStG' };
const kindOf = (id: string) => id.startsWith('intern/') ? 'own' : id.startsWith('https://') ? 'page' : /^\d/.test(id) ? 'help' : 'law';
/** Am meisten zählt das Gesetz, dann Lexware selbst, dann andere öffentliche Seiten. */
const order = ['law', 'help', 'page', 'own'];

export function referenceTo(id: string): Reference {
  const { read, title = '' } = sources[id]!, [law = '', part = ''] = id.split('/');
  switch (kindOf(id)) {
    case 'law': return { label: `${part.startsWith('anlage_') ? `Anlage ${part.slice(7)}` : `§ ${part.replace(/^_+/, '')}`} ${laws[law]}`, address: `https://www.gesetze-im-internet.de/${id}.html`, read };
    case 'help': return { label: `Lexware-Hilfe: ${title}`, address: `https://help.lexware.de/de-form/articles/${id}`, read };
    case 'page': return { label: title, address: id, read };
    default: return { label: `Interne Recherche Nr. ${part}`, read };
  }
}

/** Die Quellen dieser Themen, jede einmal, die wichtigsten zuerst. Davor steht, wo man etwas gleich beantragt. */
export function referencesOf(names: readonly string[]): Reference[] {
  const known = [...new Set(names)].flatMap((name) => Object.hasOwn(topics, name) ? [(topics as Record<string, Topic>)[name]!] : []);
  const all = new Set(known.flatMap((t) => t.sources));
  return [...known.flatMap((t) => t.form ?? []), ...[...all].sort((a, b) => order.indexOf(kindOf(a)) - order.indexOf(kindOf(b))).map(referenceTo)];
}

/** Der Assistent nennt am Ende seiner Antwort nur die Kennungen der Themen, etwa `[Quelle: bewirtung]`. Welche Adressen dazugehören, weiß allein der Code, denn Modelle erfinden sie. Vergisst er es, gilt `found`, das beste Ergebnis seiner Suche, aber nur, wenn die Antwort davon handelt. Fremde Quellen unter einer Antwort verunsichern mehr als keine. */
export function withSources(answer: string, found?: string): { text: string; sources?: Reference[] } {
  // Kleine Modelle lassen in der letzten Zeile manchmal die Klammern weg. Als Quelle gilt sie nur, wenn lauter Kennungen darin stehen.
  answer = answer.replace(/(^|\n)[ \t]*Quellen?:[ \t]*([a-z_]+(?:[ \t]*[,;][ \t]*[a-z_]+)*)\s*$/i, (line, before: string, names: string) => names.split(/[,;]/).every((n) => n.trim() === 'keine' || Object.hasOwn(topics, n.trim())) ? `${before}[Quelle: ${names}]` : line);
  const marks = [...answer.matchAll(/\[Quellen?:([^\]]*)\]/gi)];
  const named = marks.length > 0 ? marks.flatMap((m) => m[1]!.split(/[,;]/).map((name) => name.trim())) : found && searchTopics(answer).some((name) => name === found) ? [found] : [];
  const list = referencesOf(named);
  return { text: answer.replace(/[ \t]*\[Quellen?:[^\]]*\]/gi, '').trim(), ...(list.length > 0 ? { sources: list } : {}) };
}
