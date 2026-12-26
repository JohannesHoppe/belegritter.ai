# Lexware Office Public API

Stand: 2026-12-08. Jede Aussage trägt einen Link auf die Stelle, an der sie steht; alle Links am 2026-12-08 gegen den Originaltext geprüft. Die Referenz unter https://developers.lexware.io/docs/ hat als jüngsten Eintrag im Änderungsprotokoll den 11.08.2026 ([Referenz: Change Log][r-changelog]).

## Grundlagen

| Thema | Fakt | Quelle |
|---|---|---|
| Art | REST, Antworten in JSON, Gateway unter `https://api.lexware.io` | [Referenz: Introduction][r-intro] |
| Voraussetzung | „Um die Public API zu nutzen, benötigst du die Lexware Office Version XL.“ | [Hilfe: Public API][h-api] |
| Kosten | „Die Nutzung der Lexware Office Public API verursacht keine zusätzlichen Kosten.“ | [Partnerseite][partner] |
| Authentifizierung | Header `Authorization: Bearer {accessToken}` | [Referenz: Introduction][r-intro] |
| Schlüssel anlegen | https://app.lexware.de/addons/public-api; in der App unter Erweiterungen, „Weitere Apps“, Button „API-Schlüssel erstellen“ | [Referenz: Introduction][r-intro], [Hilfe: Public API][h-api] |
| Einmal sichtbar | „Dieser kann nicht erneut angezeigt werden.“ | [Hilfe: Public API][h-api] |
| Mehrere Schlüssel | „Pro Benutzer können mehrere API Keys mit einem bezeichnenden Namen erstellt werden.“ | [Kochbuch Public API][cb-api] |
| Berechtigungen | Option 1 „Schlüssel mit allen Berechtigungen“, Option 2 „Schlüssel mit individuellen Berechtigungen“ (Beispiel im Artikel: „lesenden und schreibenden Zugriff auf Kontakte und Rechnungen“). „Es ist nicht möglich, die Berechtigungen nachträglich zu ändern.“ Eine vollständige Liste der Einzelberechtigungen steht im Text des Artikels nicht. | [Hilfe: Public API][h-api] |
| Laufzeit | „auf maximal 24 Monate begrenzt. Mit Erreichen des angezeigten Ablaufdatums werden Public API-Schlüssel automatisch deaktiviert und gelöscht.“ Verlängern setzt das Ablaufdatum um 24 Monate weiter. | [Hilfe: Public API][h-api] |
| Rate Limit | „A client can make up to 2 requests per second to the Lexware API.“, gilt für alle Endpunkte zusammen, Token-Bucket. Bei Überschreitung HTTP 429, der Aufruf wird nicht ausgeführt. Empfohlen: clientseitiger Token-Bucket, Backoff, Puffer („Enforcing the mentioned limits without any buffer will commonly result in rate limited requests.“) Am 2026-12-25 im Testkonto gesehen: Status 429 mit `{"message": "Rate limit exceeded"}`. Wo die Grenze genau liegt, ist nicht ausprobiert. | [Referenz: API Rate Limits][r-rate] |
| Autorisierungsserver | eigene, nicht veröffentlichte Limits; bei anhaltend zu vielen Anfragen „it will stay blocked permanently until the number of requests is reduced“ | [Referenz: Rate Limits for Authorization Server][r-rate-auth] |
| Paging | `page` ab 0, `size` Standard 25, je nach Endpunkt bis 100 oder 250, `sort`; höchstens 10.000 Einträge je Suche, sonst „Maximum search window size exceeded“ | [Referenz: Paging][r-paging] |
| Optimistic Locking | Ressourcen tragen `version`; PUT mit veralteter Version ergibt HTTP 409, dann neu lesen und zusammenführen | [Referenz: Optimistic Locking][r-locking], [Referenz: Update a Voucher][r-v-update] |
| Testkonten | „sind kostenfrei und 30 Tage gültig“, Funktionsumfang der Version Lexware XL mit Ausnahmen | [Kochbuch Public API][cb-api] |
| Statusseite | https://status.lexware.de | [Referenz: FAQ System Status][r-status] |
| Kochbücher | deutschsprachige Begleittexte: https://developers.lexware.io/cookbooks/ | [Referenz: Introduction][r-intro] |

## Endpunkte

