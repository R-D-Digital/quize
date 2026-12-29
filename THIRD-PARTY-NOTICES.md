# Fremde Bestandteile in QuizE

Diese Bestandteile stehen unter ihren eigenen Lizenzen, siehe [Lizenzübersicht](LICENSE.md). Die Lizenztexte liegen bei den Dateien und müssen bei jeder Weitergabe erhalten bleiben.

## Server und Weboberfläche

| Bestandteil | Copyright | Lizenz | Lizenztext |
|---|---|---|---|
| Three.js | 2010–2026 three.js authors | MIT | [LICENSE](public/vendor/three/LICENSE) |
| KaTeX | 2013–2020 Khan Academy and other contributors | MIT | [LICENSE](public/vendor/katex/LICENSE) |
| MathLive | 2017–present Arno Gourdol | MIT | [LICENSE.txt](public/vendor/mathlive/LICENSE.txt) |
| QR Code Generator for JavaScript | 2009 Kazuhiko Arase | MIT | unten |
| Lucide | 2026 Lucide Icons and Contributors, Teile Cole Bemis ab 2013 (Feather, MIT) | ISC | [lucide-LICENSE.txt](public/vendor/lucide-LICENSE.txt) |
| pdf.js | 2024 Mozilla Foundation | Apache 2.0 | [LICENSE](public/vendor/pdfjs/LICENSE) |
| jsQR | siehe Lizenzdatei | Apache 2.0 | [LICENSE](public/vendor/jsqr/LICENSE) |
| Foxit-Schriften (mit pdf.js) | 2014 PDFium Authors | BSD (3 Klauseln) | [LICENSE_FOXIT](public/vendor/pdfjs/standard_fonts/LICENSE_FOXIT) |
| Liberation-Schriften (mit pdf.js) | 2010 Google Corporation, 2012 Red Hat, Inc. | SIL OFL 1.1 | [LICENSE_LIBERATION](public/vendor/pdfjs/standard_fonts/LICENSE_LIBERATION) |
| OpenJPEG (mit pdf.js) | 2002–2014 Université catholique de Louvain u. a., 2024 Mozilla Foundation | BSD (2 Klauseln) | [LICENSE_OPENJPEG](public/vendor/pdfjs/wasm/LICENSE_OPENJPEG), [LICENSE_PDFJS_OPENJPEG](public/vendor/pdfjs/wasm/LICENSE_PDFJS_OPENJPEG) |
| JBIG2-Decoder (mit pdf.js) | 2014 PDFium Authors, 2026 Mozilla Foundation | BSD (3 Klauseln), Apache 2.0 | [LICENSE_JBIG2](public/vendor/pdfjs/wasm/LICENSE_JBIG2), [LICENSE_PDFJS_JBIG2](public/vendor/pdfjs/wasm/LICENSE_PDFJS_JBIG2) |
| Kalam | 2014 Indian Type Foundry | SIL OFL 1.1 | [OFL.txt](public/fonts/OFL.txt) |
| Jersey 10 | 2023 The Soft Type Project Authors | SIL OFL 1.1 | [OFL-Jersey.txt](public/fonts/OFL-Jersey.txt) |

„QR Code“ ist eine eingetragene Marke der DENSO WAVE INCORPORATED.

## Zusätzlich in den Apps

| Bestandteil | Lizenz |
|---|---|
| Capacitor (`@capacitor/android`, `app`, `core`, `ios`, `preferences`) | MIT |
| `capacitor-secure-storage-plugin` | MIT |

Capacitor bringt in der Android-App weitere Bibliotheken mit. Alle Namen und Lizenztexte stehen in der App unter „Lizenzen und Quellcode“ und im Projekt in `app/licenses/android.json`.

## Eigene Grafiken und Stimme

Die Avatare (`public/img/avatars.webp`) wurden für QuizE mit KI (Claude Opus 5.5) erzeugt. Sie stammen nicht aus einer fremden Bildsammlung.

Die Landkarten im Tabellen-Spiel (`public/img/landkarte-*.webp`) wurden für QuizE mit KI (ElevenLabs, Bildmodell GPT Image von OpenAI) erzeugt und danach zugeschnitten und verkleinert. Sie zeigen erfundene Orte.

Lumas Stimme in den Tutorials (`public/luma/`, eigenes Feature-Paket) ist eine synthetische Stimme, erzeugt mit ElevenLabs.

## MIT-Lizenz für „QR Code Generator for JavaScript“

Copyright (c) 2009 Kazuhiko Arase

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction, including without limitation the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
