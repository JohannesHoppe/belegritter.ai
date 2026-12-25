# Machbarkeit: Wie weit trägt die Public API für Belegritter?

Stand: 2026-12-08. Dieses Dokument bewertet; die Fakten dahinter stehen mit Quellen in [lexware-public-api.md](lexware-public-api.md), [lexware-automatik.md](lexware-automatik.md) und [mcp-server.md](mcp-server.md). Jede Zeile verweist auf die Stelle in der Lexware-Doku, auf der sie beruht.

## Kurzfazit

Lexware Office lässt sich für **Belege** gut automatisieren, für **Kontoumsätze** gar nicht: Die Public API deckt Upload, das Lesen von Belegen, Kategorien, Kontakte und Zahlstatus ab, Webhooks melden neue Belege und Zahlungen, aber für Kontoumsätze und deren Zuordnung gibt es keinen Endpunkt ([lexware-public-api.md](lexware-public-api.md#was-die-api-nicht-kann)). Genau dort sitzt ein Teil des Problems (Tankstellen-Umsätze).

## Was geht

| Baustein | Wie | Quelle |
|---|---|---|
| Belege einspielen (Scan, PDF, E-Rechnungs-XML) | `POST /v1/files`, liefert Beleg-ID | [Referenz: Upload a file][r-upload] |
| Ergebnis der Lexware-Texterkennung lesen und prüfen | `GET /v1/vouchers/{id}` ab Status `unchecked`; welche Felder gefüllt sind, steht unter Frage 2 | [Referenz: Upload a file][r-upload], [Referenz: Retrieve a Voucher][r-v-get] |
| Eigene Erkennung statt Lexware-Texterkennung | Datei selbst auslesen, Ergebnis per `PUT` setzen, siehe Frage 1 | [Referenz: Update a Voucher][r-v-update] |
| Kategorie nach eigenen Regeln wählen | Regeln im Harness, Kategorien aus `GET /v1/posting-categories` | [Referenz: Posting Categories][r-postcat] |
| Beleg finalisieren (zu prüfen → offen) | `PUT /v1/vouchers/{id}`; auch für Ausgaben beobachtet (Frage 1) | [Referenz: Update a Voucher][r-v-update], [Kochbuch Buchhaltung][cb-bk] |
| Plausibilitätsprüfung gegen die Historie | `GET /v1/voucherlist` mit `contactId` und Datumsfiltern, dann Belege im Detail | [Referenz: Voucherlist][r-vlist] |
| Erkennen, dass ein Umsatz zugeordnet wurde | Webhook `payment.changed`, `GET /v1/payments/{voucherId}` | [Referenz: Event Types][r-eventtypes], [Referenz: Payments][r-payments] |
| Kontakte pflegen (Lieferant mit IBAN, USt-ID) | `/v1/contacts`; vollständige Kontakte verbessern laut Hilfe auch Lexwares eigenes Kontakt-Matching | [Referenz: Contacts][r-contacts], [Hilfe: Kontaktvorschläge][h041] |

## Was nicht geht

- Kontoumsätze lesen, Umsätze Belegen oder Kategorien zuordnen, Zuordnungsvorschläge annehmen oder ablehnen ([lexware-public-api.md](lexware-public-api.md#was-die-api-nicht-kann)).
- Belege ändern, die „Privat bezahlt“, mit einer Banktransaktion oder dem Kassenbuch verknüpft oder festgeschrieben sind ([Kochbuch Buchhaltung][cb-bk]).
- Eigene Regeln in die Lexware-Automatik einspeisen: „Eigene Regeln für Zuordnungsvorschläge legst du nicht an“ ([Hilfe: Personalisierte Zuordnungsvorschläge][h927]).

## Wege um die Lücke bei Kontoumsätzen

Grundsatzentscheidung: Hauptzugang ist die Weboberfläche per Browser-Automation, die Public API ist eine wahlweise Ergänzung (siehe [architektur.md](architektur.md)). Die Wege im Einzelnen, noch nicht untersucht:

1. **Umsätze direkt von der Bank holen** (z. B. per FinTS oder Kontoexport), im Harness nach eigenen Regeln bewerten und dem Nutzer eine fertige Liste zum Zuordnen in Lexware geben. Kein Schreibzugriff auf Lexware nötig.
2. **Belege so vorbereiten, dass Lexwares eigenes Matching trifft:** Belegnummer bzw. Notiz so setzen, dass sie im Verwendungszweck auftauchen, Kontakte vollständig pflegen, Beträge exakt. Diese Kriterien nennt die Hilfe ([Zuordnungsvorschläge für Bankumsätze][h900]).
3. **Kontrolle im Nachhinein:** Über `payment.changed` jede Zuordnung prüfen und Verdächtiges melden, z. B. einen kleinen Tankstellenbeleg, der als Betriebsausgabe verbucht ist.
4. **Bedienung der Weboberfläche per Browser-Automation** in der eigenen, eingeloggten Sitzung des Nutzers: Umsätze lesen, zuordnen, Zuordnungen auflösen. Der einzige Weg, der die Lücke wirklich schließt. Fragil, weil sich die Oberfläche jederzeit ändern kann.

## Offene Fragen

1. **Lassen sich hochgeladene Ausgabenbelege (`purchaseinvoice`) per API von `unchecked` auf `open` setzen?** Ja, beobachtet am 2026-12-23 im Testkonto an einem Beleg: `PUT /v1/vouchers/{id}` mit `voucherStatus: open`, vorausgefüllter Kategorie und `useCollectiveContact: true` antwortete mit 200; beim Zurücklesen waren Status `open`, Beträge und Datei wie gesendet. Ebenso ließ sich ein Beleg mit zwei selbst gewählten Kategorien und zwei Steuersätzen buchen; Beträge, Steuer, Kategorien und Datei kamen unverändert zurück (`test/e2e/testkonto.e2e.ts`). Offen: derselbe Weg mit eigenem Kontakt.
2. **Welche Felder füllt die Lexware-Texterkennung in einem `unchecked`-Beleg?** Beobachtet am 2026-12-23 an zehn erfundenen PDFs mit Textebene ([Testszenarien](testszenarien.md)): Datum und Bruttobetrag stimmten bei allen, die Belegnummer bei neun (bei der Gutschrift fehlte sie), die Gutschrift wurde als `purchasecreditnote` erkannt. Kategorie und Steuer waren nur bei zwei von zehn gefüllt. `GET /v1/vouchers/{id}` lieferte keinen Lieferanten, der erkannte Name stand als `contactName` in `GET /v1/voucherlist`. Bei zehn schiefen und verrauschten **Scans ohne Textebene** war das Ergebnis am selben Tag fast gleich: Datum und Bruttobetrag bei allen, Belegnummer und vollständiger Lieferantenname bei je neun, Kategorie bei zwei. Für viele Regeln reicht das, denn Lieferant und Betrag stehen fest. Positionen, IBAN und oft auch die Steuer liefert Lexware nicht, dafür braucht es eigene Texterkennung. Offen: echte Kassenbons und Fotos.
3. Welche Buchungskategorien hat ein echtes Konto, und lässt sich „privat bezahlt“ über die API abbilden? Das Testkonto führt in der Gruppe *Privat* unter anderem die Kategorien *Privat* und *Privatentnahmen* (beobachtet am 2026-12-23). „Privat bezahlt“ erfasst Belegritter über die Oberfläche ([Ablauf](ablaeufe.md#beleg-als-privat-bezahlt-erfassen)), in der Referenz der API haben wir keinen Weg dafür gefunden.
4. **Welche Einzelberechtigungen bietet die Schlüsselverwaltung?** Beobachtet am 2026-12-23: Abrufen und Speichern sind getrennt wählbar, unter anderem für Belege, Kontakte, Artikel, Angebote und Rechnungen; dazu Belegbilder hochladen, Belege herunterladen, Belegliste, Zahlungsinformationen und Profil. Ein reiner Lese-Schlüssel ist damit möglich. Ein Schlüssel lässt sich nach dem Erstellen nicht mehr ändern.
5. Wie weit reicht die Buchungshistorie in der `voucherlist` zurück, und reicht sie für Plausibilitätsprofile je Lieferant? (Technische Grenze: 10.000 Einträge je Suche, [Referenz: Paging][r-paging].)
6. Webhooks brauchen eine öffentlich erreichbare HTTPS-URL mit gutem Zertifikat, und Lexware rät von Polling ab ([Kochbuch Public API][cb-api]). Wo läuft der Harness (lokal mit Tunnel, kleiner Server), oder holen wir lokal gelegentlich über `updatedDateFrom` ab?
7. Wie erscheinen Belege aus der Lexware-Scan-App in der API (Status, Dateien, vorbelegte Felder)? Bei Nutzern der Scan-App kann das der Großteil des Bestands sein.
8. **Trägt der Weg über die Weboberfläche?** Ja, im Testkonto. Am 2026-12-24 meldete sich dort der Browser des Belegritters an, blieb nach dem Schließen angemeldet, las alle Kontoumsätze und verknüpfte eine Zahlung mit zwei Belegen; die Public API zeigte danach beide als bezahlt. Belegritter startet dafür das installierte Chrome so, wie der Nutzer es selbst täte, und verbindet sich erst danach. In einem von Playwright gestarteten Chrome beantwortete der Server die Anmeldeseite mehrmals mit 403, einmal aber auch mit 200; woran das liegt, ist unbekannt. Offen ist, wie lange eine Anmeldung gilt und wie sich der Zugang über Wochen verhält.

## Nächster Schritt

Im Testkonto die offenen Teile der Fragen 1 und 2 klären: eigener Kontakt sowie Kassenbons und Fotos. Fragen 3, 5 und 7 folgen lesend.

[r-upload]: https://developers.lexware.io/docs/#files-endpoint-upload-a-file
[r-v-get]: https://developers.lexware.io/docs/#vouchers-endpoint-retrieve-a-voucher
[r-v-update]: https://developers.lexware.io/docs/#vouchers-endpoint-update-a-voucher
[r-postcat]: https://developers.lexware.io/docs/#posting-categories-endpoint-posting-categories-properties
[r-vlist]: https://developers.lexware.io/docs/#voucherlist-endpoint-retrieve-and-filter-voucherlist
[r-eventtypes]: https://developers.lexware.io/docs/#event-subscriptions-endpoint-event-types
[r-payments]: https://developers.lexware.io/docs/#payments-endpoint-payments-properties
[r-contacts]: https://developers.lexware.io/docs/#contacts-endpoint-filtering-contacts
[r-paging]: https://developers.lexware.io/docs/#paging-of-resources
[cb-bk]: https://developers.lexware.io/cookbooks/bookkeeping/
[cb-api]: https://developers.lexware.io/cookbooks/public-api/
[h-api]: https://help.lexware.de/de-form/articles/548863-alles-rund-um-public-api
[h041]: https://help.lexware.de/de-form/articles/548041-intelligente-kontaktvorschlage-in-der-belegerfassung
[h900]: https://help.lexware.de/de-form/articles/548900-zuordnungsvorschlage-fur-deine-bankumsatze
[h927]: https://help.lexware.de/de-form/articles/548927-personalisierte-zuordnungsvorschlage
