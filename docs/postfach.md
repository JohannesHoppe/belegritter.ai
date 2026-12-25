# Postfach verbinden

Stand: 2026-12-25. Alle Zitate an diesem Tag im Originaltext gefunden.

Fehlt zu einer Abbuchung der Beleg, sucht Belegritter die Rechnung in deinem Gmail-Postfach und legt sie in den [Belegordner](belegjagd.md#quellen-für-belege). Er darf dort nur lesen. Verschicken, löschen und verschieben kann er nichts, das lässt schon Google nicht zu.

## So richtest du es ein

Google lässt fremde Anwendungen nur mit einer eigenen Prüfung an Mails. Für den eigenen Gebrauch gibt es einen kurzen Weg ohne diese Prüfung, den *Personal mode*: „Only the Google Account that created the Personal mode application can sign in“, und „you will not encounter the unverified app warning screen“ ([Google-Hilfe][personal]). Du legst dir damit einmal einen eigenen Zugang an. Die Seiten bei Google sind auf Englisch beschrieben, auf Deutsch können die Knöpfe anders heißen.

1. Melde dich im Browser mit dem Google-Konto an, in dessen Postfach deine Rechnungen kommen. Mit einem anderen Konto klappt es später nicht.
2. Öffne die [Seite für den Personal mode](https://console.cloud.google.com/auth/overview/personal). Wähle bei *Application type* den Eintrag **Desktop app**, stimm den Bedingungen zu und klick auf **Continue**.
3. Google zeigt dir jetzt **Client ID** und **Client secret**. Lass das Fenster offen, bis beides in Belegritter steht: „after you close this dialog, the full client secret will not be visible or downloadable again“ ([Google-Hilfe][personal]).
4. Klick in Belegritter unter *Belege* auf **Gmail verbinden**, füg beides ein und klick auf **Weiter**.
5. Schalte in demselben Google-Projekt die [Gmail API](https://console.cloud.google.com/apis/library/gmail.googleapis.com) ein, mit dem Knopf **Enable**.
6. Klick in Belegritter auf **Bei Google anmelden** und erlaube das Lesen deiner Mails.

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
- Ausprobiert ist das bisher mit einem nachgespielten Google (`test/mail.test.ts`, `test/practice.test.ts`). Der erste Lauf mit einem echten Postfach steht aus.

[personal]: https://support.google.com/cloud/answer/15544987#personal-mode-onboarding
[audience]: https://support.google.com/cloud/answer/15549945#user-type-personal
[ablauf]: https://developers.google.com/identity/protocols/oauth2#expiration
[native]: https://developers.google.com/identity/protocols/oauth2/native-app
[suche]: https://developers.google.com/workspace/gmail/api/guides/filtering
