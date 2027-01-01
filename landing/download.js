// Zeigt zuerst die Fassung, die zum Rechner passt. Ohne dieses Skript stehen alle drei untereinander.
const auswahl = document.getElementById('systeme');
const knoepfe = [...auswahl.querySelectorAll('button')];

function erkenne() {
  const gewuenscht = location.hash.slice(1);
  if (knoepfe.some((knopf) => knopf.dataset.system === gewuenscht)) return gewuenscht;
  if (/Windows/.test(navigator.userAgent)) return 'windows';
  return /Linux|CrOS/.test(navigator.userAgent) && !/Android/.test(navigator.userAgent) ? 'linux' : 'mac';
}

function zeige(system) {
  for (const knopf of knoepfe) {
    const gewaehlt = knopf.dataset.system === system;
    knopf.setAttribute('aria-pressed', String(gewaehlt));
    document.getElementById(knopf.dataset.system).hidden = !gewaehlt;
  }
}

for (const knopf of knoepfe) knopf.addEventListener('click', () => zeige(knopf.dataset.system));
addEventListener('hashchange', () => zeige(erkenne()));
// Ein iPad meldet sich als Mac, hat aber einen Touchscreen.
document.getElementById('handy').hidden = !(/Android|iPhone|iPad/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1));
auswahl.hidden = false;
zeige(erkenne());
