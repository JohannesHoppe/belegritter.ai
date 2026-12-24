# Figuren

Belegritter hat zwei Figuren: den **Ritter**, der für den Nutzer kämpft, und den **Zetteldrachen**, der aus unerledigten Belegen besteht. In der Anwendung wächst der Drache mit dem, was liegen bleibt. Ist alles erledigt, ist er winzig und zutraulich.

Die Bilder entstehen mit Gemini aus den Prompts unten, dazu das Vorschaubild für geteilte Links und das Zeichen. Sie sind **nicht Teil der freien Lizenz** ([README](../README.md#lizenz-und-beiträge)): Alle Rechte bleiben bei Johannes Hoppe. Das gilt für alles in `landing/assets/figuren/` und `app/public/figuren/`, auch für Platzhalter, und für die Textur `landing/assets/filzstift.webp`. Bis der Ritter gezeichnet ist, vertritt ihn eine Schildkröte.

## So entstehen die Bilder

1. Neuer Chat, Prompt einfügen, Bild erzeugen. Der Stil steht vollständig im Text, eine Vorlage ist nicht nötig.
2. Als Stilvorlage dienen nur eigene Bilder: beim großen Drachen der fertige Ritter, beim kleinen Drachen der fertige große Drache. **Bilder anderer Künstler kommen weder in den Chat noch in dieses Repo.**
3. Hintergrund entfernen und als WebP mit Transparenz ablegen: `ritter.webp`, `drache-gross.webp`, `drache-klein.webp`, in der Anwendung unter `app/public/figuren/`, auf der Webseite unter `landing/assets/figuren/`.

## 1. Der Ritter

```
Create one character illustration in this hand-drawn style:

* Black fine-liner ink drawing on plain white paper, clearly hand-made, slightly irregular lines.
* Texture built from ink only: dense directional hatching, cross-hatching for shadows, fine stippling (dots) for soft tonal areas.
* Decorative pattern fills inside the shapes: small scales, chevrons, rows of tiny circles or loops, used sparingly like in folk-art or Scandinavian illustration.
* Slightly elongated, stylized proportions with a small body and a large helmet, drawn with dignity.
* Grown-up, dry humour. NOT cute, NOT kawaii, no big shiny eyes, no blush, no smile with teeth.
* Everything is black and white EXCEPT one single object, which is coloured in flat, slightly uneven marker or watercolour in exactly this colour: #b0542e (warm terracotta, rusty red-brown). No other colour anywhere.
* A small loose patch of stippled dots under the feet as ground shadow, nothing else in the background.
* Full figure visible with generous white margin, portrait format 2:3, figure centred. The raised sword must be completely inside the picture.

Avoid: text, letters, numbers, signature, coat of arms with symbols, blood, real battle, enemies, horse, 3D, gradients, digital painting, Disney or Studio Ghibli look, any colour other than the one accent.

The character: a small, proud knight in slightly too large plate armour, standing in a wide, confident stance and swinging a long sword high above the head in one hand. The other fist rests on the hip. The visor is open; inside, a calm, determined face with small eyes, heavy lids and one raised eyebrow, someone who has decided to finally deal with the paperwork. Each armour plate is filled with a different fine ornamental pattern (concentric lines, dots, small loops), the chain mail is drawn as neat rows of tiny loops. A short cape flows behind the shoulders with the movement of the swing. The cape is the only coloured object (#b0542e). Two or three small curved ink strokes show the motion of the sword.
```

## 2. Der böse Zetteldrache

Beilage: das fertige Bild des Ritters.

```
I am attaching our knight. Use it ONLY as a reference for drawing technique, line weight and mood. Do not draw the knight.

Create one new character illustration in this hand-drawn style:

* Black fine-liner ink drawing on plain white paper, clearly hand-made, slightly irregular lines.
* Texture built from ink only: dense directional hatching, cross-hatching for shadows, fine stippling (dots) for soft tonal areas.
* Decorative pattern fills inside the shapes: small scales, chevrons, rows of tiny circles or loops, used sparingly like in folk-art or Scandinavian illustration.
* Grown-up, dry humour: he takes himself very seriously and is a little ridiculous. NOT cute, NOT kawaii, but also NOT scary, no horror, no blood.
* Everything is black and white EXCEPT one single object, which is coloured in flat, slightly uneven marker or watercolour in exactly this colour: #b0542e (warm terracotta, rusty red-brown). No other colour anywhere.
* A small loose patch of stippled dots under the feet as ground shadow, nothing else in the background.
* Full figure visible with generous white margin, square format 1:1, figure centred. Wings, tail and flame must be completely inside the picture.

Avoid: readable text, letters, numbers, logos, signature, people, castles, treasure, 3D, gradients, digital painting, Disney or Studio Ghibli look, any colour other than the one accent.

The character: a huge, bulky dragon made of paperwork, the "receipt dragon". His scales are layered rows of small receipts, till slips and folded letters with only tiny scribbled lines on them, never readable. His wings are two large crumpled, folded sheets of paper with torn edges. The spikes along his back are paper corners and a few paper clips. His long tail is an endless curled till roll. He stands broad and heavy, wings half spread, neck arched, and hisses angrily with a wide open mouth, a few small crooked teeth, narrowed grumpy eyes and wrinkled snout. Some loose slips of paper whirl around him. Out of his mouth comes one short, stylised flame with clear outlines. The flame is the only coloured object (#b0542e).
```

## 3. Der kleine Zetteldrache

Wenn alle Belege erledigt sind. Beilage: das fertige Bild des großen Drachen.

```
I am attaching our big receipt dragon. Draw the SAME character again, now tiny and tame, in exactly the same hand-drawn style, line weight and level of detail:

* Black fine-liner ink drawing on plain white paper, clearly hand-made, slightly irregular lines, hatching, stippling and small folk-art patterns. No 3D, no gradients.
* Everything is black and white EXCEPT one single object in flat, slightly uneven marker in exactly #b0542e (warm terracotta). No other colour anywhere.
* A small loose patch of stippled dots under him as ground shadow, nothing else in the background.
* Full figure visible with generous white margin, square format 1:1, figure centred.

Avoid: readable text, letters, numbers, signature, people, sparkling cartoon eyes, blush, hearts, Disney or Studio Ghibli look.

The character: the same dragon, but only as big as a kitten and sitting down like one. A big head on a small round body, only a few neat paper scales left, two tiny folded paper wings that could never carry him, the till-roll tail curled tidily around his feet. He looks up a little embarrassed and friendly, with small round awake eyes and closed mouth. Instead of a flame, one tiny puff rises from his nostrils. The puff is the only coloured object (#b0542e). Charming and sweet, but still drawn with the same dry, grown-up humour.
```

## 4. Das Vorschaubild für geteilte Links

Erscheint, wenn jemand `belegritter.ai` in einem Chat oder auf Social Media teilt. Beilagen: die fertigen Bilder des Ritters und des großen Drachen. Der Slogan kommt danach von Hand auf die freie linke Hälfte, denn Bildmodelle verschreiben sich gern. Fertig ist es 1200 × 630 Pixel groß und liegt als `landing/assets/vorschau.png`.

```
I am attaching two finished characters: our knight and our big receipt dragon. Draw the SAME two characters together in one new scene, in exactly the same hand-drawn style, line weight and level of detail:

* Black fine-liner ink drawing on plain white paper, clearly hand-made, slightly irregular lines, hatching, stippling and small folk-art patterns. No 3D, no gradients.
* Everything is black and white EXCEPT the knight's cape and the dragon's flame, both in flat, slightly uneven marker in exactly #b0542e (warm terracotta). No other colour anywhere.
* Wide landscape format 16:9. The LEFT HALF of the picture stays completely empty white paper, it is reserved for a headline. Both characters stand in the right half, with a generous margin to the top, right and bottom edge.
* A small loose patch of stippled dots under their feet as ground shadow, nothing else in the background.

Avoid: text, letters, numbers, signature, blood, people, castles, 3D, gradients, Disney or Studio Ghibli look, any other colour.

The scene: the small knight stands in front in a wide, confident stance, facing the dragon, sword raised. The huge dragon made of receipts towers behind, wings half spread, hissing one short flame over the knight's head. A few loose slips of paper with tiny unreadable scribbles whirl between them. Dry, grown-up humour: the knight is calm and determined, the dragon takes himself very seriously. Both figures must stay clearly readable when the picture is only as wide as a thumb.
```

## 5. Das Zeichen

Das kleine Bild im Browser-Tab, im Dock und auf dem Startbildschirm. Es muss noch bei 16 Pixeln zu erkennen sein, deshalb kommt es ohne Schraffur aus. Das Bild dient als Entwurf: Danach wird es als SVG nachgezeichnet und ersetzt `landing/favicon.svg`, `app/public/wappen.svg` und `desktop/resources/icon.png`. Beilage: das fertige Bild des Ritters.

```
I am attaching our knight. Design a very simple app icon that belongs to him.

* One single symbol, centred: the knight's helmet seen from the front, visor closed, and the visor's slits are three short horizontal lines like the lines of text on a receipt. The lower edge of the helmet is torn in a small zigzag like a till receipt.
* Flat shapes with bold black outlines of even thickness, slightly hand-drawn. Exactly three colours: black #1b1b1b, warm white #fbf8ef and terracotta #b0542e. Terracotta is the background shape, a plain shield that fills the picture almost completely.
* No hatching, no dots, no small details, no shadows, no gradients, no 3D.
* Square format 1:1 on plain white background, with a small even margin.

Avoid: text, letters, numbers, checkmarks, currency signs, crowns, swords, plumes, faces, mascot look.

The icon must still be recognisable at 16 x 16 pixels. Give me four clearly different variants in a 2 x 2 grid.
```

## Abnahme

- Genau eine Farbfläche in Terrakotta: Umhang, Flamme, Wölkchen. Alles andere ist schwarz-weiß.
- Keine lesbare Schrift, auch nicht auf den Zetteln.
- Gleiche Strichstärke bei allen drei Bildern. Der kleine Drache ist als derselbe zu erkennen.
- Schwert, Flügel, Schweif und Flamme sind nirgends angeschnitten.
- Der große Drache ist mürrisch und komisch, nicht gruselig.
- Vorschaubild: linke Hälfte leer, Umhang und Flamme als einzige Farbflächen, beide Figuren auch daumengroß erkennbar.
- Zeichen: bei 16 Pixeln erkennbar, genau drei Farben.
