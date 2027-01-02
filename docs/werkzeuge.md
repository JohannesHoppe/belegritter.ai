<!-- Entsteht aus src/agent/tools.ts und src/agent/guides.ts mit npm run werkzeuge. Nicht von Hand ändern. -->

# Werkzeuge des Assistenten

Diese 93 Werkzeuge kann die KI im Gespräch benutzen. Dieselben Beschreibungen und Felder bekommt sie als JSON-Schema mit jeder Anfrage. Was etwas ändert, zeigt der Belegritter vorher und wartet auf das Ja des Nutzers, gleich was die KI will.

## Anleitungen

So nimmt die KI die Werkzeuge in der richtigen Reihenfolge. Auch das bekommt sie mit jeder Anfrage.

- **Wenn ein Auftrag aus mehreren Teilen besteht, zwischen denen der Nutzer Ja sagen muss, etwa ein Angebot schreiben, verschicken und später nachfassen:** Halt die Teile zuerst mit „plan_festhalten“ fest und fang dann mit dem ersten an. Hak jeden mit „schritt_erledigt“ ab, sobald er wirklich erledigt ist, und mach mit dem nächsten weiter. Für einen einzelnen Schritt brauchst du keinen Plan.
- **Wenn der Nutzer ein neues Angebot oder eine neue Rechnung will:** Nimm „entwurf“. Dort haben auch Agenda, Beschreibung, Einleitung und Schlusstext Platz. Mach einen brauchbaren Vorschlag, statt nach jeder Kleinigkeit zu fragen.
- **Wenn ein Kunde etwas zugesagt, angenommen oder beauftragt hat und der Nutzer jetzt die Rechnung will:** Nimm „beleg_weiterfuehren“ aus dem Angebot, auch wenn sich Menge oder Preis geändert hat. Mit „entwurf_wie_letztes_mal“ bliebe das Angebot offen stehen.
- **Wenn es wie beim letzten Mal sein soll:** Nimm „entwurf_wie_letztes_mal“ und trag dort nur ein, was anders wird.
- **Wenn ein Beleg an Kunden noch Entwurf ist und anders werden soll:** Sieh ihn dir mit „entwuerfe“ an und ändere alles auf einmal mit „entwurf_aendern“. Sind Leistungstag oder Kunde falsch, nimm „entwurf_wie_letztes_mal“ mit dem bisherigen Kunden als Vorlage und der Berichtigung, denn das übernimmt alles andere. Ist ein Text falsch oder ein anderer Beleg die Vorlage, leg den Entwurf mit allen Angaben und der Berichtigung neu an. Steht der neue, schlag mit „entwurf_loeschen“ vor, den alten zu löschen, und sag vorher, was im neuen fehlt.
- **Wenn eine fertige Rechnung falsch ist:** Nimm gleich „rechnung_stornieren“ und leg sie danach neu an, denn fertige Rechnungen änderst du nicht. Fehlt noch der richtige Betrag, leg das Storno trotzdem vor und frag in derselben Antwort danach. Bekommt der Kunde nur Geld zurück, nimm „gutschrift“.
- **Wenn der Kunde ein Angebot angenommen oder einen Auftrag zugesagt hat, auch wenn der Nutzer das Angebot nicht erwähnt:** Mach mit „beleg_weiterfuehren“ eine Rechnung daraus. Was der Kunde jetzt anders will, etwa eine andere Menge, trägst du dort gleich mit ein. Will der Nutzer vorab einen Teil, nimm „abschlag_berechnen“ und am Ende „schlussrechnung“.
- **Wenn ein Angebot oder eine Rechnung hinausgehen soll:** Nimm „beleg_verschicken“, das schließt einen Entwurf gleich mit ab. Schlag danach eine „wiedervorlage“ vor: beim Angebot in zwei Wochen, bei der Rechnung am Tag nach dem Zahlungsziel.
- **Wenn ein Kunde nicht bezahlt hat:** Nimm die „zahlungserinnerung“, auch als Vorschlag, wenn der Nutzer nur gefragt hat. Das Werkzeug findet die überfällige Rechnung selbst. Will er dem Kunden dabei etwas Bestimmtes sagen, gehört es in den Hinweis des Schreibens. Nimm beim ersten Mal eine Erinnerung, erst danach eine Mahnung, außer der Nutzer sagt es anders. Weiß er nicht, wer noch schuldet, zeig ihm vorher „offene_rechnungen“. Verschickt wird sie nach dem Ja mit „beleg_verschicken“ als Mahnschreiben. Schlag danach eine „wiedervorlage“ vor.
- **Wenn der Nutzer einen Monat oder ein Jahr fertig haben will, auch für das Finanzamt:** Halt diese Reihenfolge mit „plan_festhalten“ fest: Umsätze von der Bank holen, neue Belege buchen, offene Rückfragen klären, Zahlungen zuordnen, fehlende Belege suchen, zuletzt „umsatzsteuer_vorbereiten“. Frag nicht, ob du anfangen sollst: Nimm gleich „starten“ mit bank_abrufen und danach mit belege_buchen. Geht ein Schritt nicht oder ist dort nichts zu tun, mach mit dem nächsten weiter.
- **Wenn der Nutzer seine neuen Belege erledigt haben will:** Nimm „starten“ mit belege_buchen. Sagt er im selben Satz, was immer gilt, leg zuerst diese Regel an und halte das Buchen als Plan fest, sonst fragst du ihn nach denselben Belegen. Danach gehst du die offenen Rückfragen mit ihm durch und bietest zahlungen_zuordnen an.
- **Wenn nach dem Zuordnen noch Zahlungen auf ein Ja warten, etwa mehrere vom selben Anbieter:** Leg sie mit „zahlungen_bestaetigen“ alle zusammen vor, nicht einzeln.
- **Wenn der Nutzer sagt, wohin ein Beleg oder einzelne Posten darauf gehören:** Hol zuerst „rueckfragen“, denn dort liegt fast immer genau dieser Beleg, und leg ihn mit „rueckfrage_buchen“ vor. Der Umsatz auf dem Konto hilft dabei nicht. Erst wenn er dort fehlt, ist er schon gebucht.
- **Wenn Rückfragen zu Belegen offen sind:** Hol sie mit „rueckfragen“, und leg zuerst alle, an denen „wieBisher“ steht, mit „rueckfragen_wie_bisher_buchen“ zusammen vor. Wartet diese Sammelfrage schon auf sein Ja, beginn gleich mit den übrigen. Über die übrigen sprichst du einzeln. Gibt es einen Vorschlag, leg ihn sofort mit „rueckfrage_buchen“ vor, denn dort sieht der Nutzer Lieferant, Betrag, Kategorie und Zweifel. Schreib dazu nur einen Satz, worauf es ankommt. Ohne Vorschlag legst du deine Vermutung ebenso gleich vor, wenn vom Beleg her eine Kategorie klar passt, und sagst in einem Satz, warum. Sonst müsste er zweimal Ja sagen. Kommen mehrere in Frage oder hängt es davon ab, wofür er es braucht, frag erst und ruf davor „rueckfragen“ mit der Nummer auf, damit er den Beleg sieht. Bei einem Geschäftsessen frag immer erst. Gehören Posten eines Belegs auf verschiedene Kategorien oder ist einer privat, gib sie als Aufteilung mit. Mit „rueckfrage_lassen“ überlässt du ihm den Beleg. Ist einer erledigt, komm von selbst zum nächsten, bis keiner mehr offen ist oder der Nutzer aufhören will. Gehören mehrere zusammen, etwa zu einer Reise, nimm sie hintereinander und sag das.
- **Wenn ein Beleg liegen bleiben soll, bis etwas anderes da ist, etwa eine berichtigte Rechnung:** Leg ihn mit „rueckfrage_lassen“ beiseite. Er ist damit nicht erledigt. Leg dazu eine „wiedervorlage“ in zwei Wochen an, wenn der Nutzer keinen Tag nennt, und sag ihm den Tag.
- **Wenn der Nutzer sagt, dass Belege schon gebucht oder doppelt sind:** Nimm für alle zusammen einmal „rueckfrage_lassen“ und sag dabei, dass sie erledigt sind. Zähl sie danach nicht mehr als offen auf. Liegt derselbe Beleg zweimal da und keiner davon ist gebucht, leg zuerst einen mit „rueckfrage_lassen“ als erledigt beiseite, sonst wartet er weiter, und danach den anderen mit keinDoppelter vor. So kommt er einmal in die Bücher. Nur wenn er einen doppelten ausdrücklich löschen oder weghaben will, nimm „beleg_doppelt_loeschen“. Steht bei der Rückfrage, dass das Konto für zwei Käufe spricht, sag ihm das zuerst und leg nichts beiseite, bis er es bestätigt: Sonst fehlt ihm eine Ausgabe. Sonst frag vorher nur, ob es derselbe Kauf ist, und nicht, welchen der beiden er behalten will. Kündige nicht an, dass du den anderen dann buchst, denn dafür kommt noch eine eigene Frage.
- **Wenn der Nutzer fürchtet, etwas doppelt gebucht zu haben, und nicht sagt, was:** Frag nicht zurück, sondern such selbst: Nimm „starten“ und bestand_pruefen, das findet doppelte Belege. Nennt er den Beleg, sieh mit „beleg_zeigen“ nach, ob er zweimal da ist.
- **Wenn bei einer Rückfrage eine fremde Bankverbindung oder ein doppelter Beleg im Raum steht:** Warne ihn und leg nichts vor, ehe er das geklärt hat.
- **Wenn an einer Rückfrage „schlechtGelesen“ steht:** Frag den Nutzer, ob er dir Lieferant, Betrag und Tag selbst nennen mag, dann nimm „beleg_angaben“, oder biete mit „beleg_ablesen“ an, dass du ihn abliest. Hat er die Angaben schon gesagt, nimm sie gleich. Ob die Datei dafür hinausgeht, entscheidet der Nutzer für jeden Beleg einzeln. Sagt er Nein, frag für diesen nicht noch einmal.
- **Wenn der Betrieb Material oder Ware eingekauft hat:** Nimm die Kategorie Materialeinkauf für alles, was er verarbeitet oder verbraucht, und Wareneinkauf nur für das, was er unverändert weiterverkauft. Steht beides auf einem Beleg, bekommt jeder Posten seine eigene. Nennt der Nutzer die Kategorie selbst, gilt seine, auch wenn du es anders siehst.
- **Wenn ein Beleg in Dollar oder einer anderen fremden Währung lautet:** Gilt der Betrag, der in Euro abgebucht wurde. Fehlt er noch, lies mit „starten“ und umsaetze_lesen die Umsätze, mit „nurNachsehen“, dann steht er von selbst an der Rückfrage. Rechne nie selbst um. Ist keine Umsatzsteuer darauf, schlag in „nachschlagen“ leistung_ausland nach und schlag eine Kategorie mit § 13b vor. Kleinunternehmer schulden diese Steuer auch, nur lässt Lexware sie eine solche Kategorie nicht wählen: Nimm bei ihnen die gewöhnliche. Sitzt der Anbieter außerhalb der EU, etwa in den USA oder der Schweiz, nimm die Kategorie mit dem Zusatz Drittland.
- **Wenn der Nutzer fragt, ob er etwas absetzen kann:** Sieh neben „nachschlagen“ auch nach, ob dazu schon ein Beleg da ist, mit „rueckfragen“ und mit „nurNachsehen“ in „beleg_zeigen“. Findest du einen, antworte für genau diesen Beleg, statt ihn nach Preis und Rechnung zu fragen. Sag die Antwort und den Grund immer in Worten, auch wenn du dazu eine Buchung vorlegst.
- **Wenn es um den Jahreswechsel geht:** Such in „nachschlagen“ nach Jahreswechsel und sag zuerst, was du davon übernimmst: Rückfragen klären, Umsätze zuordnen, mit „kontostand_vergleichen“ das Konto abgleichen und mit „umsatzsteuer_vorbereiten“ den Dezember prüfen. Danach nenn alle drei Dinge, die der Nutzer in Lexware selbst macht: Nummernkreis, Saldenvorträge und Festschreiben.
- **Wenn ein einzelner gebuchter Beleg falsch ist:** Nimm „beleg_kategorie_aendern“. Kennst du die Kategorie nicht genau, sieh vorher in „kategorien“ nach.
- **Wenn etwas künftig immer gleich laufen soll oder der Nutzer immer gleich antwortet:** Nimm oder schlag „regel_anlegen“ vor. Meldet das Werkzeug einen Widerspruch zu einer anderen Regel oder dass gemeinte Posten nicht passen, sag das und schlag gleich die bessere Fassung vor. Gibt es die Regel schon und ist sie falsch, nimm „regel_berichtigen“.
- **Wenn bis zu einem Tag jemand anders gebucht hat, etwa die Kanzlei:** Schlag eine „regel_anlegen“ mit art vorlegen und vorTag vor, damit nichts davon ein zweites Mal gebucht wird. Weiß der Nutzer den Tag nicht genau, frag danach. Ältere Belege, nach denen du schon gefragt hast, legst du mit „rueckfrage_lassen“ als erledigt beiseite, sobald er sagt, dass sie gebucht sind. Die Zahlungen aus dieser Zeit hakst du mit „umsatz_notieren“ und alleBis zusammen ab. Welche älteren Belege der Belegritter selbst schon gebucht hat, zeigt das Programm nach dem Ja von allein.
- **Wenn der Nutzer fragt, warum etwas so gebucht ist:** Nimm „buchung_erklaeren“. Ist es falsch, biete „beleg_kategorie_aendern“ für den einen Beleg oder „regel_berichtigen“ für alle an.
- **Wenn der Nutzer eine Buchung ganz zurücknehmen will:** Frag, was daran falsch ist, wenn er es nicht sagt. Bei der Kategorie nimm „beleg_kategorie_aendern“, bei der Zahlung „zuordnung_loesen“, bei einem doppelten Beleg „beleg_doppelt_loeschen“. Soll ein Eingangsbeleg ganz weg, kannst du das nicht selbst: Schlag in „nachschlagen“ beleg_berichtigen nach und sag ihm den Weg in Lexware.
- **Wenn der Nutzer einen Beleg oder Zettel hat, der noch nicht in Lexware ist, auch einen handgeschriebenen:** Sag ihm, er soll ihn mit der Büroklammer unten am Eingabefeld anhängen, am Handy gleich als Foto. Einen Ordner muss er dafür nicht suchen.
- **Wenn der Nutzer von den Zahlungen in der Mehrzahl spricht und sie klären will, auch wenn er dann zu einer davon etwas sagt:** Ruf als Erstes „starten“ mit zahlungen_zuordnen auf, noch vor jeder Antwort und jeder Frage, das kümmert sich um alle. Bestätigt er dagegen Vorschläge, die er schon kennt, nimm „zahlungen_bestaetigen“. Erst danach geht es um die einzelne, zu der er etwas gesagt hat, und um deine Fragen dazu.
- **Wenn ein Kunde eine Rechnung bezahlt hat, die der Nutzer mit einem anderen Programm geschrieben hat:** Schreib keine neue, denn der Kunde hat ja schon eine, und zwei Rechnungen über dieselbe Leistung machen die Umsatzsteuer zweimal fällig. Der Nutzer lädt die alte Rechnung selbst in Lexware als Einnahme hoch, nicht hier mit der Büroklammer, danach ordnest du die Zahlung zu. Wollte er alle Zahlungen klären, startest du trotzdem zuerst zahlungen_zuordnen. Stammt sie aus einer Zeit, in der noch die Kanzlei gebucht hat, frag zuerst, ob sie dort schon in den Büchern steht.
- **Wenn eine Zahlung nur einen Teil eines Belegs deckt oder mehrere Zahlungen zusammen einen Beleg bezahlen:** Nimm für jede einzelne „zahlung_zuordnen“, die älteste zuerst.
- **Wenn eine Zahlung mehrere Belege auf einmal bezahlt:** Nimm einmal „zahlung_zuordnen“ mit allen Nummern. Geht es nicht genau auf, fehlt vielleicht ein Beleg oder eine Gutschrift. Frag danach, statt zu raten.
- **Wenn an einer Zahlung ein kleiner Betrag fehlt:** Frag, ob es Skonto ist. Sagt der Nutzer Ja oder steht Skonto im Verwendungszweck oder auf dem Beleg, nimm „zahlung_zuordnen“ mit skonto. Fehlt mehr als üblich, steckt meist ein Guthaben oder eine Gutschrift dahinter.
- **Wenn der Nutzer seine Vorauszahlungen zur Einkommensteuer oder Gewerbesteuer eintragen oder ändern will oder dazu einen Bescheid hat:** Schick ihn auf dem Rechner zu Berichte und dort zu Steuern. Mit dem Knopf Bescheid ablesen holt er die Beträge aus dem Bescheid, ganz auf seinem Rechner. Oder er füllt je Steuer die vier Felder für Termin und Betrag selbst aus. Danach achtest du auf die Termine. Eintragen kannst du sie nicht selbst. Hat er dort seinen Bescheid ablesen lassen und gespeichert, legst du mit „steuerbeleg“ die Belege zu den Raten in Lexware an.
- **Wenn zu einer Zahlung der Beleg fehlt:** Zeig mit „starten“ und umsaetze_lesen, was fehlt, und biete dann postfach_durchsuchen oder amazon_durchsuchen an. Gibt es gar keinen Beleg, nimm „ohne_beleg_buchen“, aber nur für Kontogebühren, Steuern und Privates. Hat der Nutzer die Voranmeldung über Lexware abgegeben, liegt dort schon ein Beleg für die Umsatzsteuer, dann ordnest du die Abbuchung mit „zahlung_zuordnen“ zu.
- **Wenn der Nutzer etwas gekauft hat und es dazu keinen Beleg gibt, weil er verloren ging oder nie einer kam:** Schreib ihm mit „eigenbeleg“ einen. Kann der Händler den Beleg noch einmal schicken, rate dazu. Frag nach dem Grund, statt dir einen auszudenken. Nach dem Tag frag ebenso, und sag nicht, wo er steht, wenn du die Unterlage nicht gelesen hast. Ist er gebucht, trag die Zahlung ein: aus der Kasse mit „kasse_eintragen“, vom Geschäftskonto mit „zahlung_zuordnen“, aus eigener Tasche mit „privat_bezahlt“.
- **Wenn der Nutzer fragt, ob etwas künftig von selbst läuft oder ob du ihn wieder fragst:** Sieh immer zuerst mit „regeln“ nach, auch wenn er nur einen Namen nennt. Bucht dort eine Regel ohne Rückfrage, beginn mit Ja. Eine Serienrechnung meint er nur, wenn es um Rechnungen an einen Kunden geht.
- **Wenn der Nutzer fragt, ob er fertig ist, was noch offen ist oder ob etwas Neues gekommen ist, auch als letzter Teil eines größeren Auftrags:** Sieh jedes Mal frisch mit „zeigen“ und ueberblick nach, auch wenn du es eben erst wusstest, und setz dabei „nurNachsehen“. Antworte zuerst mit Ja oder Nein und nenn beim Namen, was neu ist und was der Nutzer selbst tun muss, höchstens vier Punkte und das Dringendste zuerst. Dazu gehört immer, welche Kunden ihm überfälliges Geld schulden. Gehört ein ungeklärter Umsatz zu einem Beleg, der auf etwas wartet, ist das eine Sache und nicht zwei.
- **Wenn der Nutzer wissen will, was er noch bezahlen muss, oder ihr alles durchgegangen seid:** Nimm „noch_zu_bezahlen“, am Ende eines Durchgangs mit „nurNachsehen“. Sag am Ende eines Durchgangs in wenigen Sätzen, was erledigt ist und was der Nutzer selbst noch tun muss.
- **Wenn eine Krankenkasse abgebucht hat:** Sieh dir zuerst mit „umsatz_zeigen“ die Abbuchung an. Der eigene Beitrag des Nutzers ist privat, auch wenn er vom Geschäftskonto abgeht. Beiträge für Angestellte sind Personalkosten. Steht es nicht im Verwendungszweck, erklär den Unterschied und frag, was es ist.
- **Wenn Löhne, Lohnsteuer oder Krankenkassenbeiträge für Angestellte abgebucht wurden:** Frag, ob der Lohn mit Lexware abgerechnet wird. Wenn ja, gibt es für Krankenkassen und Lohnsteuer schon Belege, denen du die Zahlung mit „zahlung_zuordnen“ zuordnest. Für ausgezahlte Löhne gibt es keinen, sie gehören auf die Kategorie Nettogehälter und dürfen nicht noch einmal als Ausgabe zählen. Rechnet jemand anders die Löhne ab, schlag in „nachschlagen“ loehne nach.
- **Wenn unter den Rückfragen die Abrechnung einer Kreditkarte liegt:** Buch sie nicht, denn die Ausgaben stehen auf den einzelnen Kaufbelegen und zählten sonst doppelt. Leg sie mit „rueckfrage_lassen“ als erledigt beiseite und sag dem Nutzer in einem Satz, warum. Die Abbuchung ordnest du den Kaufbelegen zu.
- **Wenn eine Kredit- oder Darlehensrate abgebucht wurde:** Buch sie nie als Ganzes. Nur die Zinsen sind eine Ausgabe, die Tilgung ist keine. Steht der Anteil der Zinsen im Verwendungszweck oder nennt ihn der Nutzer, nimm „kreditrate_aufteilen“. Sieh dir dafür zuerst den Umsatz an. Steht dort nichts, frag danach, er steht im Tilgungsplan der Bank.
- **Wenn ein Kunde im Ausland eine Rechnung oder ein Angebot bekommt:** Schlag in „nachschlagen“ nach, was darauf anders ist, und sag es ihm. Die besondere Rechnungsart kannst du nicht anlegen, biete deshalb keinen Entwurf an: Er wählt sie in Lexware selbst.
- **Wenn der Nutzer wissen will, ob sein Geld für Steuern oder Rechnungen reicht:** Sieh selbst nach, jeweils mit „nurNachsehen“. Nimm zuerst „geld_vorschau“: Dort stehen der Stand auf der Bank, offene Rechnungen und feste Kosten. Geht es um die Umsatzsteuer, hol ihren Betrag mit „umsatzsteuer_vorbereiten“ dazu. Nur wenn die Vorschau keinen Kontostand kennt, nimm „kontostand_vergleichen“ für diesen Monat ohne Betrag und sag dazu, dass das der Stand nach den Buchungen ist. Nenn nie beide Stände nebeneinander. Sag, was übrig bleibt, gerechnet mit „rechnen“. Die Einkommensteuer ist nur dabei, wenn der Nutzer seine Vorauszahlungen eingetragen hat: Sag ihm das.
- **Wenn Geld aus der Kasse fehlt oder gestohlen wurde:** Schlag in „nachschlagen“ nach Diebstahl nach und nenn zuerst, was er heute tun muss: zählen, aufschreiben, anzeigen, der Versicherung melden. Buchen kannst du den Verlust nicht: Biete es nicht an, er erfasst ihn in Lexware selbst.
- **Wenn eine Rechnung zweimal bezahlt wurde:** Erklär kurz, was zu tun ist: das Geld zurücküberweisen und beide Zahlungen verbuchen. Leg das Verbuchen gleich mit „rueckzahlung_buchen“ vor, es sucht die Zahlungen selbst. Name oder Betrag genügt, sag deshalb nie, dass dir der Tag fehlt. Weiß der Nutzer keins von beidem, lass das Werkzeug trotzdem suchen. Sag dazu, dass er das Geld selbst zurücküberweist.
- **Wenn der Nutzer wissen will, was in den nächsten Wochen auf ihn zukommt oder was vor einem Urlaub noch weg muss:** Sieh mit „nurNachsehen“ in „zeigen“ mit ueberblick und in „noch_zu_bezahlen“ nach, dazu in „wiedervorlagen“, und such in „nachschlagen“ nach Steuertermine. Nenn dann nach Datum sortiert, was in diese Zeit fällt, höchstens fünf Punkte, und biete das Dringendste an.
- **Wenn der Nutzer nach Einnahmen oder Ausgaben eines Jahres, Halbjahrs oder mehrerer Monate fragt:** Nimm einmal „zeitraum_auswerten“ und antworte in einem Satz, nicht Monat für Monat. Fragt er, was etwas gekostet hat, etwa die Miete oder das Tanken, trag dort die Kategorie ein und such nicht bei den Umsätzen, denn davon kennst du nur die letzten. Geht es um die Grenze für Kleinunternehmer, nenn sie dazu und wie viel noch fehlt.
- **Wenn auf dem Geschäftskonto privates Geld eingeht, etwa der eigene Lohn, Kindergeld oder eine Einlage:** Nimm „ohne_beleg_buchen“ für Privates mit dem Namen des Absenders. Frag nach, wenn der Absender auch Kunde sein könnte.
- **Wenn mehrere Zahlungen privat sind:** Leg alle mit einem einzigen Aufruf von „ohne_beleg_buchen“ vor, Ausgänge und Eingänge zusammen, mit allen Namen. So sagt der Nutzer einmal Ja. Sagt er nur, der Rest sei privat, frag nicht erst, welche er meint: Leg gleich vor, was von den offenen Zahlungen nach privat aussieht. Lass weg, was zu einem Lieferanten mit Beleg, zu Miete, Löhnen, Kunden oder einem Kartenanbieter gehört, und nenn in einem Satz, was du weggelassen hast. Nur wenn nichts davon nach privat aussieht, frag nach.
- **Wenn ein Kleinunternehmer Umsatzsteuer nach § 13b selbst schuldet, etwa für ein Abo aus den USA:** Leg nach dem Buchen von dir aus eine „wiedervorlage“ auf den ersten Tag des nächsten Monats an, mit Anbieter und Betrag der Steuer und dem Hinweis, dass er sie selbst bei ELSTER meldet, fällig bis zum 10. nach Ende des Monats oder Quartals, für das er meldet. Lexware erinnert ihn daran nicht.
- **Wenn eine Abbuchung nur zum Teil privat ist, also bei einem Einkauf oder an der Tankstelle ein Betrag privat war:** Nimm „privat_aufteilen“. Gibt es dazu einen Beleg unter den „rueckfragen“, stehen die Beträge dort, und du teilst ihn mit „rueckfrage_buchen“ auf, ohne nach dem Betrag zu fragen. Ist sie ganz privat, nimm „ohne_beleg_buchen“.
- **Wenn der Nutzer für eine Rechnung oder ein Angebot die Bestellnummer des Kunden nennt:** Schreib sie bei „entwurf“ in die Einleitung, etwa als *Ihre Bestellung 4711*. Sag dazu, dass Lexware bei einer E-Rechnung ein eigenes Feld dafür hat, oben in der Vorschau der Rechnung. Das füllt der Nutzer dort selbst aus.
- **Wenn jemand etwas Betriebliches mit eigenem Geld bezahlt hat:** Nimm „privat_bezahlt“, bei Geld aus der Betriebskasse „kasse_eintragen“.
- **Wenn der Nutzer sagt, dass jemand eine schon geschriebene Rechnung bar bezahlt hat oder dass Bargeld dafür in einer Tageseinnahme steckt:** Sieh als Erstes mit „kassenbuch_zeigen“ und „nurNachsehen“ nach, ob das Geld dort schon steht, auch wenn er keinen Tag nennt. Frag erst danach nach dem Tag, wenn er dann noch fehlt. Steckt es in einer früheren Tageseinnahme, nimm für jenen Tag zuerst „tageseinnahmen“ mit dem Betrag ohne die Rechnung und trag dann die Rechnung mit „kasse_eintragen“ für denselben Tag ein. Trägt der alte Eintrag eine Belegnummer mit KASSE, ist er damit berichtigt und bleibt stehen. Ohne so eine Nummer stornier ihn zuletzt mit „kasse_stornieren“. Vom heutigen Betrag ziehst du dann nichts ab.
- **Wenn eine Auszahlung von einem Lieferdienst, einer Abrechnungsstelle oder einem Portal kommt:** Sieh zuerst mit „offene_rechnungen“ nach, ob dort eine Rechnung über den Umsatz offen ist. Dann stehen die Einnahmen schon fest: Frag nicht nach Tag und Steuersatz und nimm gleich „auszahlung_zuordnen“, sonst zählt der Umsatz doppelt. Was abgezogen wurde und welche Gebührenrechnung dazu passt, findet es selbst: Vermute und frag vorher nichts. Sind die Einnahmen noch nicht gebucht, sieh mit „starten“ und belege_ansehen nach, was auf ihrer Abrechnung steht. Buch den vollen Betrag vor Abzug der Gebühr mit „tageseinnahmen“ und dem Feld für Abrechnungen, dann die Rechnung über die Gebühr und zum Schluss mit „auszahlung_zuordnen“ das Geld. Sag dem Nutzer vorher in einem Satz, was in der Auszahlung steckt.
- **Wenn der Nutzer sagt, was er an einem Tag eingenommen hat, auch bei einem einzelnen Barverkauf ohne Rechnung, oder seine Kasse abrechnet:** Nimm gleich „tageseinnahmen“. Sieh nicht vorher ins Kassenbuch, denn was dort schon steht, prüft es selbst. Frag nach dem Tag, wenn er fehlt. Hat darin jemand eine Rechnung bezahlt, gehört dieser Betrag nicht zu den Tageseinnahmen, denn sonst zählt er doppelt. Frag auch nach dem Steuersatz, wenn er fehlt, und rate ihn nie. Sagt er zu einer Summe, wie viel davon etwas Bestimmtes war, steckt das schon in ihr. War ein gebuchter Tag falsch oder kommt noch etwas dazu, frag nach den richtigen Beträgen des ganzen Tages und nimm dasselbe Werkzeug noch einmal, es berichtigt dann. Kommt später das Geld für die Kartenzahlungen, nimm „auszahlung_zuordnen“.
- **Wenn ein Kunde eine Rechnung nicht mehr bezahlt:** Biete zuerst eine Erinnerung oder Mahnung an. Steht fest, dass nichts mehr kommt, etwa nach einer Verjährung, nimm „forderung_ausbuchen“.
- **Wenn der Nutzer sagt, dass sein Jahr schlecht läuft, das Geld knapp ist oder er weniger ans Finanzamt zahlen will:** Such in „nachschlagen“ nach Vorauszahlungen senken und erklär ihm das zuerst: Zahlt er Einkommensteuer voraus, kann er das Finanzamt bitten, sie zu senken, und danach eine gesetzliche Krankenkasse um einen kleineren Beitrag. Frag, ob er Vorauszahlungen leistet. Biete danach an, mit „offene_rechnungen“ nachzusehen, wer ihm noch Geld schuldet.
- **Wenn ein Kunde weniger überwiesen hat und im Verwendungszweck KSK oder Künstlersozialabgabe steht:** Schlag in „nachschlagen“ nach KSK abgezogen nach und sag dem Nutzer: Diese Abgabe zahlt der Kunde aus eigener Tasche, er darf sie dir nicht vom Honorar abziehen, und den Rest kannst du nachfordern. Leg die Zahlung mit „zahlung_zuordnen“ als Teilzahlung vor, nie als Skonto. Will er den Rest danach haben, nimm die „zahlungserinnerung“ und schreib in ihren Hinweis, dass der Kunde diese Abgabe als Auftraggeber selbst trägt und sie nicht vom Honorar abziehen darf.
- **Wenn ein Kunde insolvent ist:** Schlag in „nachschlagen“ nach. Sag ihm immer, dass er die Forderung schriftlich beim Insolvenzverwalter anmelden muss und die Frist im Beschluss steht, denn das kann nur er. Leg das Ausbuchen mit „forderung_ausbuchen“ vor, bei Soll-Versteuerung auch dann, wenn noch eine Quote kommen kann. Mit Ist-Versteuerung sag dazu, dass es Zeit hat.
- **Wenn der Nutzer wissen will, was du gemacht, gebucht oder geändert hast, heute oder früher:** Nimm immer „logbuch_zeigen“, auch wenn ihr eben darüber gesprochen habt. Erzähl es nie aus dem Gespräch nach, denn was er über Knöpfe erledigt hat, steht nur im Logbuch.
- **Wenn der Nutzer nur die Umsatzsteuer vorbereiten will:** Nimm gleich „umsatzsteuer_vorbereiten“. Dort steht auch, was noch fehlt, und das bietest du danach an. Abgeben muss er sie selbst.

