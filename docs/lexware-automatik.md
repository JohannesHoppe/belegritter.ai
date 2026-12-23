# Die eingebaute Automatik von Lexware Office

Stand: 2026-12-08. Quellen sind Artikel im Lexware-Hilfe-Center. Zitate wörtlich, jede Aussage mit Link; alle Links am 2026-12-08 gegen den Originaltext geprüft.

Lexware Office automatisiert an zwei Stellen: beim **Erfassen eines Belegs** und beim **Eintreffen von Bankumsätzen**.

## 1. Belegerfassung

- Beim Upload wird „automatisch der entsprechende Kunde oder Lieferant als Kontakt ausgewählt bzw. zur Neuanlage vorgeschlagen“ ([Belege richtig erfassen][h136]).
- Gelernt wird über Kontakte: „Durch konsistentes Buchen von hochgeladenen Belegen auf die dazugehörigen gespeicherten Kontakte lernt das System und schlägt zukünftig automatisch die passenden Kontakte vor.“ ([Belege richtig erfassen][h136])
- Die Kategorie sucht man per Stichwortsuche: Name der Tankstelle („z. B. Aral“), Kraftstoffart („z. B. Benzin“) oder Kontonummer („z. B. 4530 oder 6530“) ([Belege richtig erfassen][h136]). Ob und wie Lexware die Kategorie aus dem Belegtext vorbelegt, beschreibt der Artikel nicht.
- Die Steuer ist „durch die Art der Ausgabe oder Einnahme vorbelegt“; ohne eigenes Fälligkeitsdatum „übernimmt Lexware Office als Fälligkeitsdatum das Belegdatum“ ([Belege richtig erfassen][h136]).
- Fehlen Pflichtfelder, kann man den Beleg trotzdem speichern; er bleibt dann im Status „zu prüfen“ ([Belege richtig erfassen][h136]).
- Kontaktvorschläge vergleichen Daten auf dem Beleg mit gespeicherten Kontakten, u. a. Name, USt-ID und IBAN; „Je vollständiger deine hinterlegten Kontaktinformationen, desto präziser funktioniert das Matching.“ Bei Eingangsbelegen können nur gespeicherte Lieferantenkontakte genutzt werden, bei Ausgangsbelegen nur Kundenkontakte ([Intelligente Kontaktvorschläge][h041]).
- Schon im Belegformular kann Lexware einen passenden Bankumsatz vorschlagen: „Wenn der Bankumsatz passt, dann kannst du die Zuordnung einfach mit Speichern des Beleges übernehmen.“ Kriterien nennt der Artikel nicht ([Zuordnungsvorschläge in der Belegerfassung][h395]).

