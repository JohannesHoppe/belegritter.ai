# Andere Projekte

Projekte, die einen anderen Teil der Buchhaltung automatisieren: Rechnungen aus Kundenportalen holen oder Lexware Office mit KI bedienen. MCP-Server für die Public API stehen in [mcp-server.md](mcp-server.md).

## Rechnungen aus Kundenportalen

Projekte, die sich in Kundenportale einklinken und dort Rechnungen herunterladen. Lizenz, Umfang und die genannten Dateien am 2026-12-25 per `gh api` gelesen, keines davon ausgeführt.

| Projekt | Lizenz | Deckt ab | Nutzen für uns |
| --- | --- | --- | --- |
| [abgeholt](https://github.com/Speicherstadt/abgeholt/blob/fdfd500/docs/rezepte.md) | AGPL-3.0 | unter anderem Amazon.de, eBay.de, Google, GitHub, o2, freenet, CHECK24, Tesla | nur Ideen, kein Code |
| [Open Invoice Collector DB](https://github.com/oicdb/oicdb-repository/tree/1909c83/recipes) | MIT | Telekom Geschäftskunden, Vodafone, Hetzner, DigitalOcean, Tesla, Grammarly | Wege als Ausgangspunkt |
| [docudigger](https://github.com/Disane87/docudigger/tree/b747c86/src/commands/scrape) | MIT | Amazon | Ausgangspunkt für Amazon |
| [amazon-invoice-downloader](https://github.com/dcwangmit01/amazon-invoice-downloader/tree/969f9f1) | MIT | Amazon.com | Vergleich |
| [BillCollector](https://github.com/s-t-e-f-a-n/BillCollector/tree/ffbbdf3) | MIT | Rahmen für eigene Rezepte | Ablauf und Protokoll |
| [invoice-collector](https://github.com/invoice-collector/invoice-collector/blob/9ee98e3/LICENSE) | „All Rights Reserved“ | – | nichts übernehmen |

Was wir daraus lernen:

- **Ein Rezept je Portal, feste Schritte, keine KI beim Abruf.** So hält es abgeholt: „a recipe plays back a fixed path, step by step“ ([README](https://github.com/Speicherstadt/abgeholt/blob/fdfd500/README.md)). Das passt zu unseren fest eingebauten Werkzeugen.
- **Der Nutzer meldet sich selbst an,** im echten Fenster des Portals. abgeholt baut für Amazon bewusst keine automatische Anmeldung ein, weil Amazon dabei „oft ein Captcha oder eine Bestätigung“ verlangt ([Rezept Amazon](https://github.com/Speicherstadt/abgeholt/blob/fdfd500/recipes/de/amazon/README.md)).
- **Rezepte veralten.** Die Wege der Open Invoice Collector DB hängen an langen, zerbrechlichen Seitenpfaden ([Vodafone](https://github.com/oicdb/oicdb-repository/blob/1909c83/recipes/vodafone-de-private.json), [Telekom](https://github.com/oicdb/oicdb-repository/blob/1909c83/recipes/telekom-business-rechnungonline.json)). Jedes Rezept braucht eine Prüfung am echten Konto und nennt beim Scheitern den Schritt, an dem es hängt.

## Buchhaltungs-Autopilot

Repository: [Ultra-Smashed/buchhaltungs-autopilot][repo], Lizenz MIT, angelegt am 2026-12-14, 0 Sterne (per `gh api` am 2026-12-17 abgerufen). Alle Zitate beziehen sich auf Commit `4d46d59`. Der Code wurde gelesen, nicht ausgeführt.

### Was er macht

Ein Skill für Claude, der laut README die Buchhaltung „in **Lexware Office** oder **sevDesk** als geplante Aufgabe“ erledigt ([README][readme]). Drei geplante Aufgaben: Nachtschicht „täglich 3:00“, Freitag „freitags 7:30“, Monatsabschluss „am 2. um 8:00“ ([README][readme-aufgaben]).

- **Nachtschicht:** „Rechnungen aus dem Postfach als Belege in die Buchhaltung. Rechnungen, die nicht per Mail kommen, holt er aus Amazon, Google Ads, Meta und anderen Portalen. Bewirtungsbelege bekommen Anlass und Teilnehmer aus deinem Kalender. Dann die **Belegjagd**: Zu jeder Abbuchung ohne Beleg sucht er den Beleg raus.“ ([README][readme-schichten])
- **Freitag und Monatsabschluss:** „offene Posten und Zahlungserinnerungen als Entwurf“, „Kassensturz, Steuer-Rücklage, Umsatzsteuer-Check vor der Voranmeldung, Paket und Mail für den Steuerberater“ ([SKILL.md][skill]).
- **Bausteine:** Gmail und Google Kalender über die Connectoren von Claude, für „Portale und Lexware-Bankumsätze: ein Browser, den Claude bedienen kann (Claude in Chrome oder der Browser der Desktop-App), und ein laufender Rechner“ ([README][readme-voraussetzungen]); dazu Python-Skripte und lokale MCP-Server für Lexware und sevDesk ([README][readme-dateien]).
- **Belege per Mail:** Der Autopilot leitet Rechnungen an die Adresse des Lexware-Belegempfangs weiter ([README][readme-belegempfang], [Lexware-Hilfe][belegempfang]).

### Was er ausdrücklich nicht macht

- „Raten ist verboten (Preise, Kategorien, ob etwas privat ist, wer beim Essen dabei war).“ ([SKILL.md][skill-raten])
- „Nichts festschreiben, als bezahlt markieren, zuordnen oder löschen“ ([README][readme-nie])
- Belegjagd: „Die Zuordnung von Umsatz und Beleg bestätigt der Mensch in der Buchhaltung, der Autopilot ordnet nicht selbst zu.“ ([nacht.md][nacht-zuordnung])
- Anbieter: „die Daten gehen zur Verarbeitung an Anthropic“ ([README][readme-datenschutz]). Ein anderer Anbieter oder ein lokales Modell ist nicht beschrieben.

### Was er über Lexware bestätigt

- „Bankumsätze gibt die Public API nicht heraus. Für die Belegjagd: Bank-CSV oder Browser“ ([references/lexware.md][ref-bank]). Bei `bank_weg=browser` liest Claude die Abbuchungen der letzten 45 Tage in der Lexware-Oberfläche ab ([nacht.md][nacht-browser]). Das deckt sich mit [lexware-public-api.md](lexware-public-api.md).
- „Einkaufsbelege lassen sich über die API nicht vollständig bearbeiten.“ ([references/lexware.md][ref-upload]) Ungeprüft gegen die Lexware-Doku, siehe offene Fragen in [machbarkeit.md](machbarkeit.md).

### Unsere Einschätzung

Schluss aus den Zitaten oben: Der Autopilot ist keine Konkurrenz zu Belegritter, sondern ergänzt ihn. Er beschafft Belege (Postfach, Portale, Kalender) und kümmert sich um Mahnwesen und Monatsabschluss. Genau das, was er ausschließt, ist der Kern von Belegritter: Kategorien nach ausdrücklichen Regeln wählen, *privat oder geschäftlich* entscheiden, Ausreißer melden und die vorhandenen, halb katalogisierten Belege verbessern, mit frei wählbarem KI-Anbieter.

Die Grenzen des Autopiloten (nur Entwürfe, Weiterleitung nur an die eigene Belegempfang-Adresse) stehen als Anweisungen im Skill. Gleichzeitig liest er fremde Mails, hat Zugriff auf die Buchhaltung und darf Mails weiterleiten. In Belegritter setzt die Harness-Bibliothek die Freigaben durch, nicht der Prompt (`toolApproval` bzw. `beforeToolCall`, siehe [harness.md](harness.md)).

Ideen zum Übernehmen: Weiterleitung an den Belegempfang, Belegjagd (Abbuchungen ohne Beleg finden, Abgleich „Betrag auf den Cent gleich, Datum höchstens 40 Tage auseinander“, [nacht.md][nacht-browser]), eine kurze Morgen-Nachricht mit der Liste „Für dich“.

[repo]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot
[readme]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L3
[readme-schichten]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L20
[readme-voraussetzungen]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L27-L30
[readme-belegempfang]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L72
[readme-aufgaben]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L78-L80
[readme-nie]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L84
[readme-datenschutz]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L92
[readme-dateien]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/README.md?plain=1#L100-L104
[skill]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/skills/buchhaltungs-autopilot/SKILL.md?plain=1#L3
[skill-raten]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/skills/buchhaltungs-autopilot/SKILL.md?plain=1#L26
[nacht-browser]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/skills/buchhaltungs-autopilot/routinen/nacht.md?plain=1#L54
[nacht-zuordnung]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/skills/buchhaltungs-autopilot/routinen/nacht.md?plain=1#L61
[ref-upload]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/skills/buchhaltungs-autopilot/references/lexware.md?plain=1#L117
[ref-bank]: https://github.com/Ultra-Smashed/buchhaltungs-autopilot/blob/4d46d598a6dc767a4fa23867f36b51ec43506ce9/skills/buchhaltungs-autopilot/references/lexware.md?plain=1#L133
[belegempfang]: https://help.lexware.de/de-form/articles/617012-automatischen-belegempfang-per-e-mail-einrichten