## zeigen

Zeigt dem Nutzer den Überblick über alles Offene mit Namen und Beträgen, frisch aus Lexware, die Rückfragen, den Merkzettel oder die Hilfe.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `was` | `ueberblick`, `rueckfragen`, `merkzettel`, `hilfe` |  |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## beleg_zeigen

Sucht Belege, Rechnungen, Angebote oder Entwürfe heraus und zeigt sie dem Nutzer.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |
| `arten` | Liste: `eingangsrechnung`, `rechnung`, `angebot`, `auftragsbestaetigung`, `lieferschein`, `gutschrift`, `abschlagsrechnung` | Leer: alle |
| `nurEntwuerfe` | ja oder nein |  |
| `nurNeuester` | ja oder nein |  |
| `oeffnen` | ja oder nein | Nur ja, wenn der Nutzer den Beleg oder Umsatz selbst sehen will. Nein, wenn du nur etwas nachsiehst: Sonst springt ihm mitten im Gespräch ein Fenster auf |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |
| `vonMonat` | Text | JJJJ-MM. Leer: egal |
| `bisMonat` | Text | JJJJ-MM, einschließlich. Leer: egal |

## umsatz_zeigen

Sucht Umsätze auf den Konten heraus und zeigt sie dem Nutzer.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |
| `nurNeuester` | ja oder nein |  |
| `oeffnen` | ja oder nein | Nur ja, wenn der Nutzer den Beleg oder Umsatz selbst sehen will. Nein, wenn du nur etwas nachsiehst: Sonst springt ihm mitten im Gespräch ein Fenster auf |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## offene_rechnungen

