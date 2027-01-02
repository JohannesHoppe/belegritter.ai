/** Nur im Test auf dem iPhone: Die Seite schreibt mit, welche Berührungen bei ihr ankommen. So lässt sich ein verlorener Fingertipp von einer Seite unterscheiden, die nicht reagiert. */
(() => {
  const started = Date.now();
  // Jede geladene Seite hat ihr eigenes Kennzeichen. So gehört das Ende des Ladens nachweislich zu der Seite, auf die der Finger tippt.
  const mark = Math.random().toString(36).slice(2, 7).padEnd(5, '0');
  const tell = (what) => { fetch('finger', { method: 'POST', body: `${((Date.now() - started) / 1000).toFixed(1)} s ${what} [${mark}]`, keepalive: true }).catch(() => undefined); };
  // Zeichnet die App den Knopf neu, bekommt er eine andere Nummer.
  const numbers = new WeakMap(); let last = 0;
  const numberOf = (one) => { if (!numbers.has(one)) numbers.set(one, ++last); return numbers.get(one); };
  const at = (event) => {
    const found = document.querySelector('[data-testid="pair-accept"]'), button = found?.getBoundingClientRect();
    // Ein Knopf, der nur ein Zeichen zeigt, hat keinen Text. Dann steht sein Name im Protokoll.
    const touched = event.target?.closest?.('button'), name = touched?.textContent?.trim() || touched?.getAttribute('aria-label') || event.target?.nodeName;
    return `${event.type} bei ${Math.round(event.clientX)},${Math.round(event.clientY)} auf ${name}${button ? `, Knopf Nr. ${numberOf(found)} ${Math.round(button.left)},${Math.round(button.top)} bis ${Math.round(button.right)},${Math.round(button.bottom)}` : ''}, Fenster ${innerWidth}x${innerHeight}, sichtbar ab ${Math.round(visualViewport?.offsetTop ?? 0)}`;
  };
  // Passiv und nur zum Mitlesen: Kein Empfänger hier hält eine Berührung auf. Trotzdem behandelt Safari Berührungen womöglich anders, sobald eine Seite auf `touchstart` oder `touchend` hört, und die ausgelieferte App hat diese Empfänger nicht.
  for (const type of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'mousedown', 'mouseup']) addEventListener(type, (event) => { tell(at(event)); }, { capture: true, passive: true });
  for (const type of ['touchstart', 'touchend', 'touchcancel']) addEventListener(type, (event) => {
    const name = event.target?.closest?.('button')?.textContent?.trim() || event.target?.nodeName, when = sinceDown();
    // Erst danach steht fest, ob ein anderer Empfänger `preventDefault` gerufen hat.
    setTimeout(() => { tell(`${type} auf ${name}, ${when}, defaultPrevented ${event.defaultPrevented}`); });
  }, { capture: true, passive: true });

  let down, downAt = 0, changes = 0;
  const sinceDown = () => (down ? `${Math.round(performance.now() - downAt)} ms nach pointerdown` : 'ohne pointerdown');
  const nameOf = (node) => (node.nodeType === 1 ? node : node.parentElement)?.closest?.('[data-testid]')?.getAttribute('data-testid') ?? node.nodeName;
  // Nur wo und was für eine Änderung, nie ihr Inhalt: Das Protokoll ist öffentlich.
  const watch = new MutationObserver((all) => {
    changes += all.length;
    if (changes > 60) return;
    for (const one of all) tell(`Änderung ${sinceDown()}: ${one.type}${one.attributeName ? ` ${one.attributeName}` : ''} an ${nameOf(one.target)}${one.type === 'childList' ? `, ${one.addedNodes.length} dazu, ${one.removedNodes.length} weg` : ''}`);
  });
  addEventListener('pointerdown', (event) => {
    down = event.target?.closest?.('button') ?? event.target; downAt = performance.now(); changes = 0;
    watch.observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
  }, { capture: true, passive: true });
  addEventListener('pointerup', (event) => {
    const up = event.target?.closest?.('button') ?? event.target, first = down;
    tell(`Knopf beim Loslassen, ${sinceDown()}: ${up === first ? 'dasselbe Element' : 'ein anderes Element'}, das erste ${first?.isConnected ? 'hängt noch im Dokument' : 'ist nicht mehr im Dokument'}`);
    // Die letzte dieser Zeilen sagt, bis wann ein verspäteter click noch aufgefallen wäre.
    for (const seconds of [0.5, 1, 2, 5, 10, 20, 30]) setTimeout(() => { tell(`Mitschrift läuft noch ${seconds} s nach pointerup, ${changes} Änderungen, das erste Element ${first?.isConnected ? 'hängt noch im Dokument' : 'ist nicht mehr im Dokument'}`); }, seconds * 1000);
  }, { capture: true, passive: true });
  for (const type of ['pageshow', 'pagehide', 'hashchange', 'resize', 'blur', 'focus']) addEventListener(type, () => { tell(type); });
  document.addEventListener('visibilitychange', () => { tell(document.visibilityState); });
  tell('Seite beginnt');
})();
