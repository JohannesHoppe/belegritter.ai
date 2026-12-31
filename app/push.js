/** Läuft auf dem Handy im Hintergrund und zeigt Benachrichtigungen. Mehr nicht: Seiten merkt er sich keine, deshalb kommt die Oberfläche immer frisch. */
self.addEventListener('push', (event) => {
  // Das iPhone entzieht die Erlaubnis, wenn auf eine Nachricht keine Anzeige folgt.
  event.waitUntil(self.registration.showNotification(event.data?.text() || 'Ich habe eine Frage an dich.', { icon: 'handy/symbol-192.png', tag: 'belegritter', renotify: true, lang: 'de' }));
});
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(self.clients.matchAll({ type: 'window' }).then(([open]) => open ? open.focus() : self.clients.openWindow('./')));
});