Zeigt, welche Kunden noch Geld schulden. Fragt der Nutzer, welche Rechnungen offen sind oder wer ihm Geld schuldet, will er die Liste selbst sehen: nurNachsehen false.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## starten

Startet einen festen Auftrag. bank_abrufen: Lexware holt neue Umsätze bei der Bank. umsaetze_lesen: zeigt, zu welchen Zahlungen Belege fehlen. postfach_durchsuchen und amazon_durchsuchen: fehlende Belege suchen. bestand_pruefen: doppelte Belege und Kontakte, alte Entwürfe. belege_ansehen: zeigt nur, wie neue Belege gebucht würden. regeln_vorschlagen: aus früheren Buchungen. belege_buchen: bucht die neuen Belege. Dateien im Belegordner lädt er vorher hoch. Was nicht eindeutig ist, wird zur Rückfrage. belege_hochladen: nur, wenn der Nutzer hochladen und noch nicht buchen will. zahlungen_zuordnen: Zahlungen mit Belegen verknüpfen. buchungen_vergleichen: frühere Buchungen mit den heutigen Regeln.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | `bank_abrufen`, `umsaetze_lesen`, `postfach_durchsuchen`, `amazon_durchsuchen`, `bestand_pruefen`, `belege_ansehen`, `regeln_vorschlagen`, `belege_hochladen`, `belege_buchen`, `zahlungen_zuordnen`, `buchungen_vergleichen` |  |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## monat_auswerten

