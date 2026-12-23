# Fremde Testdaten

Alles in diesem Ordner ist künstlich erzeugt oder erfunden. Belege echter Käufe nehmen wir nicht auf, auch nicht aus frei lizenzierten Sammlungen. Lizenzen geprüft am 2026-12-23.

| Dateien | Quelle | Lizenz | Was wir geändert haben |
|---|---|---|---|
| `bons/*.jpg` | [albertobarnabo/synthetic-receipts-ocr](https://huggingface.co/datasets/albertobarnabo/synthetic-receipts-ocr), Stand `ed46e02b9b1136f6b54847c1d4bce9e94d11e55c`, Teil `eval`, Spalte `image_photo`; künstliche Kassenbons, mit Rechenverfahren zu Handyfotos verfremdet | [Apache-2.0](LICENSE-Apache-2.0.txt) | Auswahl von acht deutschen Bons, unverändert von der Vorschau-Schnittstelle von Hugging Face geladen |
| `bons.json` | dieselbe Sammlung, dreißig deutsche Bons | [Apache-2.0](LICENSE-Apache-2.0.txt) | `truth` enthält ausgewählte Felder in unserem Format, `pieces` die Ausgabe unserer Texterkennung |
| `demo-bon.txt` | [neubauerwilli/buchhaltungs-skill](https://github.com/neubauerwilli/buchhaltungs-skill), Commit `49fe901`, `beispiele/demo-bon.txt` | [MIT](LICENSE-MIT-buchhaltungs-skill.txt) | keine |

Die Produktnamen auf den Kassenbons stammen laut Sammlung aus [ESCI](https://github.com/amazon-science/esci-data) (Apache-2.0), die Schriften stehen unter der SIL Open Font License. Händler, Anschriften und Steuernummern sind erfunden.