In der API entspricht das den Status `blank` (Texterkennung läuft) und `unchecked` (zu prüfen), siehe [lexware-public-api.md](lexware-public-api.md#lebenszyklus-eines-hochgeladenen-belegs).

## 2. Zuordnungsvorschläge für Bankumsätze

Quelle für diesen Abschnitt: [Zuordnungsvorschläge für deine Bankumsätze][h900].

Für neue Umsätze schlägt Lexware einen Beleg oder eine Kategorie vor; verbucht wird erst nach „ANNEHMEN“. Kriterien für einen Belegvorschlag, laut Artikel „unter anderem“:

- Zahlart im Beleg „Noch nicht bezahlt“ oder „Wird abgebucht“.
- Der offene Betrag des Belegs stimmt mit dem Betrag des Bankumsatzes überein, bei Skonto mit dem gekürzten Betrag.
- „Das Belegdatum liegt höchstens 90 Tage vor und höchstens 30 Tage nach dem Datum des Bankumsatzes.“ Stimmt nur der Betrag, darf das Belegdatum „bis zu 180 Tage vor und bis zu 90 Tage nach dem Datum des Bankumsatzes liegen. Dafür muss der Betrag einzigartig sein“.
- Hilfreich: „Die Belegnummer aus Lexware Office steht genau so im Verwendungszweck des Bankumsatzes. Auch Angaben aus der Notiz des Belegs erkennt Lexware Office im Verwendungszweck.“ Außerdem identischer Kontaktname und identische Kundennummer.

Weitere Fakten aus demselben Artikel:

- „Zuordnungsvorschläge kannst du nicht ausschalten.“
- „Abgelehnte Zuordnungsvorschläge kannst du nicht erneut erzeugen.“ Solche Umsätze stehen im Reiter „Umsätze zuordnen“.
- „Mit ALLE ANNEHMEN nimmst du maximal 1.000 Zuordnungsvorschläge auf einmal an.“, die ältesten zuerst.
- „Für private Bankkonten erstellt Lexware Office keine Zuordnungsvorschläge.“
- Weicht der Euro-Betrag eines Belegs in Fremdwährung durch die Umrechnung vom Umsatz ab, gibt es keinen Vorschlag.

## 3. Personalisierte Zuordnungsvorschläge (das Lernen)

Quelle für diesen Abschnitt: [Personalisierte Zuordnungsvorschläge][h927].

- „Lexware Office merkt sich, welcher Kategorie du bestimmte Bankumsätze zuordnest, z. B. die monatliche Kreditrate der Kategorie Darlehen.“
- „Je häufiger du ähnliche Bankumsätze auf dieselbe Weise zuordnest, desto sicherer erkennt Lexware Office das Muster.“
- „Auch aus abgelehnten Vorschlägen lernt Lexware Office“.
- Wirkt nur für neue Umsätze: „Deine Zuordnung berücksichtigt Lexware Office frühestens bei der nächsten Kontoaktualisierung“.
- Personalisierte Vorschläge zeigen „Neben den drei Sternen … zusätzlich das Symbol einer Person“; allgemeine Vorschläge erstellt Lexware „aus allen Zuordnungen im System“.
- **„Eigene Regeln für Zuordnungsvorschläge legst du nicht an, auch nicht anhand des Verwendungszwecks.“**
- **„Kein Muster erkennbar: Nicht bei allen Bankumsätzen erkennt Lexware Office ein Muster, z. B. wenn du ähnliche Bankumsätze unterschiedlichen Kategorien zuordnest.“**

Welche Merkmale „ähnlich“ ausmachen, etwa ob der Betrag zählt, steht nicht im Artikel.

## 4. Automatisierte Verbuchung (ohne Bestätigung)

Quelle: [Automatisierte Verbuchung: alle Optionen im Überblick][h086]. Die Optionen sieht man unter Finanzen → ⋮ → Finanzen-Einstellungen → Automatisierte Verbuchung → „OPTIONEN ANZEIGEN“.

1. **Geldtransit:** Umbuchungen zwischen eigenen geschäftlichen Girokonten und deren Unterkonten; Voraussetzung mindestens zwei als geschäftlich markierte Girokonten. Laut Artikel werden „Umbuchungen zwischen deinen Girokonten und PayPal“ oder anderen Zahlungsdienstleistern nicht erkannt.
2. **Überweisungen aus Belegen:** Überweisungen, die direkt aus einem Beleg übermittelt wurden; Voraussetzung Lexware Geschäftskonto.
3. **Belegvorschläge mit hoher Übereinstimmung** ([Details][h848]): Alle Bedingungen müssen zutreffen: Der Beleg ist eine in Lexware geschriebene Rechnung, die Belegnummer steht im Verwendungszweck, Kontakt und Betrag stimmen überein („Der Betrag muss exakt passen.“), das Konto ist geschäftlich oder gemischt genutzt. Ausdrücklich: „Eingangsrechnungen und hochgeladene Belege verbucht Lexware Office über diese Option derzeit nicht automatisch.“
4. **Belege aus Partner-Schnittstellen:** Bankumsätze, zu denen eine angebundene Partner-Schnittstelle (z. B. Qonto, Shopify, DreamRobot) einen passenden Beleg übermittelt hat.

Korrektur: „Einen falsch verbuchten Bankumsatz korrigierst du, indem du die Zuordnung auflöst.“, unter Finanzen → Umsätze, Button „ZUORDNUNGEN AUFLÖSEN“ ([Automatisierte Verbuchung][h086]).

## Warum das nicht reicht

Die folgenden Schlüsse leiten wir aus den Zitaten oben ab, sie stehen so nicht bei Lexware:

- **Tankstelle:** Tanken (Betrieb) und Kaffee mit Brötchen (privat) an derselben Tankstelle sind „ähnliche Bankumsätze“, die unterschiedlichen Kategorien zugeordnet werden. Dann erkennt Lexware laut [Hilfe][h927] kein Muster. Eine Regel wie *Tankstelle unter X € ist privat* lässt sich nicht anlegen, weil es keine eigenen Regeln gibt.
- **Telefonanbieter, Steuerberater:** Das Muster *immer dieselbe Kategorie* kann Lexware lernen. Eine Plausibilitätsprüfung beschreibt keiner der Artikel: Eine ungewöhnlich hohe Rechnung bekommt denselben Vorschlag, und eine Sonderregel wie *sehr große Steuerberater-Rechnung = Jahresabschluss* lässt sich nicht ausdrücken.
- **Keine Warnungen:** In keinem der Artikel ist von Warnungen bei Ausreißern die Rede.
- **Kein Einblick:** Welche Merkmale gelernt werden, ist nicht dokumentiert.

Daraus folgt der Ansatz von Belegritter: explizite, lesbare Regeln, Plausibilitätsprüfung gegen die eigene Buchungshistorie, Rückfrage bei Zweifel. Wie viel davon über die API geht, steht in [machbarkeit.md](machbarkeit.md).

[h136]: https://help.lexware.de/de-form/articles/548136-belege-richtig-erfassen
[h041]: https://help.lexware.de/de-form/articles/548041-intelligente-kontaktvorschlage-in-der-belegerfassung
[h395]: https://help.lexware.de/de-form/articles/10559395-zuordnungsvorschlage-in-der-belegerfassung
[h900]: https://help.lexware.de/de-form/articles/548900-zuordnungsvorschlage-fur-deine-bankumsatze
[h927]: https://help.lexware.de/de-form/articles/548927-personalisierte-zuordnungsvorschlage
[h086]: https://help.lexware.de/de-form/articles/548086-automatisierte-verbuchung-alle-optionen-im-uberblick
[h848]: https://help.lexware.de/de-form/articles/901848-automatisierte-verbuchung-belegvorschlage-mit-hoher-ubereinstimmung