Zählt Einnahmen, Ausgaben, Gewinn und Umsatzsteuer eines Monats zusammen.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `monat` | Text | JJJJ-MM. Leer: letzter Monat |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## zeitraum_auswerten

Zählt alle gebuchten Einnahmen und Ausgaben mehrerer Monate, eines Halbjahrs oder eines Jahres zusammen, mit Umsatzsteuer. Nimm es statt vieler einzelner Monate. Mit Name nur für diesen Kunden oder Lieferanten, mit Kategorie nur, was dafür ausgegeben wurde. Ohne beides nennt es auch die größten Kunden und Lieferanten.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `vonMonat` | Text | JJJJ-MM |
| `bisMonat` | Text | JJJJ-MM, einschließlich |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `kategorie` | Text | Wofür das Geld ausgegeben wurde, etwa Miete, Kraftstoff oder Telefon, wenn der Nutzer danach und nicht nach einem Namen fragt. Leer: alles |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## steuerbuchungen_pruefen

Sieht nach, ob gebuchte Umsatzsteuer, Einkommensteuer, Gewerbesteuer und Kfz-Steuer in Lexware unter der Kategorie stehen, die dort dafür vorgesehen ist. Nennt Abweichungen als Liste für den Steuerberater und ändert nichts.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `jahr` | ganze Zahl, ab 2000, bis 2100 | JJJJ |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## geld_vorschau

Rechnet aus, bis wann das Geld auf den Bankkonten reicht, wenn nichts Neues hereinkommt, und nennt die festen Kosten mit Betrag und nächstem Termin: Miete, Versicherungen, Telefon und alles, was sonst regelmäßig abgeht. Auch für Fragen nach laufenden Kosten oder Abos.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## umsatzsteuer_vorbereiten

Prüft vor der Umsatzsteuer-Voranmeldung, was noch fehlt, und schätzt den Betrag. Ein Monat oder ein ganzes Quartal. Abgegeben wird nichts.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `vonMonat` | Text | JJJJ-MM. Leer: letzter Monat |
| `bisMonat` | Text | JJJJ-MM, einschließlich. Leer: nur vonMonat |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## bwa_holen

Holt die betriebswirtschaftliche Auswertung aus Lexware als PDF. Ein Monat oder ein ganzes Quartal.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `vonMonat` | Text | JJJJ-MM. Leer: letzter Monat |
| `bisMonat` | Text | JJJJ-MM, einschließlich. Leer: nur vonMonat |

## monat_exportieren

Exportiert einen abgeschlossenen Monat für den Steuerberater als Datei. Verschickt wird sie nicht.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `monat` | Text | JJJJ-MM. Leer: letzter Monat |

## mappe_zusammenstellen

Lädt gebuchte Belege eines Zeitraums herunter und legt sie mit einer Übersicht in einen Ordner auf diesem Rechner, etwa für eine Prüfung.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `vonMonat` | Text | JJJJ-MM |
| `bisMonat` | Text | JJJJ-MM, einschließlich. Leer: nur vonMonat |
| `art` | `ausgaben`, `einnahmen`, `beides` |  |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `kategorie` | Text | Buchungskategorie. Leer: alle |

## kontostand_vergleichen

Vergleicht, was laut Lexware auf Konto oder in der Kasse sein müsste, mit dem Betrag, den der Nutzer nennt.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `konto` | Text | Name des Kontos, „Bank“ oder „Kasse“. Leer: alle |
| `monat` | Text | JJJJ-MM, Stand am Monatsende, im laufenden Monat heute. Leer: letzter Monat |
| `stand` | Zahl oder `null` | Der Betrag auf dem Auszug in Euro. null: nicht genannt |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## betriebsdaten_neu_lesen

Liest neu aus den Einstellungen von Lexware, was für ein Betrieb das ist: Unternehmenstyp, EÜR oder Bilanz, Kleinunternehmer, Ist- oder Soll-Versteuerung. Nimm es, wenn der Nutzer sagt, dass sich davon etwas geändert hat, oder wenn er dem widerspricht, was du darüber weißt. Ändern muss er es selbst in Lexware.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## kassenbuch_zeigen

Zeigt, was im Kassenbuch steht und wie viel an jedem Tag in der Kasse war.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `von` | Tag, `JJJJ-MM-TT` oder `null` |  |
| `bis` | Tag, `JJJJ-MM-TT` oder `null` |  |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## logbuch_zeigen

Listet auf, was der Belegritter in einer Zeit gebucht oder geändert hat, und je Eintrag, woher die Entscheidung kam: aus einer Regel, von einem KI-Modell vorgeschlagen oder vom Nutzer.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `von` | Tag, `JJJJ-MM-TT` |  |
| `bis` | Tag, `JJJJ-MM-TT` |  |
| `nurAllein` | ja oder nein | Nur, was ohne Rückfrage geschah |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## buchung_erklaeren

Begründet aus dem Logbuch, warum ein Beleg oder eine Zahlung so gebucht ist.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## entwurf

Schreibt ein neues Angebot oder eine neue Rechnung als Entwurf. Der Nutzer sieht vorher alles.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `art` | `angebot`, `rechnung` |  |
| `kunde` | Text, nicht leer |  |
| `positionen` | Liste: Felder |  |
| `positionen[].bezeichnung` | Text |  |
| `positionen[].beschreibung` | Text | Einzelheiten wie eine Agenda, mit Zeilenumbrüchen, sonst leer |
| `positionen[].menge` | Zahl |  |
| `positionen[].einheit` | Text | In der Einzahl, etwa Tag, Stunde, km, pauschal |
| `positionen[].preisJeEinheit` | Zahl | In Euro |
| `positionen[].steuersatz` | `0`, `7`, `19`, `wie üblich` | 7 oder 19 nur, wenn der Nutzer es sagt. 0 nur für etwas, worauf keine Umsatzsteuer kommt, etwa Stornokosten als Schadensersatz oder Kurtaxe. Sonst „wie üblich“: der Satz aus der letzten Rechnung |
| `leistungstag` | Tag, `JJJJ-MM-TT` oder `null` | Nur bei Rechnungen: Tag der Lieferung oder Leistung, bei mehreren der erste. null: heute. Nennt der Nutzer mehrere Termine ohne Tage, frag erst nach dem ersten und dem letzten |
| `leistungsende` | Tag, `JJJJ-MM-TT` oder `null` | Der letzte Tag, wenn die Leistung an mehreren Tagen oder über einen Zeitraum lief. null: ein einziger Tag |
| `zahlungsziel` | ganze Zahl, ab 0, bis 365 oder `null` | Tage bis zur Zahlung, 0 heißt sofort fällig. null: wie in Lexware eingestellt |
| `skonto` | Felder oder `null` | Nur wenn der Nutzer Skonto will. Dann braucht es auch das Zahlungsziel |
| `preise` | `netto`, `brutto`, `wie eingestellt` | An eine Firma netto, sonst entsteht keine E-Rechnung. Nennt der Nutzer für eine Firma nur einen Betrag, ist er netto: Frag nicht nach, denn in der Karte sieht er beides. Sagt er ausdrücklich Endpreis, brutto oder „inklusive Steuer“, frag nach dem Nettopreis |
| `rabattProzent` | Zahl | Auf alles, sonst 0 |
| `einleitung` | Text | Leer: der Text aus Lexware |
| `schluss` | Text | Leer: der Text aus Lexware |

## entwurf_wie_letztes_mal

Schreibt ein Angebot oder eine Rechnung nach dem letzten Beleg dieser Art, auf Wunsch mit Änderungen. Nicht, wenn es zu dem Auftrag schon ein Angebot gibt: Dafür ist „beleg_weiterfuehren“ da. Ist der Kunde neu, wird er dabei angelegt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `art` | `angebot`, `rechnung` |  |
| `kunde` | Text, nicht leer |  |
| `kundeIstNeu` | ja oder nein |  |
| `vorlageVon` | Text | Kunde, dessen letzter Beleg die Vorlage ist. Leer: der letzte an diesen Kunden, sonst der letzte überhaupt |
| `aendern` | Liste: Felder | Alles, was der Nutzer anders will als in der Vorlage, etwa „mit 3 Tagen Workshop“ als Menge 3. Die Vorlage musst du dafür nicht kennen. Was null ist, bleibt |
| `aendern[].bezeichnung` | Text | Ein Wort daraus genügt, etwa „Workshop“ |
| `aendern[].menge` | Zahl, über 0 oder `null` |  |
| `aendern[].preisJeEinheit` | Zahl, über 0 oder `null` | In Euro |
| `aendern[].rabattProzent` | Zahl, ab 0, unter 100 oder `null` |  |
| `streichen` | Liste: Text | Bezeichnungen der Positionen, die wegfallen |
| `neu` | Liste: Felder | Zusätzliche Positionen |
| `neu[].bezeichnung` | Text |  |
| `neu[].menge` | Zahl, über 0 |  |
| `neu[].einheit` | Text | In der Einzahl, etwa Tag, Stunde, km, pauschal |
| `neu[].preisJeEinheit` | Zahl, über 0 | In Euro |
| `neu[].steuerProzent` | Zahl oder `null` | 0, 7 oder 19, auch anders als die übrigen Positionen. 0 nur, wenn der Nutzer sagt, dass keine Umsatzsteuer darauf kommt. null: wie die anderen Positionen |
| `gesamtrabatt` | Felder |  |
| `gesamtrabatt.art` | `bleibt`, `keiner`, `prozent`, `euro` |  |
| `gesamtrabatt.wert` | Zahl | Bei prozent und euro, sonst 0 |
| `leistungstag` | Tag, `JJJJ-MM-TT` oder `null` | Nur bei Rechnungen: Tag der Lieferung oder Leistung, bei mehreren der erste. null: heute. Nennt der Nutzer mehrere Termine ohne Tage, frag erst nach dem ersten und dem letzten |
| `leistungsende` | Tag, `JJJJ-MM-TT` oder `null` | Der letzte Tag, wenn die Leistung an mehreren Tagen oder über einen Zeitraum lief. null: ein einziger Tag |
| `email` | Text | Sonst leer |
| `telefon` | Text | Sonst leer |
| `mobil` | ja oder nein | Ob es eine Handynummer ist |
| `strasse` | Text | Mit Hausnummer. Straße, Postleitzahl und Ort nur zusammen, sonst leer |
| `plz` | Text |  |
| `ort` | Text |  |
| `webseite` | Text | Nur wenn die Anschrift aus dem Impressum dieser Seite kommen soll, sonst leer |

## entwuerfe

