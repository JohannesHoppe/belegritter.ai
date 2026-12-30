/**
 * Mit einem gekoppelten Handy gilt: Ist der Rechner an, antwortet der Belegritter. Darum läuft er auch ohne Fenster weiter, startet mit dem Rechner und lässt ihn am Strom nicht einschlafen.
 * Eine Einstellung dafür gibt es nicht. Ohne Handy endet alles davon.
 */
export interface Machine {
  /** Hält den Rechner wach, der Bildschirm darf ausgehen. Liefert, womit es wieder aufhört. */
  stayAwake(): () => void;
  onBattery(): boolean;
  startWithComputer(on: boolean): void;
  /** Zeigt, dass er läuft, auch wenn kein Fenster offen ist. Liefert, womit es wieder verschwindet. */
  showRunning(): () => void;
}

export class Reachable {
  readonly #machine: Machine;
  #phones = 0; #sleepy: (() => void) | undefined; #unseen: (() => void) | undefined;

  constructor(machine: Machine) { this.#machine = machine; }

  /** Ob das Schließen des Fensters nur das Fenster schließt. */
  get needed(): boolean { return this.#phones > 0; }

  /** Beim Start gelesen. Der Autostart bleibt dabei, wie er ist: Hat ihn der Nutzer im System abgeschaltet, soll er aus bleiben. */
  found(phones: number): void {
    this.#phones = phones;
    this.power();
    if (this.needed) this.#unseen ??= this.#machine.showRunning();
    else { this.#unseen?.(); this.#unseen = undefined; }
  }

  /** Ein Handy kam dazu oder ist entfernt. */
  now(phones: number): void {
    const before = this.needed;
    this.found(phones);
    if (before !== this.needed) this.#machine.startWithComputer(this.needed);
  }

  /** Auch aufrufen, wenn der Rechner ans Netzteil kommt oder davon weg. Im Akkubetrieb wäre der Laptop sonst in der Tasche leer. */
  power(): void {
    const awake = this.needed && !this.#machine.onBattery();
    if (awake) this.#sleepy ??= this.#machine.stayAwake();
    else { this.#sleepy?.(); this.#sleepy = undefined; }
  }
}
