/** Rollt nur die Seite selbst. `scrollIntoView` verschiebt am Handy auch die Hülle, dann steckt die Kopfzeile unter dem Band. */
export function scrollToView(target: Element | null | undefined, where: 'center' | 'end'): void {
  const pane = target?.closest('.shell-scroller');
  if (!target || !pane) return;
  const box = target.getBoundingClientRect(),
    room = pane.getBoundingClientRect();
  const by =
    where === 'end'
      ? box.bottom - room.bottom
      : box.top + Math.min(box.height, room.height) / 2 - (room.top + room.height / 2);
  pane.scrollBy({ top: by });
}