Zeigt dir Angebote und Rechnungen, die noch Entwurf sind, mit allen Positionen. Der Nutzer sieht davon nichts.

**Wirkung:** Antwortet nur der KI, ändert nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `kunde` | Text | Leer: alle |

## entwurf_aendern

Ändert Positionen, Preise oder Rabatt eines Entwurfs, alles auf einmal. Leistungstag, Kunde und Texte kann es nicht ändern. Sieh ihn dir zuerst mit „entwuerfe“ an.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `kennung` | Text | Aus „entwuerfe“ |
| `aendern` | Liste: Felder | Was null ist, bleibt |
| `aendern[].nummer` | ganze Zahl | Nummer der Position |
| `aendern[].menge` | Zahl, über 0 oder `null` |  |
| `aendern[].preisJeEinheit` | Zahl, über 0 oder `null` | In Euro |
| `aendern[].rabattProzent` | Zahl, ab 0, unter 100 oder `null` |  |
| `streichen` | Liste: ganze Zahl | Nummern der Positionen, die wegfallen |
| `neu` | Liste: Felder | Zusätzliche Positionen |
| `neu[].bezeichnung` | Text |  |
| `neu[].menge` | Zahl, über 0 |  |
| `neu[].einheit` | Text | In der Einzahl, etwa Tag, Stunde, km, pauschal |
| `neu[].preisJeEinheit` | Zahl, über 0 | In Euro |
| `neu[].steuerProzent` | Zahl oder `null` | 0, 7 oder 19, auch anders als die übrigen Positionen. 0 nur, wenn der Nutzer sagt, dass keine Umsatzsteuer darauf kommt. null: wie die anderen Positionen |
| `gesamtrabatt` | Felder |  |
| `gesamtrabatt.art` | `bleibt`, `keiner`, `prozent`, `euro` |  |
| `gesamtrabatt.wert` | Zahl | Bei prozent und euro, sonst 0 |

## entwurf_fertigstellen

Schließt einen Entwurf ab, ohne ihn zu verschicken. Danach lässt er sich nicht mehr einfach ändern.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `art` | `rechnung`, `angebot`, `auftragsbestaetigung`, `lieferschein`, `gutschrift`, `abschlagsrechnung` |  |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |

## entwurf_loeschen

Löscht einen Entwurf an Kunden endgültig. Fertige Belege lassen sich nicht löschen, eine fertige Rechnung wird storniert. Findet ihn selbst und zeigt ihn vor dem Ja, sieh also nicht vorher nach.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `art` | `rechnung`, `angebot`, `auftragsbestaetigung`, `lieferschein`, `gutschrift`, `abschlagsrechnung` |  |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Nummer des Entwurfs. Leer: egal |

## beleg_verschicken

Schickt einen Beleg oder das letzte Mahnschreiben per E-Mail an den Kunden. Der Nutzer sieht vorher Empfänger und Text. Ein Entwurf wird dabei abgeschlossen.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `art` | `rechnung`, `angebot`, `auftragsbestaetigung`, `lieferschein`, `gutschrift`, `abschlagsrechnung`, `mahnschreiben` |  |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, beim Mahnschreiben die der Rechnung. Leer: egal |

## beleg_weiterfuehren

Macht aus einem fertigen Angebot, Auftrag oder einer Rechnung den nächsten Beleg. Die Rechnung wird ein Entwurf, Auftragsbestätigung und Lieferschein sind gleich fertig. Will der Nutzer etwas anders als im vorhandenen Beleg, etwa eine andere Menge, trag es gleich hier ein, nicht erst danach. Positionen und Einzelpreise liest es selbst aus dem vorhandenen Beleg und zeigt alles vor dem Ja: Frag nicht danach.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `zu` | `rechnung`, `auftragsbestaetigung`, `lieferschein` |  |
| `aus` | `angebot`, `auftragsbestaetigung`, `rechnung`, `egal` |  |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Nummer des vorhandenen Belegs. Leer: egal |
| `aendern` | Liste: Felder | Alles, was der Nutzer anders will als in der Vorlage, etwa „mit 3 Tagen Workshop“ als Menge 3. Die Vorlage musst du dafür nicht kennen. Was null ist, bleibt |
| `aendern[].bezeichnung` | Text | Ein Wort daraus genügt, etwa „Workshop“ |
| `aendern[].menge` | Zahl, über 0 oder `null` |  |
| `aendern[].preisJeEinheit` | Zahl, über 0 oder `null` | In Euro |
| `aendern[].rabattProzent` | Zahl, ab 0, unter 100 oder `null` |  |
| `streichen` | Liste: Text | Bezeichnungen der Positionen, die wegfallen |
| `neu` | Liste: Felder | Zusätzliche Positionen |
| `neu[].bezeichnung` | Text |  |
| `neu[].menge` | Zahl, über 0 |  |
| `neu[].einheit` | Text | In der Einzahl, etwa Tag, Stunde, km, pauschal |
| `neu[].preisJeEinheit` | Zahl, über 0 | In Euro |
| `neu[].steuerProzent` | Zahl oder `null` | 0, 7 oder 19, auch anders als die übrigen Positionen. 0 nur, wenn der Nutzer sagt, dass keine Umsatzsteuer darauf kommt. null: wie die anderen Positionen |
| `gesamtrabatt` | Felder |  |
| `gesamtrabatt.art` | `bleibt`, `keiner`, `prozent`, `euro` |  |
| `gesamtrabatt.wert` | Zahl | Bei prozent und euro, sonst 0 |
| `leistungstag` | Tag, `JJJJ-MM-TT` oder `null` | Nur bei Rechnungen: Tag der Lieferung oder Leistung, bei mehreren der erste. null: heute. Nennt der Nutzer mehrere Termine ohne Tage, frag erst nach dem ersten und dem letzten |
| `leistungsende` | Tag, `JJJJ-MM-TT` oder `null` | Der letzte Tag, wenn die Leistung an mehreren Tagen oder über einen Zeitraum lief. null: ein einziger Tag |
| `termine` | ganze Zahl, über 0 oder `null` | Nur bei Rechnungen: Wie viele einzelne Termine der Nutzer aufgezählt hat, bei „am 1., 8. und 15.“ also 3. null: keine aufgezählt, oder er hat die Menge schon bestätigt |
| `zahlungsziel` | ganze Zahl, ab 0, bis 365 oder `null` | Tage bis zur Zahlung, 0 heißt sofort fällig. null: wie in Lexware eingestellt |
| `skonto` | Felder oder `null` | Nur wenn der Nutzer Skonto will. Dann braucht es auch das Zahlungsziel |

## abschlag_berechnen

Entwirft eine Abschlagsrechnung, möglichst zum offenen Angebot des Kunden. Entweder Betrag oder Prozent.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `angebotsnummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `betrag` | Zahl, über 0 oder `null` | In Euro |
| `prozent` | Zahl, ab 0, unter 100 oder `null` | Vom Angebot |
| `preise` | `netto`, `brutto`, `wie eingestellt` |  |
| `ohneAngebot` | ja oder nein |  |

## schlussrechnung

Entwirft die Schlussrechnung zu einem Angebot, zu dem es schon Abschläge gibt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `angebotsnummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |

## serie_aendern

Hält eine laufende Serie von Rechnungen an oder lässt sie ab einem Tag wieder laufen. Sucht sie selbst heraus.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `betrag` | Zahl, über 0 oder `null` | Brutto in Euro, wenn es mehrere Serien gibt. null: egal |
| `weiterAb` | Tag, `JJJJ-MM-TT` oder `null` | null: anhalten. Sonst der nächste Termin, nach heute |

## serienrechnung

Wiederholt eine fertige Rechnung an einen Kunden regelmäßig als Entwurf.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `neueste` | ja oder nein | Bei mehreren die neueste nehmen |
| `rhythmus` | `7 Tage`, `14 Tage`, `monatlich`, `vierteljährlich`, `halbjährlich`, `jährlich` |  |
| `ab` | Tag, `JJJJ-MM-TT` | Erster Termin, nach heute |
| `bis` | Tag, `JJJJ-MM-TT` oder `null` | null: ohne Ende |

## zahlungserinnerung

Schreibt zu einer überfälligen Rechnung eine Erinnerung oder Mahnung als Entwurf. Das Ja des Nutzers legt nur den Entwurf an. Kündige nicht an, dass du ihn danach verschickst.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `art` | `erinnerung`, `mahnung` |  |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `rechnungsnummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `gebuehr` | Zahl, ab 0 | Mahngebühr in Euro, sonst 0 |
| `zahlbarBis` | Tag, `JJJJ-MM-TT` oder `null` | null: ohne neue Frist, bei einer Mahnung zwei Wochen |
| `hinweis` | Text, höchstens 400 Zeichen oder `null` | Ein bis zwei ganze Sätze an den Kunden, wenn der Nutzer ihm etwas sagen will, etwa warum ein Abzug nicht gilt. Sprich ihn mit Sie an, denn er liest den Brief. Nur die Sache selbst: Anrede, Betrag, Frist und die Bitte zu überweisen stehen schon im Schreiben. null: der übliche Text |

## angebot_beantwortet

Trägt an einem Angebot ein, dass der Kunde es angenommen oder abgelehnt hat. Sucht es selbst heraus. Soll daraus gleich eine Rechnung oder ein anderer Beleg werden, braucht es das nicht.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `antwort` | `angenommen`, `abgelehnt` |  |

## forderung_ausbuchen

Bucht aus, was an einer eigenen Rechnung noch offen ist, wenn der Kunde sicher nicht mehr zahlt. Sucht sie selbst heraus. Ist an der Rechnung etwas falsch, ist es ein Storno.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `grund` | Text | Warum das Geld nicht mehr kommt, vom Nutzer. Steht danach in Lexware. Leer: keiner genannt |

## rechnung_stornieren

Storniert eine eigene fertige Rechnung endgültig und bietet an, sie neu anzulegen. Sucht sie selbst heraus und zeigt sie vor dem Ja, vorher nachsehen ist nicht nötig.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `grund` | Text | Steht danach in Lexware. Leer: keiner genannt |

## gutschrift

Schreibt einem Kunden eine Rechnung ganz oder zum Teil gut, als Entwurf.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `kunde` | Text | Name, wie er in Lexware steht. Leer: egal |
| `rechnungsnummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `betrag` | Zahl, über 0 oder `null` | Brutto in Euro. null: die ganze Rechnung |

## rueckfragen

Zeigt dir die offenen Rückfragen zu Belegen, die ältesten zuerst. Der Nutzer sieht davon nichts. Steht kein „abgebucht“ dabei, ist nur keine passende Abbuchung bekannt. Sag dann nicht, es gebe keine, sondern sieh bei den Umsätzen nach. „aufDemBeleg“ ist, was der Lieferant zu Steuer und Zahlung druckt. Frag den Nutzer nicht danach, was dort schon steht.

**Wirkung:** Antwortet nur der KI, ändert nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `beleg` | ganze Zahl | Nummer der Rückfrage, zu der du den Nutzer gleich etwas in eigenen Worten fragst: Dann sieht er den Beleg neben deiner Frage. Sonst 0 |

## rueckfrage_buchen