Alle Pfade relativ zu `https://api.lexware.io`.

### Buchhaltung (für Belegritter zentral)

| Methode und Pfad | Zweck | Quelle |
|---|---|---|
| `POST /v1/files` (multipart, `type=voucher`) | Belegdatei hochladen: pdf, jpg, png, xml, höchstens 5 MB. „A successful upload returns a HTTP status 202 Accepted along with the file id and the id of the associated voucher.“ Der Beleg erscheint im Ordner „Zu prüfen“. | [Referenz: Upload a file][r-upload] |
| `GET /v1/files/{id}` | Belegdatei herunterladen; „use Accept: application/xml to retrieve the e-invoice XML file“. Im Testkonto kam eine PDF-Datei unverändert zurück, JPG und PNG waren neu kodiert. Eine hochgeladene XRechnung kommt mit `Accept: */*` und mit `application/xml` unverändert zurück, mit `application/pdf` als Vorschau, die Lexware selbst erzeugt; bei einem ZUGFeRD-PDF ergibt `application/xml` den Status 404, auch wenn die Anfrage weitere Typen erlaubt (beobachtet am 24.12.2026) | [Referenz: Download a file][r-download] |
| `POST /v1/vouchers` | Buchungsbeleg anlegen; `voucherStatus` „Has to be set to unchecked for unchecked vouchers; assumed to be open when left empty.“ | [Referenz: Create a Voucher][r-v-create] |
| `GET /v1/vouchers/{id}` | Buchungsbeleg lesen | [Referenz: Retrieve a Voucher][r-v-get] |
| `PUT /v1/vouchers/{id}` | Buchungsbeleg ändern, Einschränkungen siehe unten | [Referenz: Update a Voucher][r-v-update] |
| `POST /v1/vouchers/{id}/files` | Datei an bestehenden Beleg hängen | [Referenz: Upload a File to a Voucher][r-v-file] |
| `GET /v1/voucherlist` | Metadaten aller Belegarten; `voucherType` und `voucherStatus` Pflicht (jeweils auch „any“), optional `archived`, `contactId`, `voucherDateFrom/To`, `createdDateFrom/To`, `updatedDateFrom/To`, `voucherNumber`; Seitengröße bis 250 | [Referenz: Voucherlist][r-vlist] |
| `GET /v1/posting-categories` | Buchungskategorien mit `id`, `name`, `type` („income for revenues and outgo for expenses“), `contactRequired`, `splitAllowed`, `groupName` | [Referenz: Posting Categories][r-postcat] |
| `GET /v1/payments/{voucherId}` | Zahlstatus: `openAmount`, `paymentStatus` (`balanced`, `openRevenue`, `openExpense`), `paidDate`, `paymentItems` mit Typen wie `partPaymentFinancialTransaction` („payment linked to a bank account“), `partPaymentCashBox`, `manualPayment` | [Referenz: Payments][r-payments] |

### Stammdaten und Referenzdaten

| Methode und Pfad | Zweck | Quelle |
|---|---|---|
| `GET/POST /v1/contacts`, `GET/PUT /v1/contacts/{id}` | Kontakte. Filter `email`, `name` (Teilstring, „At least 3 characters are necessary“, `_` und `%` wirken als Platzhalter), `number` (Kunden- oder Lieferantennummer), `customer`, `vendor` | [Referenz: Filtering Contacts][r-contacts] |
| `GET/POST /v1/articles`, `GET/PUT/DELETE /v1/articles/{id}` | Artikel | [Referenz: Articles][r-articles] |
| `GET /v1/profile` | Organisation, u. a. Standard-Steuerart, Kleinunternehmer, `businessFeatures`, `distanceSalesPrinciple` | [Referenz: Profile][r-profile], [Referenz: Change Log][r-changelog] |
| `GET /v1/countries`, `GET /v1/payment-conditions`, `GET /v1/print-layouts` | Referenzdaten | [Referenz][r-intro] (Inhaltsverzeichnis) |

### Ausgangsbelege (Vertrieb)

