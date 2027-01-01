/** Nur im Test auf dem iPhone: Die Seite schreibt mit, welche Berührungen bei ihr ankommen. So lässt sich ein verlorener Fingertipp von einer Seite unterscheiden, die nicht reagiert. */
(() => {
  const started = Date.now();
  const tell = (what) => { fetch('finger', { method: 'POST', body: `${((Date.now() - started) / 1000).toFixed(1)} s ${what}`, keepalive: true }).catch(() => undefined); };
  // Zeichnet die App den Knopf neu, bekommt er eine andere Nummer.
  const numbers = new WeakMap(); let last = 0;
  const numberOf = (one) => { if (!numbers.has(one)) numbers.set(one, ++last); return numbers.get(one); };
  const at = (event) => {
    const found = document.querySelector('[data-testid="pair-accept"]'), button = found?.getBoundingClientRect();
    // Ein Knopf, der nur ein Zeichen zeigt, hat keinen Text. Dann steht sein Name im Protokoll.
    const touched = event.target?.closest?.('button'), name = touched?.textContent?.trim() || touched?.getAttribute('aria-label') || event.target?.nodeName;
    return `${event.type} bei ${Math.round(event.clientX)},${Math.round(event.clientY)} auf ${name}${button ? `, Knopf Nr. ${numberOf(found)} ${Math.round(button.left)},${Math.round(button.top)} bis ${Math.round(button.right)},${Math.round(button.bottom)}` : ''}, Fenster ${innerWidth}x${innerHeight}, sichtbar ab ${Math.round(visualViewport?.offsetTop ?? 0)}`;
  };
  // Ohne `touchstart` und `touchend`: Hört eine Seite darauf, behandelt Safari Berührungen womöglich anders als bei der ausgelieferten App.
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click']) addEventListener(type, (event) => { tell(at(event)); }, { capture: true, passive: true });
  for (const type of ['pageshow', 'pagehide', 'hashchange', 'resize', 'blur', 'focus']) addEventListener(type, () => { tell(type); });
  document.addEventListener('visibilitychange', () => { tell(document.visibilityState); });
  tell('Seite beginnt');
})();