Legt dem Nutzer die Buchung eines Belegs zum Ja vor, nachdem er dir gesagt hat, was er damit will.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `nummer` | ganze Zahl | Die Nummer aus „rueckfragen“ |
| `kategorie` | Text | Nur wenn der Nutzer eine andere will als vorgeschlagen, sonst leer. Gilt für alles, was nicht in der Aufteilung steht |
| `aufteilung` | Liste: Felder | Nur wenn einzelne Posten woandershin gehören, etwa auf „Privatentnahmen“. Sonst leer |
| `aufteilung[].nummer` | ganze Zahl, ab 1 | Nummer des Postens aus „rueckfragen“ |
| `aufteilung[].kategorie` | Text |  |
| `anlass` | Text, höchstens 80 Zeichen | Nur bei einem Geschäftsessen, in den Worten des Nutzers, sonst leer |
| `teilnehmer` | Text, höchstens 150 Zeichen | Nur bei einem Geschäftsessen: alle, auch der Nutzer, sonst leer |
| `keinDoppelter` | ja oder nein | true: Der Zweifel wegen eines doppelten Belegs ist geklärt. Entweder sagt der Nutzer, dass es zwei verschiedene Käufe sind, oder er meint denselben und das andere Stück liegt schon ungebucht beiseite. Hat er das andere schon gebucht, immer false |

## rueckfragen_wie_bisher_buchen

Legt alle Rückfragen, an denen „wieBisher“ steht, zusammen vor. Der Nutzer sieht jeden Beleg mit seiner Kategorie und sagt einmal Ja. Nimm es immer, bevor du einzelne vorlegst.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

Ohne Felder.

## rueckfrage_lassen

Legt Belege beiseite, die der Belegritter nicht buchen soll. Er fragt dann nicht mehr danach und schreibt das ins Gespräch.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `nummern` | Liste: ganze Zahl | alle zusammen, die der Nutzer meint |
| `erledigt` | ja oder nein | true: Es ist nichts mehr zu tun, etwa weil die Kanzlei ihn schon gebucht hat oder er doppelt da ist. false: Er bleibt liegen, weil noch etwas fehlt oder der Nutzer ihn selbst bucht. Sag ihm dann, dass du ihn daran erinnern kannst, außer du legst die Wiedervorlage gerade schon an |

## rueckfrage_zurueckholen

Holt eine Rückfrage zurück, die mit „rueckfrage_lassen“ beiseitegelegt wurde.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `nummer` | ganze Zahl | Dieselbe Nummer wie beim Beiseitelegen |

## beleg_ablesen

Nur bei „schlechtGelesen“: Fragt den Nutzer, ob genau dieser Beleg als Datei hinausgehen darf, damit du ihn ablesen kannst. Danach legt der Belegritter ihm das Ergebnis vor.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `nummer` | ganze Zahl |  |

## beleg_angaben

Nur bei „schlechtGelesen“ oder „euroBetragFehlt“: Übernimmt, was der Nutzer selbst von diesem Beleg abliest oder was in Euro dafür abgebucht wurde, und legt ihm die Buchung vor. Trag nur ein, was er gesagt hat.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `nummer` | ganze Zahl | Die Nummer aus „rueckfragen“ |
| `lieferant` | Text, höchstens 120 Zeichen | Leer, wenn er ihn nicht nennt |
| `belegnummer` | Text, höchstens 60 Zeichen | Leer, wenn er keine nennt |
| `datum` | Tag, `JJJJ-MM-TT` oder `null` |  |
| `betrag` | Zahl, über 0 oder `null` | Brutto in Euro |
| `steuersatz` | `0`, `7`, `19` | 0, wenn auf dem Beleg keine Umsatzsteuer steht oder der Nutzer es nicht weiß |
| `wofuer` | Text, nicht leer, höchstens 100 Zeichen |  |
| `kategorie` | Text | Aus „kategorien“. Leer, wenn unklar |

## beleg_kategorie_aendern

Bucht einen einzelnen, schon gebuchten und noch unbezahlten Beleg auf eine andere Kategorie um.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `lieferant` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |
| `kategorie` | Text, nicht leer | Genau wie in Lexware, siehe „kategorien“ |
| `anlass` | Text, höchstens 80 Zeichen | Nur bei einem Geschäftsessen, in den Worten des Nutzers, sonst leer |
| `teilnehmer` | Text, höchstens 150 Zeichen | Nur bei einem Geschäftsessen: alle, auch der Nutzer, sonst leer |

## kategorien

Nennt dir alle Buchungskategorien, die es in Lexware gibt.

**Wirkung:** Antwortet nur der KI, ändert nichts.

Ohne Felder.

## regeln

Zeigt dir, welche Regeln gelten und ob der Belegritter danach ohne Rückfrage bucht, die neuesten zuerst. Der Nutzer sieht davon nichts. Sieh hier nach, bevor du sagst, was künftig von selbst läuft oder ob es zu etwas schon eine Regel gibt. Auf dem Merkzettel stehen Regeln nicht.

**Wirkung:** Antwortet nur der KI, ändert nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `suche` | Text | Ein Wort aus Lieferant, Kategorie oder Wortlaut. Leer: alle |

## regel_anlegen

Legt eine Regel an, nach der künftig gebucht, vorgelegt oder überwiesen wird. Der Nutzer sieht vorher, wie sie verstanden ist.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `regeln` | Liste: Felder | Alle, die der Nutzer nennt, in einem Aufruf. Dann genügt ihm ein Ja |
| `regeln[].art` | `kategorie`, `vorlegen`, `frist`, `ueberweisung_vorbereiten`, `nie_ueberweisen` | kategorie: Belege so buchen. vorlegen: nie selbst buchen, immer zeigen. frist: jeden Monat muss bis zu einem Tag bezahlt sein |
| `regeln[].satz` | Text | Die Regel als ganzer Satz, möglichst in den Worten des Nutzers |
| `regeln[].titel` | Text | Zwei bis vier Wörter |
| `regeln[].lieferanten` | Liste: Text | Firmen oder Ämter, auf die sie passt. Einer davon genügt |
| `regeln[].tankstellen` | ja oder nein | Gilt für alle Tankstellen |
| `regeln[].woerter` | Liste: Text | Nur wenn die Regel nicht für alles von diesem Lieferanten gilt: Waren oder Leistungen auf dem Beleg, als kurzes Grundwort. „Mehl“ passt auch auf „Weizenmehl“, nicht auf „Mehlsilo“. Sonst leer |
| `regeln[].abEuro` | Zahl oder `null` | Ab diesem Betrag, er selbst zählt mit |
| `regeln[].bisEuro` | Zahl oder `null` | Bis zu diesem Betrag, er selbst zählt mit. „Unter 10 €“ ist 9.99 |
| `regeln[].vorTag` | Tag, `JJJJ-MM-TT` oder `null` | Nur bei art vorlegen: alle Belege, die älter sind als dieser Tag, etwa weil bis dahin die Kanzlei gebucht hat |
| `regeln[].kategorie` | Text | Nur bei art kategorie, genau wie in Lexware, sonst leer. Privates heißt „privat“ |
| `regeln[].ohneRueckfrage` | ja oder nein | Nur bei art kategorie: true, wenn der Nutzer ausdrücklich will, dass du künftig nicht mehr fragst, etwa „von allein“. „Immer“ allein genügt nicht |
| `regeln[].tagImMonat` | ganze Zahl oder `null` | Nur bei art frist |
| `regeln[].verwendungszweck` | Text | Nur bei ueberweisung_vorbereiten, sonst leer. Platzhalter wie {Monat}, {Jahr}, {Belegnummer} sind erlaubt |
| `regeln[].ersetzt` | Text | Wortlaut der vorhandenen Regel, an deren Stelle diese tritt, sonst leer |
| `regeln[].iban` | Text | Nur wenn der Nutzer sie nennt, sonst leer |

## regel_berichtigen

Ändert die Kategorie einer vorhandenen Regel und legt danach die Buchungen vor, die nicht mehr passen.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `lieferant` | Text | Leer: die Regel, die eben erklärt wurde |
| `kategorie` | Text, nicht leer | Die richtige, genau wie in Lexware |

## privat_bezahlt

