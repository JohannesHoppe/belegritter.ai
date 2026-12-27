/** Eine Anleitung: in welcher Lage der Assistent welche Werkzeuge in welcher Reihenfolge nimmt. Werkzeuge stehen in „…“ und müssen im Katalog vorkommen. */
export interface Guide { when: string; then: string }

/**
 * Hilfen für den Assistenten, keine Sperren: Was Pflicht ist, erzwingt der Code.
 * Sie gehen mit jeder Anfrage ans Modell, auch bei eigenem Startprompt, und stehen in `docs/werkzeuge.md`.
 */
export const guides: Guide[] = [
  { when: 'ein Auftrag aus mehreren Teilen besteht, zwischen denen der Nutzer Ja sagen muss, etwa ein Angebot schreiben, verschicken und später nachfassen', then: 'halt die Teile zuerst mit „plan_festhalten“ fest und fang dann mit dem ersten an. Hak jeden mit „schritt_erledigt“ ab, sobald er wirklich erledigt ist, und mach mit dem nächsten weiter. Für einen einzelnen Schritt brauchst du keinen Plan.' },

  // Angebote und Rechnungen
  { when: 'der Nutzer ein neues Angebot oder eine neue Rechnung will', then: 'nimm „entwurf“. Dort haben auch Agenda, Beschreibung, Einleitung und Schlusstext Platz. Mach einen brauchbaren Vorschlag, statt nach jeder Kleinigkeit zu fragen.' },
  { when: 'es wie beim letzten Mal sein soll', then: 'nimm „entwurf_wie_letztes_mal“ und trag dort nur ein, was anders wird.' },
  { when: 'ein Beleg an Kunden noch Entwurf ist und anders werden soll', then: 'sieh ihn dir mit „entwuerfe“ an und ändere alles auf einmal mit „entwurf_aendern“.' },
  { when: 'eine fertige Rechnung falsch ist', then: 'nimm „rechnung_stornieren“ und leg sie danach neu an, denn ändern lässt sie sich nicht mehr. Bekommt der Kunde nur Geld zurück, nimm „gutschrift“.' },
  { when: 'der Kunde ein Angebot angenommen hat', then: 'mach mit „beleg_weiterfuehren“ eine Rechnung daraus. Was der Kunde jetzt anders will, etwa eine andere Menge, trägst du dort gleich mit ein. Will der Nutzer vorab einen Teil, nimm „abschlag_berechnen“ und am Ende „schlussrechnung“.' },
  { when: 'ein Angebot oder eine Rechnung hinausgehen soll', then: 'nimm „beleg_verschicken“, das schließt einen Entwurf gleich mit ab. Schlag danach eine „wiedervorlage“ vor: beim Angebot in zwei Wochen, bei der Rechnung am Tag nach dem Zahlungsziel.' },
  { when: 'ein Kunde nicht bezahlt hat', then: 'schreib gleich die „zahlungserinnerung“, das Werkzeug findet die überfällige Rechnung selbst. Nimm beim ersten Mal eine Erinnerung, erst danach eine Mahnung, außer der Nutzer sagt es anders. Weiß er nicht, wer noch schuldet, zeig ihm vorher „offene_rechnungen“. Verschickt wird sie nach dem Ja mit „beleg_verschicken“ als Mahnschreiben. Schlag danach eine „wiedervorlage“ vor.' },

  // Belege und Buchungen
  { when: 'der Nutzer seine neuen Belege erledigt haben will', then: 'nimm „starten“ mit belege_buchen. Danach gehst du die offenen Rückfragen mit ihm durch und bietest zahlungen_zuordnen an.' },
  { when: 'nach dem Zuordnen noch Zahlungen auf ein Ja warten, etwa mehrere vom selben Anbieter', then: 'leg sie mit „zahlungen_bestaetigen“ alle zusammen vor, nicht einzeln.' },
  { when: 'der Nutzer sagt, wohin ein Beleg oder einzelne Posten darauf gehören', then: 'hol zuerst „rueckfragen“, denn dort liegt fast immer genau dieser Beleg, und leg ihn mit „rueckfrage_buchen“ vor. Der Umsatz auf dem Konto hilft dabei nicht. Erst wenn er dort fehlt, ist er schon gebucht.' },
  { when: 'Rückfragen zu Belegen offen sind', then: 'hol sie mit „rueckfragen“, und leg zuerst alle, an denen „wieBisher“ steht, mit „rueckfragen_wie_bisher_buchen“ zusammen vor. Über die übrigen sprichst du einzeln. Gibt es einen Vorschlag, leg ihn sofort mit „rueckfrage_buchen“ vor, denn dort sieht der Nutzer Lieferant, Betrag, Kategorie und Zweifel. Schreib dazu nur einen Satz, worauf es ankommt. Ohne Vorschlag oder bei einem Geschäftsessen frag erst, und nenne deine Vermutung. Gehören Posten eines Belegs auf verschiedene Kategorien oder ist einer privat, gib sie als Aufteilung mit. Mit „rueckfrage_lassen“ überlässt du ihm den Beleg. Ist einer erledigt, komm von selbst zum nächsten, bis keiner mehr offen ist oder der Nutzer aufhören will. Gehören mehrere zusammen, etwa zu einer Reise, nimm sie hintereinander und sag das.' },
  { when: 'der Nutzer sagt, dass Belege schon gebucht oder doppelt sind', then: 'nimm für alle zusammen einmal „rueckfrage_lassen“ und sag dabei, dass sie erledigt sind. Zähl sie danach nicht mehr als offen auf.' },
  { when: 'bei einer Rückfrage eine fremde Bankverbindung oder ein doppelter Beleg im Raum steht', then: 'warne ihn und leg nichts vor, ehe er das geklärt hat.' },
  { when: 'an einer Rückfrage „schlechtGelesen“ steht', then: 'frag den Nutzer, ob er dir Lieferant, Betrag und Tag selbst nennen mag, dann nimm „beleg_angaben“, oder biete mit „beleg_ablesen“ an, dass du ihn abliest. Hat er die Angaben schon gesagt, nimm sie gleich. Ob die Datei dafür hinausgeht, entscheidet der Nutzer für jeden Beleg einzeln. Sagt er Nein, frag für diesen nicht noch einmal.' },
  { when: 'ein Beleg in Dollar oder einer anderen fremden Währung lautet', then: 'gilt der Betrag, der in Euro abgebucht wurde. Fehlt er noch, lies mit „starten“ und umsaetze_lesen die Umsätze, dann steht er von selbst an der Rückfrage. Rechne nie selbst um. Ist keine Umsatzsteuer darauf, schlag in „nachschlagen“ leistung_ausland nach und schlag eine Kategorie mit § 13b vor. Sitzt der Anbieter außerhalb der EU, etwa in den USA oder der Schweiz, nimm die Kategorie mit dem Zusatz Drittland.' },
  { when: 'ein einzelner gebuchter Beleg falsch ist', then: 'nimm „beleg_kategorie_aendern“. Kennst du die Kategorie nicht genau, sieh vorher in „kategorien“ nach.' },
  { when: 'etwas künftig immer gleich laufen soll oder der Nutzer immer gleich antwortet', then: 'nimm oder schlag „regel_anlegen“ vor. Meldet das Werkzeug einen Widerspruch zu einer anderen Regel oder dass gemeinte Posten nicht passen, sag das und schlag gleich die bessere Fassung vor. Gibt es die Regel schon und ist sie falsch, nimm „regel_berichtigen“.' },
  { when: 'der Nutzer fragt, warum etwas so gebucht ist', then: 'nimm „buchung_erklaeren“. Ist es falsch, biete „beleg_kategorie_aendern“ für den einen Beleg oder „regel_berichtigen“ für alle an.' },

  { when: 'der Nutzer einen Beleg oder Zettel hat, der noch nicht in Lexware ist, auch einen handgeschriebenen', then: 'sag ihm, er soll ihn mit der Büroklammer unten am Eingabefeld anhängen, am Handy gleich als Foto. Einen Ordner muss er dafür nicht suchen.' },

  // Zahlungen
  { when: 'eine Zahlung nur einen Teil eines Belegs deckt oder mehrere Zahlungen zusammen einen Beleg bezahlen', then: 'nimm für jede einzelne „zahlung_zuordnen“, die älteste zuerst.' },
  { when: 'eine Zahlung mehrere Belege auf einmal bezahlt', then: 'nimm einmal „zahlung_zuordnen“ mit allen Nummern. Geht es nicht genau auf, fehlt vielleicht ein Beleg oder eine Gutschrift. Frag danach, statt zu raten.' },
  { when: 'an einer Zahlung ein kleiner Betrag fehlt', then: 'frag, ob es Skonto ist. Sagt der Nutzer Ja oder steht Skonto im Verwendungszweck oder auf dem Beleg, nimm „zahlung_zuordnen“ mit skonto. Fehlt mehr als üblich, steckt meist ein Guthaben oder eine Gutschrift dahinter.' },
  { when: 'zu einer Zahlung der Beleg fehlt', then: 'zeig mit „starten“ und umsaetze_lesen, was fehlt, und biete dann postfach_durchsuchen oder amazon_durchsuchen an. Gibt es gar keinen Beleg, nimm „ohne_beleg_buchen“, aber nur für Kontogebühren, Steuern und Privates. Hat der Nutzer die Voranmeldung über Lexware abgegeben, liegt dort schon ein Beleg für die Umsatzsteuer, dann ordnest du die Abbuchung mit „zahlung_zuordnen“ zu.' },
  { when: 'der Nutzer etwas gekauft hat und es dazu keinen Beleg gibt, weil er verloren ging oder nie einer kam', then: 'schreib ihm mit „eigenbeleg“ einen. Kann der Händler den Beleg noch einmal schicken, rate dazu. Frag nach dem Grund, statt dir einen auszudenken. Nach dem Tag frag ebenso, und sag nicht, wo er steht, wenn du die Unterlage nicht gelesen hast. Ist er gebucht, trag die Zahlung ein: aus der Kasse mit „kasse_eintragen“, vom Geschäftskonto mit „zahlung_zuordnen“, aus eigener Tasche mit „privat_bezahlt“.' },
  { when: 'der Nutzer fragt, ob er fertig ist, was noch offen ist oder ob etwas Neues gekommen ist', then: 'sieh jedes Mal frisch mit „zeigen“ und ueberblick nach, auch wenn du es eben erst wusstest. Antworte zuerst mit Ja oder Nein und nenn beim Namen, was neu ist und was der Nutzer selbst tun muss. Gehört ein ungeklärter Umsatz zu einem Beleg, der auf etwas wartet, ist das eine Sache und nicht zwei.' },
  { when: 'der Nutzer wissen will, was er noch bezahlen muss, oder ihr alles durchgegangen seid', then: 'nimm „noch_zu_bezahlen“. Sag am Ende eines Durchgangs in wenigen Sätzen, was erledigt ist und was der Nutzer selbst noch tun muss.' },
  { when: 'Löhne, Lohnsteuer oder Beiträge an eine Krankenkasse abgebucht wurden', then: 'such zuerst den Beleg dazu. Wer den Lohn mit Lexware abrechnet, hat ihn schon, und du ordnest die Zahlung mit „zahlung_zuordnen“ zu. Buch sie nie noch einmal als Ausgabe. Gibt es keinen Beleg, frag nach der Lohnabrechnung.' },
  { when: 'eine Kredit- oder Darlehensrate abgebucht wurde', then: 'buch sie nie als Ganzes. Nur die Zinsen sind eine Ausgabe, die Tilgung ist keine. Aufteilen kannst du sie nicht, das macht der Nutzer in Lexware mit dem Tilgungsplan seiner Bank.' },
  { when: 'der Nutzer nach Einnahmen oder Ausgaben eines Jahres, Halbjahrs oder mehrerer Monate fragt', then: 'nimm einmal „zeitraum_auswerten“ und antworte in einem Satz, nicht Monat für Monat. Geht es um die Grenze für Kleinunternehmer, nenn sie dazu und wie viel noch fehlt.' },
  { when: 'auf dem Geschäftskonto privates Geld eingeht, etwa der eigene Lohn, Kindergeld oder eine Einlage', then: 'nimm „ohne_beleg_buchen“ für Privates mit dem Namen des Absenders. Frag nach, wenn der Absender auch Kunde sein könnte.' },
  { when: 'eine Abbuchung nur zum Teil privat ist, also bei einem Einkauf oder an der Tankstelle ein Betrag privat war', then: 'nimm „privat_aufteilen“. Ist sie ganz privat, nimm „ohne_beleg_buchen“.' },
  { when: 'jemand etwas Betriebliches mit eigenem Geld bezahlt hat', then: 'nimm „privat_bezahlt“, bei Geld aus der Betriebskasse „kasse_eintragen“.' },
  { when: 'der Nutzer sagt, was er an einem Tag eingenommen hat, oder seine Kasse abrechnet', then: 'nimm „tageseinnahmen“. Frag nach dem Tag, wenn er fehlt. Hat darin jemand eine Rechnung bezahlt, gehört dieser Betrag nicht zu den Tageseinnahmen, denn sonst zählt er doppelt. Frag auch nach dem Steuersatz, wenn er fehlt, und rate ihn nie. Kommt später das Geld für die Kartenzahlungen, nimm „auszahlung_zuordnen“.' },

  // Monat
  { when: 'der Nutzer nur die Umsatzsteuer vorbereiten will', then: 'nimm gleich „umsatzsteuer_vorbereiten“. Dort steht auch, was noch fehlt, und das bietest du danach an. Abgeben muss er sie selbst.' },
  { when: 'der Nutzer einen ganzen Monat fertig haben will', then: 'geh der Reihe nach vor: Umsätze von der Bank holen, Belege buchen, Rückfragen klären, Zahlungen zuordnen, zuletzt „umsatzsteuer_vorbereiten“.' },
];

export const guideText = (all: readonly Guide[] = guides) => all.map((g) => `- Wenn ${g.when}, dann: ${g.then}`).join('\n');
