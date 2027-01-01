<p align="center"><img src="../docs/logo.svg" width="96" alt=""></p>
<h1 align="center">QuizE</h1>
<p align="center">Live-Umfragen, Quizze und interaktive Präsentationen für Schulen.<br>Kostenlos, werbefrei und auf dem eigenen Server.</p>
<p align="center"><a href="https://r-d-digital.github.io/quize/"><b>Webseite</b></a> · <a href="https://r-d-digital.github.io/quize/demo.html"><b>Demo ausprobieren</b></a> · <a href="../README.md"><b>Handbuch</b></a> · <a href="https://r-d-digital.github.io/quize/en.html"><b>English</b></a></p>

## Zwei Videos zum Einstieg

<table><tr>
<td width="50%" align="center"><a href="https://r-d-digital.github.io/quize/#film-mars"><img src="../docs/media/mars.jpg" alt="Video „QuizE im Überblick“ ansehen"></a><br><b><a href="https://r-d-digital.github.io/quize/#film-mars">▶ QuizE im Überblick</a></b><br>Fragen am Beamer, zehn Aufgabentypen, vier Lernstufen<br><sub>3 Min. · Deutsch mit Untertiteln</sub></td>
<td width="50%" align="center"><a href="https://r-d-digital.github.io/quize/#film-lernen"><img src="../docs/media/lernen.jpg" alt="Video „Für Lehrkräfte“ ansehen"></a><br><b><a href="https://r-d-digital.github.io/quize/#film-lernen">▶ Für Lehrkräfte</a></b><br>Tabellen-Spiel, Fehlerheft und gezielte Übungen mit deiner KI<br><sub>3 Min. · Deutsch mit Untertiteln</sub></td>
</tr></table>

**In English:** QuizE is a free, self-hosted tool for live polls, quizzes and interactive presentations in schools. Pupils need no account. The interface is available in German, English, French and Spanish. See the [website](https://r-d-digital.github.io/quize/en.html) for a demo, two short videos (in German) and the installation guide.

## Was QuizE kann

- **Zehn Aufgabentypen**, vom Quiz über Wortwolke und Lückentext bis zur Skala
- **Live, im Team oder im eigenen Tempo**, ohne Schülerkonto per QR-Code oder Code
- **Ein Thema, vier Stufen:** Alle arbeiten am selben Thema, jede Person auf ihrem Niveau
- **Tabellen-Spiel:** mehrere Quizze zu einer Klassenliga verbinden, der beste Versuch zählt
- **Fehlerheft:** zeigt offene Fragen und welche Fehlvorstellung dahinterstecken könnte, in der [Demo](https://r-d-digital.github.io/quize/demo.html) zum Ausprobieren
- **Gemeinsam vorbereiten:** Präsentationen im Team bauen und direkt an der Folie Feedback geben
- **Mit deiner KI:** aus eigenem Material Aufgaben erstellen lassen, prüfen und starten
- **Vier Sprachen:** Deutsch, Englisch, Französisch und Spanisch

## Installieren

Du brauchst einen Server mit Ubuntu, Debian oder Raspberry Pi OS (64 Bit). Node.js, HTTPS und den Autostart richtet das Skript ein.

```bash
sudo mkdir -p /opt/quize
curl -fsSL https://github.com/R-D-Digital/quize/archive/refs/heads/main.tar.gz | sudo tar xz -C /opt/quize --strip-components=1
cd /opt/quize
sudo bash install.sh
```

Schritt für Schritt steht das in der [Installationsanleitung](https://r-d-digital.github.io/quize/#anleitung). Neue Versionen spielst du später unter „Verwaltung → Update“ ein.

Zum Ausprobieren auf dem eigenen Rechner reicht [Node.js](https://nodejs.org) ab Version 24.24.0: `node server.js` im Projektordner starten. QuizE braucht keine weiteren Pakete.

## Mitmachen

Fehler und Ideen kannst du als [Issue](https://github.com/R-D-Digital/quize/issues) melden. Bitte keine Daten von Schülerinnen und Schülern in Texte oder Bilder aufnehmen. Sicherheitslücken bitte nicht öffentlich melden, sondern an [info@quize.net](mailto:info@quize.net).

Dieses Projekt enthält die ausgelieferte Fassung 1.0.160 und wird mit jeder Version neu geschrieben.

## Lizenz

Server und Weboberfläche stehen unter der [GNU AGPL v3](../LICENSE), die Dokumentation unter CC BY 4.0. Name und Logos bleiben vorbehalten. Einzelheiten: [Lizenzübersicht](../LICENSE.md) und [fremde Bestandteile](../THIRD-PARTY-NOTICES.md).
