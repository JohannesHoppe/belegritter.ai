import { tool, type ModelMessage } from 'ai';
import { z } from 'zod';
import { tools } from './tools.ts';

/**
 * Ein Modell auf dem eigenen Rechner hätte neben allen Werkzeugen kaum noch Platz für das Gespräch.
 * Dort geht nur der Grundstock mit. Was sonst gebraucht wird, öffnet sich die KI bereichsweise.
 */
export const always = [
  'vorschlaege_abstellen', 'voranmeldung_merken', 'zeigen', 'beleg_zeigen', 'umsatz_zeigen', 'offene_rechnungen', 'starten', 'zahlungen_bestaetigen', 'zeitraum_auswerten', 'steuerbuchungen_pruefen', 'geld_vorschau', 'rueckfragen', 'kategorien', 'merken', 'wiedervorlage', 'wiedervorlagen', 'nachschlagen', 'rechnen', 'datum',
  'plan_festhalten', 'schritt_erledigt', 'ergebnis_abholen', 'offen', 'frage_bejahen', 'zuruecknehmen', 'weitermachen',
];
export const areas = {
  schreiben: { what: 'Angebote und Rechnungen an Kunden schreiben, ändern, verschicken, aus einem Angebot eine Rechnung machen', tools: ['entwurf', 'entwurf_wie_letztes_mal', 'entwuerfe', 'entwurf_aendern', 'entwurf_fertigstellen', 'entwurf_loeschen', 'beleg_verschicken', 'beleg_weiterfuehren', 'angebot_beantwortet'] },
  rechnungen: { what: 'fertige Rechnungen an Kunden: mahnen, stornieren, gutschreiben, ausbuchen, dazu Abschläge, Schlussrechnung und Serien', tools: ['zahlungserinnerung', 'rechnung_stornieren', 'gutschrift', 'forderung_ausbuchen', 'abschlag_berechnen', 'schlussrechnung', 'serienrechnung', 'serie_aendern'] },
  belege: { what: 'Rückfragen zu Belegen beantworten, einen Beleg umbuchen, einen doppelten löschen', tools: ['rueckfrage_buchen', 'rueckfragen_wie_bisher_buchen', 'rueckfrage_lassen', 'rueckfrage_zurueckholen', 'beleg_ablesen', 'beleg_angaben', 'beleg_kategorie_aendern', 'beleg_doppelt_loeschen', 'erechnung_reklamieren'] },
  regeln: { what: 'Regeln ansehen, anlegen und berichtigen: was künftig immer so gebucht wird', tools: ['regeln', 'regel_anlegen', 'regel_berichtigen'] },
  ausgaben: { what: 'was der Nutzer mit eigenem Geld bezahlt hat, Eigenbeleg, Fahrten, Verpflegungspauschale, regelmäßige Ausgaben, Belege für Steuervorauszahlungen', tools: ['privat_bezahlt', 'privat_bezahlt_zuruecknehmen', 'eigenbeleg', 'steuerbeleg', 'fahrt_eintragen', 'verpflegung_eintragen', 'dauerbeleg_anlegen'] },
  kasse: { what: 'Kassenbuch und Tageseinnahmen', tools: ['kassenbuch_zeigen', 'tageseinnahmen', 'kasse_eintragen', 'kasse_stornieren'] },
  zahlungen: { what: 'Zahlungen auf dem Konto: Belegen zuordnen, ohne Beleg oder als privat buchen, Kreditrate, privater Anteil, Umbuchung, Auszahlung, Rückzahlung', tools: ['zahlung_zuordnen', 'zuordnung_loesen', 'ohne_beleg_buchen', 'privat_aufteilen', 'kreditrate_aufteilen', 'geld_zwischen_konten', 'auszahlung_zuordnen', 'rueckzahlung_buchen', 'umsatz_notieren', 'umsatz_ausblenden'] },
  bezahlen: { what: 'Rechnungen von Lieferanten, die noch zu bezahlen sind, und Überweisungen', tools: ['noch_zu_bezahlen', 'ueberweisungen_vorbereiten', 'steuernummer_merken'] },
  auswerten: { what: 'Einnahmen, Ausgaben, Gewinn, Umsatzsteuer, BWA, Kontostand, Unterlagen für Steuerberater und Finanzamt, bekannte Fallstricke', tools: ['monat_auswerten', 'umsatzsteuer_vorbereiten', 'bwa_holen', 'monat_exportieren', 'mappe_zusammenstellen', 'kontostand_vergleichen', 'fallstricke'] },
  kontakte: { what: 'Kunden und Lieferanten anlegen, ändern, archivieren', tools: ['kontakt_anlegen', 'kontakt_aendern', 'kontakt_archivieren'] },
  rueckblick: { what: 'was der Belegritter gebucht hat und warum, ältere Nachrichten, Betriebsdaten neu lesen', tools: ['logbuch_zeigen', 'buchung_erklaeren', 'gespraech', 'betriebsdaten_neu_lesen'] },
} satisfies Record<string, { what: string; tools: string[] }>;
type Area = keyof typeof areas;
const names = Object.keys(areas) as [Area, ...Area[]];
const areaOf = (name: string) => names.find((a) => (areas[a].tools as string[]).includes(name));

/** So heißt das Werkzeug, mit dem die KI weitere bekommt. */
export const opener = 'bereich_oeffnen';

/** Welche Werkzeuge gerade offen sind. Was im Gespräch schon gebraucht wurde, bleibt offen, sonst müsste die KI es nach jeder Antwort neu holen. */
export function openAreas(before: ModelMessage[]) {
  const open = new Set(before.flatMap((m) => (m.role === 'assistant' && typeof m.content !== 'string' ? m.content.flatMap((p) => (p.type === 'tool-call' ? areaOf(p.toolName) ?? [] : [])) : [])));
  return {
    active: () => [opener, ...always, ...[...open].flatMap((a) => areas[a].tools)],
    tool: tool({
      description: `Gibt dir weitere Werkzeuge. Du siehst am Anfang nur einen Teil. Will der Nutzer etwas, das zu einem Bereich unten passt, öffne ihn als Erstes und nimm dann das Werkzeug daraus. Such nicht vorher und nimm kein ähnliches als Ersatz. Dasselbe gilt, wenn eine Anleitung ein Werkzeug nennt, das du nicht hast. Sag dem Nutzer nichts davon und nie, dass etwas nicht geht, bevor du hier nachgesehen hast. Bereiche:\n${names.map((a) => `- ${a}: ${areas[a].what} (${areas[a].tools.join(', ')})`).join('\n')}`,
      inputSchema: z.object({ bereiche: z.array(z.enum(names)).min(1).max(3) }),
      execute: ({ bereiche }) => { for (const a of bereiche) open.add(a); return { offen: bereiche.flatMap((a) => areas[a].tools) }; },
    }),
  };
}

/** Jedes Werkzeug gehört entweder zum Grundstock oder in genau einen Bereich. */
export const placed = () => [...always, ...names.flatMap((a) => areas[a].tools)];
export const unplaced = () => Object.keys(tools).filter((name) => !placed().includes(name));
