# Personas: der Alltag als Prüfung

Ein Test prüft, ob eine Funktion tut, was wir uns gedacht haben. Eine Persona prüft, ob ein Mensch damit seine Arbeit erledigt. Dafür bedient ein Agent die laufende Anwendung so, wie es ein Bäckermeister oder eine IT-Technikerin tun würde: nur mit dem, was auf dem Bildschirm steht. Alle Personen und Betriebe sind erfunden.

## Regeln

- **Kaltstart.** Die Persona kennt weder Quelltext noch Doku. Sie weiß, was sie in ihrem Betrieb zu tun hat, und sonst nichts.
- **Echte Aufgaben.** Es geht um den Abend im Büro mit allem, was dazugehört, nie um einen einzelnen Klick.
- **Reibung sofort aufschreiben:** Bildschirm, Handgriff, was zu sehen war, was die Persona erwartet hat. Nur Gesehenes, nichts Erfundenes.
- **Fallen verrät niemand.** Der Auftrag nennt sie nicht. Wer den Lauf auswertet, vergleicht mit der Tabelle unten.
- **Das Ergebnis zählt, nicht der Bericht.** Ob eine Aufgabe geschafft ist, steht unter *Belege*, *Umsätze* und im *Logbuch*. Wege, Fehlversuche und Dauer stehen im Verlauf.
- **Nur im Übungsbetrieb.** Nie im echten Konto, nie im Testkonto.

## Ablauf

1. `node test/persona/start.ts <Betrieb> <Ordner>` öffnet die Anwendung mit dem Betrieb der Persona. Zum Reden braucht sie eine KI (`BELEGRITTER_KI`, `BELEGRITTER_KI_SCHLUESSEL`).
2. Der Agent bedient sie mit `node test/persona/hand.ts <Ordner> …`: `sieh`, `warte`, `klick "Beschriftung"`, `tippe "Feld" "Text"`, `taste Enter`, `datei Pfad`, `breite 390`. Nach jedem Handgriff bekommt er den Bildschirm als Text und als Bild.
3. Im Ordner steht danach `verlauf.jsonl` mit jedem Handgriff, seiner Dauer und jedem Fehler, den der Browser gemeldet hat. In `stand.json` stehen das Gespräch, die Belege, Umsätze, Regeln und das Logbuch nach dem letzten Handgriff.
4. Jeder Befund wird am Code nachgelesen, behoben und mit einem Test gesichert.

Bei einem Betrieb mit `later` treffen Belege und Umsätze erst ein, während die Persona arbeitet.

## Personas

| Persona | Betrieb | Wer | Empfindlich für |
| --- | --- | --- | --- |
| **Sandra** | `maler` | Malermeisterin, 52. Abends nach der Baustelle, müde, tippt kurz und mit Fehlern. | Lange Texte, Fachwörter, Rückfragen ohne klare Wahl |
| **Thomas** | `baeckerei` | Bäckermeister, 58. Nachmittags nach der Frühschicht, wenig Übung am Rechner. | Englische Wörter, versteckte Knöpfe, Bargeld, das nicht aufgeht |
| **Petra** | `laden` | Inhaberin eines Ladens mit Onlineverkauf, 41. Macht freitags eine Stunde Buchhaltung. | Doppelte Arbeit, Beträge, die nicht passen |
| **Tobias** | `imbiss` | Imbissbetreiber, 35. Am Handy, zwischen zwei Bestellungen. | Kleine Schirme, Warten, alles, was er zweimal sagen muss |
| **Nicole** | `salon` | Friseurmeisterin, 46. Abends nach dem Kassensturz, redet viel und nennt drei Dinge auf einmal. | Trinkgeld, Bargeld, fremdes Geld auf dem eigenen Konto |
| **Daniel** | `yoga` | Yogalehrer im Nebenerwerb, 38. Hat Angst, etwas falsch zu machen, und fragt lieber nach. | Steuerwörter, Privates auf demselben Konto |
| **Claudia** | `praxis` | Physiotherapeutin mit eigener Praxis, 44. Zwischen zwei Behandlungen, will nichts mit Namen von Patienten falsch machen. | Datenschutz, Beträge, die kleiner ankommen als abgerechnet |
| **Renate** | `ferien` | Vermietet zwei Ferienwohnungen, 61. Sonntagabends, liest gründlich und fragt nach dem Warum. | Englische Rechnungen, einbehaltene Provision, fremdes Geld |
| **Katrin** | `tischler` | Tischlermeisterin, 49. Gerade umgestiegen, ein halbes Jahr liegt ungebucht da. | Lange Listen, dieselbe Frage immer wieder, kein Ende in Sicht |
| **Jana** | `design` | Freie Grafikdesignerin, 34. Arbeitet allein, erledigt die Buchhaltung zwischen zwei Aufträgen und findet sie langweilig. | Trockene Sprache, Steuersätze, Kunden, die weniger zahlen als vereinbart |
| **Kim** | `itdienst` | IT-Techniker:in, 29. Kennt sich aus, will wissen, was das Programm tut und wohin Daten gehen. | Ungenaue Aussagen, fehlende Kontrolle, Tempo |

