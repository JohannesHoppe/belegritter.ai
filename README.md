# belegritter.ai

![Der große Held der kleinen Unternehmer: Der Belegritter steht vor dem Bürokratiemonster aus Aktenordnern und Papier.](landing/assets/vorschau.png)

Du versinkst im Zettelchaos und hast keine Lust mehr, Knöpfe zu drücken? Der Belegritter ist dein AI-Harness für Lexware Office (lexoffice). Du sagst in deinen Worten, was zu tun ist, und er erledigt es in deinem Lexware-Konto. Im Zweifel fragt er nach.

**[Zur Webseite](https://belegritter.ai)** | [Ausprobieren](#ausprobieren) | [So ist er gebaut](#so-ist-er-gebaut) | [Dokumentation](docs/README.md)

## Das macht er für dich

- **Belege buchen:** Er liest PDFs, Fotos und E-Rechnungen und wählt die Kategorie nach deinen Regeln. Eine Regel ist ein Satz wie *Rechnungen vom Steuerberater sind Buchführung, ab 1.000 € aber der Jahresabschluss.*
- **Zahlungen zuordnen:** Er sucht zu jedem Umsatz den passenden Beleg und sagt dir, welcher noch fehlt.
- **Ausreißer melden:** Kostet das Telefon plötzlich das Zehnfache, bucht er nicht, sondern fragt dich.
- **Angebote, Rechnungen und Erinnerungen schreiben:** Ein Satz genügt. Verschickt wird erst nach deinem Ja.
- **Mitdenken:** Er kennt Fristen und typische Stolperfallen und nennt die Quelle dazu. Deinen Steuerberater ersetzt er nicht.

![Gespräch mit dem Belegritter: Aus einem Satz ist eine Rechnung entstanden, die auf das Ja des Nutzers wartet. Alle Daten sind erfunden.](docs/bilder/gespraech.png)

## Dein Rechner, deine Burg

- **Er läuft bei dir.** Zugangsdaten, Regeln und Logbuch bleiben auf deinem Rechner. Es gibt keine Telemetrie.
- **Du wählst die KI.** Zur Wahl stehen europäische und amerikanische Anbieter oder ein Modell auf deinem eigenen Rechner. Wechseln kannst du jederzeit.
- **Texterkennung läuft lokal.** Was an die KI geht, steht in [docs/datenschutz.md](docs/datenschutz.md).
- **Du behältst die Kontrolle.** Am Anfang darf er nur ansehen. Jede Buchung steht im Logbuch, und *Stopp* hält ihn an.

## So ist er gebaut

Die KI versteht, was du willst. Gerechnet, geprüft und geklickt wird von festem Code: Jeder Ablauf in Lexware ist genau ein Werkzeug, und die KI drückt nie selbst einen Knopf. So läuft er bei jedem Modell gleich.

| Ordner | Inhalt |
|---|---|
| [`src/`](src) | Kern, Regeln, Assistent, Lexware-Zugang und der Server auf deinem Rechner |
| [`app/`](app) | Oberfläche für Desktop und Handy (Angular) |
| [`desktop/`](desktop) | Programm für macOS, Windows und Linux (Electron) |
| [`vermittler/`](vermittler) | Verbindet Handy und Rechner, Ende zu Ende verschlüsselt |
| [`abo/`](abo) | Prüft das Abo |
| [`test/`](test), [`testdaten/`](testdaten) | Tests und erfundene Betriebe |
| [`landing/`](landing) | Webseite und Design-Handbuch |
| [`scripts/`](scripts) | Helfer für Bau, Prüfungen und Doku |
| [`docs/`](docs/README.md) | Architektur, Entscheidungen und Datenschutz |

Guter Einstieg in die Technik: [Architektur](docs/architektur.md), [warum ein eigener Harness](docs/harness.md) und [alle Werkzeuge des Assistenten](docs/werkzeuge.md). Wie AI-Agenten in diesem Repo arbeiten, steht in [CLAUDE.md](CLAUDE.md).

## Ausprobieren

Im Übungsbetrieb arbeitet der Belegritter mit einer erfundenen Buchhaltung. Ein Lexware-Konto brauchst du dafür nicht. So startest du ihn mit [Node.js 24](https://nodejs.org):

```sh
git clone https://github.com/JohannesHoppe/belegritter.ai.git
cd belegritter.ai
npm ci --ignore-scripts && npm --prefix app ci --ignore-scripts
npm run app:bauen
npm run app
```

Öffne die angezeigte Adresse, wähle *Ausprobieren* und sag, was du machst. Danach suchst du dir eine KI aus; über OpenRouter gibt es auch ein kostenloses Modell. Zum Verknüpfen von Zahlungen braucht es Google Chrome oder Microsoft Edge.

Für deine eigene Buchhaltung brauchst du Lexware Office in der Version XL.

## Lizenz und Beiträge

Der Belegritter steht unter der [GNU Affero General Public License v3.0 oder später](LICENSE). Name, Logo und die gezeichneten Figuren ([docs/figuren.md](docs/figuren.md)) sind nicht mitlizenziert. Die Sätze für Kurtaxe und Bettensteuer (`src/knowledge/guestTaxes.json`) stammen überwiegend von [Keyset, keyset.cloud/kurtaxe](https://keyset.cloud/kurtaxe/), Lizenz [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.de), gekürzt und umgeschrieben.

Beiträge sind willkommen; vor dem ersten Merge unterschreibt jeder Beitragende einmal das Contributor License Agreement in [CONTRIBUTING.md](CONTRIBUTING.md).

Wie du prüfst, dass ein Programm wirklich aus diesem Quellcode stammt, steht in [docs/herkunft.md](docs/herkunft.md).

Der Belegritter ist ein unabhängiges Projekt und steht in keiner Verbindung zu Lexware bzw. der Haufe Group.