Rechnungen, Gutschriften, Angebote, Auftragsbestätigungen, Lieferscheine, Mahnungen; Abschlagsrechnungen nur lesend („This endpoint provides read-only access to down payment invoices.“); Vorlagen für Serienrechnungen nur per GET. Muster: `POST /v1/{art}[?finalize=true]`, `GET /v1/{art}/{id}`, `GET /v1/{art}/{id}/file`, Folgebelege über `?precedingSalesVoucherId=` ([Referenz: Invoices][r-invoices], [Referenz: Down Payment Invoices][r-dpi]). Für Belegritter vorerst nicht im Fokus.

### Webhooks

`POST/GET/DELETE /v1/event-subscriptions` ([Referenz: Event Subscriptions][r-events]). Für uns wichtige Ereignisse ([Referenz: Event Types][r-eventtypes]):

- `voucher.created`, `voucher.changed`, `voucher.deleted`, `voucher.status.changed`.
- `payment.changed`: „The payment of a bookkeeping or sales voucher has changed due to a manual payment or a transaction assignment.“ Daran sehen wir, dass ein Bankumsatz einem Beleg zugeordnet wurde.
- `token.revoked`: laut Kochbuch „wird ausgelöst, wenn die API Verbindung getrennt bzw. der API Key gelöscht wird“ ([Kochbuch Public API][cb-api]); die Referenz beschreibt es als „The refresh token was revoked, hence is invalid.“ mit Bezug auf die `connectionId` ([Referenz: Event Types][r-eventtypes]).

Zustellung und Sicherheit:

- Signatur „RSA-SHA512 encrypted signature of the JSON request body“ im Header `X-Lxo-Signature` ([Referenz: Verify Authenticity][r-verify]).
- Die Callback-URL braucht ein HTTPS-Zertifikat „(Grade A und besser)“; Wiederholungen „innerhalb von 48 Stunden“; „Polling von Ressourcen ist unbedingt zu vermeiden.“ ([Kochbuch Public API][cb-api])
- Nicht erreichbare Abos beendet Lexware automatisch (Änderungsprotokoll 12.06.2024: „introduce automatic unsubscription of dead subscriptions“, [Referenz: Change Log][r-changelog]).

## Lebenszyklus eines hochgeladenen Belegs

1. `POST /v1/files` mit `type=voucher` liefert HTTP 202 mit Datei-ID und Beleg-ID ([Referenz: Upload a file][r-upload]).
2. „Initially, the voucher will be in the status `blank`“, solange die Texterkennung (OCR) läuft ([Referenz: Upload a file][r-upload]). „Vouchers with status blank are read-only and to be ignored until unchecked or open.“ ([Referenz: Voucher Properties][r-v-props])
3. „Once the OCR process is complete, the status will change to `unchecked`. At this point, the `voucher.created` event will be triggered“ ([Referenz: Upload a file][r-upload]); „Asynchronous post-processing may trigger additional voucher.changed events“ ([Referenz: Event Types][r-eventtypes]).
4. Den Status kann die API nicht setzen, „except for the finalization of a voucher from unchecked to open“ ([Referenz: Update a Voucher][r-v-update]). Änderungsprotokoll 14.07.2026: „Updating unchecked vouchers is restricted to status transitions to open.“ ([Referenz: Change Log][r-changelog]) Einen Beleg aus „Zu prüfen“ halb zu korrigieren und liegen zu lassen geht also nicht, nur vollständig finalisieren.

Weitere Fakten:

