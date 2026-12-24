// Gespräch im Telefon und Regler des Zetteldrachen.

// Ein erfundenes Gespräch: erst ein Ausreißer, den Belegritter liegen lässt, dann eine neue Regel.
const BEGRUESSUNG = 'Neun Belege sind gebucht. Bei einem brauche ich dich: Turmfunk Telekom, 1.249,00\u00a0€. Sonst sind es um die 40\u00a0€. Soll ich ihn trotzdem buchen?';
const GESPRAECH = [
  {
    du: 'Nein, da stimmt etwas nicht',
    ritter: 'Gut, ich habe nichts gebucht. Der Beleg bleibt für dich liegen.',
    vorschlaege: ['Zeig mir den Beleg', 'Neue Regel'],
  },
  {
    du: 'Rechnungen vom Steuerbüro Federkiel sind immer Buchführungskosten',
    ritter: 'Verstanden: Belege von „Steuerbüro Federkiel“ bekommen die Kategorie „Buchführungskosten“. Soll ich mir das merken?',
    vorschlaege: ['Ja, merken', 'Ändern'],
  },
];
const START_VORSCHLAEGE = ['Ja, buchen', 'Ich mache es selbst', 'Später'];

const ruhig = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------- Gespräch ----------
const verlauf = document.getElementById('chat-stream');
const vorschlaege = document.getElementById('chat-chips');
const feld = document.getElementById('chat-feld');
const senden = document.getElementById('chat-send');
const nochmal = document.getElementById('chat-replay');
const warte = (ms) => new Promise((r) => setTimeout(r, ms));
// Zeit, um eine Nachricht in Ruhe zu lesen, bevor es weitergeht: je länger der Text, desto länger.
const lesezeit = (text) => 1800 + text.length * 45;
let lauf = 0;

function blase(text, vonDir) {
  const div = document.createElement('div');
  div.className = vonDir ? 'bubble bubble-me chat-neu' : 'bubble chat-neu';
  div.textContent = text;
  verlauf.append(div);
  // Die neueste Nachricht bleibt unten im Blick.
  verlauf.scrollTop = verlauf.scrollHeight;
  return div;
}

// Der erste Vorschlag ist der gefüllte Knopf.
function zeigeVorschlaege(liste) {
  vorschlaege.replaceChildren(
    ...liste.map((text, i) => {
      const chip = document.createElement('span');
      chip.className = i === 0 ? 'chip chip-voll chat-neu' : 'chip chat-neu';
      chip.textContent = text;
      return chip;
    }),
  );
}

function eingabe(text, fokus) {
  feld.textContent = text;
  feld.classList.toggle('fokus', fokus);
  // Das Feld rollt mit, damit das Ende des Satzes sichtbar bleibt.
  feld.scrollLeft = feld.scrollWidth;
  senden.classList.toggle('bereit', text !== '');
}

function leeren() {
  verlauf.replaceChildren();
  eingabe('', false);
  senden.classList.remove('gedrueckt');
}

// Der ganze Verlauf auf einmal: bei „Bewegung reduzieren“.
function zeigeAlles() {
  leeren();
  blase(BEGRUESSUNG, false);
  for (const runde of GESPRAECH) {
    blase(runde.du, true);
    blase(runde.ritter, false);
  }
  zeigeVorschlaege(GESPRAECH.at(-1).vorschlaege);
}

async function spiele() {
  const nr = ++lauf;
  const aktiv = () => nr === lauf;
  nochmal.hidden = true;
  leeren();
  zeigeVorschlaege(START_VORSCHLAEGE);
  blase(BEGRUESSUNG, false);
  let pause = 3500;
  for (const runde of GESPRAECH) {
    await warte(pause);
    if (!aktiv()) return;
    // Zeichen für Zeichen, unregelmäßig wie echte Daumen.
    let getippt = '';
    for (const zeichen of runde.du) {
      getippt += zeichen;
      eingabe(getippt, true);
      await warte(50 + Math.random() * 60 + (zeichen === ' ' ? 50 : 0));
      if (!aktiv()) return;
    }
    await warte(600);
    senden.classList.add('gedrueckt');
    await warte(140);
    if (!aktiv()) return;
    senden.classList.remove('gedrueckt');
    eingabe('', false);
    blase(runde.du, true);
    vorschlaege.replaceChildren();
    await warte(1600);
    if (!aktiv()) return;
    blase(runde.ritter, false);
    await warte(600);
    if (!aktiv()) return;
    zeigeVorschlaege(runde.vorschlaege);
    verlauf.scrollTop = verlauf.scrollHeight;
    pause = lesezeit(runde.ritter);
  }
  nochmal.hidden = false;
}

nochmal.addEventListener('click', () => (ruhig() ? zeigeAlles() : spiele()));

// Das Gespräch beginnt, sobald das Telefon zur Hälfte im Bild ist, und läuft einmal ab.
if (ruhig() || !('IntersectionObserver' in window)) {
  zeigeAlles();
} else {
  blase(BEGRUESSUNG, false);
  zeigeVorschlaege(START_VORSCHLAEGE);
  const beobachter = new IntersectionObserver(
    (eintraege) => {
      if (eintraege.some((e) => e.isIntersecting)) {
        beobachter.disconnect();
        spiele();
      }
    },
    { threshold: 0.5 },
  );
  beobachter.observe(document.getElementById('chat'));
}

// ---------- Zetteldrache ----------
// Der große Drache schrumpft mit der Zahl der offenen Belege; sind nur noch wenige übrig, steht der
// kleine an seiner Stelle.
const KLEIN_BIS = 10;
const drachen = document.getElementById('drachen');
const [gross, klein] = drachen.querySelectorAll('img');
const altGross = gross.alt;
const regler = document.getElementById('offen');

function drachenText(offen) {
  if (offen === 0) return 'Alles erledigt. Der Zetteldrache ist klein und zahm.';
  if (offen <= KLEIN_BIS) return `Noch ${offen} offene Belege. Der Zetteldrache passt in eine Hosentasche.`;
  if (offen <= 50) return `Noch ${offen} offene Belege. Der Zetteldrache schrumpft.`;
  return `${offen} offene Belege. Der Zetteldrache faucht.`;
}

function zeigeDrachen() {
  const offen = Number(regler.value);
  const gezaehmt = offen <= KLEIN_BIS;
  drachen.style.setProperty('--groesse', String(0.35 + (0.65 * offen) / 100));
  drachen.classList.toggle('gezaehmt', gezaehmt);
  gross.alt = gezaehmt ? '' : altGross;
  klein.alt = gezaehmt ? 'Ein kleiner, freundlicher Drache hält einen abgehakten Beleg' : '';
  const text = drachenText(offen);
  document.getElementById('drachen-text').textContent = text;
  regler.setAttribute('aria-valuetext', text);
}

regler.addEventListener('input', zeigeDrachen);
document.getElementById('regler').hidden = false;
zeigeDrachen();
