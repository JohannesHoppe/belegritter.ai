# Fremde Testdaten

Alles in diesem Ordner ist künstlich erzeugt oder erfunden. Belege echter Käufe nehmen wir nicht auf, auch nicht aus frei lizenzierten Sammlungen. Lizenzen geprüft am 2026-12-23.

| Dateien | Quelle | Lizenz | Was wir geändert haben |
|---|---|---|---|
| `bons/*.jpg` | [albertobarnabo/synthetic-receipts-ocr](https://huggingface.co/datasets/albertobarnabo/synthetic-receipts-ocr), Stand `ed46e02b9b1136f6b54847c1d4bce9e94d11e55c`, Teil `eval`, Spalte `image_photo`; künstliche Kassenbons, mit Rechenverfahren zu Handyfotos verfremdet | [Apache-2.0](LICENSE-Apache-2.0.txt) | Auswahl von acht deutschen Bons, unverändert von der Vorschau-Schnittstelle von Hugging Face geladen |
| `bons.json` | dieselbe Sammlung, dreißig deutsche Bons | [Apache-2.0](LICENSE-Apache-2.0.txt) | `truth` enthält ausgewählte Felder in unserem Format, `pieces` die Ausgabe unserer Texterkennung |
| `demo-bon.txt` | [neubauerwilli/buchhaltungs-skill](https://github.com/neubauerwilli/buchhaltungs-skill), Commit `49fe901`, `beispiele/demo-bon.txt` | [MIT](LICENSE-MIT-buchhaltungs-skill.txt) | keine |
| `e-rechnung/zugferd-corpus/*` | [ZUGFeRD/corpus](https://github.com/ZUGFeRD/corpus), Commit `031269e`, Ordner `XML-Rechnung`: dieselben Rechnungen als ZUGFeRD-PDF, als CII und als UBL | [Apache-2.0](LICENSE-Apache-2.0.txt) | Auswahl der Rechnungen mit PDF unter 160 KB, unverändert |
| `e-rechnung/ohne-lesbares-bild.pdf` | dieselbe Sammlung, `ZUGFeRDv2/correct/symtrax/Beispiele/EN16931/zugferd_2p1_EN16931_Sachversicherung_berechneter_Steuersatz.pdf` | [Apache-2.0](LICENSE-Apache-2.0.txt) | umbenannt |
| `e-rechnung/xrechnung-testsuite/*` | [itplr-kosit/xrechnung-testsuite](https://github.com/itplr-kosit/xrechnung-testsuite), Commit `ccc5018`, Ordner `src/3/test` | [Apache-2.0](LICENSE-Apache-2.0.txt) | Auswahl der Dateien unter 60 KB, unverändert |

Die Produktnamen auf den Kassenbons stammen laut Sammlung aus [ESCI](https://github.com/amazon-science/esci-data) (Apache-2.0), die Schriften stehen unter der SIL Open Font License. Händler, Anschriften und Steuernummern sind erfunden.