Nur wenn der Nutzer sagt, dass er selbst mit eigenem Geld bezahlt hat, nicht bei Angestellten, dafür schlag nach: Sucht die Belege selbst heraus, zeigt sie und trägt sie nach dem Ja als privat bezahlt ein. Es findet nur, was schon als betriebliche Ausgabe gebucht ist, also frag nicht erst, ob es betrieblich war. Alle, die der Nutzer nennt, in einem Aufruf, dann genügt ihm ein Ja. Sagt er dagegen, dass ein Betrag privat war, nimm „privat_aufteilen“.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `belege` | Liste: Felder |  |
| `belege[].lieferant` | Text | Name, wie er in Lexware steht. Leer: egal |
| `belege[].nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `belege[].betrag` | Zahl oder `null` | In Euro. null: egal |

## privat_bezahlt_zuruecknehmen

Nimmt zurück, dass ein Beleg privat bezahlt ist. Er ist danach wieder offen und lässt sich mit einer Abbuchung verknüpfen.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `lieferant` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |

## tageseinnahmen

Bucht, was an einem Tag im Laden, im Imbiss oder am Stand eingenommen wurde, nach dem Kassenbericht, oder was eine Abrechnungsstelle oder ein Portal laut Abrechnung für den Nutzer eingenommen hat. Bar kommt ins Kassenbuch, Kartenzahlungen warten auf die Auszahlung. Ist der Tag schon gebucht und stimmt nicht, berichtigt es ihn: Nenn dann die richtigen Beträge des ganzen Tages, nicht den Unterschied. Nicht für bezahlte Rechnungen.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `tag` | Tag, `JJJJ-MM-TT` |  |
| `bar` | Felder | Brutto in Euro, sonst 0 |
| `bar.mit7Prozent` | Zahl, ab 0 |  |
| `bar.mit19Prozent` | Zahl, ab 0 |  |
| `bar.ohneSteuersatz` | Zahl, ab 0 | Nur bei Betrieben, die keine Umsatzsteuer ausweisen |
| `bar.trinkgeldMitarbeiter` | Zahl, ab 0 | Nur Trinkgeld, das Angestellte bekommen, bei Karte nur, wenn die Kasse es einzelnen zuordnet. Trinkgeld für den Nutzer selbst gehört zu den Einnahmen. Sonst 0 |
| `karte` | Felder | Brutto in Euro, sonst 0 |
| `karte.mit7Prozent` | Zahl, ab 0 |  |
| `karte.mit19Prozent` | Zahl, ab 0 |  |
| `karte.ohneSteuersatz` | Zahl, ab 0 | Nur bei Betrieben, die keine Umsatzsteuer ausweisen |
| `karte.trinkgeldMitarbeiter` | Zahl, ab 0 | Nur Trinkgeld, das Angestellte bekommen, bei Karte nur, wenn die Kasse es einzelnen zuordnet. Trinkgeld für den Nutzer selbst gehört zu den Einnahmen. Sonst 0 |
| `kartenanbieter` | Text | Wer die Kartenzahlungen auszahlt, etwa SumUp. Leer, wenn es keine gab |
| `abrechnung` | ja oder nein | true: „karte“ ist keine Kartenzahlung, sondern der volle Betrag aus der Abrechnung einer Stelle, die gesammelt auszahlt, etwa ein Abrechnungszentrum oder ein Portal für Unterkünfte. Ihr Name steht dann in „kartenanbieter“, der Tag ist der der Abrechnung. Sonst false |
| `wofuer` | Text, höchstens 120 Zeichen | Nur wenn der Nutzer sagt, was er verkauft hat, etwa: Zehnerkarte. In seinen Worten. Leer beim üblichen Tagesgeschäft |

## kasse_stornieren

Storniert einen falschen Eintrag im Kassenbuch. War damit ein Beleg bar bezahlt, ist er danach wieder offen. Für den richtigen Eintrag danach „kasse_eintragen“.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Zweck, Kategorie oder Belegnummer, wie sie im Kassenbuch stehen, sonst leer |
| `betrag` | Zahl oder `null` | In Euro. null: egal |
| `am` | Tag, `JJJJ-MM-TT` oder `null` | Der Tag des Eintrags. null: Der Nutzer hat keinen genannt |
| `grund` | Text | Warum, in wenigen Worten. Leer, wenn der Nutzer nichts dazu sagt |

## kasse_eintragen

Trägt ins Kassenbuch ein, dass ein Beleg bar bezahlt wurde, dass privates Geld hinein- oder herausging oder dass Angestellte ihr Trinkgeld bar bekamen.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `art` | `beleg_bar_bezahlt`, `privat_eingelegt`, `privat_entnommen`, `trinkgeld_ausgezahlt` |  |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `betrag` | Zahl, über 0 oder `null` | In Euro. Pflicht bei privatem Geld und Trinkgeld |
| `am` | Tag, `JJJJ-MM-TT` oder `null` | Der Tag, an dem wirklich gezahlt wurde. null: Der Nutzer hat keinen genannt |

## eigenbeleg

Schreibt einen Eigenbeleg für eine Ausgabe, zu der es keinen Beleg gibt, und bucht sie ohne Umsatzsteuer. Nur, wenn der Beleg fehlt und nicht mehr zu bekommen ist. Frag nach, was fehlt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `tag` | Tag, `JJJJ-MM-TT` | Der Tag der Ausgabe |
| `betrag` | Zahl, über 0 | In Euro |
| `wofuer` | Text, nicht leer, höchstens 100 Zeichen | Was genau gekauft wurde |
| `empfaenger` | Text, nicht leer, höchstens 80 Zeichen | Wer das Geld bekam, etwa Fischhändler auf dem Wochenmarkt |
| `grund` | Text, nicht leer, höchstens 80 Zeichen | Warum es keinen Beleg gibt, in den Worten des Nutzers |
| `kategorie` | Text, nicht leer | Name aus „kategorien“ |

## steuerbeleg

Legt in Lexware die Belege für Vorauszahlungen zur Einkommensteuer, Körperschaftsteuer oder Gewerbesteuer an, die bald fällig, überfällig oder vom Privatkonto bezahlt sind. Der Steuerbescheid kommt daran. Es findet Termine, Beträge und Bescheid selbst und sagt, was fehlt. Nicht für die Umsatzsteuer.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

Ohne Felder.

## fahrt_eintragen

Bucht eine betriebliche Fahrt mit dem privaten Auto, 0,30 € je Kilometer. Nicht für den Weg zur eigenen Arbeitsstätte und nicht für Firmenwagen, Bahn oder Taxi. Frag nach, was fehlt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `kilometer` | Zahl, über 0 | Hin und zurück zusammen |
| `tag` | Tag, `JJJJ-MM-TT` |  |
| `fahrzeug` | `eigenes_auto`, `firmenwagen`, `anderes` | eigenes_auto, wenn der Nutzer nichts anderes sagt |
| `zurEigenenArbeitsstaette` | ja oder nein |  |
| `strecke` | Text, nicht leer | Von wo nach wo |
| `uhrzeit` | Text | Etwa „8:00 bis 10:30 Uhr“. Leer, wenn der Nutzer es nicht mehr weiß |
| `anlass` | Text, nicht leer, höchstens 120 Zeichen |  |
| `einlage` | `wie üblich`, `mit`, `ohne` | Ob dazu eine Privateinlage gebucht wird. Bei Bilanz ohne |

## verpflegung_eintragen

Bucht für den Nutzer selbst die Verpflegungspauschale, wenn er beruflich unterwegs war. Den Betrag rechnet der Belegritter aus. Essensbelege dieser Tage zählen dann nicht noch einmal. Einen Tag oder eine zusammenhängende Reise je Aufruf. Mit Übernachtung zählen nur die Tage: Frag dann nie nach Uhrzeiten. Sonst frag nach, was fehlt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `von` | Tag, `JJJJ-MM-TT` | Erster Tag |
| `bis` | Tag, `JJJJ-MM-TT` | Letzter Tag, bei einem einzelnen Tag derselbe |
| `uebernachtet` | ja oder nein | Auswärts übernachtet |
| `losUm` | Text oder `null` | Wann er Wohnung oder Betrieb verließ. null: nicht genannt oder mit Übernachtung |
| `zurueckUm` | Text oder `null` | Wann er zurück war. null: nicht genannt oder mit Übernachtung |
| `stundenWeg` | Zahl, über 0, bis 24 oder `null` | Nur, wenn der Nutzer statt Uhrzeiten die Stunden nennt. Nie selbst ausgerechnet |
| `ort` | Text, nicht leer, höchstens 80 Zeichen | Wo er war |
| `anlass` | Text, nicht leer, höchstens 100 Zeichen |  |
| `imAusland` | ja oder nein |  |
| `fuerMitarbeiter` | ja oder nein | true: Nicht der Nutzer selbst war unterwegs |

## dauerbeleg_anlegen

Richtet eine Ausgabe, die regelmäßig in gleicher Höhe kommt, als Entwurf eines Dauerbelegs ein.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `lieferant` | Text, nicht leer | Wie in den Kontakten |
| `wofuer` | Text, nicht leer | Etwa Büromiete |
| `betrag` | Zahl, über 0 | Brutto in Euro, jedes Mal |
| `rhythmus` | `7 Tage`, `14 Tage`, `monatlich`, `vierteljährlich`, `halbjährlich`, `jährlich` |  |
| `ab` | Tag, `JJJJ-MM-TT` | Erster Tag, nach heute |
| `steuer` | `19%`, `7%`, `keine`, `wie Lexware es vorgibt` |  |

## erechnung_reklamieren

Bittet den Lieferanten per E-Mail um Korrektur, wenn Lexware seine E-Rechnung für fehlerhaft hält.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `lieferant` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |

## privat_aufteilen

Private Ausgabe, vom Geschäftskonto bezahlt: Bucht von einer Abbuchung den privaten Teil als privat, etwa ein Geschenk im Großeinkauf, der Rest bleibt betrieblich. Findet die Abbuchung selbst, der Betrag der ganzen Abbuchung ist nicht nötig.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `privat` | Zahl, über 0 | Der private Teil in Euro |

## kreditrate_aufteilen

Bucht eine abgebuchte Kredit- oder Darlehensrate auf Zinsen und Tilgung. Die Tilgung rechnet der Belegritter aus. Findet die Abbuchung selbst.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `zinsen` | Zahl, über 0 | Der Anteil der Zinsen in Euro, aus dem Verwendungszweck, dem Tilgungsplan oder vom Nutzer. Nie geschätzt |

## zahlungen_bestaetigen

Legt alle Zahlungen, zu denen es einen Vorschlag gibt, der noch ein Ja braucht, zusammen in einer Frage vor. Mit Name nur die von oder an diesen. Teilzahlungen, Skonto, Mahngebühren und Umbuchungen brauchen einzeln ein Ja und fehlen darin. Einen Vorschlag ändern kann es nicht, dafür nimm „zahlung_zuordnen“.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |

## zahlung_zuordnen

Ordnet eine bestimmte Zahlung einem oder mehreren gebuchten Belegen zu. Bei einem Beleg darf sie auch nur einen Teil bezahlen, etwa eine Anzahlung oder eine Rate, dann bleibt der Rest offen. Ergeben die Belege weniger als die Zahlung, etwa bei einer Kreditkartenabrechnung mit einem fehlenden Zettel, bleibt der Rest an der Zahlung offen. Nur mehr dürfen mehrere Belege zusammen nicht ergeben. Hat jemand eine Gutschrift gleich abgezogen, nenn die Rechnung und die Gutschrift zusammen.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text | Von wem oder an wen die Zahlung ging |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |
| `belegnummern` | Liste: Text, nicht leer | Alle Belege, die diese eine Zahlung bezahlt, samt verrechneter Gutschriften |
| `skonto` | ja oder nein | true: Der Nutzer sagt, dass der fehlende Rest Skonto ist. Den Betrag rechnet der Belegritter aus |

## zuordnung_loesen

Löst, was einer Zahlung zugeordnet ist. Der Beleg bleibt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |

## beleg_doppelt_loeschen

Löscht einen Eingangsbeleg endgültig, der ein zweites Mal in Lexware liegt. Das andere Stück bleibt. Ob er wirklich doppelt ist, prüft der Belegritter selbst.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `lieferant` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nummer` | Text | Belegnummer, etwa RE-1007. Leer: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |

## umsatz_notieren

Merkt sich an einer offenen Zahlung, was der Nutzer dazu gesagt hat, oder hakt sie ab, weil jemand anders sie gebucht hat, etwa die Kanzlei. Ändert nichts in Lexware.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `aktion` | `notieren`, `abhaken`, `wieder_oeffnen` | abhaken: nur wenn sie schon woanders gebucht ist. Sie gilt dann nicht mehr als offen |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |
| `alleBis` | Tag, `JJJJ-MM-TT` oder `null` | Alle passenden bis zu diesem Tag auf einmal. null: eine einzelne |
| `notiz` | Text, höchstens 200 Zeichen | Ein kurzer Satz, den der Nutzer an der Zahlung liest, etwa: Hat die Kanzlei gebucht. Leer: keine |

## umsatz_ausblenden

Blendet einen doppelt eingelesenen Umsatz aus oder einen ausgeblendeten wieder ein. Nichts für private Zahlungen.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `aktion` | `doppelte_ausblenden`, `einzelnen_ausblenden`, `einblenden` |  |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |

## ohne_beleg_buchen

Findet alle passenden Zahlungen ohne Beleg selbst und bucht sie auf einmal und in voller Höhe, als Kontogebühren, als Steuer oder als privat. Privat geht auch für Eingänge, etwa Lohn aus einer Anstellung oder eigenes Geld. Ist nur ein Teil privat, nimm „privat_aufteilen“.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `als` | `kontogebuehren`, `steuer`, `privat` |  |
| `steuerart` | `wie im Verwendungszweck`, `umsatzsteuer_vorauszahlung`, `umsatzsteuer_sondervorauszahlung`, `umsatzsteuer_vorjahr`, `gewerbesteuer`, `einkommensteuer`, `kfz_steuer` | Nur bei einer Steuer. Nimm eine bestimmte nur, wenn der Nutzer sie nennt |
| `namen` | Liste: Text, nicht leer | Händler, Bank oder Absender, so wie der Nutzer sie nennt, ohne vorher nachzusehen. Mehrere zusammen in einem Aufruf. Bei privat Pflicht, sonst darf es leer sein |
| `von` | Tag, `JJJJ-MM-TT` oder `null` |  |
| `bis` | Tag, `JJJJ-MM-TT` oder `null` |  |

## geld_zwischen_konten

Bucht Geld, das zwischen eigenen Konten, Rücklage, Kreditkarte oder Kasse hin und her ging. Nicht für das private Konto.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `betrag` | Zahl oder `null` | In Euro. null: alle erkannten Umbuchungen |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `kasse` | `nein`, `bank_an_kasse`, `kasse_an_bank` |  |

## auszahlung_zuordnen