- Doppelte Dateien erkennt Lexware an einer Prüfsumme; „then the file id of the existing file and the associated voucher id is returned and the upload file will be discarded.“ ([Referenz: Upload a file][r-upload])
- Pflichtfelder für `open`: `type`, `voucherNumber`, `voucherDate`, `totalGrossAmount`, `totalTaxAmount`, `taxType`, Kontakt (`contactId` oder `useCollectiveContact`), `voucherItems` mit `amount`, `taxAmount`, `taxRatePercent`, `categoryId` ([Referenz: Create a Voucher][r-v-create]).
- Beträge werden nach der „Spaltenmethode“ validiert; bei Abweichungen „wird ein Validierungsfehler geworfen“ ([Kochbuch Buchhaltung][cb-bk]).
- Beim Sammelkontakt behält der Beleg einen eigenen Namen: „if you change the contact name, the voucher will have an individual contact name but is still assigned to the collective contact“ ([Referenz: Voucher Properties][r-v-props]). Beobachtet am 2026-12-24: `useCollectiveContact: true` mit `contactName` erhält den Lieferantennamen, ohne `contactName` steht dort *Sammellieferant*.
- Ein Beleg ließ sich nicht auf einen Kontakt buchen, der nur Lieferant ist: `PUT` mit dessen `contactId` ergab 406 (beobachtet am 2026-12-24). Die Referenz verlangt „either be Customer , or both Customer and Vendor“ ([Referenz: Voucher Properties][r-v-props]).
- **`GET /v1/voucherlist` hinkt nach:** Nach einer Buchung stand der alte Status dort noch rund 40 Sekunden, `GET /v1/vouchers/{id}` zeigte den neuen sofort (beobachtet am 2026-12-24).
- **`GET /v1/payments/{id}` zeigt, womit ein Beleg bezahlt ist:** `partPaymentFinancialTransaction` steht für einen Bankumsatz, `partPaymentCashBox` für das Kassenbuch ([Referenz: Payments](https://developers.lexware.io/docs/#payments-endpoint)). Beobachtet am 2026-12-24: Nach dem Zuordnen in der Oberfläche war der Beleg sofort `paid`, und der Endpunkt nannte je nach Weg genau diesen Eintrag. So lässt sich eine Verknüpfung unabhängig von der Oberfläche nachprüfen, anlegen lässt sie sich darüber nicht.
- Belegtypen `salesinvoice`, `salescreditnote`, `purchaseinvoice`, `purchasecreditnote`; Positionen sind „grouped by tax rate“ ([Referenz: Voucher Properties][r-v-props]).
- Eine Gutschrift ohne `voucherNumber` lässt sich nicht auf `open` setzen: Die API antwortet mit 406 und nennt `missing_entity` für dieses Feld. Bei den erfundenen Gutschriften im Testkonto hatte Lexware die Nummer nicht erkannt; mit nachgetragener Nummer nahm es die Änderung an (beobachtet am 2026-12-24).
- Auf eine Kategorie der Gruppe „Anlagevermögen“ passt nur eine einzige Position: Ein Beleg mit einer Position auf *Betriebs-und Geschäftsausstattung* oder *Geringwertige Wirtschaftsgüter* wurde angenommen, einer mit zwei Positionen (19 % und 7 %) auf *Büroeinrichtung* mit 406 abgelehnt. Bei diesen Kategorien ist `splitAllowed` falsch (beobachtet am 2026-12-26 im Testkonto). Die Anlage selbst erfasst der Nutzer danach in Lexware, über „Anlage erfassen“ am Beleg ([Hilfe: Anlage mit Bezug zu einem Beleg](https://help.lexware.de/de-form/articles/548642-wie-erfasse-ich-eine-anlage-mit-bezug-zu-einem-beleg)).
- „The API prohibits the creation of unchecked net vouchers.“ ([Referenz: Limitations of net vouchers][r-v-net])
- „Lexware unterstützt nur die Währung EUR sowie die Steuersätze 0%, 5%, 7%, 16% & 19%.“ ([Kochbuch Buchhaltung][cb-bk])
- Datei-IDs, die beim Update fehlen, werden gelöscht: „omitting existing file ids during updates will delete the files permanently.“ ([Referenz: Voucher Properties][r-v-props])
- Deeplinks: `{appbaseurl}/permalink/vouchers/view/{voucherId}` und `.../edit/{voucherId}` ([Referenz: Deeplink to a Voucher][r-v-deeplink]), neue Uploads unter `{appbaseurl}/permalink/files/view` ([Referenz: Deeplink to uploaded files][r-files-deeplink]).

## Änderbarkeit von Belegen

„Unsere Public API bietet eine Möglichkeit zum Ändern von Belegen des Typs Einnahmen & Einnahmen-Minderungen an.“ Die Änderung wird verhindert, wenn der Beleg als „Privat bezahlt“ markiert, mit einer Banktransaktion verknüpft, mit einer Einnahme oder Ausgabe aus dem Kassenbuch verknüpft oder festgeschrieben wurde; dann wird `PUT /v1/vouchers/{id}` „mit HTTP 406 oder HTTP 409 quittiert“ ([Kochbuch Buchhaltung][cb-bk]).

**Widerspruch in der Dokumentation:** Die Referenz erlaubt den Übergang `unchecked` → `open` ohne Einschränkung auf einen Belegtyp ([Referenz: Update a Voucher][r-v-update]), das Kochbuch nennt nur Einnahmen als änderbar ([Kochbuch Buchhaltung][cb-bk]). Im Testkonto ließ sich am 2026-12-23 ein hochgeladener Ausgabenbeleg (`purchaseinvoice`) per API auf `open` setzen. Siehe [machbarkeit.md](machbarkeit.md).

## Was die API nicht kann

Das Inhaltsverzeichnis der Referenz ([Referenz][r-intro]) enthält keinen Endpunkt für Bankkonten, Kontoumsätze oder deren Zuordnung, ebenso keinen für Kassenbuch, Festschreibung oder Auswertungen. Im gesamten Text der Referenz kommen Banktransaktionen nur als Ursache von Zahlungen vor (`payment.changed`, `partPaymentFinancialTransaction`, Statusbeschreibungen). Daraus folgt für uns:

- Kontoumsätze lassen sich nicht auslesen.
- Ein Umsatz lässt sich per API weder einem Beleg noch einer Kategorie zuordnen; Zuordnungsvorschläge lassen sich weder lesen noch annehmen oder ablehnen.
- Sichtbar ist nur das Ergebnis einer Zuordnung, über `payment.changed` und `GET /v1/payments/{voucherId}`.

[r-intro]: https://developers.lexware.io/docs/#lexware-api-documentation-introduction
[r-rate]: https://developers.lexware.io/docs/#api-rate-limits
[r-rate-auth]: https://developers.lexware.io/docs/#api-rate-limits-rate-limits-for-authorization-server
[r-paging]: https://developers.lexware.io/docs/#paging-of-resources
[r-locking]: https://developers.lexware.io/docs/#optimistic-locking
[r-status]: https://developers.lexware.io/docs/#faq-stay-informed-about-the-system-status
[r-changelog]: https://developers.lexware.io/docs/#change-log
[r-upload]: https://developers.lexware.io/docs/#files-endpoint-upload-a-file
[r-download]: https://developers.lexware.io/docs/#files-endpoint-download-a-file
[r-files-deeplink]: https://developers.lexware.io/docs/#files-endpoint-deeplink-to-uploaded-files
[r-v-props]: https://developers.lexware.io/docs/#vouchers-endpoint-voucher-properties
[r-v-create]: https://developers.lexware.io/docs/#vouchers-endpoint-create-a-voucher
[r-v-get]: https://developers.lexware.io/docs/#vouchers-endpoint-retrieve-a-voucher
[r-v-update]: https://developers.lexware.io/docs/#vouchers-endpoint-update-a-voucher
[r-v-file]: https://developers.lexware.io/docs/#vouchers-endpoint-upload-a-file-to-a-voucher
[r-v-net]: https://developers.lexware.io/docs/#vouchers-endpoint-limitations-of-net-vouchers
[r-v-deeplink]: https://developers.lexware.io/docs/#vouchers-endpoint-deeplink-to-a-voucher
[r-vlist]: https://developers.lexware.io/docs/#voucherlist-endpoint-retrieve-and-filter-voucherlist
[r-postcat]: https://developers.lexware.io/docs/#posting-categories-endpoint-posting-categories-properties
[r-payments]: https://developers.lexware.io/docs/#payments-endpoint-payments-properties
[r-contacts]: https://developers.lexware.io/docs/#contacts-endpoint-filtering-contacts
[r-articles]: https://developers.lexware.io/docs/#articles-endpoint
[r-profile]: https://developers.lexware.io/docs/#profile-endpoint-profile-properties
[r-invoices]: https://developers.lexware.io/docs/#invoices-endpoint
[r-dpi]: https://developers.lexware.io/docs/#down-payment-invoices-endpoint-purpose
[r-events]: https://developers.lexware.io/docs/#event-subscriptions-endpoint
[r-eventtypes]: https://developers.lexware.io/docs/#event-subscriptions-endpoint-event-types
[r-verify]: https://developers.lexware.io/docs/#event-subscriptions-endpoint-verify-authenticity
[cb-api]: https://developers.lexware.io/cookbooks/public-api/
[cb-bk]: https://developers.lexware.io/cookbooks/bookkeeping/
[h-api]: https://help.lexware.de/de-form/articles/548863-alles-rund-um-public-api
[partner]: https://www.lexware.de/partner/public-api/
