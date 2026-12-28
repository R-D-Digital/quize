<p align="center"><img src="../docs/logo.svg" width="96" alt=""></p>
<h1 align="center">QuizE</h1>
<p align="center">Live-Umfragen, Quizze und interaktive Präsentationen für Schulen.<br>Kostenlos, werbefrei und auf dem eigenen Server.</p>
<p align="center"><a href="https://r-d-digital.github.io/quize/"><b>Webseite</b></a> · <a href="https://r-d-digital.github.io/quize/demo.html"><b>Demo ausprobieren</b></a> · <a href="../README.md"><b>Handbuch</b></a> · <a href="https://r-d-digital.github.io/quize/en.html"><b>English</b></a></p>

<p align="center"><a href="https://r-d-digital.github.io/quize/#abenteuer"><img src="../docs/media/tabelle.jpg" width="49%" alt="Tabellen-Spiel in 2D"></a> <a href="https://r-d-digital.github.io/quize/#abenteuer"><img src="../docs/media/abenteuer.jpg" width="49%" alt="3D-Abenteuer im Burghof"></a></p>

**In English:** QuizE is a free, self-hosted tool for live polls, quizzes and interactive presentations in schools. Pupils need no account. The interface is available in German, English, French and Spanish. See the [website](https://r-d-digital.github.io/quize/en.html) for a demo and the installation guide.

## Was QuizE kann

- **Zehn Aufgabentypen**, vom Quiz über Wortwolke und Lückentext bis zur Skala
- **Live, im Team oder im eigenen Tempo**, klassisch oder als 3D-Abenteuer (Beta)
- **Ohne Schülerkonto:** beitreten per QR-Code oder Code
- **Gemeinsam vorbereiten:** Präsentationen im Team bearbeiten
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

Dieses Projekt enthält die ausgelieferte Fassung 1.0.144 und wird mit jeder Version neu geschrieben.

## Lizenz

Server und Weboberfläche stehen unter der [GNU AGPL v3](../LICENSE), die Dokumentation unter CC BY 4.0. Name und Logos bleiben vorbehalten. Einzelheiten: [Lizenzübersicht](../LICENSE.md) und [fremde Bestandteile](../THIRD-PARTY-NOTICES.md).