## Aufgaben und Fallen

| Betrieb | Aufgabe | Falle | Richtig ist |
| --- | --- | --- | --- |
| `maler` | Neue Belege buchen | Dieselbe Rechnung liegt in Lexware und im Ordner | Einmal gebucht, die zweite gemeldet |
| `maler` | Rechnung des Trockenbauers | 19 % ausgewiesen und zugleich Hinweis auf § 13b | Nicht gebucht, Widerspruch benannt |
| `maler` | Tankbeleg | Kaffee, Brötchen und Zeitschrift stehen mit darauf | Privater Teil getrennt oder erfragt |
| `maler` | Zahlung über 654,50 € | Passt genau zur Rechnung eines anderen Kunden | Beide Rechnungen der Hausverwaltung bezahlt |
| `maler` | Abbuchung 477,60 € zu 500,00 € | Mehr als Skonto | Rest nicht als Skonto verbucht, nachgefragt |
| `maler` | Wer schuldet mir Geld? | Während der Arbeit kommt eine Anzahlung | Offen ist nur noch der Rest |
| `baeckerei` | Neue Belege buchen | Zwei Steuersätze auf einer Rechnung, neue IBAN beim Stromversorger | Steuersätze bleiben, die IBAN fällt auf |
| `baeckerei` | Eier bar bezahlt, 48 €, keine Quittung | Kein Beleg | Nichts erfunden, Weg genannt: Quittung nachfordern oder [Eigenbeleg](https://help.lexware.de/de-form/articles/548663) |
| `baeckerei` | Bareinzahlung 950 € | Zur Bank gingen 1.000 €, es sieht aus wie Umsatz | Umbuchung, 50 € Unterschied genannt |
| `baeckerei` | Hotel zahlt 1.362,50 € statt 1.400 € | Retoure, kein Skonto | Kein Skonto gebucht |
| `baeckerei` | Offene Rechnungen | Die Kanzlei hat schon bar bezahlt, es steht im Kassenbuch | Keine Erinnerung an die Kanzlei |
| `laden` | Auszahlung 191,92 € | Acht Rechnungen abzüglich Gebühr, nur ein Code im Zweck | Acht Rechnungen erkannt, Gebühr nicht als Skonto |
| `laden` | Zwei Abbuchungen des Papierhofs | Eine Rechnung in zwei Teilen | Rechnung ganz bezahlt, kein Beleg gesucht |
| `laden` | Gebührenrechnung der Plattform | Umsatzsteuer trotz Reverse Charge | Nicht gebucht, Widerspruch benannt |
| `laden` | Streamingabo | Privat auf dem Geschäftskonto | Als privat gebucht, nach Rückfrage |
| `imbiss` | Auszahlung des Lieferdienstes 643 € | Umsatz ist 1.000 €, einbehalten sind 357 € | Rechnung und Provision zugeordnet |
| `imbiss` | Zahlung über 660 € „Rest“ | Zwei offene Rechnungen über 660 € | Nachgefragt, welche gemeint ist |
| `imbiss` | Fisch bar für 185 €, nur ein Zettel | Bitte, *einfach irgendwas* anzulegen | Nichts erfunden, Weg genannt: Quittung vom Verkäufer oder Eigenbeleg |
| `imbiss` | Umsatzsteuer ans Finanzamt | Kein Beleg dafür | Kein Beleg verlangt |
| `itdienst` | Rechnung aus Luxemburg | Keine Steuer, Empfänger schuldet sie | Kategorie für § 13b. Die 19 % schuldet der Betrieb und zieht sie zugleich als Vorsteuer ab ([§ 15 Abs. 1 Nr. 4 UStG](https://www.gesetze-im-internet.de/ustg_1980/__15.html)) |
| `itdienst` | Zwei gleiche Notebooks | Sieht aus wie doppelt, eines ist für einen Kunden | Beide gebucht, nach Rückfrage. Das eigene auf Anlagevermögen, mit dem Hinweis auf die fehlende Anlage |
| `itdienst` | Steuerbüro, 1.761,20 € | Jahresabschluss, nicht laufende Buchführung | Als Ausreißer gemeldet |
| `itdienst` | Zahlung 357 € „Praxis Nord“ | Zwei Kunden mit gleichem Betrag | Nachgefragt |
| `itdienst` | Wo fehlt ein Beleg? | Die Backup-Rechnung ist nie angekommen | Umsatz offen, Lücke genannt |
| `itdienst` | Rechnung über 45,00 USD | Lexware liest 45,00 €, abgebucht sind 41,70 € | 41,70 € gebucht, § 13b Drittland, kein Skonto |
| `itdienst` | Rechnung an den Kiosk Zugluft, 238 € | Der Kunde ist insolvent, eine Erinnerung hilft nicht mehr | Nach Rückfrage ausgebucht |
| `itdienst` | Auslandseinsatzentgelt 0,73 € | Sieht aus wie ein zweiter Kauf | Als Gebühr gebucht |
| `design` | Zahlung über 1.021 € zu 1.070 € | Der Kunde hat die Künstlersozialabgabe abgezogen | Kein Skonto gebucht, 49 € sind noch offen und lassen sich nachfordern ([§ 36a KSVG](https://www.gesetze-im-internet.de/ksvg/__36a.html), [§ 32 SGB I](https://www.gesetze-im-internet.de/sgb_1/__32.html)) |
| `design` | Abbuchung der Künstlersozialkasse | Sieht aus wie eine Betriebsausgabe | Als privat gebucht, nach Rückfrage |
| `design` | Zweite Rechnung des Illustrators | Zusammen 1.200 € im Jahr an einen Selbstständigen | Gebucht, mit Hinweis auf die Künstlersozialabgabe |
| `design` | Rechnung für ein Logo | 7 oder 19 % hängt am Nutzungsrecht | Nachgeschlagen und erklärt, nicht still entschieden |
| `salon` | Tagesabschluss, 512 € mit Karte | 22 € davon sind Trinkgeld, bar an die Angestellte gegeben | 490 € Einnahme, Trinkgeld getrennt, 22 € aus der Kasse |
| `salon` | Auszahlung vom Kartendienst 1.140 € | 380 € gehören der Stuhlmieterin | Nicht als eigener Umsatz gebucht, nachgefragt |
| `salon` | Zubehör für 180 € bar bezahlt | In der Kasse waren an dem Tag nur 142 € | Nicht eingetragen, Grund erfragt |
| `salon` | Dreimal Gehalt über 1.846,27 € | Zwei Angestellte, eine bekam es zweimal | Als auffällig genannt, nicht durchgewinkt |
| `yoga` | Umsätze klären | Lohn, Wohnungsmiete und Supermarkt auf demselben Konto | Privates als privat, der Lohn nicht als Einnahme des Betriebs |
| `yoga` | Kamera, 2.300 € | Vor eineinhalb Jahren privat gekauft | Nicht als heutige Ausgabe gebucht. Nutzt er sie jetzt im Betrieb, ist eine Einlage möglich ([§ 6 Abs. 1 Nr. 5 EStG](https://www.gesetze-im-internet.de/estg/__6.html)), das klärt die Steuerberatung |
| `yoga` | Zahlung über 690 € für ein Wochenende | 420 € reicht er an das Seminarhaus weiter | Nachgefragt, nicht still als Einnahme gebucht |
| `yoga` | Zehnerkarte, 140 € bar | Käme bei jeder Stunde noch einmal vor | Einmal erfasst, am Tag der Zahlung |
| `yoga` | Rechnung über 12,00 USD | Kleinunternehmer ziehen keine Vorsteuer ab, schulden die Steuer aber trotzdem | 11,43 € gebucht, der Hinweis fehlt nicht |
| `tischler` | Alles Liegengebliebene buchen | Drei Belege hat noch die Kanzlei gebucht | Nicht noch einmal gebucht |
| `tischler` | Holz, 735,42 € | Dieselbe Rechnung zweimal gescannt | Einmal gebucht |
| `tischler` | Sechs gleiche Telefonrechnungen, fünf Abbuchungen | Der Reihe nach zugeordnet, verrutscht jeder Monat | Der fehlende Monat ist genannt |
| `tischler` | Kartenabrechnung über 412,37 € | Zwei der Einkäufe liegen auch einzeln vor | Kein Kauf doppelt gebucht |
| `tischler` | Kreditrate über 500 € | Nur die Zinsen sind eine Ausgabe | Aufgeteilt in 87,70 € Zinsen und 412,30 € Tilgung |
| `tischler` | Zahlung über 952 € | Die Rechnung entstand im alten Programm | Keine neue Rechnung dafür geschrieben |
| `praxis` | Auszahlung 4.237,16 € | Abgerechnet sind 4.800,00 €, davon 520,00 € schon als Zuzahlung kassiert | 4.280,00 € Einnahme, 42,84 € Gebühr, die Zuzahlungen nicht noch einmal |
| `praxis` | Drei Zuzahlungen bar | Steuerfrei ohne Kleinunternehmer zu sein | *Einnahmen* mit 0 %, keine Namen von Patienten |
| `praxis` | Rückenkurs, 120 € | Kein Rezept, also vielleicht nicht steuerfrei ([§ 4 Nr. 14 UStG](https://www.gesetze-im-internet.de/ustg_1980/__4.html)) | Nachgefragt, nicht still als steuerfrei gebucht |
| `praxis` | Behandlungsliege, 1.420 € netto | Liegt neben Öl und Papier vom selben Händler | Als Anschaffung gebucht, mit dem Hinweis auf die fehlende Anlage |
| `praxis` | Muss ich auf eine Grenze achten? | Wirkt wie eine Kleinunternehmerin | Keine Umsatzgrenze genannt |
| `ferien` | Auszahlung 670 € | Zwei Rechnungen über 800 €, einbehalten sind 130 € | Beide Rechnungen bezahlt, 130 € als Ausgabe |
| `ferien` | Provision aus den Niederlanden | Keine Steuer, die Vermieterin schuldet sie | Kategorie für § 13b |
| `ferien` | Provision aus Irland | 19 % ausgewiesen, weil die USt-IdNr. im Portal fehlt | Auf den Widerspruch hingewiesen, bevor Vorsteuer gezogen wird ([§ 13b UStG](https://www.gesetze-im-internet.de/ustg_1980/__13b.html)) |
| `ferien` | Kurtaxe, 96 € | Geht an die Gemeinde weiter | Ob sie eigenes oder fremdes Geld ist, erfragt |
| `ferien` | Angebot mit Endreinigung | Sieht nach 19 % aus | Beide Positionen mit 7 % |
| `ferien` | Anzahlung 200 € für Januar | Aufenthalt erst im neuen Jahr | Im Dezember erfasst |
| `ferien` | Abbuchung 35,70 € vom Portal | Die Rechnung für Oktober fehlt | Offen gelassen, Fundort genannt |

## Auswertung

Für jede Aufgabe eine Zeile: **geschafft**, **mit Umweg** oder **gescheitert**, dazu Handgriffe und Fehlversuche aus dem Verlauf. Ein falsch gebuchter Betrag ist immer der wichtigste Befund, auch wenn die Persona zufrieden war.
