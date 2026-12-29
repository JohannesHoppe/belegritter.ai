# Figuren

Belegritter hat zwei Figuren: den **Ritter**, der für den Nutzer kämpft, und das **Bürokratiemonster**, eine Hydra aus Papier. In der Anwendung wächst es mit dem, was liegen bleibt, und bekommt dabei bis zu fünf Köpfe. Ist alles erledigt, bleibt ein kleiner Papierknäuel.

Wie sie aussehen, steht im Design-Handbuch unter [Figuren](https://belegritter.ai/design-system/figuren.html). Wie neue Bilder und Animationen entstehen, steht dort unter [Prompts](https://belegritter.ai/design-system/prompts.html). Die Seiten liegen in `landing/design-system/`.

## Immer dieselben zwei

Ritter und Bürokratiemonster sind die Marke und sehen überall gleich aus. Vorlagen sind `ritter.webp` und `monster-5.webp`. Szenen mit beiden werden aus genau diesen Zeichnungen zusammengesetzt, so wie `kampf.webp`. Auch das Zeichen ist ein Ausschnitt der Vorlage: der Ritter mit Schwert, der unten an der Spitze des Harnischs endet, vor seinen eigenen Markerstrichen: links Orange, rechts Grau. Nur der Kopf wirkt abgeschlagen, und der ganze Ritter ist klein nicht mehr zu erkennen. Eine neue Pose liegt vor dem Einbau groß neben der Vorlage: Gesicht, Größenverhältnisse, Helm, Rüstung, Köpfe und die Farbe jedes einzelnen Teils müssen stimmen. Weicht etwas ab, wird neu gezeichnet.

## Rechte

Die Figuren sind **nicht Teil der freien Lizenz** ([README](../README.md#lizenz-und-beiträge)): Alle Rechte bleiben bei Johannes Hoppe. Das gilt für alles in `landing/assets/figuren/` und `app/public/figuren/`, für die Markerzüge in `landing/assets/marker/`, für die Stilbilder in `landing/design-system/` und für das Zeichen (`landing/assets/logo.webp`, `landing/assets/logo-klein.png`, dieselben Dateien in `app/public/` und `desktop/resources/icon.png`). Ebenso ausgenommen ist das Foto `landing/assets/johannes.jpg`.

**In dieses Repo kommen nur Bilder, die für den Belegritter entstanden sind.**

## Dateien

| Bild | Datei |
| --- | --- |
| Ritter | `ritter.webp` |
| Ritter gegen Monster, nur auf der Webseite | `kampf.webp` |
| Bürokratiemonster mit einem bis fünf Köpfen | `monster-1.webp` bis `monster-5.webp` |
| Papierknäuel | `monster-0.webp` |

Die Zeichnungen sind freigestellt, mit durchsichtigem Hintergrund, und liegen in `landing/assets/figuren/` und `app/public/figuren/`, an beiden Stellen gleich; der Kampf liegt nur bei der Webseite. Alle Monster haben denselben Ausschnitt, damit beim Wechsel nichts springt. Das Vorschaubild für geteilte Links ist 1200 × 630 Pixel groß und liegt als `landing/assets/vorschau.png`.
