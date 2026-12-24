# Aktionen: was Nutzer erledigen wollen

Stand: 2026-12-23. Grundlage sind öffentliche Projekte rund um Lexware Office. Ihren Code haben wir gelesen, nicht ausgeführt. Die Liste zeigt, was andere gebaut haben; wie oft Nutzer es brauchen, wissen wir nicht.

## Was wir übernehmen wollen

Reihenfolge nach unserer Einschätzung: zuerst, was nur liest und sofort hilft.

| Aktion | So sagt es der Nutzer | Zugang | Freigabe | Vorbild |
|---|---|---|---|---|
| **Bestand prüfen:** doppelte Kontakte, alte Entwürfe, sehr alte offene Rechnungen | *Ist mein Lexware in Ordnung?* | API, nur lesen | keine | [lexware-check][check] |
| **Offene Rechnungen** mit Tagen über der Fälligkeit | *Wer schuldet mir Geld?* | API, nur lesen | keine | [buchhaltungs-skill][bs] |
| **Monatsüberblick und Rücklage** für Steuern, als Schätzung gekennzeichnet | *Wie lief der November? Was muss ich zurücklegen?* | API, nur lesen | keine | [Monatsüberblick][monat], [Rücklage][ruecklage] |
| **Buchungen ohne Beleg finden:** Umsätze, die direkt einer Kategorie zugeordnet sind | *Wo fehlt mir noch ein Beleg?* | Weboberfläche | keine | [Haben][ohne-beleg] |
| **Zahlungserinnerung** als Entwurf | *Erinnere den Kunden an die Rechnung.* | API | vor dem Versand | [buchhaltungs-skill][bs] |
| **Rechnung oder Angebot** aus einem Satz, als Entwurf | *Schreib eine Rechnung über drei Stunden Beratung.* | API | vor dem Festschreiben | [buchhaltungs-skill][bs] |
| **Umsatzsteuer-Voranmeldung** prüfen, dann übermitteln | *Mach die Umsatzsteuer für November fertig.* | Weboberfläche | immer | [Haben][haben] |
| **Belegmappe fürs Finanzamt** zu einer Rückfrage | *Das Finanzamt will alle Bewirtungsbelege sehen.* | API, nur lesen | keine | [Belegmappe][mappe] |

### Was schon geht

Die ersten drei Aktionen stehen in der App unter *Berichte* und laufen auch auf der Kommandozeile. Sie ändern in Lexware nichts. Zahlungserinnerung, Belegmappe sowie Rechnungen und Angebote gibt es nur in der App. Für die Kommandozeile steht der API-Schlüssel in der Datei, die `BELEGRITTER_KEY_FILE` nennt.

| Aufruf | Antwort |
|---|---|
| `npm run auskunft -- bestand` | vermutlich doppelte Kontakte, mehrfach erfasste Eingangsbelege, Entwürfe älter als 30 Tage, ungeprüfte Belege, Offenes mehr als 90 Tage nach Fälligkeit |
| `npm run auskunft -- offen` | offene Rechnungen je Kunde, am längsten überfällige zuerst; laufende Lastschriften zählen nicht |
| `npm run auskunft -- monat 2026-11 30` | Einnahmen, Ausgaben und geschätzte Umsatzsteuer nach Belegdatum; mit dem eigenen Einkommensteuersatz (hier 30 %) auch die geschätzte Rücklage |

