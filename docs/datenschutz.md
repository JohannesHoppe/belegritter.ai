# Datenschutz und Souveränität

Stand: 2026-12-23. Alle Zitate an diesem Tag im Originaltext gefunden.

**Motto: Bei deinem Kerngeschäft machst du dich nicht von einem Anbieter abhängig.** Modell, Anbieter und Serverstandort lassen sich jederzeit austauschen. Datenschutz und Datensicherheit haben Vorrang vor Komfort und Funktionsumfang; sie sind das Alleinstellungsmerkmal von Belegritter.

## Grundsätze

1. **Volle Souveränität für den Betreiber.** Betreiber ist, wer die Anwendung ausführt. Er wählt Modell, Anbieter und Standort und kann alle drei wechseln, ohne Regeln, Protokoll oder Arbeitsweise zu verlieren. Regeln und Protokoll liegen deshalb in offenen, lesbaren Formaten auf seinem Rechner.
2. **Keine Telemetrie.** Auch die Voreinstellungen eingebauter Bibliotheken werden abgeschaltet ([harness.md](harness.md)). Ein automatischer Test lässt keine Stelle im Programm zu, die ein neues Ziel im Netz anspricht: Erlaubt sind Lexware, der KI-Anbieter, den der Nutzer mit seinem Schlüssel gewählt hat, das Modell auf dem eigenen Rechner, das Laden der Texterkennung und des Sprachmodells, die Auskunft zum Abo, der Vermittler zum gekoppelten Handy, der Push-Dienst dieses Handys, auf Wunsch das eigene Gmail-Postfach und das eigene Konto bei Amazon, für Belege in fremder Währung der Wechselkurs der Europäischen Zentralbank und das Impressum einer Webseite, die du selbst in deinem Satz nennst. Die EZB erfährt dabei nur Währung und Tag. Was das Browserfenster darüber hinaus aufruft, bestimmen die Seiten von Lexware und Amazon.
3. **Europa zuerst.** Empfohlen werden lokale Modelle und Anbieter, die in der EU verarbeiten und einen Vertrag zur Auftragsverarbeitung (AVV) anbieten.
4. **Kurz hinweisen, nicht verbieten.** Andere Anbieter bleiben wählbar. Die Anwendung sagt vor der ersten Übertragung in einem Satz, was wohin geht, und der Nutzer bestätigt es mit dem Knopf. Gibt es dasselbe Modell mit Verarbeitung in der EU und kann Belegritter es ansprechen, bietet sie es an. *Wer bei Claude bleiben möchte, bekommt Amazon Bedrock mit `eu`-Profil oder Google Cloud mit dem Endpunkt `eu` vorgeschlagen, samt der Modelle, die es dort gibt.*
5. **Dokumente bleiben lokal.** Texterkennung läuft immer auf dem Rechner des Betreibers. In die Cloud gehen nur ausgewählte, bereinigte Textfelder. Eine Datei geht nur hinaus, wenn Belegritter sie nicht sicher lesen kann und der Nutzer für genau diesen Beleg Ja sagt (siehe [Schwer lesbare Belege](#weg-eines-belegs)).
6. **Sicher ohne Fachwissen.** Installieren, bei Lexware anmelden, Anbieter wählen: Die Voreinstellungen sind so gewählt, dass kleine Unternehmen danach nichts weiter absichern müssen, was wir ihnen abnehmen können.

## Stufen für KI-Anbieter

Die Einteilung ist unsere eigene. Zur Wahl stehen heute OpenAI, das ChatGPT-Abo des Nutzers, Anthropic, Google und der Vermittler OpenRouter (Stufe 4), Mistral, Hetzner, STACKIT und Scaleway (Stufe 2) und Modelle auf dem eigenen Rechner (Stufe 1). Bei der Auswahl steht, an wen das Gespräch geht, wo der Anbieter sitzt, was dort mit den Daten geschieht und was wir empfehlen. Die Wahl trifft der Nutzer, auch wenn ein Anbieter mit den Eingaben trainiert. Wechselt oder trennt er den Anbieter, bricht der Code jede Anfrage an den bisherigen ab, auch wenn sie nach einer Störung nur auf den nächsten Versuch wartet (`src/server/thinker.ts`). Modelle, die Ollama an einen fremden Server weiterreicht, stehen nicht unter *Auf diesem Rechner* zur Wahl, auch nicht unter anderem Namen.

| Stufe | Bedeutung | Verhalten der Anwendung |
|---|---|---|
| **1 Lokal** | Modell läuft auf dem Rechner des Betreibers | empfohlen |
| **2 Europäischer Anbieter, Verarbeitung in der EU** | z. B. Hetzner, IONOS, STACKIT, Scaleway, Mistral | empfohlen, mit Hinweisen zur richtigen Einstellung |
| **3 US-Anbieter, Verarbeitung auf die EU begrenzt** | z. B. Microsoft Foundry mit EU-Datenzone, Amazon Bedrock mit `eu`-Profil, Google Cloud mit Endpunkt `eu` | wählbar, mit Hinweis auf den Sitz des Anbieters; nur mit der EU-Einstellung |
| **4 Verarbeitung außerhalb der EU möglich** | z. B. OpenAI, Anthropic und Google direkt | zweite Wahl: ein Satz nennt Anbieter und Land, der Knopf ist die Bestätigung |

### Was die Anbieter zusagen

| Anbieter | Verarbeitung | Speicherung und Training | Zu beachten |
|---|---|---|---|
| **Hetzner Inference API** | „Without exception, the models run in our own data centers“, „Your data stays in the EU“ ([Produktseite][hetzner-p]) | „Requests and responses are never stored permanently, neither on disks nor in logs. They are not used for model training.“ Wiederholtes liegt kurz im Arbeitsspeicher ([Overview][hetzner-o]) | „Our existing DPA form covers the inference service as well.“ ([FAQ][hetzner-f]) Den Vertrag schließt der Nutzer in seinem Kundenkonto |
| **IONOS AI Model Hub** | „data processing is confined within Germany“ ([Doku][ionos]) | „excluded from training purposes“ (ebd.) | OpenAI-kompatible Schnittstelle ([Produktseite][ionos-p]) |
| **STACKIT AI Model Serving** | Region `eu01` in der Adresse der Schnittstelle ([FAQ][stackit-faq]) | „We do not store any customer data from the requests.“, „We do not train any models using your data.“ (ebd.) | OpenAI-kompatibel; Modelle mit Werkzeug-Aufrufen vorhanden ([Modelle][stackit-m]). Den Vertrag zur Auftragsverarbeitung gibt es bei den [AGB der Cloud-Dienste][stackit-avv] |
| **Scaleway Generative APIs** | „hosted in a secure data center located in Paris, France“ ([FAQ][scw-faq]) | „By default we apply a Zero Data Retention Policy“; bei Störungen und Missbrauch Speicherung „for up to two weeks“ ([Privacy][scw]) | |
| **Mistral** | „By default, your data is hosted in the European Union.“ Je nach Funktion „temporarily transferred outside of the European Union“ ([Hilfe][mi-loc]) | Der AVV erlaubt Training, „unless Customer is or has opted-out of training“ ([DPA][mi-dpa]). Zero Data Retention „only with pay-as-you-go and only for stateless API calls“ ([Hilfe][mi-zdr]) | Belegritter benutzt die Adresse `api.eu.mistral.ai`: „Multiple data centers in EU and EFTA countries“ ([Regional inference][mi-region]). Die Einrichtung bittet, das Training abzuwählen |
| **Microsoft Foundry** | Datenzone: „processes data only within the Microsoft-specified data zone (US, EU, or Asia Pacific (APAC))“. „Global types: May be processed in any Azure region“ ([Deployment types][ms-dep]) | Auffällige Anfragen können gespeichert und von Menschen geprüft werden; in Europa sitzen die Prüfer im EWR, „unless documented exceptions apply“ ([Data privacy][ms-priv]) | Nur Data Zone (EU) oder eine europäische Region wählen, nie „Global“. **Claude gibt es dort nur als Global Standard oder „Data Zone Standard (US)“** ([Claude in Foundry][ms-claude]), also Stufe 4 |
| **Amazon Bedrock** | Anfragen an ein `eu`-Profil „stay within that geography“ ([Geographic inference][aws-geo]) | Modellhersteller „don't have access to Amazon Bedrock logs or to customer prompts and completions“ ([Data protection][aws-dp]) | Weg zu Claude mit EU-Verarbeitung. Nicht jedes Modell hat ein `eu`-Profil: Opus 5.5, Sonnet 5.5 und Haiku 5.5 ja, Opus 5.6 und Sonnet 5.6 nein ([Modelltabelle][an-bedrock]) |
| **Google Cloud (Google managed)** | Endpunkt `eu`: „Requests go to any region in the United States (`"us"`) or the European Union (`"eu"`)“ ([Claude auf Google Cloud][an-google]) | nicht untersucht | zweiter Weg zu Claude mit EU-Verarbeitung |
| **OpenAI direkt** | Belegritter wählt keine Region | „data sent to the OpenAI API is not used to train or improve OpenAI models (unless you explicitly opt in to share data with us)“; Protokolle gegen Missbrauch „retained for up to 30 days“ ([Your data][oai-data]) | Stufe 4. Belegritter schaltet das Aufbewahren der Antworten ab (`store: false`) |
| **Google (Gemini API)** | Belegritter wählt keine Region | Bei bezahlten Diensten gilt: „Google doesn't use your prompts (…) or responses to improve our products“. Im Europäischen Wirtschaftsraum gilt das für alle Dienste, „including Google AI Studio and unpaid quota in the Gemini API“ ([Bedingungen][goo-terms]) | Stufe 4. Bezahlten Zugang nutzen: „You may use only Paid Services when making API Clients available to users in the European Economic Area“ (ebd.). Die Einrichtung bittet darum |
| **Anthropic direkt** | „Only `"us"` and `"global"` are available.“ ([Data residency][an-res]) | AVV vorhanden: „Customer is the controller and Anthropic is Customer’s processor“, mit Standardvertragsklauseln ([DPA][an-dpa]). „Anthropic may not train models on Customer Content from Services.“ ([Bedingungen][an-terms]) | Stufe 4 |
| **ChatGPT-Abo** (OpenAI) | Wie OpenAI. Belegritter schickt `store: false` | Privates Abo: „we may use your content to train our models“, abschaltbar unter *Improve the model for everyone* ([Training][gpt-train], [Data controls][gpt-controls]). Business: „By default, we don't use inputs or outputs“ ([Training][gpt-train]) | Stufe 4. Die Auswahl nennt den Schalter und empfiehlt für echte Belege ChatGPT Business, denn dafür gibt es den Vertrag zur Auftragsverarbeitung ([Enterprise privacy][gpt-dpa]) |
| **OpenRouter** (Vermittler) | Reicht die Anfrage an eine Firma weiter, bei der das Modell läuft. Verarbeitung nur in der EU gibt es „On the Business and Enterprise plans“ ([Provider logging][or-log]) | OpenRouter selbst: „does not store your prompts or responses, *unless* you opt in“ ([Data collection][or-data]). Die Firmen dahinter haben eigene Regeln; mit `data_collection: "deny"` nimmt OpenRouter „only providers which do not collect user data“ ([Provider selection][or-sel]) | Stufe 4. Belegritter verlangt `deny` bei jedem bezahlten Modell. Bei kostenlosen nicht, und die Auswahl sagt, dass dort trainiert werden kann, und empfiehlt den Übungsbetrieb |

### Anmelden statt Schlüssel

Stand: 2026-12-23. Für Menschen ohne IT-Kenntnisse ist eine Anmeldung leichter als ein API-Schlüssel. Was die Anbieter fremden Anwendungen erlauben:

| Anbieter | Anmeldung mit dem eigenen Abo | Quelle |
|---|---|---|
| **ChatGPT-Abo** | ja, für „open-source and locally hosted apps“. Belegritter trägt sich dabei unter seinem Namen ein und bekommt nur das Recht, das Abo zu benutzen, keinen Zugriff auf die Unterhaltungen dort. Der Zugang gilt eine Stunde, wird von selbst erneuert, liegt verschlüsselt auf dem Rechner und wird beim Trennen ungültig gemacht (`src/agent/chatGptSignIn.ts`) | [OpenAI][siwc-os] |
| **OpenRouter** | ja, mit einem eigenen Konto dort. Der Belegritter bekommt dabei einen Schlüssel, den der Nutzer bei OpenRouter jederzeit löschen kann (`src/agent/openRouterSignIn.ts`) | [OAuth PKCE][or-oauth] |
| **Google** | nur ein Pilot bis 09.01.2027 für Google AI Ultra; Google gibt den Zugang je Anwendung frei | [Google-Forum][g-pilot], [pi-ai-README][pi-g] |
| **Claude** | nein: „Anthropic does not permit third-party developers to offer Claude.ai login into their own applications“ | [Anthropic][an-login] |

Die Anmeldung mit ChatGPT gilt als **Stufe 4**. Die Anwendung bietet sie zum Kennenlernen an und empfiehlt dafür den Übungsbetrieb mit erfundenen Belegen. Wer sie mit eigenen Daten nutzen will, bekommt denselben kurzen Hinweis wie bei jedem Anbieter dieser Stufe. Der [Weg eines Belegs](#weg-eines-belegs) gilt unverändert.

## Weg eines Belegs

Art. 5 DSGVO verlangt, dass personenbezogene Daten „auf das für die Zwecke der Verarbeitung notwendige Maß beschränkt“ sind ([Art. 5 Abs. 1 lit. c][art5]). Jeder Beleg durchläuft deshalb diese Schritte, und nur der letzte darf den Rechner verlassen:

1. **Text gewinnen, lokal.** Die genaueste Quelle zuerst: strukturierte Rechnungsdaten (eine ZUGFeRD-Rechnung enthält „in einem PDF-Dokument (PDF/A-3) strukturierte Rechnungsdaten im XML-Format“, [FeRD][zugferd]), dann die Textebene des PDFs, und nur bei Scans und Fotos die Texterkennung. Kandidaten dafür stehen in [harness.md](harness.md#texterkennung-lokal).
2. **Felder auslesen, lokal.** Lieferant, Datum, Betrag, Steuer, Rechnungsnummer, Leistung.
3. **Regeln anwenden, lokal.** Was eine eindeutige Regel entscheidet, entscheidet Code. Ist der Beleg damit erledigt, geht nichts hinaus.
4. **Bereinigen, lokal.** Namen von Personen, Durchwahlen, persönliche E-Mail-Adressen, IBAN und Kundennummern werden entfernt oder durch Platzhalter ersetzt.
5. **Modell fragen.** Nur die Felder, die für die offene Frage nötig sind, an den gewählten Anbieter. Mit einem lokalen Modell bleibt auch dieser Schritt auf dem Rechner.

**Postfach:** Google bekommt die Suchwörter, also ein Wort aus dem Namen des Empfängers oder den Betrag, dazu den Zeitraum. Beides betrifft Mails, die ohnehin bei Google liegen. Die Anhänge liest Belegritter auf diesem Rechner, und ein Modell bekommt davon nichts. Behalten wird nur die passende Rechnung, dazu je Abbuchung der Dateiname und der Tag der Suche.

**Amazon:** Belegritter blättert im Browserfenster in den Bestellungen des Nutzers, in dessen eigener Anmeldung. Amazon sieht dabei, welche Bestellungen und Rechnungen geöffnet werden, aber nichts aus der Buchhaltung. Behalten wird dasselbe wie beim Postfach.

**Kontostand und feste Kosten:** Wie lange dein Geld reicht, rechnet Belegritter auf diesem Rechner aus. Den Kontostand liest er zusammen mit den Umsätzen aus Lexware und merkt ihn sich nur, solange er läuft. Fragst du im Gespräch danach, bekommt der gewählte Anbieter die Antwort zu lesen, also den Kontostand, die Summen und deine festen Kosten mit Empfänger, Betrag und Termin. Bekannte Namen von Personen, etwa eines Vermieters, ersetzt er auch darin durch Platzhalter. Unter *Berichte* geht nichts davon hinaus.

**Steuertermine:** Lässt du einen Steuerbescheid ablesen, geschieht das ganz auf diesem Rechner. Kein Modell bekommt ihn zu sehen. Speicherst du die Beträge, bleibt der Bescheid mit ihnen in der Datenbank auf diesem Rechner, damit du ihn für vier Termine nur einmal abgeben musst. Löschst du die Beträge eines Jahres, löscht Belegritter auch den Bescheid. Sagst du Ja zu einem Beleg für eine Vorauszahlung, legt er ihn in Lexware an und hängt den Bescheid daran. Dort sieht ihn, wer Zugriff auf deine Belege hat, etwa deine Kanzlei. Wer deine Voranmeldung abgibt, speichert Belegritter ebenfalls hier. Ist eine Steuer überfällig, sieht er in Lexware nach, ob auf einem Bankkonto genug Geld dafür liegt. Den Kontostand gibt er nicht weiter. Erinnert er dich an eine Steuer, steht der Satz mit Betrag und Tag im Gespräch, und das liest dein Modell bei der nächsten Nachricht mit.

**Geschäftsessen:** Anlass und Teilnehmer, die der Nutzer einträgt, stehen danach in Lexware am Beleg und im Logbuch auf diesem Rechner. Ein Modell bekommt sie nur, wenn der Nutzer sie dem Assistenten sagt, statt sie an der Rückfrage einzutragen.

**Überweisungen:** Ob und wohin zu überweisen ist, liest der Code auf dem Rechner aus dem Belegtext. Kein Modell sieht dafür den Beleg oder die IBAN. Die eigene Steuernummer liegt in der Datenbank von Belegritter und geht nur zu Lexware, wenn sie laut Regel im Verwendungszweck steht. Nennt der Nutzer sie im Gespräch, liest sie dort auch der Assistent.

**Rechnungen und Mahnungen verschicken:** Die E-Mail verschickt Lexware, an die Adresse, die dort am Kontakt steht. Adresse und Text sieht kein Modell. Empfänger, Betreff und Text stehen danach im Logbuch auf diesem Rechner und in der Frage im Gespräch.

**Kontakte anlegen und ändern:** Name, E-Mail-Adresse, Telefon und Anschrift aus deinem Satz gehen an Lexware und stehen danach im Gespräch und im Logbuch auf diesem Rechner. Den Satz liest der Assistent mit dem Modell, das du gewählt hast.

**Angebote und Rechnungen wie beim letzten Mal:** Die Texte der Vorlage, Name und Ort des alten und des neuen Kunden und die neuen Positionen mit Preisen gehen an das Modell, das sie anpasst: das des Assistenten, sonst ein lokales. An einen Anbieter in der Cloud gehen Namen von Personen dabei nur als Platzhalter.

**Anschrift aus dem Impressum:** Sagst du *Anschrift wie im Impressum auf www.burg-zinne.example*, ruft Belegritter genau diese Webseite ab, höchstens noch ihr Impressum (`src/portals/website.ts`). Nennt der Assistent eine andere Seite als der Nutzer, ruft der Code sie nicht auf. Die Webseite erfährt dabei wie bei jedem Besuch deine IP-Adresse, aber nichts über dich, deinen Satz oder deine Buchhaltung. Es läuft kein Skript der Seite, und es gibt keine Cookies. Die Anschrift sucht fester Code heraus, der Text der Seite geht an kein Modell. IP-Adressen und Namen aus dem eigenen Netz wie `fritz.box` öffnet er nicht. Vor jedem Aufruf und jeder Weiterleitung sieht er nach, wohin der Name führt; zeigt er ins eigene Netz, bleibt die Seite zu.

**Der Assistent** (`src/agent/assistant.ts`) denkt mit dem Modell, das der Nutzer in der Übersicht wählt. Dort steht, an wen das Gespräch geht, und der Knopf ist das Ja dazu. Mit einem Modell auf dem eigenen Rechner bleibt alles dort. An einen Anbieter in der Cloud gehen der Satz des Nutzers, die letzten 40 bis 59 Nachrichten samt Beträgen, Daten und Positionen und was die Werkzeuge anzeigen, aus den letzten acht bis elf Runden auch noch einmal. Mit jeder Nachricht geht auch mit, was der Nutzer unter *Dein Geschäft* gewählt und geschrieben hat, was in den Einstellungen von Lexware steht (Unternehmenstyp, EÜR oder Bilanz, Umsatzsteuer oder Kleinunternehmer, Ist- oder Soll-Versteuerung, Kontenrahmen), und bei einer Gesellschaft ohne privaten Bereich ein Hinweis darauf. Auch Sätze aus den Blättern *Neue Regel* und *Rechnung oder Angebot* gehen ins Gespräch. Der Assistent meldet sich auch, ohne dass der Nutzer etwas sagt: einmal am Tag mit der Kurzmeldung und an jedem Tag mit einer Wiedervorlage. Bespricht er offene Rückfragen, gehen dazu je Beleg Lieferant, Belegnummer, Datum, Betrag, Zweifel und Vorschlag mit, bei mehreren Posten auch deren Text, Betrag und Steuersatz. Zu diesen Belegen, zu neuen, die er sich ansieht, und zu einzelnen, die er heraussucht, gehen außerdem je Beleg höchstens fünf Sätze oder Zeilen mit, in denen etwas zu Steuer oder Zahlung steht, etwa zu Skonto oder § 13b. Steht darin eine Kennung, eine Kontonummer, eine E-Mail-Adresse oder *Herr* und *Frau*, bleibt der ganze Satz hier (`src/core/remarks.ts`). Fragt der Nutzer nach seinen Regeln, liest der Assistent ihren Wortlaut. Dasselbe gilt für Notizen an Zahlungen und für die Texte eines Entwurfs: über und unter den Positionen, in ihren Beschreibungen, in Zeilen ohne Preis und in der Zahlungsbedingung. Firmennamen gehen im Klartext mit. Personen und Ansprechpartner aus den Kontakten, Namen, die auf einem offenen Beleg anstelle deines Betriebs als Empfänger stehen, Namen hinter *Herr* und *Frau*, E-Mail-Adressen, Telefonnummern und IBANs ersetzt der Code vorher durch Platzhalter (`src/core/aliases.ts`). Dasselbe gilt für Kunden auf eigenen Rechnungen und für Namen am Konto, wenn sie nach einem Menschen aussehen (`src/core/privateNames.ts`). In einer Praxis, einer Kanzlei oder Beratung zählt jeder Kunde als Person, der nicht erkennbar ein Betrieb ist. Dort rät der Belegritter außerdem dringend zu einem Modell auf dem eigenen Rechner oder zu einem Anbieter aus Europa, bei der Auswahl und solange ein anderes gewählt ist. Andere Namen, etwa im Verwendungszweck, erkennt er nicht. Lassen sich die Kontakte nicht laden, geht nichts hinaus. Belege und Scans als Datei schickt der Assistent nicht mit, er kann nur vorschlagen, einen schwer lesbaren ablesen zu lassen. Damit die Schritte weniger kosten, speichern die Anbieter Wiederholtes für kurze Zeit zwischen. Laut Anthropic bleiben dabei nur Zwischenwerte des Modells und Prüfsummen im Arbeitsspeicher und werden danach gelöscht ([Prompt caching][anth-cache], gelesen am 26.12.2026). Ohne diese Wahl ist der Assistent aus. Trennt der Nutzer ihn, vergisst Belegritter den Schlüssel sofort, und auch eine laufende Arbeit fragt nichts mehr.

**Schwer lesbare Belege** (`src/agent/readReceipt.ts`): Fehlen auf einem Beleg Angaben oder passen sie nicht zusammen, bietet Belegritter an, dass das gewählte Modell ihn abliest. Das geht mit OpenAI, Anthropic, Google und Mistral, und der Nutzer entscheidet für jeden Beleg einzeln, in der Rückfrage oder im Gespräch. Das Ja im Gespräch gilt nur für den Anbieter und das Modell, die in der Frage stehen; nach einem Wechsel fragt er neu. Nach dem Ja gehen alle Dateien dieses Belegs ganz und unverändert an diesen Anbieter, mit allen Namen, Anschriften und Bankverbindungen darauf. Fotos werden dafür nur in ein PDF verpackt. Im Protokoll steht, dass eine Datei hinausging, aber nicht ihr Inhalt. Zurück kommen Lieferant, Empfänger, Nummer, Datum, Beträge, Posten und Bankverbindungen. Belegritter behält sie auf dem Rechner, bis am Beleg eine andere Datei hängt, prüft sie wie selbst Gelesenes und bucht sie nie von allein. Für Überweisungen gelten sie nicht: Dort zählt nur, was Belegritter selbst gelesen hat.

**Das Gespräch** liegt in der Datenbank von Belegritter auf dem Rechner des Nutzers. Ohne eingerichteten Assistenten geht davon nichts an ein Modell; Knöpfe wirken trotzdem. **Eine eingefügte Abrechnung,** also eine Tabelle mit mehr als drei Zeilen und mehr als drei Beträgen, bekommt auch der Assistent nicht zu sehen, denn darin stehen fremde Kunden. Er erfährt nur den Anfang und die Zahl der Zeilen, die Zahlungen ordnet der Code zu (`src/core/payout.ts`). Gespeichert wird davon ebenfalls nur der Anfang. Der Merkzettel liegt in derselben Datenbank. Liest Belegritter ihn im Gespräch vor, gehört das zu den Nachrichten, die der Assistent sieht.

**Zugang vom Handy, freiwillig** (`src/remote/`, `vermittler/server.ts`, `scripts/phoneApp.ts`): Alle Zusagen oben gelten für die Arbeit am Rechner. Wer zusätzlich ein Handy koppelt, benutzt unseren Server als Vermittler. Der Zugang ist aus, bis der Nutzer in der Übersicht ein Handy koppelt; vorher spricht der Belegritter nicht mit dem Vermittler. Danach läuft alles zwischen Handy und Rechner verschlüsselt durch ihn. Er kennt den Schlüssel nicht und speichert nichts. Sehen kann er die IP-Adressen beider Geräte, ihre öffentlichen Schlüssel, eine zufällige Kennung des Rechners und wann wie viele Daten fließen. Er läuft auf einem Server von uns bei netcup in Deutschland, davor nimmt Cloudflare die Verbindungen entgegen und sieht dieselben technischen Angaben. Die Oberfläche lädt das Handy woanders, von GitHub Pages; GitHub sieht dabei seine IP-Adresse. So kann der Vermittler dem Handy keinen veränderten Code schicken. Wer das öffentliche Repo in der Hand hat, könnte es, dort ist aber jeder Wechsel der Fassung zu sehen ([architektur.md](architektur.md#8-oberfläche-am-desktop-und-am-handy)). Auf dem Handy bleibt nur sein Schlüsselpaar und die Adresse des Rechners, keine Belege und kein Gespräch.

**Benachrichtigungen am Handy, freiwillig** (`src/remote/push.ts`): Aus, bis der Nutzer sie am Handy einschaltet. Dann schickt der Rechner eine Nachricht an den Push-Dienst, den der Browser des Handys vorgibt, etwa bei Apple oder Google. Der Text ist für das Handy verschlüsselt ([RFC 8291](https://www.rfc-editor.org/rfc/rfc8291)) und nennt nur, wie viele Fragen warten, keine Namen und keine Beträge, denn er erscheint auch auf dem Sperrbildschirm. Der Dienst sieht die IP-Adresse des Rechners, den Zeitpunkt und den öffentlichen Schlüssel, mit dem sich der Rechner ausweist. Unser Vermittler ist nicht beteiligt. Der Rechner schickt nur an bekannte Push-Dienste, nicht an jede Adresse, die ein Handy nennt.

**Testzeit und Abo** (`src/server/subscription.ts`): Ob ein Abo bezahlt ist, fragt der Belegritter bei einer eigenen Auskunft nach. Hinaus geht dabei nur eine zufällige Nummer der Installation, und erst, wenn der Nutzer die Bezahlseite geöffnet hat. Bezahlt wird bei Stripe.

**Neue Versionen** (`src/server/newVersion.ts`): Beim Start und dann einmal am Tag sieht der Belegritter auf GitHub in der Liste der Versionen nach, ob es eine neuere gibt. GitHub erfährt dabei die IP-Adresse und dass ein Belegritter fragt, sonst nichts, auch nicht die eigene Version. Gibt es eine neue, steht unter der Navigation ein Knopf zum Herunterladen, bei einem Sicherheitsupdate ein Band über jeder Seite. Geladen und installiert wird nichts von selbst. Wer aus dem Quelltext arbeitet, dessen Belegritter fragt nicht.

**Sprechen und Vorlesen** (`src/speech/`, `app/src/app/features/chat/read-aloud.ts`): Was der Nutzer ins Mikrofon sagt, wird auf seinem Rechner zu Text. Ton und Text werden dabei nicht gespeichert, der Text steht im Eingabefeld und geht erst mit dem Abschicken denselben Weg wie Getipptes. Einmalig geladen wird dafür das Modell. Vorgelesen wird nur mit Stimmen, die der Browser als auf dem Gerät laufend ausweist.

**Jede Anfrage steht im Protokoll** (`src/storage/requestStore.ts`), bevor sie hinausgeht: Empfänger, Modell, Zweck, Wortlaut und danach die Kosten. Der Nutzer liest es in der Übersicht unter *Was gesendet wurde* nach, Angaben an die Werkzeuge und ihre Ergebnisse dort als lesbare Zeilen ohne leere Felder. Es liegt nur auf seinem Rechner und reicht 30 Tage zurück. Eine Sicherung der Datenbank von vor einem Update löscht der Belegritter ebenfalls nach 30 Tagen. Schickt ein Schritt frühere Nachrichten noch einmal mit, steht dort nur, was dazukam. Die Anleitung für den Assistenten und die Beschreibung der Werkzeuge fehlen im Protokoll, denn sie sind immer gleich. Die Anleitung steht in der Übersicht unter *Startprompt ändern*. Hat der Nutzer sie selbst geschrieben, geht seine Fassung mit, Namen bekannter Personen auch dort als Platzhalter. Die Prüfung eines neuen Schlüssels fragt den Anbieter nur nach dem Modell und steht deshalb nicht darin. Auch was an ein Modell auf dem eigenen Rechner geht, steht dort nicht, denn es wird nicht gesendet.

**Nur bei der Entwicklung** gibt es zusätzlich einen [Mitschnitt](mitschnitt.md), der alles im Klartext auf dem Rechner festhält. In den fertigen Installern fehlt er.

### Was geschützt ist und was nicht

*Beispiel: der Brief einer Behörde.* Dass er von einem Finanzamt kommt, betrifft keine Person und darf ans Modell. Der Name im Feld *Sachbearbeitung* nicht.

- **Firmen und Behörden:** Die DSGVO gilt nicht für „als juristische Person gegründeter Unternehmen, einschließlich Name, Rechtsform oder Kontaktdaten der juristischen Person“ ([Erwägungsgrund 14][erw14]).
- **Menschen in Firmen:** Personenbezogen sind „alle Informationen, die sich auf eine identifizierte oder identifizierbare natürliche Person“ beziehen ([Art. 4 Nr. 1][art4]). Daraus schließen wir: Auch Geschäftspost enthält personenbezogene Daten, etwa Ansprechpartner, Unterschriften und Durchwahlen. Bei Einzelunternehmern und Freiberuflern ist oft schon der Name des Lieferanten einer.
- **Platzhalter sind keine Anonymisierung.** Lassen sie sich auf dem Rechner wieder auflösen, ist das Pseudonymisierung im Sinne von [Art. 4 Nr. 5][art4]. Sie verringert das Risiko, macht die Daten aber nicht automatisch frei.
- **Wer einmal einen Platzhalter bekam, behält ihn** (`src/storage/chatStore.ts`). Das Gespräch geht mit jeder Nachricht noch einmal hinaus, auch nach einem Neustart, wenn die Zahlung oder der Beleg mit dem Namen gerade nicht geladen ist. Deshalb liegen diese Namen in der Datenbank auf dem Rechner. Tragen zwei Personen denselben Nachnamen, steht der Platzhalter für das geschriebene Wort, damit niemand verwechselt wird.
- **Was der Assistent aus dem Logbuch und zu Überweisungen erfährt,** ist gekürzt: Anlass und Gäste eines Geschäftsessens, Verwendungszweck und Mailadressen sieht nur der Nutzer.
- **Automatische Erkennung übersieht Namen.** Presidio, ein verbreitetes Werkzeug dafür, warnt selbst: „there is no guarantee that Presidio will find all sensitive information“ ([README][presidio]). Wir senden deshalb ausgewählte Felder statt eines bereinigten Volltexts: Was nicht ausgewählt ist, kann auch nicht übersehen werden.

### Ausnahme: Personen als Zweck

Manche Aufgaben brauchen den Namen, etwa *Ansprechpartner beim Kontakt speichern*. Das geht: Das Auslesen und das Speichern in Lexware brauchen kein Cloud-Modell. Muss doch eines die Namen sehen, bietet die Anwendung dafür nur die Stufen 1 bis 3 an, bevorzugt 1 und 2.

## Rechtlicher Rahmen und Grenzen

- **Der Betreiber ist Verantwortlicher im Sinne der DSGVO.** Er „ist für die Einhaltung des Absatzes 1 verantwortlich und muss dessen Einhaltung nachweisen können“ ([Art. 5 Abs. 2][art5]). Das kann ihm keine Software abnehmen.
- **AVV mit dem KI-Anbieter:** Auftragsverarbeitung „erfolgt auf der Grundlage eines Vertrags“ ([Art. 28 Abs. 3][art28]). Den Vertrag schließt der Betreiber mit seinem Anbieter. Bei der Auswahl und auf der Karte *Dein Assistent* steht dauerhaft der Hinweis darauf mit einem Link auf den Vertrag.
- **Drittland:** Übermittlungen in Länder außerhalb der EU sind nur unter den Bedingungen von Kapitel V zulässig ([Art. 44][art44]). Deshalb nennt der Hinweis in Stufe 4 das Land.
- **Das Projekt erhält keine Buchhaltungsdaten.** Wer ein Abo abschließt, gibt bei Stripe Rechnungsanschrift und Steuernummer an, und die Auskunft zum Abo erfährt die zufällige Nummer der Installation.
- **Was wir versprechen:** sichere Voreinstellungen, nachlesbarer Code, ehrliche Hinweise. **Was wir nicht versprechen:** Rechtssicherheit im Einzelfall. Das Projekt leistet keine Rechtsberatung, und die Bewertung eines Anbieters trifft der Betreiber.

Tests mit Anbietern der Stufe 4 sind zulässig. Wer mit echten Daten testet, entscheidet das für seine eigenen Daten selbst; ins Repo gelangen sie nie.

## Offene Fragen

1. AVV von IONOS, STACKIT und Scaleway: Wo liegt er, gilt er automatisch, und welche Unterauftragnehmer nennt er?
2. Mistral: Welche Funktionen übertragen Daten aus der EU hinaus, und betrifft das die reine Chat- und OCR-Schnittstelle?
3. Reicht unser Verständnis der Rollen (Betreiber, Anbieter, Projekt)? Vor der ersten Veröffentlichung für andere fachkundig prüfen lassen, ebenso die Warntexte.
4. Welche Modelle der Stufen 1 und 2 ordnen deutsche Belege anhand weniger Textfelder zuverlässig zu? Test mit erfundenen Belegen.
5. Wie erkennen wir Namen in Feldern, die ans Modell gehen sollen (z. B. im Leistungstext), und wie oft werden sie übersehen?

[siwc-os]: https://developers.openai.com/siwc/token-sharing-open-source
[g-pilot]: https://discuss.ai.google.dev/t/feature-request-expand-3rd-party-oauth-access-to-google-ai-pro-or-introduce-an-ai-focused-mid-tier-plan/212289
[pi-g]: https://github.com/earendil-works/pi/blob/main/packages/ai/README.md
[an-login]: https://code.claude.com/docs/en/legal-and-compliance
[ionos]: https://docs.ionos.com/cloud/ai/ai-model-hub/ai-model-hub
[ionos-p]: https://cloud.ionos.de/managed/ai-model-hub
[stackit-faq]: https://docs.stackit.cloud/products/data-and-ai/ai-model-serving/faq/
[stackit-avv]: https://stackit.com/de/agb/cloud-services
[stackit-m]: https://docs.stackit.cloud/products/data-and-ai/ai-model-serving/basics/available-shared-models/
[hetzner-p]: https://www.hetzner.com/ai/inference-api
[hetzner-o]: https://docs.hetzner.com/ai/inference-api/overview
[hetzner-f]: https://docs.hetzner.com/ai/inference-api/faq
[scw]: https://github.com/scaleway/docs-content/blob/main/pages/generative-apis/security/data-privacy.mdx
[scw-faq]: https://github.com/scaleway/docs-content/blob/main/pages/generative-apis/faq.mdx
[mi-loc]: https://help.mistral.ai/en/articles/347629-where-do-you-store-my-data-or-my-organization-s-data
[mi-dpa]: https://legal.mistral.ai/terms/data-processing-addendum/
[mi-zdr]: https://help.mistral.ai/en/articles/347612-can-i-activate-zero-data-retention-zdr
[ms-dep]: https://learn.microsoft.com/en-us/azure/foundry/foundry-models/concepts/deployment-types
[ms-priv]: https://learn.microsoft.com/en-us/azure/foundry/responsible-ai/openai/data-privacy
[ms-claude]: https://learn.microsoft.com/en-us/azure/foundry/foundry-models/how-to/use-foundry-models-claude
[aws-geo]: https://docs.aws.amazon.com/bedrock/latest/userguide/geographic-cross-region-inference.html
[aws-dp]: https://docs.aws.amazon.com/bedrock/latest/userguide/data-protection.html
[an-bedrock]: https://platform.claude.com/docs/en/build-with-claude/claude-on-amazon-bedrock-legacy
[an-google]: https://platform.claude.com/docs/en/build-with-claude/claude-models-on-google-cloud/google-managed
[an-res]: https://platform.claude.com/docs/en/manage-claude/data-residency
[an-dpa]: https://www.anthropic.com/legal/data-processing-addendum
[an-terms]: https://www.anthropic.com/legal/commercial-terms
[gpt-train]: https://help.openai.com/en/articles/5722486-how-your-data-is-used-to-improve-model-performance
[gpt-controls]: https://help.openai.com/en/articles/7730893-data-controls-faq
[gpt-dpa]: https://openai.com/enterprise-privacy/
[or-log]: https://openrouter.ai/docs/guides/privacy/provider-logging
[or-data]: https://openrouter.ai/docs/guides/privacy/data-collection
[or-sel]: https://openrouter.ai/docs/guides/routing/provider-selection
[or-oauth]: https://openrouter.ai/docs/guides/overview/auth/oauth
[art5]: https://dsgvo-gesetz.de/art-5-dsgvo/
[art4]: https://dsgvo-gesetz.de/art-4-dsgvo/
[erw14]: https://dsgvo-gesetz.de/erwaegungsgruende/nr-14/
[zugferd]: https://www.ferd-net.de/standards/zugferd
[presidio]: https://github.com/data-privacy-stack/presidio
[art28]: https://dsgvo-gesetz.de/art-28-dsgvo/
[art44]: https://dsgvo-gesetz.de/art-44-dsgvo/
[oai-data]: https://developers.openai.com/api/docs/guides/your-data
[goo-terms]: https://aistudio.google.com/docs/terms
[mi-region]: https://docs.mistral.ai/inference/regional-inference
[anth-cache]: https://platform.claude.com/docs/en/build-with-claude/prompt-caching
