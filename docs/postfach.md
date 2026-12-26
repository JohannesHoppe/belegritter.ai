# Postfach verbinden

Stand: 2026-12-25. Alle Zitate an diesem Tag im Originaltext gefunden.

Fehlt zu einer Abbuchung der Beleg, sucht Belegritter die Rechnung in deinem Gmail-Postfach und legt sie in den [Belegordner](belegjagd.md#quellen-für-belege). Verbinden lässt es sich auf der Seite *Belege* oder im Gespräch, sobald zum ersten Mal darin gesucht werden soll. Er darf dort nur lesen. Verschicken, löschen und verschieben kann er nichts, das lässt schon Google nicht zu.

## So verbindest du es

Klick in Belegritter unter *Belege* auf **Mit Google anmelden**. Dein Browser öffnet die Anmeldung von Google. Dort wählst du dein Konto und erlaubst das Lesen deiner Mails, mehr ist nicht nötig.

**Mit Google Workspace** kann es sein, dass vorher die Person zustimmen muss, die euer Google verwaltet ([Google-Hilfe][audience]).

**Trennen:** *Postfach trennen* vergisst den Zugang auf diesem Rechner. Die Erlaubnis selbst nimmst du in deinem [Google-Konto](https://myaccount.google.com/connections) zurück.

**Neu anmelden** musst du dich, wenn du dein Passwort bei Google änderst oder Belegritter sechs Monate nicht gesucht hat ([Google][ablauf]). Er sagt dir dann Bescheid.

## So sucht er

- **Wozu:** nur zu Abbuchungen, zu denen in Lexware kein Beleg liegt (*Umsätze*, Ansicht *Beleg fehlt*). Auf Knopfdruck oder mit *Such die fehlenden Belege in meinem Postfach* zu höchstens 40 auf einmal. Im Takt zu fünf je Runde, wenn die Abbuchung höchstens 90 Tage alt ist, und zu derselben frühestens nach sieben Tagen wieder.
- **Womit:** erst mit dem auffälligsten Wort aus dem Namen des Empfängers, dann mit dem Betrag. Gesucht wird 40 Tage vor bis 20 Tage nach der Abbuchung, nur in Mails mit Anhang, nie in Gesendetem und Entwürfen (`src/core/mailSearch.ts`).
- **Was passt:** eine Rechnung über denselben Betrag, höchstens 20 Tage von der Abbuchung entfernt, vom selben Absender. Steht ihre Nummer im Verwendungszweck, zählt nur noch der Betrag, und es dürfen 40 Tage sein.
- **Was dann geschieht:** Genau eine passende Rechnung kommt unverändert in den Belegordner und geht von dort den Weg jeder anderen Datei. Kommen mehrere infrage oder passt der Name nicht, legt er nichts ab und nennt die Dateinamen am Umsatz.
- **Was er nicht findet:** Rechnungen, die nur als Link oder im Text der Mail stehen, und Anhänge über 5 MB. Gelesen werden PDF und XML.

## Technik

- **Anmeldung** im Browser des Nutzers, mit Rückadresse auf `127.0.0.1` und PKCE ([Google][native]). Berechtigung ist allein [`gmail.readonly`](https://developers.google.com/workspace/gmail/api/auth/scopes). Das Passwort sieht Belegritter nie.
- **Aufbewahrung:** Der Zugang liegt beim Lexware-Schlüssel, verschlüsselt mit den Mitteln des Betriebssystems. Ohne sicheren Speicher gilt er, bis Belegritter beendet wird.
- **Zeiten in der Suche** stehen in Sekunden, denn Tage deutet Gmail „as midnight on that date in the PST timezone“ ([Google][suche]).
- **Ausweis der Anwendung:** Google vergibt für Belegritter eine Kennung, für alle Nutzer dieselbe. Wessen Postfach gemeint ist, entscheidet erst die Anmeldung; der Zugang daraus gilt nur für dieses Konto und liegt nur auf diesem Rechner. Belegritter liest die Kennung aus der Datei, die Google beim Anlegen anbietet (`src/mail/google.json` oder der Pfad in `BELEGRITTER_GOOGLE`). Sie steht nicht im Repo. Ohne sie zeigt die Anwendung kein Postfach an.
- Ausprobiert ist das bisher mit einem nachgespielten Google (`test/mail.test.ts`, `test/practice.test.ts`). Der erste Lauf mit einem echten Postfach steht aus.

## Einmal für die Anwendung einrichten

Das macht, wer Belegritter herausgibt oder selbst baut, nicht der Nutzer.

1. In der [Google Cloud Console](https://console.cloud.google.com/) ein Projekt anlegen und darin die [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) einschalten.
2. Unter [Google Auth Platform](https://console.cloud.google.com/auth/overview) Name und Kontakt eintragen und festlegen, wer sich anmelden darf.
3. Einen Client vom Typ *Desktop app* anlegen, die JSON-Datei herunterladen und als `src/mail/google.json` ablegen.
4. Für die veröffentlichte Anwendung denselben Inhalt auf GitHub als Variable `GOOGLE_APP` hinterlegen, nicht als Secret: Die Kennung steckt in jeder installierten Anwendung und ist im Protokoll des Baus zu lesen, geheim ist sie also nicht. Echte Schlüssel sieht der Bau nie. Der [Bau](veroeffentlichen.md) legt ihn in die Anwendung. Fehlt er, entsteht sie ohne Postfach, mit einem Hinweis im Protokoll.

Wer sich anmelden darf, hängt von Schritt 2 ab:

- **Internal:** nur Konten der eigenen Google-Organisation. „Your app will not be subject to the unverified app screen or the 100-user cap“ ([Google-Hilfe][ausnahmen]).
- **External:** jedes Google-Konto. Bis Google die Anwendung geprüft hat, sehen Nutzer eine Warnung, und es gilt eine Grenze von 100 Nutzern ([Google-Hilfe][audience]). Das Leserecht für Gmail gehört zu den eingeschränkten Rechten, für die Google diese Prüfung verlangt ([Google][pruefung]).

Offen: ob Google zusätzlich die jährliche Sicherheitsprüfung verlangt. Sie gilt für Anwendungen, die solche Daten „from or through a third-party server“ abrufen ([Google][pruefung]). Belegritter hat keinen Server, die Mails gehen von Google direkt auf den Rechner des Nutzers.

[audience]: https://support.google.com/cloud/answer/15549945
[ablauf]: https://developers.google.com/identity/protocols/oauth2#expiration
[native]: https://developers.google.com/identity/protocols/oauth2/native-app
[suche]: https://developers.google.com/workspace/gmail/api/guides/filtering
[ausnahmen]: https://support.google.com/cloud/answer/13464323
[pruefung]: https://developers.google.com/identity/protocols/oauth2/production-readiness/restricted-scope-verification
