import type { TopicName } from './topics.ts';

/** Ein Hinweis, wenn etwas zum ersten Mal gebucht wird. Er kommt genau einmal, mehr dazu steht im Thema. */
export interface Tip { topic: TopicName; when: RegExp; text: string }

export const tips: readonly Tip[] = [
  { topic: 'firmenwagen', when: /Pkw|Fahrzeug|Kfz/i, text: 'Das war unser erster Beleg zu einem Fahrzeug. Fährst du mit einem Firmenwagen auch privat, wird ein Teil versteuert: im Monat 1 % des Neupreises oder genau nach Fahrtenbuch. Bei einem günstigen Gebrauchten ist oft das Fahrtenbuch besser, bei reinen Elektroautos zählt nur ein Teil des Preises. Besprich das bitte mit deinem Steuerberater.' },
  { topic: 'material_oder_ware', when: /Materialeinkauf|Wareneinkauf/, text: 'Das war unser erster Einkauf. Dafür gibt es zwei Kategorien, die leicht verwechselt werden: Materialeinkauf ist, was du verarbeitest oder verbrauchst. Wareneinkauf ist, was du unverändert weiterverkaufst.' },
  { topic: 'bewirtung', when: /Bewirtungskosten/, text: 'Das war unsere erste Bewirtung. Damit sie zählt, braucht sie einen echten geschäftlichen Anlass, die Namen aller Gäste und einen angemessenen Preis. „Geschäftsessen“ allein reicht nicht. Nimm also nur Essen, bei denen es wirklich ums Geschäft ging.' },
  { topic: 'geschenke', when: /Geschenke/, text: 'Das war unser erstes Geschenk. Mehr als 50 € im Jahr für dieselbe Person, und nichts davon zählt mehr, auch nicht die ersten 50 €.' },
  { topic: 'abschreibung', when: /Geschäftsausstattung|Software|EDV|Maschinen|Pkw|Fahrzeuge|Anlage/i, text: 'Das war unsere erste größere Anschaffung. Computer und Zubehör darfst du in einem Jahr ganz abschreiben statt über drei, und für vieles andere geht es auch schneller. In einem guten Jahr ist das meist besser für deinen Geldbeutel. Sprich bitte mit deinem Steuerberater, was für dich passt.' },
  { topic: 'diensthandy', when: /Telekommunikation|Telefon|Smartphone/i, text: 'Das war unsere erste Telefonrechnung. Nutzt du Handy oder Internet auch privat, zählt nur der betriebliche Teil. Angestellten kannst du ein Firmenhandy geben, das sie steuerfrei auch privat nutzen dürfen. Was für dich passt, besprich bitte mit deinem Steuerberater.' },
  { topic: 'kuenstlersozialabgabe', when: /Werbung|Marketing/i, text: 'Das war unser erster Beleg für Werbung. Beauftragst du Selbstständige mit Grafik, Fotos, Texten oder der Gestaltung deiner Website, kann ab mehr als 1.000 € im Jahr eine Abgabe an die Künstlersozialkasse dazukommen. Reines Programmieren zählt nicht, Rechnungen einer GmbH auch nicht. Gemeldet wird bis zum 31. März des nächsten Jahres. Ob es dich betrifft, besprich bitte mit deinem Steuerberater.' },
  { topic: 'leistung_ausland', when: /§ ?13b/, text: 'Das war unsere erste Rechnung ohne deutsche Umsatzsteuer, für die du die Steuer selbst anmeldest. Bei Software und Werbung aus dem Ausland ist das normal.' },
  { topic: 'versicherungen', when: /Versicherung/, text: 'Das war unsere erste Versicherung. Die 19 % darauf sind Versicherungssteuer und keine Mehrwertsteuer. Du bekommst sie nicht zurück, dafür zählt der ganze Betrag als Ausgabe.' },
];
