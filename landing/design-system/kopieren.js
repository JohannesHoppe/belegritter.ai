// Kopiert den Prompt in die Zwischenablage. Ohne JavaScript bleibt der Text zum Markieren da.
for (const knopf of document.querySelectorAll('[data-kopieren]')) {
  const text = knopf.parentElement.querySelector('pre').textContent;
  const beschriftung = knopf.textContent;
  knopf.hidden = false;
  knopf.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(text);
      knopf.textContent = 'Kopiert';
    } catch {
      knopf.parentElement.querySelector('details').open = true;
      knopf.textContent = 'Bitte von Hand markieren';
    }
    setTimeout(() => (knopf.textContent = beschriftung), 2500);
  });
}
