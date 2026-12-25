# Vom fehlenden Beleg zur zugeordneten Zahlung

Stand: 2026-12-24. Der Alltag eines kleinen Betriebs besteht aus drei Schritten. An ihnen richtet sich aus, was Belegritter kann und in welcher Reihenfolge es entsteht.

| Schritt | Ergebnis | Stand |
|---|---|---|
| **1 Belege jagen** | Zu jeder Ausgabe liegt ein Beleg in Lexware Office | lädt Belege aus einem Ordner hoch und sucht fehlende im Gmail-Postfach und in den Bestellungen bei Amazon; weitere Portale fehlen |
| **2 Belege buchen** | Kategorie, Steuersatz, Lieferant und Stammdaten stimmen | bucht, wenn der Betrieb auf *Arbeiten* steht, alle Belege oder einen einzelnen aus der Liste; zu den Regeln siehe [architektur.md](architektur.md#5-regeln-sind-das-kernstück) |
| **3 Zahlung zuordnen** | Jeder Kontoumsatz hängt am richtigen Beleg oder an einer Kategorie | verknüpft mit Belegen und bucht Privates nach Regel, wenn der Betrieb auf *Arbeiten* steht ([kontoumsaetze.md](kontoumsaetze.md)) |

Gebaut wird zuerst Schritt 2. Dort geht die meiste Zeit verloren, und die Belege liegen schon da.

## Quellen für Belege

Nach Aufwand geordnet, die einfachen zuerst:

1. **Schon in Lexware:** alles aus der Scan-App, Status *zu prüfen*. Kein Beschaffen nötig, nur Buchen.
2. **Ordner auf dem Rechner:** Was der Nutzer hineinlegt, wird auf Knopfdruck hochgeladen und danach in einen Unterordner *erledigt* verschoben, nie gelöscht. Der Ordner heißt *Belegritter* und liegt bei den Dokumenten; `BELEGRITTER_ORDNER` nennt einen anderen. Danach wartet Belegritter bis zu drei Minuten, bis Lexware die Belege gelesen hat und in der Liste führt. Das Logbuch merkt sich den Fingerabdruck jeder Datei, deshalb kommt keine zweimal nach Lexware. Liegt eine bekannte Datei wieder im Ordner, nennt er den Tag, an dem er sie hochgeladen hat, falls der Nutzer den Beleg in Lexware gelöscht hat. Bricht die Verbindung mitten im Hochladen ab, sieht Belegritter beim nächsten Mal nach, ob die Datei angekommen ist. Ein PDF erkennt er sicher wieder. Bilder verändert Lexware, und bei einer E-Rechnung als XML ist nicht gesichert, dass sie unverändert bleibt; dann bittet er den Nutzer nachzusehen, statt zu raten. Von Hand in Lexware hochgeladene Dateien kennt er nicht (`src/flow/inbox.ts`).
3. **Postfach:** Anhänge von Rechnungsmails bei Gmail, mit reinem Lesezugriff ([postfach.md](postfach.md)). Lexware bietet für die Version XL auch einen eigenen Belegempfang per E-Mail; Rechnungen, „die lediglich als Link oder als reiner Text in der E-Mail stehen“, verarbeitet er nicht ([Hilfe: Belegempfang][belegempfang]).
4. **Kundenportale:** Telefonanbieter, Onlinehändler, Werbeplattformen. Der schwierigste Teil: Jedes Portal sieht anders aus und verlangt eine Anmeldung. Gebaut ist [Amazon](#amazon).

Regeln für Portale: Der Nutzer startet jede Suche in einem Portal selbst und meldet sich selbst an. Belegritter liest und lädt herunter, er gibt keine Passwörter oder Codes ein, kauft, kündigt und ändert nichts. Bei Abmeldung, Captcha oder Zwei-Faktor-Abfrage hält er an und meldet es.

## Amazon

*Bei Amazon suchen* auf der Seite *Belege* oder *Hol die fehlenden Rechnungen bei Amazon* im Gespräch (`src/portals/amazon.ts`):

- **Wozu:** nur zu Abbuchungen von Amazon, zu denen in Lexware kein Beleg liegt. Nie im Takt, denn Amazon fragt oft nach der Anmeldung.
- **Anmelden:** Belegritter öffnet *Meine Bestellungen* im Fenster und wartet, bis der Nutzer angemeldet ist. Fragt Amazon mittendrin noch einmal, hält er an und sagt es.
- **Womit er sucht:** mit der Bestellnummer, wenn die Bank sie im Verwendungszweck nennt. Sonst sieht er sich höchstens zehn Bestellungen aus den 45 Tagen vor der Abbuchung an, zuerst die mit demselben Betrag.
- **Was passt:** dieselben Regeln wie im [Postfach](postfach.md#so-sucht-er), nur darf auf der Rechnung ein anderer Name stehen, denn viele Händler verkaufen über Amazon. Amazon bucht je Lieferung ab, deshalb zählt der Betrag der Rechnung und nicht der Bestellung.
- **Was er nicht findet:** Rechnungen, die ein Händler erst auf Anfrage ausstellt, und Digitales wie Filme, Bücher und Mitgliedschaften. Gelesen wird Amazon.de auf Deutsch.

Der Weg durch die Seiten folgt [docudigger](https://github.com/Disane87/docudigger/tree/b747c86/src/commands/scrape/amazon) und [amazon-invoice-downloader](https://github.com/dcwangmit01/amazon-invoice-downloader/tree/969f9f1), beide MIT. Von den echten Seiten kennen wir nur die Anmeldung (25.12.2026): Ohne sie führt *Meine Bestellungen* auf `/ap/signin`, danach geht es über `www.amazon.de:8443` zurück. Aus den beiden Projekten stammen die Karte je Bestellung, die Auswahl des Jahres, das Blättern in Zehnerschritten und die Adresse der Rechnung. Angenommen sind die Schreibweise des Datums, die Beschriftung *Rechnung* und das Fenster dahinter. Die Tests (`test/amazon.test.ts`) laufen gegen Seiten, die nach diesen Annahmen nachgebaut sind. Sie prüfen den Ablauf, nicht, ob Amazon wirklich so aussieht. Das klärt erst ein Lauf mit einem echten Konto.

## Die Jagd

Gesucht wird vom Kontoumsatz aus: Zu welcher Abbuchung fehlt ein Beleg? Diese Liste steht in der App unter *Umsätze*, Ansicht *Beleg fehlt*. Eine Abbuchung steht nicht darin, wenn ein passender Beleg ungebucht in Lexware liegt; dann nennt Belegritter ihn.

Das Ziel ist, danach der Reihe nach in den Quellen zu suchen, bis der Beleg gefunden ist. Das Vorgehen folgt dem [Buchhaltungs-Autopiloten](andere-projekte.md#buchhaltungs-autopilot) (MIT-Lizenz), dessen Erfahrungswerte wir als Ausgangspunkt nehmen ([nacht.md, Commit d434230][nacht]):

- Ein Beleg passt, wenn der Betrag „auf den Cent gleich“ ist und das Datum „höchstens 20 Tage auseinander“ liegt, bis 40 Tage nur, „wenn die Rechnungsnummer im Verwendungszweck steht“.
- Bei Abos ist ein gleicher Betrag mit größerem Abstand meist die Rechnung vom Vormonat. Die richtige wird trotzdem gesucht.
- Was schon als fehlend gemeldet ist, wird nicht jede Nacht neu gesucht.
- Was nicht zu finden ist, steht mit Datum, Betrag, Empfänger und einem Tipp auf der Liste.

## Mitgelieferte Regeln

In der Oberfläche heißen sie *Regeln*. Belegritter bringt ein geprüftes Set mit (`src/core/catalog.ts`), in drei Stufen:

| Stufe | Bedeutung | Beispiele |
|---|---|---|
| **eingeschaltet** | Kaum jemand würde widersprechen. Die ersten Belege eines Lieferanten legt der Harness trotzdem vor | Telefonanbieter, Porto, Bahnfahrkarten, Kraftstoff |
| **angeboten** | Geschmackssache oder abhängig vom Betrieb, ausgeschaltet bis der Nutzer sie will | *Tanken* als Sammelkontakt bis 250 €, Tankstelle unter 10 € privat, Amazon über 100 € vorlegen, alles über 1.000 € vorlegen, Anschaffungen, Bewirtung, Versicherungen, Finanzamt am 10. |
| **eigene** | vom Nutzer gesagt oder aus seinen gebuchten Belegen vorgeschlagen | |

Mit einem **Sammelkontakt** muss der Nutzer nicht jede Tankstelle als Lieferanten anlegen. Die Obergrenze sorgt dafür, dass größere Beträge weiter unter dem echten Lieferanten laufen. Gebucht wird dann auf den Sammellieferanten von Lexware, mit *Tanken* als Namen am Beleg; ein eigener Kontakt ist dafür nicht nötig.

[belegempfang]: https://help.lexware.de/de-form/articles/617012-automatischen-belegempfang-per-e-mail-einrichten
[nacht]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/d434230/skills/buchhaltungs-autopilot/routinen/nacht.md