- Der Überblick ist eine Schätzung: Umsätze ohne Beleg fehlen, jede gezahlte Umsatzsteuer gilt als abziehbar, und ungeprüfte Belege zählen nicht mit, werden aber genannt.
- Der Schlüssel braucht Leserechte für Belege, Kontakte und Rechnungen. Fehlt eines, antwortet Lexware mit 403: „insufficient scope or insufficient access rights“ ([Referenz: HTTP Status Codes](https://developers.lexware.io/docs/#http-status-codes)).
- Am Testkonto erprobt sind Eingangsbelege, eingetragene Einnahmen, Kontakte sowie festgeschriebene Rechnungen mit ganzer und teilweiser Gutschrift (2026-12-23 und 2026-12-24). Eine voll gutgeschriebene Rechnung stand danach als `paid` in der Belegliste und die Gutschrift als `paidoff`; beide zählen und heben sich auf. **Noch nicht erprobt:** Abschlagsrechnungen, weil die API sie nur lesen kann, und Rechnungen, die in der Weboberfläche storniert wurden.

**Vor der Umsatzsteuer-Meldung.** Unter *Berichte → Monat* steht zu jedem zusammengezählten Monat, was noch zu klären ist. Belegritter liest dafür nur.

- Er nennt ungeprüfte Belege, Belege ohne Datum, eigene Rechnungen im Entwurf und Umsätze ohne Beleg oder Kategorie.
- Kam von einem Lieferanten drei Monate in Folge eine Rechnung und dann keine, nennt er ihn ebenfalls. Nach einem Sammelkontakt sucht er nicht, denn darunter stehen verschiedene Firmen.
- Hat er die Umsätze des Monats nicht oder nicht vollständig gelesen, sagt er das, statt den Monat für erledigt zu halten.
- Ob ein Monat steuerlich vollständig ist, kann er nicht wissen. Er meldet, was er gefunden hat.

**Zahlungserinnerung.** Unter *Berichte → Offene Rechnungen* steht an überfälligen Rechnungen der Knopf *Erinnerung entwerfen*.

- Sie wird in Lexware als Entwurf angelegt: „Dunnings are always created in draft mode and do not need to be finalized.“ ([Referenz: Dunnings](https://developers.lexware.io/docs/#dunnings-endpoint-purpose)) Lesen, ändern und verschicken muss sie der Nutzer dort selbst.
- Sie nennt nur den noch offenen Betrag, ohne Umsatzsteuer, denn die steht schon auf der Rechnung.
- Liegt zu der Rechnung schon eine Erinnerung oder Mahnung, legt Belegritter keine zweite an. Beobachtet am 2026-12-24: Die Rechnung führt sie unter `relatedVouchers` mit dem Typ `dun`. Ohne `totalPrice` lehnte Lexware die Anlage mit 406 ab, obwohl die Referenz das Feld nicht als Pflicht nennt.
- Rechnungen in fremder Währung oder Sprache und Abschlagsrechnungen lässt er aus.

**Rechnung oder Angebot.** Unter *Berichte → Offene Rechnungen* schreibt der Nutzer einen Satz, etwa *Rechnung an die Schmiede Amboss über drei Stunden Beratung zu je 90 €*.

- Den Satz liest ein Modell auf dem Rechner des Nutzers. Kunden und Preise aus Lexware bekommt es nicht zu sehen.
- Kunde, Leistungen und Zahlen müssen im Satz stehen, und jede Zahl des Satzes muss ihren Platz finden. Sagt der Satz bei mehreren Stück nicht, ob der Preis je Stück oder für alle gilt, legt Belegritter nichts an, sondern fragt danach.
- Der Kunde muss in Lexware eindeutig zu finden sein. Kunden mit Rechnungsadresse im Ausland, Rabatte und fremde Währungen lässt er aus.
- Netto oder brutto und die Einstellung *Kleinunternehmer* übernimmt er aus Lexware, wenn der Satz nichts anderes sagt. Ohne Angabe gelten 19 % Umsatzsteuer, das steht in der Vorschau.
- Nach dem Ja zur Vorschau legt er den Entwurf an: „Invoices transmitted via the API are created in draft mode per default.“ ([Referenz: Create an Invoice](https://developers.lexware.io/docs/#invoices-endpoint-create-an-invoice)) Danach liest er ihn zurück und vergleicht die Summe. Datum und Leistungsdatum sind der heutige Tag, ein Angebot gilt 30 Tage. Festschreiben und Verschicken bleibt beim Nutzer.
- Am 2026-12-24 im Testkonto erprobt: Rechnung netto mit 19 % und brutto mit 7 %, Angebot netto. Für die Adresse genügte die Kennung des Kontakts.

**Belegmappe.** Unter *Berichte → Mappe* wählt der Nutzer einen Zeitraum und auf Wunsch eine Kategorie und einen Lieferanten. In Lexware liest Belegritter dafür nur.

- Er legt im Belegordner unter `mappen` einen neuen Ordner an, mit den Dateien aller passenden gebuchten Ausgaben und einer Übersicht als CSV-Tabelle. Beim Hochladen lässt er diesen Ordner aus.
- Steht auf einem Beleg mehr als eine Kategorie, nennt die Übersicht den ganzen Betrag und den Anteil der gesuchten Kategorie. Zusammengezählt wird nur dieser Anteil.
- Fehlt zu einem Beleg eine Datei oder ist einer aus der Zeit noch nicht gebucht, steht das in der App.
- Die Mappe erscheint erst, wenn sie vollständig angelegt ist. Verschickt wird sie nie.
- Jeder gebuchte Beleg des Zeitraums kostet eine Anfrage und jede Datei eine weitere. Im Testkonto dauerte eine Mappe mit 51 Belegen knapp drei Minuten (2026-12-24).
- Belegritter sucht nach der Kategorie, unter der gebucht wurde. Falsch gebuchte Belege fehlen deshalb, und der Nutzer sieht die Mappe vor der Weitergabe durch.

### Umsatzsteuer-Voranmeldung

Lexware Office übermittelt sie selbst: „Für die Umsatzsteuervoranmeldung brauchst du die Buchhaltung, und die gibt es ab Version L.“ ([Funktionsseite][ustva])

**Das Übermitteln lässt sich nicht einfach zurücknehmen:** „damit werden auch alle Buchungen für den ausgewählten Meldezeitraum festgeschrieben“ ([Hilfe][ustva-korrektur]). Eine Korrektur ist möglich, indem man „den betroffenen Zeitraum einfach nochmal übermitteln“ lässt ([Hilfe][ustva-korrektur]). Daraus folgt für Belegritter:

1. Der Nutzen liegt im Prüfen davor: ungeprüfte Belege, Umsätze ohne Beleg, Ausreißer und fehlende Belege des Zeitraums.
2. Danach zeigt er die Zahlen und wartet auf ein ausdrückliches Ja. Diese Freigabe gilt für genau einen Zeitraum und lässt sich nicht als Regel dauerhaft erteilen.
3. Wer die Meldung dem Steuerberater überlässt, sieht die Aktion gar nicht erst.

Im Testkonto wird nie etwas an ein Finanzamt übermittelt.

## Hinweise zur API aus diesen Projekten

Von uns noch nicht nachgestellt:

- „Ein Beleg ohne Statusangabe wird von Lexware **sofort gebucht**“ ([lexware-office-axi][axi]). Belegritter setzt den Status deshalb immer ausdrücklich.
- „Ein bestehender Entwurf lässt sich per API **nicht festschreiben**“ ([lexware-office-axi][axi-entwurf]). Das Festschreiben einer entworfenen Rechnung liefe also über die Weboberfläche.
- Beim Ändern eines Belegs „immer das `files`-Feld mitschicken“, sonst gehen Dateien verloren ([lexware-belege][belege]).

## Für unsere Tests

- **Fremde Testdaten** mit Herkunft und Lizenz: [`testdaten/fremd/QUELLEN.md`](../testdaten/fremd/QUELLEN.md).
- **[XRechnung-Testsuite][xrechnung]** der Koordinierungsstelle für IT-Standards und **[ZUGFeRD-Corpus][corpus]** (beide Apache-2.0): Beispielrechnungen in beiden Formaten. Eine Auswahl liegt in `testdaten/fremd/e-rechnung` und ist die Testgrundlage für E-Rechnungen.
- **[lexware-office-api-mock][mock]** (MIT): ein nachgebauter Lexware-Server, der Daten behält. Damit liefen Tests in CI ohne Konto. Braucht `express`; noch nicht installiert.

[check]: https://github.com/corvek-solutions/lexware-office-skills/blob/d11eb4e8ff3bbf80b94fa7ae059862fcf4e3125a/skills/lexware-check/SKILL.md?plain=1#L21
[belege]: https://github.com/corvek-solutions/lexware-office-skills/blob/d11eb4e8ff3bbf80b94fa7ae059862fcf4e3125a/skills/lexware-belege/SKILL.md
[bs]: https://github.com/neubauerwilli/buchhaltungs-skill/blob/49fe901af51933ffd42a62a951b5ca382b241c6b/README.md?plain=1#L22
[monat]: https://github.com/neubauerwilli/buchhaltungs-skill/blob/49fe901af51933ffd42a62a951b5ca382b241c6b/skills/monats-ueberblick/SKILL.md
[ruecklage]: https://github.com/neubauerwilli/buchhaltungs-skill/blob/49fe901af51933ffd42a62a951b5ca382b241c6b/skills/ruecklagen-skill/SKILL.md
[haben]: https://github.com/Speicherstadt/haben/blob/7bf7a38614a2f1c1286c76e84059a322254d1039/README.md?plain=1#L69
[ohne-beleg]: https://github.com/Speicherstadt/haben/blob/7bf7a38614a2f1c1286c76e84059a322254d1039/docs/lexoffice.md?plain=1#L63
[mappe]: https://github.com/heburger/lexware-scrape-to-euer-tax-report/blob/c72f02ac33209e5ceb2eaf1047d14cd26905f38b/README.md?plain=1#L11
[axi]: https://github.com/jan-nikolov/lexware-office-axi/blob/86bff9e6745701f3ee7f2afbf204bd8c846be4a2/README.md?plain=1#L118
[axi-entwurf]: https://github.com/jan-nikolov/lexware-office-axi/blob/86bff9e6745701f3ee7f2afbf204bd8c846be4a2/README.md?plain=1#L117
[mock]: https://github.com/alexander-zierhut/lexware-office-api-mock/tree/04a4136e6fed6f0c3919791fb010fb6e509cfe02
[xrechnung]: https://github.com/itplr-kosit/xrechnung-testsuite
[corpus]: https://github.com/ZUGFeRD/corpus
[ustva]: https://www.lexware.de/funktionen/umsatzsteuervoranmeldung/
[ustva-korrektur]: https://help.lexware.de/de-form/articles/548020-wie-berichtige-ich-meine-umsatzsteuervoranmeldung