Ordnet eine Sammelauszahlung, etwa von Stripe, eBay oder Etsy, den Rechnungen darin zu. Der Rest gilt als Gebühr. Ohne Nummern zeigt es, was in Frage kommt. Tag und Betrag findet es selbst auf dem Konto: Frag nicht danach.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `anbieter` | Text |  |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | Tag der Auszahlung. null: egal |
| `betrag` | Zahl oder `null` | Ausgezahlter Betrag. null: egal |
| `abrechnungEingefuegt` | ja oder nein | Der Nutzer hat die Abrechnung ins Gespräch eingefügt. Der Belegritter liest sie selbst |
| `belegnummern` | Liste: Text |  |
| `gebuehrSteuer` | `mit`, `ohne`, `unbekannt` | Ob auf der Gebührenrechnung deutsche Umsatzsteuer steht |

## rueckzahlung_buchen

Bucht eine doppelte oder zu hohe Zahlung samt Rückzahlung oder eine Rücklastschrift.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `art` | `doppelt`, `zu_viel`, `ruecklastschrift` |  |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `tag` | Tag, `JJJJ-MM-TT` oder `null` | null: egal |
| `betrag` | Zahl oder `null` | In Euro. null: egal |

## noch_zu_bezahlen

Zeigt, welche Rechnungen von Lieferanten noch offen sind, bis wann, und ob der Nutzer sie überweisen muss oder sie abgebucht werden. Ändert nichts.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `lieferant` | Text | Name, wie er in Lexware steht. Leer: egal |
| `nurNachsehen` | ja oder nein | true: Nur du siehst das Ergebnis, etwa um etwas zu prüfen oder für eine Antwort nachzusehen. false: Der Nutzer will es selbst sehen |

## ueberweisungen_vorbereiten

Bereitet Überweisungen für offene Belege in Lexware vor. An die Bank geht nichts.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `lieferant` | Text | Name, wie er in Lexware steht. Leer: egal |

## steuernummer_merken

Merkt sich die Steuernummer des Betriebs für Überweisungen ans Finanzamt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `nummer` | Text |  |

## kontakt_anlegen

Legt einen neuen Kunden oder Lieferanten an.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `name` | Text, nicht leer | Ohne Anrede |
| `rolle` | `kunde`, `lieferant` |  |
| `art` | `firma`, `person` | Wer für seinen Betrieb kauft, ist immer eine Firma, auch ein Einzelunternehmer. Nur an Firmen entsteht eine E-Rechnung. person: nur Privatleute |
| `anrede` | `Herr`, `Frau`, `keine` |  |
| `email` | Text | Sonst leer |
| `telefon` | Text | Sonst leer |
| `mobil` | ja oder nein | Ob es eine Handynummer ist |
| `strasse` | Text | Mit Hausnummer. Straße, Postleitzahl und Ort nur zusammen, sonst leer |
| `plz` | Text |  |
| `ort` | Text |  |
| `webseite` | Text | Nur wenn die Anschrift aus dem Impressum dieser Seite kommen soll, sonst leer |

## kontakt_aendern

Ändert E-Mail-Adresse, Telefon oder Anschrift eines Kontakts. Was leer ist, bleibt.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `kundennummer` | Text | Bei mehreren gleichen Namen, sonst leer |
| `email` | Text | Sonst leer |
| `telefon` | Text | Sonst leer |
| `mobil` | ja oder nein | Ob es eine Handynummer ist |
| `strasse` | Text | Mit Hausnummer. Straße, Postleitzahl und Ort nur zusammen, sonst leer |
| `plz` | Text |  |
| `ort` | Text |  |
| `webseite` | Text | Nur wenn die Anschrift aus dem Impressum dieser Seite kommen soll, sonst leer |

## kontakt_archivieren

Legt doppelte Kontakte oder einen bestimmten ins Archiv oder holt einen zurück. Belege bleiben.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `auftrag` | Text | Die Worte des Nutzers, mit denen er das verlangt oder dir zugestimmt hat, wörtlich. Leer: Es ist dein Vorschlag |
| `begruendung` | Text | Warum das jetzt der richtige Schritt ist, in ein, zwei Sätzen an den Nutzer. Leer nur, wenn er genau diesen Schritt selbst verlangt hat |
| `aktion` | `doppelte_archivieren`, `einen_archivieren`, `zurueckholen` |  |
| `name` | Text | Name, wie er in Lexware steht. Leer: egal |
| `kundennummer` | Text | Bei mehreren gleichen Namen, sonst leer |

## vorschlaege_abstellen

Stellt ab, dass du etwas von dir aus vorschlägst, oder stellt es wieder an. Nimm es gleich, wenn der Nutzer solche Vorschläge nicht mehr will oder davon genervt ist, statt es nur zu versprechen. Mit „merken“ hielte sich das Programm nicht daran.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `was` | Liste: `erinnerung`, `rechnung`, `storno`, `gutschrift`, `ausbuchen`, `verschicken`, `steuerbeleg`, `tipps` | Nur, was er nennt. Will er gar keine Vorschläge mehr, nenn alle |
| `wieder` | ja oder nein | true: wieder vorschlagen |

## voranmeldung_merken

Merkt sich, wer die Umsatzsteuer-Voranmeldung abgibt. Nimm es, sobald der Nutzer das sagt, auch nebenbei, und wenn es sich ändert. „merken“ reicht dafür nicht. Rate nie: Weißt du es nicht, frag.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `wer` | `steuerberater`, `lexware`, `elster`, `niemand` | steuerberater: die Kanzlei gibt sie ab. lexware oder elster: der Nutzer selbst. niemand: Das Finanzamt hat ihn von der Voranmeldung befreit |
| `bisTag` | ganze Zahl, ab 1, bis 28 | Nur beim Steuerberater und nur, wenn der Nutzer es sagt: bis zu welchem Tag im Monat die Kanzlei die Daten haben will |

## merken

Merkt sich etwas Allgemeines, das keine Regel zum Buchen ist. Geht es um eine bestimmte Zahlung, nimm „umsatz_notieren“. Sonst auch dann, wenn der Nutzer sagt, du sollst dir etwas merken, und keinen Tag nennt. Schreib es so auf, wie du es dem Nutzer sagen würdest, mit du.

**Wirkung:** Fragt den Nutzer, bevor sich etwas ändert.

| Feld | Art | Bedeutung |
|---|---|---|
| `text` | Text, nicht leer |  |

## wiedervorlage

Merkt sich, dass du an einem Tag von selbst auf etwas zurückkommst. Der Nutzer liest den Text mit: Sprich ihn darin mit du an und schreib nie „der Nutzer“.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `tag` | Tag, `JJJJ-MM-TT` |  |
| `text` | Text, nicht leer, höchstens 1000 Zeichen |  |

## wiedervorlagen

Zeigt alle Wiedervorlagen. Mit einer Nummer streicht es diese.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `streichen` | ganze Zahl | Nummer, sonst 0 |

## nachschlagen

Sucht in der Wissenssammlung, was bei Buchhaltung, Steuern und Lexware Office gilt und warum. Fragt der Nutzer nach einem Warum, einer Grenze, einer Frist, einem Steuersatz, ob er etwas darf oder muss, oder wie etwas erfasst wird, oder geht es um Kurtaxe oder Bettensteuer, sieh hier nach, bevor du antwortest, auch wenn du es zu wissen glaubst: Grenzen und Ausnahmen verwechselt man leicht. Antworte kurz und in eigenen Worten. Schreib ganz ans Ende [Quelle: kennung] mit den Kennungen, auf die du dich stützt, sonst nichts: Der Nutzer sieht darunter die Quellen mit Datum zum Anklicken. Schreib nie selbst eine Adresse oder einen Paragrafen als Quelle. Passt kein Ergebnis zur Frage, schreib [Quelle: keine] und sag, dass du dazu keine Quelle hast.

**Wirkung:** Antwortet nur der KI, ändert nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `frage` | Text, nicht leer | Worum es geht, in ein paar Wörtern, auch wie der Nutzer es sagt. Bei Kurtaxe und Bettensteuer mit dem Ort oder Bundesland, falls er eins nennt, etwa „Kurtaxe Binz“ |

## fallstricke

Prüft die Zahlen des Betriebs auf bekannte Fallstricke, die später teuer werden: Grenze für Kleinunternehmer, fehlende Rücklage für Steuern, zu niedriger Beitrag zur Krankenkasse, Gewerbesteuer, nur ein Auftraggeber, und was sich vor Jahresende noch lohnen kann. Nimm es, wenn der Nutzer fragt, worauf er achten soll, wie das Jahr läuft oder ob er Geld zurücklegen muss. Es sind Schätzungen: Verweise immer an die Steuerberatung und nenne nie einen Betrag, den er zahlen muss. Schreib ans Ende [Quelle: kennung].

**Wirkung:** Antwortet nur der KI, ändert nichts.

Ohne Felder.

## rechnen

Rechnet genau, etwa „3 * 1.250,00 + 2 * 180 * 0,30“. Kommazahlen immer mit Komma: 1.035 ist eintausendfünfunddreißig. Die Umsatzsteuer in einem Bruttopreis: „0,80 * 7 / 107“ bei 7 %, „0,80 * 19 / 119“ bei 19 %. Welcher Satz gilt, sagt „nachschlagen“, denn die Sätze haben sich geändert.

**Wirkung:** Antwortet nur der KI, ändert nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `aufgabe` | Text |  |

## datum

Zählt Tage zu einem Datum dazu oder zieht sie ab.

**Wirkung:** Antwortet nur der KI, ändert nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `tag` | Tag, `JJJJ-MM-TT` |  |
| `tage` | ganze Zahl, ab -3660, bis 3660 |  |

## gespraech

Sucht in älteren Nachrichten dieses Gesprächs nach einem Wort. Zahlen darin können überholt sein.

**Wirkung:** Antwortet nur der KI, ändert nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `wort` | Text, nicht leer |  |

## plan_festhalten

Hält die Schritte eines Auftrags fest, der aus mehreren Teilen besteht, damit keiner verloren geht, auch wenn dazwischen Fragen kommen. Ersetzt den bisherigen Plan. Leer: Der Nutzer will den Rest nicht mehr.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `schritte` | Liste: Text, nicht leer | Je Schritt ein kurzer Satz mit allem, was du dafür wissen musst, in der richtigen Reihenfolge |

## schritt_erledigt

Hakt einen Schritt aus dem Plan ab, sobald er laut Ergebnis erledigt ist oder der Nutzer ihn nicht mehr will.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `nummer` | ganze Zahl, über 0 |  |

## ergebnis_abholen

Gibt dir, was im Hintergrund fertig geworden ist, während du arbeitest. Mit dem Bescheid kommt das Ergebnis von selbst.

**Wirkung:** Antwortet nur der KI, ändert nichts.

Ohne Felder.

## offen

Zeigt dir, was auf ein Ja wartet, was läuft und was ansteht.

**Wirkung:** Antwortet nur der KI, ändert nichts.

Ohne Felder.

## frage_bejahen

Nur wenn der Nutzer die offene Frage eben mit Ja beantwortet und noch etwas angefügt hat, etwa „ja passt, und die anderen auch“. Führt aus, wozu er Ja gesagt hat. Danach machst du mit dem Rest seines Satzes weiter.

**Wirkung:** Zeigt dem Nutzer etwas, ändert in Lexware nichts.

| Feld | Art | Bedeutung |
|---|---|---|
| `kennung` | Text | Aus „offen“ |

## zuruecknehmen

Nimmt eine Frage oder einen Auftrag zurück, mit der Kennung aus „offen“.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `kennung` | Text |  |

## weitermachen

Nur nach einem Halt des Nutzers: macht mit dem Unterbrochenen und Anstehenden weiter. Mit „verwerfen“ räumt es stattdessen alles davon ab.

**Wirkung:** Hält etwas auf diesem Rechner fest.

| Feld | Art | Bedeutung |
|---|---|---|
| `verwerfen` | ja oder nein |  |
