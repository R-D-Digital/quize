# QuizE

Datenschutzfreundliches Tool für **Live-Umfragen, Quiz und interaktive Präsentationen** in Schulen.
Die Schule betreibt es **komplett selbst** – auf dem eigenen Server, ohne Cloud-Dienste.

- **Schüler:** kein Konto, kein Tracking. Beitritt per QR-Code oder 6-stelligem Code, für Handy und iPad optimiert.
- **Lehrkräfte:** Registrierung mit Vor- und Nachname und Schul-Registrierungscode (Begrüßung mit Vornamen),
  mit eigenem Server oder lokal auf dem Gerät. Für reine Live-Runden gibt es den [Session-Server](#session-server).
  Das erste Konto ist Admin (mindestens zwei Admins, jeweils mit zweiter E-Mail-Adresse): Einladung per QR-Code, Konten verwalten, E-Mail-Versand (SMTP).
- **Sprachen:** Oberfläche auf Deutsch, Englisch, Französisch und Spanisch. Standard ist die Sprache der Organisation, jede Person kann auf ihrem Gerät
  eine andere wählen (siehe [Sprachen](#sprachen)).
- **Hell und Dunkel:** Standard ist ein heller, neutraler Stil; im Lehrer-Bereich über das Konto-Menü oben rechts
  (🌙 Dunkle Darstellung), beim Beitreten mit 🌙/☀️ oben rechts (pro Gerät gespeichert). Die Farben von Antworten, Teams, Knöpfen und Präsentations-Designs bleiben gleich.
  Der Beamer hat seinen eigenen Schalter (`T`).
- **Farbige Kopfzeile:** In der Übersicht zeigt die Kopfzeile, wo du arbeitest: Gold mit Bordeaux ist online, Bordeaux mit Weiß ist lokal oder offline.
  Im Editor nimmt sie die Farbe der Präsentation an.
  Im Menü oben rechts lässt sie sich auf Grau umstellen (*Farbige Kopfzeile*, pro Gerät gespeichert).
- **Interaktive Präsentationen:** Folien mit Fragen dazu (Aufgaben), die der Host mit „Aufgabe stellen“ startet und die
  die Schüler *während* der Folie beantworten. Das Ergebnis erscheint groß, bevor es weitergeht (siehe unten).
- **Video-Quiz:** Video, das an festgelegten Stellen automatisch stoppt. Dort kommt eine Frage oder eine Folie, danach läuft es weiter. Im
  Editor fügt man sie per Klick „＋ Frage bei 1:23“ oder „Folie bei 1:23“ an der aktuellen Videostelle ein (Feld `at`; Quellenfolien und Minispiele
  gehen dort nicht). Vor einer Frage erscheint rund 2,5 s lang die Ansage „Gleich kommt eine Frage“, dann folgt die Lesezeit (mindestens 5 s). Mit „Rangliste nach
  jeder Frage“ kommt danach die Rangliste, dann blendet das Video wieder ein. „Nach jedem Stopp wiederholen“ (`rewind`, 0–60 s, Standard 2) lässt es
  so viel früher weiterlaufen, ohne dort erneut zu stoppen. Zwei Stopps an derselben Stelle folgen direkt aufeinander. Quellen: YouTube, Vimeo oder der direkte
  https-Link einer Videodatei (MP4, WebM). Nextcloud-Freigaben einer einzelnen Datei ohne Passwort gehen direkt, Moodle-Dateien nur, wenn
  sie ohne Anmeldung abrufbar sind (Links mit persönlichem Schlüssel lehnt QuizE ab). **Live** läuft das Video nur am Beamer, im **eigenen
  Tempo** und bei **Team-Pace** auf jedem Gerät (`selfVideo` in `student.js`): Stück bis zur Frage, Antwort, nächstes Stück. Im Team geht es
  weiter, wenn alle fertig sind. Geladen wird erst nach Zustimmung am Gerät, überspringen geht immer. **Werbung:** Es zählt nur die Zeit im
  Video selbst (`videoPlayer` in `shared.js`); während der Fragen bleibt der Player geladen, damit nicht jedes Mal neue Werbung kommt.
  Im 3D-Abenteuer liegt das Video über der Landschaft, im Tabellen-Spiel gibt es keine Videos.
- **Testen** steht unten im Startdialog (ohne Verbindung öffnet er gleich diese Ansicht). Du wählst *Host* oder *Spieler*.
  Der Test läuft immer nur auf diesem Gerät, ohne Sitzung und klassisch ohne 3D. Ergebnisse werden nie gespeichert, „Test beenden“ führt zurück.
  *Host:* Host-Ansicht ab der ersten Folie. Mit → und ← kannst du Einblendungen, Übergänge und Quizauflösungen testen.
  *Spieler:* die Teilnehmer-Seite füllt den Bildschirm, ab der Namenseingabe wie für echte Teilnehmende: alleine im eigenen Tempo, mit
  nur einem kleinen Knopf am linken Rand (beenden, von vorn), mit
  Zeitlimits, Punkten und Auflösung. Name und Avatar kommen aus „Mein Konto“ oder dem Schnellbeitritt dieses Geräts. Fehlen sie, wird die
  Eingabe im Test als Profil gespeichert: im Konto, ohne Konto auf dem Gerät mit „Namen und Avatar merken“. Läuft im Browser (`public/player-test.js`). Externe Videos und Bilder benötigen eine Verbindung.
  Ältere Apps können Tests noch als Sitzung starten (`test: true`): Der Server speichert davon keine Ergebnisse und beendet sie
  10 Minuten nach dem Verbindungsabbruch.
- **Sitzung starten:** „▶ Starten“ an der Umfrage (bzw. „▶ Präsentieren“ im Editor) öffnet einen Dialog.
  Die erste Seite ist eine **Übersicht**: *Sitzungsname*, bei einem Quiz mit Schwierigkeitsstufen die Wahl der *Stufe*, und je Bereich eine Karte
  mit den aktuellen Werten und **Ändern**. „Fertig“ führt zurück, **Sitzung starten** geht gleich von der Übersicht. Die Bereiche:
  **Ablauf** (Live, eigenes Tempo oder Team-Pace, dazu einzeln, Teams oder als Klasse bzw. die Teamwertung), **Darstellung** (klassisch oder
  🏰 3D-Abenteuer – als *Beta* markiert – mit *Levelaufbau*, *Steuerung*, *Zufalls-Ereignissen* und *Geheimem Modus*), **Minispiele** (nur live),
  **Antworten und Punkte**, **Auf den Geräten** (Folien, nur Antworten, Bilder) und **Beitritt und Fragen** (Einlass, kleiner QR-Code, Fragen aus der Klasse).
  Bereiche ohne Auswahl fehlen. Im Code: `areas()` in `startDialog` (`public/teacher.js`).
  **🧭 Team-Pace** gibt es klassisch (2D) und im 3D-Abenteuer, mit zwei Teamwertungen (Start-Dialog): *Votum* (Standard, wie folgt) oder *Durchschnitt* – jede:r antwortet wie allein (Zeitbonus, Antwort steht), fürs Team zählt der Durchschnitt der Punkte aller Mitspielenden (nicht Antwortende = 0), weiter geht es, wenn alle geantwortet haben; ohne Zweite Chance. Der Beamer zeigt je Team eine Spur mit einem Feld pro Aufgabe (erledigt/aktuell/offen) – bewusst ohne Fragentitel – und übernimmt das Design der Präsentation (auch in 3D). Votum: Die Teams lösen jede Aufgabe gemeinsam in ihrem Tempo (Quiz: Mehrheit; ohne klare Mehrheit zählt nach 12 s die Antwort mit den meisten Stimmen, bei Gleichstand gibt es keine Punkte; Schätzfrage: Median). In 2D sieht das Team nach dem Abstimmen live, wie die anderen gestimmt haben, und der Beamer zeigt im Design der Präsentation Stand und Punkte jedes Teams, mit der normalen Leiste (Teams starten, Werkzeuge, Code, ⋯-Menü).
  Außerdem *✎ Antworten ändern erlauben* (Standard: an; aus = einmal abgesendet ist
  endgültig – gilt für Umfragen, Skalen, Rankings und Schätzungen ohne Wertung, auch im 3D-Abenteuer; Wortwolke und
  offene Frage nehmen weiter neue Einträge an, Quizfragen sind immer endgültig). Die letzte Wahl wird gemerkt. Während der Stunde bleibt die Leiste schlank (klassisch und im 3D-Abenteuer): im
  ⋯-Menü Übersicht, Abstimmung schließen/öffnen (3D), Bestenliste, Teilnehmende, Fragen aus der Klasse,
  QR-Code, Fernbedienung, Musik & Töne, Vollbild, Antworten zurücksetzen und Beenden.
- **Warteraum:** Bis die Lehrkraft startet, zeigt der Beamer oben eine Kopfzeile mit dem Logo, darunter den Titel, links QR-Code, Adresse und Code und rechts ein großes Feld für alle
  Namen bzw. Team-Listen, jeweils im Rahmen des Designs (bei vielen Teilnehmenden werden die Namen kleiner, damit alle sichtbar bleiben; Prüfen: `node test/lobby-browser.js`). Auf den Handys steht „Du bist dabei!“
  mit der Zahl der Teilnehmenden und sechs Emoji-Knöpfen (👍 ❤️ 😂 🔥 🎉 👋). Geschickte Emojis fliegen auf dem
  Beamer und auf allen Handys quer durchs Bild. Mit dem kleinen 😀-Knopf unten rechts über der Zahl der Teilnehmenden (aus = durchgestrichen) schaltet der Host die Emojis
  sofort ab (gegen Emoji-Spam) und wieder an – die Knöpfe verschwinden dann auch auf den Handys. Den Schalter gibt es nur auf der Join-Anzeige. Im 🏰 3D-Abenteuer ist der Warteraum das Lager am Feuer: Man
  läuft schon herum, Fragen gibt es dort keine. „Start (10 s) ▶“ löst (live, in 2D und 3D) einen
  **10-Sekunden-Countdown** aus, groß auf dem Beamer (mit Ticken und Startsignal) und auf allen Handys. Danach
  erscheint die erste Frage. In 3D lodern dabei die Feuer am großen Tor auf, und der Edelstein glüht. Bei 0
  stehen alle im Gang vor dem ersten Fragenraum und laufen ein paar Schritte hinein. Während des Countdowns: „Sofort los ⏩“ oder „✕ Abbrechen“ (auch ← / Fernbedienung).
- **⛶ Im Vollbild starten** (Start-Dialog → Darstellung, im Tabellen-Spiel unter „Ablauf“, Standard aus): Der Host geht mit dem Klick auf „Starten“ ins Vollbild, die
  Geräte mit dem Tipp zum Beitreten (`full` in der Auskunft zur Sitzung). Browser erlauben es nur direkt nach einer Eingabe: Nach einem Neuladen startet es der
  erste Tipp wieder. Umschalten: vorne der Symbol-Knopf neben ⋯ oder `F` (schmal im ⋯-Menü), bei den Teilnehmenden das Menü am eigenen Namen. Dieses Menü ist in normalen
  Sitzungen und im Tabellen-Spiel dasselbe (Ton, Vollbild, Verlassen; `optionList` in `public/student.js`). Wo es kein Vollbild gibt (iPhone), fehlen die Knöpfe. Code: `Full` in `public/shared.js`.
- **📄 Folien auf den Geräten** (Start-Dialog → Auf den Geräten, nur live, Standard „Nur Titel“): „Keine“ = Folien und Videotitel laufen nur vorne,
  die Geräte zeigen „Schau nach vorne“ und bekommen nur Fragen (`noSlides: true` in der API; der Server schickt den Inhalt gar nicht mit). „Nur Titel“ =
  während einer Folie steht nur der Titel da. „Ganze Folie“ = mit Text und Bild, Aufzählungen im selben Takt wie vorne
  (`fullSlides: true`). Tablets zeigen immer dieselbe 16:9-Folie wie der Beamer, gleich aufgebaut und mit
  Abschnitts-Badge. Nicht freigegebene Teile bleiben unsichtbar an ihrem Platz: bei „Nur Titel“ Text und Bilder (Überschrift und
  Gliederung bleiben), mit „Bilder nur beim Host zeigen“ die Bilder und das Hintergrundfoto. Knöpfe wie „Frage stellen“ schweben unten rechts. Im eigenen Tempo und bei Team-Pace sehen immer alle die ganze Folie.
- **✋ Nur Antworten auf den Geräten** (Start-Dialog → Auf den Geräten, nur live und klassisch, Standard aus): Fragetext und Bild zur Frage
  stehen nur vorne, auf den Geräten erscheinen nur Antwortknöpfe bzw. Eingabefeld (`answersOnly: true` in der API). Aussagen einer Skala,
  Lückentexte und Antwortbilder bleiben sichtbar, weil man sie zum Antworten braucht. Minispiele sind ausgenommen.
- **🔀 Antworten mischen** (Start-Dialog → Antworten und Punkte, Standard an): Die Antworten von Quizfragen (außer Wahr/Falsch)
  stehen in zufälliger Reihenfolge, damit man beim Wiederholen nicht einfach die gemerkten Farben drückt. Live wird
  einmal pro Sitzung gemischt (Beamer und Handys gleich), im eigenen Tempo bekommt jede Person ihre eigene Reihenfolge
  (bleibt für sie gleich), im Tabellen-Spiel bei jedem Durchlauf neu. Auswertung und Lösung stimmen jeweils.
  Ausschalten: Schalter im Start-Dialog bzw. im Tabellen-Spiel-Dialog (`shuffle: false` in der API).
- **Lesezeit** (Editor → „Timer und Material“: Aus, 5, 7 oder 10 s, neue Fragen 5 s): Die Frage steht an Presenter, Tablet und
  Smartphone schon genau wie später da, Antworten und Knöpfe sind verdeckt und gesperrt. An ihrer Stelle zählt ein Timer im
  Design der Präsentation herunter; beim Lückentext bleibt der Text lesbar. Prüfen: `node test/reading-browser.js`
- **Live oder im eigenen Tempo:** Standard ist live (alle dieselbe Frage zur selben Zeit). Mit
  „👣 Eigenes Tempo“ im Start-Dialog arbeitet jede/r selbstständig: vor und überspringen. Quiz-Timer und Lesezeit laufen pro
  Person, Richtig/Falsch kommt sofort nach der Antwort (bei Falsch mit der richtigen Lösung, ohne Platz – den gibt es erst im Endergebnis). **Es geht nur vorwärts.** „‹“
  ist nur aktiv, wenn „Antworten ändern erlauben“ an ist und weiter hinten eine Abstimmung, Skala oder ein Ranking liegt; über eine
  aufgelöste Quizfrage hinweg und von einer Quizfrage aus nie (`selfMayBack()`, der Server lehnt es ebenfalls ab). Im Team-Tempo gibt es kein Zurück. **Schutz vor Durchklicken** (auch im Team-Tempo, im Tabellen-Spiel und in 3D): Antworten sind erst 1 s nach dem Erscheinen wählbar (mit Lesezeit sofort nach deren Ende), „Weiter“ erst 1 s nach der Antwort (sofort nach Umfragen und nach der letzten Aufgabe). Solange sind sie blass, beim Freigeben federn sie einmal kurz (`wake()` in `student.js`); der Server lehnt Früheres ab (`lockMs`, für Tests aus mit `MS_GUARD=off`). Prüfen: `node test/pace-guard.js`. Punkte gibt es nach Bearbeitungszeit (gemessen ab dem ersten
  Öffnen der Frage, mit Zeitlimit nach Restzeit; ohne Zeitlimit gibt jede richtige Antwort die vollen Punkte). Nach der letzten Folie zeigt der Beamer die Live-Wertung, die sich umsortiert, während nach und
  nach alle fertig werden; wer fertig ist, sieht auf dem eigenen Gerät nur die eigene Punktzahl, animiert im Stil des Designs, und kommt mit „Zur Code-Eingabe“ zurück. Aus dem Warteraum führt „Weiter“ vorne zuerst zu dieser Tabelle, dann zur ersten Folie. Bei Punktgleichstand liegt vorn,
  wer früher fertig war. Die Lehrkraft blättert vorne frei und sieht zu jeder Frage live die
  aktuellen Ergebnisse – auch beim Quiz die Verteilung; nur die richtige Antwort bleibt vorne unmarkiert bis
  „Auflösen“. „Verbergen“ (H) gilt nur für die gerade gezeigte Folie. Die Sitzung läuft ohne den Host weiter
  (Beamer zu, Laptop im Standby): Solange jemand verbunden ist, wird sie auch nach 6 h ohne Antworten nicht
  aufgeräumt (höchstens 2 Tage). Reißt die Verbindung von Beamer oder Handy stumm ab (WLAN-Wechsel, Standby),
  merkt der Browser das an den ausbleibenden Lebenszeichen (alle 25 s) und verbindet nach spätestens ~70 s neu;
  der Beamer zeigt „Verbindung unterbrochen – verbinde neu …“, statt still veraltete Ergebnisse stehen zu lassen. Die Übersicht zeigt,
  wer wo ist und wer fertig ist. Videos laufen auf den Geräten. Umschalten zurück auf live jederzeit,
  Antworten bleiben erhalten.
- **🙂 Figuren (2D und 3D):** Schon bei der Namenseingabe wählen alle ihre Figur aus einer Bilderliste
  (wie Emojis, 5 Spalten am Handy, 10 im Querformat) und eine Farbe. Mit „Namen und Figur merken“ ist der Schnellbeitritt 90 Tage lang möglich.
  Die Bilder erscheinen oben in der Leiste, in der Bestenliste, im Warteraum am Beamer, in der
  Teilnehmerliste und auf dem Siegertreppchen – auch ohne 3D. Im 3D-Modus ist es dieselbe Figur, „🎭 Figur
  wechseln“ im 🙂-Menü öffnet wieder die Bilderliste.
  **2D-Sitzungen (ohne 3D-Modus)** bieten statt der Bilder 20 **Emoji-Figuren** (😎 🤓 🥳 🤠 🤖 👽 👻 🦄 🐲 🦊 🐼 …)
  auf einem Kreis in der gewählten Farbe (im Teamspiel: Teamfarbe) – gezeichnet mit der Emoji-Schrift des Geräts,
  ohne zusätzliche Bilder. Der Schnellbeitritt speichert Emoji und 3D-Figur getrennt im lokalen Eintrag `ms:quickJoin`.
  Schaltet die Lehrkraft mitten in der Sitzung auf 3D, wählen alle mit Emoji-Figur zuerst ihre Spielfigur.
  Die Bilder (`public/img/avatars.webp`, 20 × 6 Brustbilder)
  werden aus den 3D-Figuren fotografiert – nach Änderungen an `public/world/hero.js` neu erzeugen:
  `node tools/avatars/render.mjs`, dann http://localhost:3099 öffnen.
- **🏰 3D-Abenteuer:** Statt Knöpfen laufen die Schüler mit einer Spielfigur durch kleine, achteckige
  Landschaften (Sonnenwald, Herbsthain, Frostgipfel, Glutschlucht, Wüstenruinen, Pilzmoor,
  Kristallgrotte, Smaragdküste; Lobby = Lagerplatz am Feuer). Jede/r spielt eine von 20 Figuren in
  6 Farben: 12 Jugendliche im Alltags-Look, ohne Fantasy, Magie oder Waffen (Skaterin, Basketballer, Gamerin,
  Musiker, Entdeckerin, Fotograf, Tänzerin, Fußballer, Surferin mit Brett, Kletterer mit Seil, Astronautin,
  Koch) und 8 Tiere (Fuchs, Panda, Katze, Hund, Hase, Pinguin, Bär, Frosch – mit Ohren und Schnauze, ohne Schwanz).
  Gestaltung: Toon-Schattierung mit Pinselstruktur und
  Lichtsaum, eigener Kopf (sieht sich um, nickt), weiche Übergänge zwischen allen Haltungen, Rennen ab
  höherem Tempo, Lehnen in Kurven, Gewicht verlagern im Stand.
  - **Stimmung:** Bildnachbearbeitung mit weichem Leuchten (Flammen, Runen, Lava, Portale), Farbstimmung je
    Landschaft, Vignette und feinem Korn; in der Lesezeit wird der Rand dunkler und das Bild „atmet“, bei der
    Auflösung gibt es einen goldenen (richtig) bzw. roten (falsch) Lichtblitz. `?nopost` schaltet das zum
    Vergleich ab.
  - **Kein schwarzes Bild (schwache Grafikchips, Beamer-Rechner):** Lässt sich ein Raum nicht aufbauen, versucht
    die Welt es nach 0,6 s erneut – ohne Schatten, beim nächsten Mal auch ohne Nachbearbeitung. Geht der
    WebGL-Kontext verloren (Treiber, Grafikspeicher, Standby), wird er wiederhergestellt und der Raum neu gebaut.
    Ein Wächter prüft alle 2 s ein paar Bildpunkte: Bleibt das Bild mit Raum ~4 s komplett schwarz (nicht während
    Ereignissen wie „Nacht“), schaltet er die Nachbearbeitung ab bzw. baut den Raum neu. Hinweise stehen in der
    Browser-Konsole („[QuizE 3D] …“). Zum Testen: `?w3debug` → `__W3.debugSafety`, `__W3.debugFailBuild(n)`.
  - **Wie ein Escape-Room:** Die Antworten stehen auf Schildern in einer steinernen Nische rechts neben jedem
    Tor (flach in der Wand) – man muss sich umsehen und das richtige Tor finden. Die Frage hängt als
    Pergament im Goldrahmen an einem überdachten Holzgestell an der schrägen Wand rechts vorn (Bilder hängen
    gegenüber im Goldrahmen); antippen zeigt sie groß. Live steht sie zusätzlich groß auf dem Beamer. Alles ist im
    gemalten Comic-Stil gehalten: Jedes Tor hat Türmchen, Banner, ein Wappen mit Buchstaben und einen schwebenden
    Edelstein in der Antwortfarbe (Wahr grün ✓, Falsch rot ✗), das Schild daneben ist Pergament im Goldrahmen mit
    demselben Wappen; Rahmen und Edelsteine passen zur Landschaft (`sign` in `biomes.js`). Die Anzeigen am Rand
    (Leder mit Goldkante) nehmen den Stil auf. Die Schilder wachsen mit dem Text (bis ca. 150 Zeichen)
    und zeigen auch **Formeln** ($…$, mit KaTeX gesetzt) und **Antwortbilder**. (Im eigenen Tempo ohne
    Beamer steht die Frage zusätzlich auf der Tafel über der Säule.) **Bilder** gehen bei jedem Fragetyp
    (Quiz, Umfrage, Mehrfachauswahl, Ranking, Skala, Schätzfrage, Folie; Antwortbilder bei Quiz, Umfrage
    und Ranking). Das Bild zur Frage hängt groß im Goldrahmen
    an der Schrägwand zwischen zwei Toren (links vorn); antippen zeigt es bildschirmfüllend.
  - **Bewegen und umsehen:** Die *Steuerung* wählt die Lehrkraft beim Start. **Antippen** (Vorgabe): Boden antippen = dorthin laufen, ein
    weißer Kreismarker pulsiert am Ziel, bis die Figur ankommt (hängt sie an einem Hindernis fest, gibt sie
    nach ~1 s auf). Tor/Stein antippen = hinlaufen, Tafel/Bild antippen = groß zeigen. **Seitlich wischen**
    = umsehen; am PC klicken, Maus ziehen und Q/E. In der Lobby steht die Steuerung als Hinweis.
  - **Ruhiges Bild:** Bewegung und Kamera rechnen mit den Zeitstempeln des Bildschirms und einer Nachführung, die von der
    Bilddauer unabhängig ist (`createPacer`, `follow` in `public/world/motion.js`). Texturen und Shader eines Raums werden
    beim Aufbau geladen (`warmUp`), und die Auflösung sinkt nur, wenn das Bild dadurch wirklich schneller wird. Tore vor
    der Kamera scheinen als eine Fläche durch (`createGhost`). Flächen nie auf dieselbe Ebene legen: Sie flimmern. Prüfen:
    `node test/world-browser.js` misst Zittern beim Drehen und flimmernde Flächen an den Toren (braucht Chrome).
  - **Hilfen:** Hinweise wie „Bleib im Kreis vor deinem Tor …“ und die Steuerung sieht man beim ersten 3D-Abenteuer auf
    einem Gerät. Wer schon in einer früheren Sitzung geantwortet hat (`ms:w3help` im Browser), spielt ohne sie. Das **?** im Menü am Namen
    rechts blendet sie für die laufende Sitzung ein oder aus. Einen Hell/Dunkel-Knopf gibt es in 3D nicht.
  - **Ladebild:** Solange die 3D-Welt lädt, zeigt ein animierter Balken den Fortschritt (`worldLoader` in `public/shared.js`):
    erst die geladenen Dateien, dann den Aufbau der Welt. Nach 9 Sekunden steht dort, dass das Gerät noch arbeitet. Das Bild
    verschwindet, wenn der erste Raum zu sehen ist oder das Laden scheitert. Am Beamer ersetzt es auch den klassischen
    Warteraum: Nach dem Laden erscheint gleich der 3D-Warteraum, die 2D-Ansicht nur bei einem Ladefehler. Prüfen: `node test/loader-browser.js` (langsames Netz, braucht Chrome).
  - **Badges:** Die Anzeigen am unteren Rand sind dezent: dunkel mit feinem Goldrand, auf dem Handy wie am Beamer und
    unabhängig vom Design der Präsentation. Knöpfe und Hinweise sind aus Leder mit Goldrand. Auf dem Handy stehen die Punkte unten links und der eigene Platz unten rechts
    (vor der ersten Wertung „–“, auch im eigenen Tempo). Links neben dem Platz steht der Emoji-Knopf.
    Eine Fragenzahl wie „1/6“ gibt es dort nicht.
  - **Joystick:** links unten auf dem Bildschirm (`public/world/stick.js`), erscheint unter dem Daumen, wo immer er
    im linken unteren Bereich aufsetzt. Leicht drücken = gehen, ganz = laufen. Der andere Daumen dreht gleichzeitig
    die Kamera. Am PC W A S D oder Pfeiltasten. Die Laufrichtung gilt immer so, wie man sie im Bild sieht.
    Beim Lenken zur Seite dreht die Kamera sanft mit, beim Vor- und Zurücklaufen bleibt sie stehen; nach eigenem
    Umsehen wartet sie kurz. Zum Antworten im Kreis stehen bleiben – beim Durchlaufen zählt er nicht. Tafel und Bild
    lassen sich weiter antippen.
  - **Kamera (3rd person):** Sie steht immer mittig hinter der Figur und schaut von schräg oben, hoch genug,
    dass andere Figuren nie die Sicht verdecken. Läuft die Figur in eine andere Richtung (auch zurück oder
    seitwärts), schwenkt die Kamera weich hinter sie (bei „Antippen“; beim Joystick siehe oben). Wischen und Q/E drehen Figur und Kamera gemeinsam.
    Bleibt man vor einem Tor, der Frage-Tafel oder dem Bild stehen, dreht sich beides
    gerade davor, damit Schilder, Text und Bild lesbar sind.
  - **Zeit abgelaufen:** Wer bei 0 noch nichts eingeloggt hat, aber in einem Runenkreis steht (oder bis
    2,5 m davor), bekommt diese Antwort noch eingeloggt; auf dem Zahlenpfad zählt der Wert unter der Figur.
    Der Server nimmt Antworten bis 0,7 s nach 0 an (Netz-Laufzeit); richtig gibt dann die Hälfte der Punkte.
  - **Geheimer Modus** (beim Starten der Sitzung, nur 3D): Die Handys bekommen die anderen Figuren gar
    nicht erst – keiner läuft einfach hinterher. Nur der Host sieht vorne, wo sich alle bewegen. Im
    Warteraum steht ein Hinweis. Nicht zusammen mit „Gemeinsam als Klasse“.
  - **Ablauf jeder Aufgabe (live, eigenes Tempo und geheimer Modus gleich):** Man startet im Gang an der
    Südseite und läuft ein paar Schritte in den Raum. Alle Tore sind verschlossen – auch nach dem Antworten.
    Bei der Auflösung öffnen sich alle Antworttore; direkt hinter den Flügeltüren steht eine leuchtende magische Wand: **grün mit
    ✓ RICHTIG** hinter dem richtigen Tor (bzw. den richtigen), **rot mit ✗ FALSCH** hinter den falschen. Vorher
    ist keine Wand zu sehen. Die Figuren jubeln (🎉 steigt auf, alle sehen es) bzw. sind enttäuscht, die Punkte
    steigen auf. Nach ~2,5 s Jubel zählt oben rechts ein dezenter **5-s-Countdown** („Nächste Aufgabe“), dann
    geht es von selbst zur nächsten Aufgabe – wieder vom Gang aus. Live gibt der Server den Zeitpunkt vor
    (alle gleichzeitig, auch der Beamer; nach der letzten Frage kommt die Bestenliste); die Lehrkraft kann vorher
    mit „Weiter“ springen oder mit ⏸ am Countdown anhalten. Im eigenen Tempo zählt das Handy nach der eigenen
    Auflösung herunter („Weiter →“ springt sofort). Aufgaben ohne richtige Antwort (Umfrage, Skala, Wortwolke,
    Ranking, Folien) lösen nichts auf: live schaltet die Lehrkraft weiter, im eigenen Tempo erscheint nach dem
    Antworten „Weiter →“. Der Beamer zeigt die Auflösung von oben mit großem ✓/✗ und leuchtendem Gang hinter
    jedem Tor. Nach „Antworten zurücksetzen“ startet die Aufgabe auf den Handys wieder im Gang, die Tore sind zu,
    und man kann ohne Neuladen neu antworten.
  - **Große Antwortkreise:** Runenkreise vor den Toren haben 2,35 m Radius (Trefferfläche = sichtbarer Ring),
    Skalen-Steine und Ranking-Platten so groß, wie der Abstand erlaubt (bis 2,1 m), der Altar 1,7 m – am Handy
    leicht zu treffen. Gras wächst nicht in die Kreise.
  - **Spielarten:** *Quiz* (2–7 Antworten): ~1 s im Runenkreis vor einem Tor stehen = Antwort (eingeloggt,
    die Tore bleiben zu bis zur Auflösung, s. o.). Bis 4 Antworten
    liegen die Tore auf den vier geraden Seiten, ab 5 kommen schräge Wände dazu (im Uhrzeigersinn ab
    links: A, B, …). Die Wand rechts vorn bleibt immer für die Frage frei, die links vorn für das Bild –
    deshalb höchstens 6 Tore mit Bild, 7 ohne; mehr Antworten erscheinen als Karte. *Umfrage* (eine
    Antwort, 2–7 Optionen): ebenfalls Tore. *Mehrfachauswahl* (2–7): Runenkreise sind Schalter (draufstellen =
    an/aus), abgeben am Altar vor der Säule (oder Knopf). *Zuordnen, Gruppieren, Lückentext* (`world/carry.js`): Karten stehen auf
    Ständern im inneren Bogen. Wer kurz stehen bleibt, nimmt die Karte auf, sie schwebt über dem Kopf; am Feld (Begriff,
    Gruppe, nummerierte Lücke) legt man sie ab, belegte Felder tauschen. Liegt alles, gibt man am Altar ab. *Ranking* (2–8): nummerierte Platten im Halbkreis,
    Antwortschilder dahinter – in der eigenen Reihenfolge ablaufen, „Neu ordnen“ am Altar. *Skala* (bis 11
    Stufen): Trittsteine im Halbkreis; Wechseln ist möglich. Skala mit mehreren Aussagen: immer nur eine Skala im Raum – die Aussagen
    erscheinen nacheinander an der Wand (auf den Stein stellen → nächste Aussage; der Stein, auf dem man steht, zählt
    erst nach einmal Runtergehen), nach der letzten wird alles zusammen abgesendet. Der Beamer zeigt dabei die Zeilen-Auswertung. *Wortwolke*: In der Mitte steht statt der Säule
    ein Runen-Brunnen. „✍ Wort“ öffnet ein Eingabefeld, das Wort fliegt als leuchtende Rune hinein und schwebt
    dann in die Wortwolke über dem Brunnen – eine helle Tafel, die sich zur Kamera dreht, mit demselben
    Layout und denselben Farben wie die normale Wortwolke (je öfter genannt, desto größer). Handy und Beamer
    zeichnen sie identisch (gleiche Canvas-Größe, gleicher Algorithmus `cloudLayout` in shared.js). Live sehen alle
    dieselben Wörter wie auf dem Beamer und nur, solange dort die Ergebnisse sichtbar sind; im eigenen Tempo
    nur die eigenen. Auf dem Beamer blendet ein Klick auf ein Wort es aus (wie in der normalen Wortwolke). *Schätzfrage*: Zahlenpfad im Halbkreis um die Mitte im Stil
    der Landschaft (Bohlensteg aus quer liegenden Brettern auf zwei Längsbalken bzw. Steinplatten,
    die Figuren laufen obendrauf; Zahlenschilder) – der Wert schwebt über der Figur,
    ~1,5 s stehen bleiben loggt ein; „⌨“ für genaue Eingabe; nach der Auflösung zeigt eine grüne Lichtsäule
    die richtige Zahl. Die Zahlenschilder stehen an runden Werten (0–10 → Einer, 25–60 → Zehner,
    0–10 000 → Tausender; kurze Einheiten wie °C direkt an der Zahl). Die Fragetafel hängt bei jedem
    Aufgabentyp an derselben Stelle (Schrägwand rechts vorn), damit man sie sofort wiederfindet. Bei Mehrfachauswahl und Ranking tritt jede/r allein an: die anderen erscheinen nur
    als blasse Geister.
  - **⚡ Ereignisse (20 s):** Die Lehrkraft löst sie am Beamer über „⚡ Ereignis“ aus (oder auf der
    Fernbedienung); ein laufendes Ereignis lässt sich mit demselben Knopf beenden. Überall möglich:
    *Erdbeben* (Bild wackelt, Risse reißen auf, alle laufen halb so schnell), *Sturm* (Bäume biegen sich, der
    Wind schiebt die Figuren), *Nebel* (man sieht nur noch, was nah ist), *Gewitter-Nacht* (dunkel, Regen,
    Blitze, jede Figur trägt eine Laterne). Dazu je Landschaft zwei: Frostgipfel *Glatteis* (rutschen, ab und
    zu hinfallen und 2 s aufstehen) und *Lawine* (Schneebälle frieren ein); Glutschlucht *Lava* (wandernde
    Lavaflecken – hineintreten = heiße Füße) und *Ascheregen* (rote Kreise warnen vor Einschlägen);
    Smaragdküste *Flut* (Wasser bis zu den Knien, langsamer) und *Krabben* (zwicken); Wüstenruinen
    *Sandsturm* und *Treibsand* (Strudel ziehen hinein); Pilzmoor *Glühpilze* (durchschütteln) und
    *Froschregen*; Sonnenwald *Wildschweine* (Herde umrennen) und *Bienenschwarm* (fuchteln, weglaufen);
    Herbsthain *Laubwirbel* (herumwirbeln) und *Kastanienregen* (benommen); Kristallgrotte
    *Kristallwachstum* (Hindernisse schießen hoch) und *Schwerelos* (schweben, gleiten). Alle Abläufe sind
    auf allen Handys und dem Beamer gleich; was eine Figur trifft, sehen alle (Haltung wie bei Emojis).
    Wirkungen dauern nur kurz (höchstens ~2,5 s). Texturen und Bewegung entstehen im Shader (keine
    Bilddateien). Der Beamer spielt Geräusche dazu (Grollen, Wind, Donner, Quaken, Summen).
  - **🛡 Schild-Powerups:** In jedem Raum schweben 1–5 Schilde (je etwa 6 Mitspielende einer, dazu etwas
    Zufall). Drüberlaufen sammelt einen ein – jede/r trägt höchstens einen (er hängt dann auf dem Rücken der
    Figur, oben links steht „🛡 Schild dabei“); bei Gleichstand entscheidet der Server, wer zuerst da war.
    Kommt ein Ereignis in den eigenen Raum, fängt der Schild es ab: keine Verlangsamung, kein Schieben,
    Rutschen oder Umfallen. Solange das Ereignis läuft, schimmert eine Wabenkuppel um die Figur (sehen alle,
    auch der Beamer), danach ist der Schild verbraucht. Die Meldung zum Ereignis sieht man trotzdem, aber die
    eigene Sicht bleibt klar: Nebel, Dunkelheit, Sandsturm-Schleier und Bildwackeln sind nur noch angedeutet
    (Beamer und Spielende ohne Schild sehen das Ereignis wie gewohnt).
    Landschafts-Ereignisse anderer Landschaften verbrauchen keinen Schild.
  - **🎲 Zufalls-Ereignisse:** Standardmäßig an. Live startet bei jeder Frage mit 20 % Chance ein passendes
    Ereignis (nach der Lesezeit, zu einem zufälligen Zeitpunkt); im eigenen Tempo höchstens alle 60 s mit
    20 % Chance eines der allgemeinen (alle sind ja in verschiedenen Landschaften). Abschalten im
    Start-Dialog. Von Hand auslösen geht immer.
  - **🏁 Teams gegeneinander (2–6):** Im Start-Dialog unter „Spielweise“ (Anzahl 2–6, auch für Team-Pace; live und im eigenen Tempo, klassisch
    und 3D). Wer beitritt, kommt ins gerade kleinste Team (bei Gleichstand per Zufall) – so bleiben die Teams
    auch mit Nachzüglern gleich groß: 🔴 Rot, 🔵 Blau, 🟢 Grün, 🟡 Gelb, 🟣 Lila, ⚫ Schwarz (der Teamname ist die Farbe; Farben als CSS-Variablen `--team-0` … `--team-5`). Jede:r
    sammelt eigene Punkte wie sonst; die Teamwertung ist der Durchschnitt der Mitglieder (fair bei ungleich großen
    Teams). Handy: Team-Abzeichen neben dem Namen, in der Lobby „Du spielst im Team …“, Teamwertung mit dem
    eigenen Team hervorgehoben. Die Figur bekommt die Teamfarbe (keine eigene Farbwahl, nur die Figur selbst). 3D: Figuren tragen ein Trikot in Teamfarbe mit hellem Wappen, Namensschilder in heller
    Teamfarbe. Beamer: Teams mit Anzahl in der Lobby (ab 5 Teams in zwei Reihen), Teamstand in der Leiste, „🏁 Teamwertung“ (L)
    mit Balken und den besten Einzelnen, am Ende „Team … gewinnt!“.
  - **🤝 Gemeinsam als Klasse (kooperativ, live; klassisch/2D und 3D):** Statt gegeneinander punktet die Klasse gemeinsam. In 2D zeigt das Handy nach der Antwort die Live-Stimmen der Klasse (bzw. den Klassen-Median), der Beamer unten den Stand („7 von 9 abgestimmt“) und danach „Geschafft!“/„Nicht geschafft“. Antworten lassen
    sich bis zum Auflösen ändern, alle sehen live, wie viele an jedem Tor stehen bzw. die Team-Schätzung.
    *Quiz:* Steht mehr als die Hälfte des Teams (alle Verbundenen) am richtigen Tor, bekommen alle
    Mitspielenden Höchstpunkte × Anteil am richtigen Tor (z. B. 10 Punkte, 15 von 20 → 8), sonst 0. *Schätzfrage:* Die
    Team-Schätzung ist der Median aller Schätzungen (blauer Ring auf dem Pfad), alle bekommen dessen
    Glockenkurven-Punkte. *Umfragen* (Mehrfachauswahl, Ranking, Skala) haben keine richtige Antwort und
    bleiben ohne Punkte – Einigungsdruck würde ehrliche Meinungen verfälschen. Statt Bestenliste gibt es den
    Klassenstand (Klassenpunkte, gelöste Fragen, Sterne). Einschalten im Start-Dialog („Spielweise“, nur im
    3D-Abenteuer). Im eigenen Tempo nicht möglich.
  - **Wiedereinstieg:** Neu laden bzw. später beitreten → man startet direkt im aktuellen Raum (ohne Gang).
  - **Räume und Gänge:** Hinter jedem Tor liegt ein Gang mit Fackeln und Fallgitter (Kulisse, man kann nicht
    hinein). Die nächste Aufgabe beginnt mit einem kurzen Lichtblitz im Südgang des neuen Raums. Live sind die
    Tore danach 3 s gesperrt, bis alle drin sind. Eine Lesezeit gibt es im 3D-Modus nicht als eigene Phase: Sie
    wird zur Antwortzeit addiert (z. B. 50 s + 5 s Lesezeit = 55 s), und der Beamer zeigt dabei einfach die
    Landschaft mit dem Timer.
  - **Mindestzeit 45 s:** Hat eine Frage in der Spielwelt ein Zeitlimit, ist sie mindestens 45 Sekunden offen, auch
    wenn im Editor weniger eingestellt ist – live, im eigenen Tempo, bei Team-Pace und bei der zweiten Chance. Aufgaben, bei
    denen man mehrmals läuft, haben je nach Umfang mehr (`worldMinSec`): Zuordnen 20 s + 12 s je Paar (6 Paare: 95 s),
    Gruppieren 20 s + 11 s je Karte (8 Karten: 110 s), Lückentext 25 s + 12 s je Lücke + Lesezeit, Ranking 25 s + 8 s je
    Eintrag, Mehrfachauswahl 25 s + 7 s je Antwort. Das ist gut das Vierfache der reinen Laufzeit, die
    `test/world-parts-browser.js` misst. So bleibt
    Zeit zum Umsehen und Lesen; die Punkte sinken entsprechend langsamer. Ohne Zeitlimit bleibt es dabei, und Fragen,
    die als Karte erscheinen, behalten ihre Zeit. In der klassischen Ansicht ändert sich nichts.
  - **Emojis:** 🙂-Menü mit 👋 👍 ❤️ 😂 😮 🔥 🎉 😢 – die Figur winkt, lacht, staunt, jubelt, tanzt …, und das Emoji
    steigt vom Kopf auf. Alle im Raum und der Beamer sehen es. Das Handy zeigt sonst nur eine Statuszeile.
  - Folien, offene Textfragen und Videos erscheinen als Karte über der Landschaft; weiter geht es live, wenn die
    Lehrkraft weiterschaltet, im eigenen Tempo mit „Weiter“.
  - **Beamer:** Raum von oben mit allen Figuren und Emojis, Frage groß als Banner auf Pergament, Fragenzahl („1 / 3“) unten links und Fragetyp unten mittig als Badge, Antwortschilder in den
    Torbögen, großer Countdown in der Lese-/Laufzeit, Quiz-Timer. Ergebnisse als Zahlen über den Toren bzw.
    Lichtsäulen über den Skalen-Steinen. In der Lobby QR-Code und Code groß oben links. Hat die Frage ein
    Bild, erscheint unten links ein 🖼-Knopf (oder Taste `I`): Das Bild wird groß über der Szene gezeigt,
    ein Klick darauf schließt es wieder.
    Die Beamer-Ansicht zeigt nur das Nötigste: Frage, Countdown, Teilnehmerzahl und Ergebnisse. Die Leiste
    unten (blendet sich aus) hat nur ◀, Weiter, Timer und Ergebnisse zeigen; alles andere steckt im ⋯-Menü.
  - **🏆 Siegerehrung (wie bei Kahoot):** Am Ende eines Quiz (einzeln gewertet, live oder eigenes Tempo) baut
    der Beamer in der Goldenen Lichtung – in der Abenddämmerung – eine Show-Bühne auf: LED-Wand mit Titel,
    Traversen mit Moving-Heads, Lautsprecher, Leuchtkanten und ein Podest. Nacheinander erscheinen Platz 3,
    2 und 1 als die gewählten Figuren mit Name und Punkten, jeweils mit Lichtkegel und Funkenfontänen; vor
    dem Sieger ein Trommelwirbel, dann Fanfare, goldene LED-Wand und Konfetti. Plätze 4–10 stehen als
    Publikum vor der Bühne und jubeln mit. Die Kamera fährt von der Totalen zu Platz 3, 2 und zum Sieger und
    schwenkt danach langsam. Die Handys zeigen wie gewohnt den eigenen Platz.
  - **Flüssige Figuren:** Jedes Handy meldet nicht laufend seine Position, sondern seinen **Kurs** (Ort, Geschwindigkeit,
    Drehung; `public/world/motion.js`). Alle Geräte rechnen ihn gleich weiter. Eine neue Meldung gibt es erst, wenn
    die Figur mehr als 22 cm davon abweicht, losläuft oder anhält, sonst im Laufen etwa einmal pro Sekunde und im Stand
    alle 5 s. Der Server rechnet den echten Zeitpunkt aus (WLAN-Schwankungen fallen raus, überholte Pakete werden
    verworfen) und verteilt höchstens alle 100 ms **nur die Änderungen**, bei eigenem Tempo nur an Handys im selben
    Raum. Ein Gerät mit stockender Verbindung wird übersprungen und bekommt danach den vollen Stand. Die Geräte spielen
    die Bewegung mit selbst angepasstem Puffer (120–450 ms) ab und gleichen Abweichungen weich aus, statt zu springen.
    Ältere Seiten und Apps bekommen weiter die ganze Liste.
  - **30 Spieler:** Lasttest mit 30 Figuren, deren Joystick ohne Pause die Richtung wechselt (15 s, alles auf einem
    Rechner): 104 Meldungen/s an den Server und 5,6 KB/s je Handy, mit der früheren Übertragung 274 und
    24,6 KB/s; bei eigenem Tempo 1,2 KB/s. Server ~15 % CPU eines Kerns. Figuren teilen sich
    Geometrie und Material (~2 600 Dreiecke je Figur); bei Ruckeln senkt das Handy selbst die Auflösung.
  - Starten über den Start-Dialog („Darstellung: 3D-Abenteuer“), Steuerung siehe
    „Bewegen und umsehen“. Prüfen: `node test/motion.js` (Übertragung) und `node test/world-parts-browser.js` (Aufgaben mit mehreren Teilen) sowie `node test/stick-browser.js` mit und ohne
    `--teil=2` (Joystick mit Fingern in Chrome). Alles wird im Browser erzeugt (three.js lokal eingebunden); ohne WebGL bleibt die normale Ansicht.
- **Schätzfrage** (auch ohne 3D): Zahl eintippen oder per Regler wählen (Bereich, Einheit, Nachkommastellen
  frei). Der Bereich ist *automatisch* (Standard) oder selbst festgelegt. Automatisch setzt ihn jeder Start neu (`public/est-range.js`):
  Die Lösung liegt mal weiter links, mal weiter rechts, die Breite bleibt gleich, damit dieselbe Abweichung immer gleich viel zählt.
  Mengen beginnen nie unter 0, Prozente bleiben zwischen 0 und 100. Im Tabellen-Spiel gilt ein Bereich für alle. Punkte nach Normalverteilung um die richtige Zahl: genau = volle Punkte, 5 % des Bereichs daneben ≈ 70 %,
  10 % ≈ 25 %, ab 15 % = 0 (mit Zeitabzug wie bei Multiple Choice); bis 3 % gilt als Volltreffer. Der Beamer zeigt die Verteilung auf dem Zahlenstrahl
  mit Durchschnitt und Median, nach der Auflösung die richtige Zahl.
- **Musik & Effekte:** zwei Lobby-Stücke zur Wahl („Sonnenschein“, „Chillig“), spannende Quiz-Musik mit tickender Uhr, „Plopp“
  beim Beitritt, Fanfaren bei Auflösung und Bestenliste. Alles eigene Kompositionen, live im Browser
  erzeugt (keine Audiodateien, keine Lizenzen, offline). Nur am Beamer, nie auf Schülerhandys.
  Musik ist standardmäßig aus (Effekte an). 🔊-Knopf: Musik an, Stück wählen, Probehören, Lautstärke; `M` = alles stumm.
- **Formeln:** LaTeX zwischen `$ … $` überall (Fragen, Antworten, Folien, auch in Schülerantworten).
  Im Editor ein Menü **∑ ▾** an jedem Textfeld: Potenz, Index, Bruch, Wurzel, n-te Wurzel, häufige Zeichen
  (· × ± ≠ ≈ ≤ ≥ π ∞ …) und „Alle Formeln …“ (ganze Palette). Gerendert mit KaTeX, lokal eingebunden.
- **Schrift & Ausrichtung auf Folien:** unter „Schrift & Darstellung“ die **Größe von Titel und Text** in Zehnerschritten
  (Standard „Automatisch“, sonst 50–200 % davon; „Zurücksetzen“ stellt die Automatik wieder her). Automatisch heißt: Der Titel wird kleiner, bis kein Wort
  getrennt wird (höchstens auf 60 %), lange Texte werden kleiner, bis sie passen (`fitSlideText` in `shared.js`). Dazu **senkrechte Ausrichtung** (Oben, Mitte, Unten; Standard: „Text“ oben,
  sonst Mitte). Bei „Text“ wandert der Text unter der Überschrift, bei „Text + Bild“ die Textspalte, mit Hintergrundbild
  der Kasten. Gilt am Beamer, in Vorschau und Export (gespeichert als `titleSize`, `textSize`, `valign`); die Handys bleiben gleich.
- **Aufzählungen auf Folien:** Knopf ☰ im Textfeld – Punkte, Zahlen (`1.`), Buchstaben (`a)`, `A)`), römische
  Zahlen (`i)`, `I)`), Häkchen, Pfeile oder Striche. Enter setzt die Liste fort (Enter auf leerem Punkt beendet sie),
  Tab/Umschalt+Tab rückt Unterpunkte ein und aus (bis drei Ebenen). Mit Layout „Text + Bild“ steht die Liste neben dem Bild; **Anordnung** wählbar: „Text, dann Bild“ oder „Bild, dann Text“
  (am Beamer links/rechts, auf den Handys oben/unten).
- **Animationen** im Folieneditor öffnen. Überschrift, Text, Zitat, Quelle, Bildunterschrift und
  beide Bilder können sofort oder per Klick erscheinen. Listen und Gliederungen erscheinen standardmäßig
  Punkt für Punkt: Zuerst erscheint der Textkasten mit dem Text vor der Liste, dann jeder Punkt einzeln und
  zuletzt der Text unter der Liste. Ohne Text davor kommt der Kasten mit dem ersten Punkt. Alternativ die ganze Liste sofort oder mit einem Klick zeigen.
  Text ohne Liste mit mehreren Absätzen (Leerzeile dazwischen) lässt sich „Absatz für Absatz“ zeigen; eine
  Zwischenüberschrift erscheint mit ihrem Absatz. Ziehen am Griff oder die Pfeile
  ändern die Reihenfolge; neu Gewähltes reiht sich nach Lesereihenfolge ein. **Ablauf testen** öffnet die Vorschau mit „Weiter“ und „Zurück“.
  Beim Präsentieren zeigt → oder die Leertaste den nächsten Schritt, ← nimmt ihn zurück. Beim
  Zurückblättern ist die vorherige Folie vollständig sichtbar. Die Referentenansicht zeigt Kommendes blass.
  Die Reihenfolge steht in `reveal`, `listAnim: false` deaktiviert die Einzelschritte der Liste,
  `paraAnim: true` aktiviert die Einzelschritte der Absätze.
- **Warteraum, Rangliste und Schluss am Gerät:** Emblem mit drehenden Ringen, Titeltafel und gerahmtes Feld im Stil des Designs
  (`sceneEl()` in `public/student.js`, „Bühne“ am Ende von `public/style.css`). „Legende“ zeigt Runenkreis, Pergament, Goldrahmen und
  Kristall; die übrigen Designs setzen nur die Variablen `--sc-*`. Bei „Bewegung reduzieren“ steht alles still.
- **Feste Anordnung der Antworten:** Auf Tablet und Handy steht die Frage oben in eigener Zeile, das Bild darunter, Antworten und
  Eingaben immer unten. Alle Felder einer Frage sind gleich groß, und ihr Maß hängt nur vom Gerät ab (Tablet: zwei Spalten, mit
  Antwortbildern quer vier; Handy: eine Spalte, mit Bildern zwei). Zu langer Text macht alle gemeinsam höher. Wird es eng, gibt
  zuerst das Bild nach (Antippen zeigt es groß). `docked()`, `fitScreen()` und `fitPhoneDock()` in `public/student.js`, Klasse `.dock` in
  `public/style.css`. Ist die Bildschirmtastatur offen, rückt die Eingabe unter die Frage. Nicht in 3D-Welten und Minispielen.
  **Zurück zur früheren Anordnung:** Verwaltung → Plattform → „Immer unten und gleich groß“ ausschalten (`answersFree` in
  `config.json`), gilt sofort. Prüfen: `node test/dock-browser.js`.
- **Aufgaben auf Tablets ohne Scrollen:** Ab 700 × 540 px, quer ab 900 × 501 px (Browser und App) passen Aufgabe, „Gesendet“ und Auflösung immer ganz auf
  den Bildschirm. Nur unter 540 px Höhe scrollen sehr volle Aufgaben (`fit-over`). `fitScreen()` in `public/student.js` probiert Aufteilungen (Bild oben oder links, Spalten) und nimmt die mit der
  größten Schrift; die Maße dazu stehen am Ende von `public/style.css`. Der Titel steht wie am Beamer immer oben über die ganze
  Breite und gibt bei vollen Aufgaben zuerst nach (`--tf`). Angetippte Bilder erscheinen ganz (`zoomImage()`). Der Zoom des Browsers ist auf der Teilnahmeseite, beim Präsentieren und in der Fernbedienung gesperrt (`lockZoom()`), Scrollen geht. Vor jeder Frage und jedem Minispiel steht er wieder auf 100 % (`resetZoom()`). Karten und Zeilen lassen sich an jeder Stelle ziehen.
  Prüfen: `node test/tablet-browser.js` (alle Aufgabentypen mit langen Texten und Bildern, braucht Chrome).
- **Folien auf Tablet/Handy:** Ein Tablet (quer ab 820 px Breite, hochkant ab 700 × 900 px) zeigt die Folie wie vorne – breit, große
  Schrift, bei „Text + Bild“ nebeneinander; auf dem Handy untereinander. Im Design „Heft“ liegt die Folie als weißes
  Blatt auf dem Karopapier, der Heftrand läuft links neben dem Inhalt (nicht durch Karten). Bei vollständiger Folienanzeige folgen
  die Geräte dem Schritt am Beamer. Im eigenen Tempo und bei Team-Pace zeigt auch das Handy die 16:9-Folie wie vorne, sofort mit
  allen Elementen. Quer füllt sie den Bildschirm (auch im 3D-Abenteuer) über einer flachen Leiste mit Symbolknöpfen; Name, „Frage“ und Ton stehen wie bei den Fragen oben, der Countdown links neben den Knöpfen (`placeTimer()`), hochkant vergrößert Antippen sie quer über das Display, erneutes Antippen verkleinert sie wieder.
- **Listen-Eingabe:** Am Folientext umschalten zwischen **📝 Text** (ein Feld, wie bisher) und **☰ Liste**: jeder Punkt
  ein eigenes Feld, **Zählweise** wählbar (Punkte, Zahlen, Buchstaben, römisch, Häkchen, Pfeile, Striche), getrennt für
  Unterpunkte. Unterpunkte eine Stufe tief (⇥/⇤ oder Tab/Umschalt+Tab). Enter = neuer Punkt (auf leerem Unterpunkt:
  zurück auf die erste Ebene), Rücktaste am Anfang = ausrücken bzw. mit dem Punkt davor verbinden, ↑/↓ wechselt das
  Feld, mehrere Zeilen einfügen = mehrere Punkte. Gespeichert wird als normaler Text (`1. …`, `  a) …`); besteht der
  Text nur aus einer Liste, öffnet sich die Listen-Eingabe von selbst. Beim Umschalten von Fließtext wird jede Zeile ein Punkt.
- **Folien-Designs:** In ⚙ Einstellungen → „Design der Folien“ (Kacheln mit Vorschau der ersten Folie). Gilt für die
  ganze Präsentation – Folien und Fragen, Beamer, Vorschau, Miniaturen und die Folienkarten auf den Handys; die
  gewählte **Farbe** bleibt der Akzent. **Ohne Design** = bisheriges Aussehen (Standard).
  - **Klar:** weiß, sachlich, linksbündige große Titel mit Farbbalken, Kapitel als volle Farbfläche.
  - **Nacht:** dunkler Himmel mit leuchtender Sichel auf Titelfolien und Horizont auf Kapitelfolien. Die Lichtkanten und Bildtrenner übernehmen die gewählte Farbpalette.
  - **Tafel:** Kreidetafel im Ton der gewählten Farbe mit dunklem Holzrahmen, Überschriften in Handschrift (Kreide in Farbe und Zweitfarbe).
  - **Magazin:** zweifarbiger Druck auf Papier mit schmalen, fetten Schlagzeilen. Tafeln und Bilder haben einen glatten,
    versetzten Schatten in der Zweitfarbe; Rasterpunkte gibt es nur im Hintergrund. Titel, Kapitel und Zitat füllen die
    ganze Seite mit Farbe. Falsche Antworten werden beim Auflösen zu blassen Flächen.
  - **Pop:** Titel und Kapitel als Farbverlauf, Texte auf weißen Karten, Textmarker unter Überschriften.
  - **Pinnwand:** Korkwand mit Holzrahmen; Fragen als Karteikarte mit Farbkante und Pin, Diagramme und Texte auf
    angepinnten Papierbögen (immer heller Grund), Titel als schräg angepinnte Karte, Kapitel als Farbkarte, Fotos als
    Abzüge mit weißem Rand; Pins und Markierungen in der gewählten Farbe. Ersetzt das frühere Design „Farbe“
    (gespeichert `farbe` wird automatisch zu `pinnwand`).
  - **Formen:** ruhige Bauhaus-Komposition aus den gewählten Farben (Kreis, Viertelkreis, feiner Ring, getönte Fläche
    im festen Raster) auf leicht getöntem Papier; Textkästen als weiße Karten mit Haarlinie und Farbkante, Kapitel als
    Farbverlauf. Das Fragenfeld behält die Kontur mit farbigem Versatz-Schatten. Alle Töne werden per oklch mit fester
    Helligkeit aus der Farbe abgeleitet – jede Farbe wirkt gleich hochwertig.
  - **Heft:** Karopapier mit Linien in der gewählten Farbe und Rand in der Zweitfarbe, Überschriften mit Textmarker
    (jede Zeile), Untertitel in Handschrift, Frage als Zettel mit Klebestreifen.
  - **Prisma** (Schlüssel `campus`) kombiniert farbige Trennlinien, versetzte Rahmen und getönte Flächen. Fragentitel und Kapitel stehen auf hellem, schräg gebrochenem Glas im Verlauf beider Farben. Einzelne Hochformatbilder auf Titel-, Text- und Gliederungsfolien füllen eine Seite bis zum Rand. Je nach Bildschirmformat wird das Bild dabei leicht beschnitten.
  - **Sanft:** zart in der Farbe getönter Grund, weiche weiße Karten, kleine Pastell-Striche.
  - **Legende:** gemalter Comic-Look wie die Oberfläche eines Fantasy-Rollenspiels: Steinmauer, Bretterwand, überwucherte Ruine oder Schatzkarte (wählbar) im Ton der
    gewählten Farbe – bei der Ruine leuchten auch die Blüten im Efeu in dieser Farbe –, Goldrahmen mit Edelstein (Wahl „Rahmen“ auf jedem Hintergrund: „Schlicht“ als schmale Goldleiste mit leicht runden Ecken ist voreingestellt, dazu „Edelstein“ und „Kristall“ mit goldenen Splittern in den Ecken; gespeichertes `legende` ohne Endung bleibt „Edelstein“), Inhalte auf Pergament, Balken wie Lebens- und Manaleisten, Kapitel
    und Zitat mit weichem Schein in der gewählten Farbe hinter der Tafel. Nur auf der Titelfolie leuchtet ein großer Runenkreis sanft in der gewählten Farbe aus der Wand und läuft über den Rand hinaus, darin schwebt ein senkrechter Kristall mit Splittern (mit Bild: nur die Kreise). Richtig/Falsch am Handy: dieselbe Wand in Grün oder Rot. Die Bilder sind selbst gezeichnet (`python tools/legende/legende.py`). Ersetzt das frühere
    Design „Schiefer“ (gespeichert `schiefer` wird automatisch zu `legende`).
  - **Comic:** der Look der Website: helles Punktraster, weiße Karten mit dicker dunkler Kontur und hartem Schatten, bunte Antworten in Rosa, Mint, Gelb und Hellblau (`--opt-1` … `--opt-8`,
    auch auf den Geräten) und ein lachender Stern. Er sitzt auf der Titelfolie und etwa jeder zweiten weiteren Folie, jedes Mal an einer anderen Ecke (`figureSpot` in `shared.js`). Kapitel, Knöpfe und
    Akzente folgen der gewählten Farbe, Schilder und Unterstreichungen ihrer Zweitfarbe; mit „Bordeaux“ entstehen genau die Töne der Website. Texte auf Hintergrundbildern stehen auf einer deckenden Karte mit Rahmen.
  - **Papierwelt:** eine Landschaft aus ausgeschnittenen Papierschichten (Hügel, Bäume, Sonne, Wolken), die sich ganz in der gewählten Farbe färbt. Text liegt immer auf hellem Papier,
    Untertitel stehen auf einem Papierband, Kapitel zeigen dieselbe Landschaft am Abend.
  - **Filz & Faden:** eine Filzdecke in der gewählten Farbe mit Ziernaht und Blüten, Inhalte sind aufgenähte Flicken, die Buchstaben der Antworten Knöpfe.
    Papierwelt und Filz teilen sich den Abschnitt „WERKSTOFF“ in `style.css`. Ihre Antwortfarben tragen weiße Schrift (mind. 4,6 : 1) und einen hellen Rand, damit sie sich von jedem Untergrund abheben.
  - **PixelArt:** Game-Look in vier Welten, wählbar wie bei „Legende“ (Schalter „Hintergrund“, `GROUNDS` in `shared.js`): „Spielwelt“ (Hügel und Wiese, Kapitel bei Nacht mit Burg), „Abenteuer“ (dunkle
    Dialogfenster vor Bergen und Mond), „Konsole“ (Himmel, Hügel und Gras in der gewählten Farbe, dazu graue Steinmauer, Türme, Ziegelhäuser, Gold und Holz) und „Weltkarte“ (Inseln von oben). Die Landschaften zeichnet `Pixel` in `shared.js` in der gewählten Farbe (quer und hoch), einmal je Welt und
    Farbe. Pixelig sind Landschaft, Kanten und alle Texte (Pixelschrift Jersey 10); Formeln und fehlende Zeichen wie ² oder √ bleiben normal gesetzt. Grundregeln gemeinsam mit „WERKSTOFF“, Abweichungen im Abschnitt „PIXELART“ in `style.css`.
  Bei Prisma und Sanft werden die Antwortfarben der Diagramme zum Design hin gedämpft (Zuordnung wie auf den Handys bleibt).
  **Handys:** Wer an einer Umfrage mit Design teilnimmt, sieht es auf dem ganzen Bildschirm (Hintergrund wie am Beamer,
  Statusleiste in der Grundfarbe, kein Hell/Dunkel-Knopf); Frage, Antwortknöpfe, Skala, Ranking, Eingabefelder und
  „Absenden“ sind im Stil des Designs gestaltet (z. B. Tafel: Kreideschrift; Pinnwand: Inhalte auf einem angepinnten
  Bogen; Formen: Fragenfeld mit Kontur und Versatz-Schatten, weiße Karten mit Haarlinie). Die Antwortfarben sind dieselben wie am Beamer. Ausnahme: 3D-Abenteuer.
  Unten rechts zählt ein Badge Folien und Fragen (z. B. 3 / 12), sein Rand füllt sich mit dem Fortschritt (`noBox` in `student.js`); eine Leiste oben gibt es nur im 3D-Abenteuer und bei Team-Pace. Im eigenen Tempo stehen daneben bei Bedarf Pfeile für „Zurück“ und „Überspringen“. Art der Frage und Höchstpunkte
  zeigt das Handy nicht; bei Mehrfachauswahl steht auf dem Knopf „Mehrere Antworten möglich“, bis etwas gewählt ist. **Wahr/Falsch:** Wahr ist immer grün, Falsch immer rot, auf Handy und Beamer im Ton des
  Designs (`--tf-yes`, `--tf-no` in `style.css`); die Reihenfolge bleibt fest.
  Schon beim Beitreten (Name und Figur) gelten Design und Farbe: Kopfzeile mit Logo, „?“ und Sprache, Titel als Badge, Auswahlflächen mit klarer Kante in der Form des Designs. Das „?“ in der Kopfzeile erklärt die Ansicht (Texte in `tutorials.js`, lädt erst beim Klick).
  Bei allen Designs bestimmt die gewählte **Farbe** den Akzent – bei Formen, Heft und Sanft prägt sie das ganze Bild.
  **Bedienung am Beamer:** Seitenleisten (Teilnehmende, Fragen aus der Klasse), ⋯-Menüs, „Musik & Töne“ und Dialoge
  (QR-Code groß, Fernbedienung, Rückfragen) erscheinen während der Präsentation ebenfalls im Design (z. B. Tafel: Tafel
  mit Holzrahmen und Kreideschrift; Pinnwand: Zettel mit Pinnnadeln auf Kork; Formen: weiße Flächen mit Haarlinie und Farbkante).
  **Beamer-Fläche:** In der klassischen Darstellung nutzt die Folie die volle Höhe – ohne obere und ohne feste untere
  Leiste. Die Steuerleiste liegt über der Folie und gleitet unten herein, wenn die Maus an den unteren Rand kommt, man
  dort klickt/tippt (auch auf den kleinen Griff unten in der Mitte) oder mit Tab hineinspringt; sie bleibt, solange man
  darüber ist oder ein Menü offen hat, und verschwindet danach wieder. Das gilt auch im Warteraum; dort zeigt sie sich beim
  Öffnen einmal kurz (Start-Knopf). Nach dem Ende (Downloads) bleibt sie stehen. In der Leiste steht nur, was man beim Präsentieren braucht: Zurück, Weiter,
  Folienzahl, je nach Folie Countdown, Abstimmung schließen/öffnen, Ergebnisse zeigen, Video-Steuerung, dazu der Code als
  dezenter Chip (Klick oder Q zeigt den QR-Code groß). Alles Weitere steckt im **⋯-Menü** (wie im 3D-Abenteuer):
  Übersicht, Bestenliste, Teilnehmende, Fragen aus der Klasse, QR-Code, Fernbedienung, Musik & Töne, Vollbild,
  Antworten zurücksetzen und Sitzung beenden. Steht die Bestenliste vorne, führt „Zurück zur Folie“ direkt zurück.
  **Bestenliste:** Solange das Spiel läuft, zeigt sie den Zwischenstand als Rangliste (Platz, Figur, Name, Punkte; die
  ersten drei mit Medaille, gleiche Punkte = gleicher Platz, ab 6 Plätzen zweispaltig 1–5 | 6–10), die Zeilen im Stil des
  Designs (z. B. Tafel: Kreide-Rahmen, Pop: Platz 1 im Farbverlauf, Formen: weiße Karten, Platz 1 mit Farbkante). Nach
  einer Frage steht sofort die neue Tabelle da (neue Plätze und Punkte); die Zeilen gleiten dabei von ihren alten auf
  die neuen Plätze. Die ersten drei tragen einen Rahmen in Gold, Silber und Bronze. Das Siegertreppchen gibt es erst beim Endstand: Säulen und Namensschilder bestehen aus dem Material des Designs (Legende: Mauerstein, Holzbohlen oder überwachsenes Gemäuer je nach Untergrund, mit Goldrahmen; Tafel: Kreide, Campus: kannelierte Säulen …). Die Live-Wertung im eigenen Tempo nutzt dieselben Zeilen.
  Überall stehen die Figuren der Teilnehmenden (Emoji im Farbkreis bzw. 3D-Figur); wer keine gewählt hat, bekommt eine
  feste Emoji-Figur aus dem Namen (`nameAvatar` in `shared.js`) – keine Buchstabenkreise mehr.
  Die Tastenkürzel (←/→, L, P, Q, R, S, M, F, H) gelten weiter. Knapp über dem unteren Rand (bei eingeblendeter Leiste darüber) sitzen
  unten links „Fragen aus der Klasse“ (nur wenn offene Fragen da sind, mit Anzahl; eine neue Frage lässt den Knopf
  kurz hüpfen und einen Ring aussenden, bei „Bewegung reduzieren“ ohne Animation) und unten rechts immer dezent die
  Zahl der Teilnehmenden (der Zähler „x / N abgestimmt“ steht dann direkt darüber). Einen Hell/Dunkel-Knopf gibt es am Beamer nicht –
  das Design entscheidet (ohne Design bleibt die Taste T).
  **Icons:** Beamer, Fernbedienung und Handys nutzen einen eigenen 2D-Icon-Satz statt System-Emojis (`icon(name)` in
  `shared.js`: Linien im 24er-Raster, zart gefüllte Flächen, Farbe = Textfarbe) – dadurch färbt jedes Design sie mit.
  Bewusst Emojis bleiben nur Inhalte: die Gesichter der Stimmungsskala, Reaktionen im Warteraum und die Teamfarben.
  **Lesbarkeit:** Farbflächen mit weißer Schrift (Kapitel bei Klar/Formen, Pop-Titel, Zähler-Pillen) nutzen die gewählte
  Farbe höchstens mittelhell – Weiß bleibt so bei jeder Farbe gut lesbar (Kontrast mind. 4,5 : 1, z. B. Sonne als sattes Orange).
  Gespeichert als `design` (`klar`, `nacht`, `tafel`, `magazin`, `pop`, `pinnwand`, `formen`, `heft`, `campus`, `sanft`, `legende`, `legende-holz`, `legende-ruine`, `legende-karte`, jeweils mit `-kristall` oder `-schlicht` am Ende für den Rahmen, `comic`, `papier`, `filz`, `pixel`, `pixel-abenteuer`, `pixel-konsole`, `pixel-karte`); fehlt = ohne Design. Folien mit
  Hintergrundbild behalten ihre Glas-Kästen (außer bei Comic). Auch Kopfleiste im 3D-Abenteuer (QR-Code, Adresse, Code, Teilnehmerzahl), Warteraum
  (großer QR-Code, Code, Namen) und der Teilnehmerzähler auf der Bühne sind im jeweiligen Stil gestaltet
  (z. B. Tafel: QR-Code als aufgeklebter Zettel, Code in Kreideschrift; Pop: runde Pillen im Farbverlauf).
- **Nummern** (Editor, Folienliste und Zähler beim Präsentieren, Fernbedienung, Handys live): Folien und eigenständige Fragen zählen durch, Fragen zu einer Folie (oder einem Video) heißen 3.1, 3.2 …
- **Gliederung:** Im Editor unter der Folienliste **Gliederung**: je Abschnitt Titel, Farbe (zehn zur Auswahl), optionaler
  Kurztext (z. B. „Übung“) und Folienbereich (von – bis). Beim Präsentieren steht der Abschnitt als farbiges Badge unten links
  in einer eigenen Zeile – Fragen und Inhalt enden darüber. Im Inspektor jeder Folie lässt sich unter „Abschnitt“ direkt
  ein neuer Abschnitt ab dieser Folie beginnen, an der Gliederungsfolie auch Themen ergänzen und umbenennen. Aus- und einblenden: **Werkzeuge ▸ Gliederung ausblenden**.
  Die Zuordnung hängt an der Folie (`sec`), bleibt also beim Einfügen, Löschen und Verschieben richtig. Das Folien-Layout
  **Gliederung** zeigt die Themen als Liste (mit oder ohne Bild), am Beamer einzeln mit „Weiter“. Ihre Überschrift ist
  standardmäßig „Gliederung“ und lässt sich im Dialog **Gliederung** oder rechts im Inspektor der Gliederungsfolie („Überschrift der Gliederung“) ändern. Die Farbwerte stehen als
  `--sec-…` in `style.css`.
  **Als Lernlandkarte:** Unter „Darstellung“ (Inspektor und Dialog **Gliederung**) wird aus der Liste eine Landkarte (Dorf, Wald, Wüste, Dschungel oder „Schlicht“) im Design der Präsentation, jedes Thema ist ein Ort am Weg
  (`q.map`, `mapAgenda` in `shared.js`, `.gmx` in `style.css`). „Schlicht“ ist voreingestellt: eine ruhige Karte über dem Folienhintergrund, für jedes Design im passenden Material gezeichnet und in der Farbe der Präsentation (`plain-maps.js`, Farben in `style.css` → „Schlichte Karten“). Auch der Weg ist aus dem Material des Designs (`WAYS`: Garn, Kreide, Leuchtspur …), immer ruhig mit höchstens einem Detail Ton in Ton, eine Fahne zeigt das Ziel. Bei PixelArt ist es in allen Welten die „Weltkarte“: Inseln im Meer, eingefärbt wie die Präsentation. Als Liste (Handy) ohne Weg. Bis 5 Themen Nahansicht, bis 12 Weitansicht; Bilder der Folie sind dann ausgeblendet. Der Titel steht groß in der Farbe der Präsentation; der Schalter
  „Titel in der Farbe der Präsentation“ im Inspektor stellt ihn auf ein neutrales Schild im Stil des Designs um (`q.mapHead = 'neutral'`). Hintergrundhelligkeit und -unschärfe der Folie wirken nur auf die Landschaft, die Akzenthelligkeit auf den Titel. Nur mit dem Feature-Paket „Lernlandkarten“,
  sonst erscheint die Liste, die Wahl bleibt gespeichert. Die Karte gibt es überall gleich: Editor, Testen (Host und Spieler), Presenter und Geräte, auch wenn dort sonst nur der Titel steht.
  Handys und Tablets hochkant zeigen die Schilder als Liste über der Landschaft (`.map-list`), damit sie groß genug sind. Nummern und Zusätze haben in jedem Design einen Kontrast von mindestens 4,5 (`--weg` in `style.css`).
  Prüfen: `node test/maps-browser.js` (Abläufe) und `node test/map-badges-browser.js` (Größe und Kontrast in allen Designs).
- **Quellen:** Im Editor über der Folienliste **Quellen und Didaktik verwalten** (Buch-Symbol), Seite **Quellen**. Bilder mit Bildnachweis stehen dort von
  selbst, mit Titel, Urheber, Lizenz und Foliennummer; dazu kommen eigene Einträge als Text, Text mit Link oder nur Link.
  Beim Präsentieren öffnet **Quellen** in der unteren Leiste (Taste S) das Verzeichnis jederzeit; auf der Folie selbst stehen vorne keine
  Bildnachweise. Titel von Bildern in Quizfragen kommen erst nach der Auflösung dazu. **Quellenfolie einblenden** fügt zusätzlich eine Folie
  am Ende ein (Folien-Layout **Quellen**). Geräte im eigenen Tempo haben den Knopf nicht, dort zeigt die Quellenfolie die Angaben.
  Lange Listen verteilen sich von selbst auf Folgefolien (höchstens 15 Einträge je Folie, bei langen Einträgen weniger). Der Titel eines Bilds steht nicht am
  Bild selbst und geht auch nicht vorher an die Geräte, weil er die Lösung einer Frage verraten könnte.
  Bilder in Antworten bekommen ihre Angaben unter den Antworten (**Quelle und Lizenz der Bilder**, je Bild Titel und Urheber · Lizenz,
  gespeichert parallel zu `optionImages` in `optionCredits`). Sie stehen nie auf der Folie, sondern nur im Quellenverzeichnis.
  Bei Links zu Wikimedia Commons trägt der Server Urheber, Lizenz (mit Link) und Titel (mit Link zur Dateiseite) ein (`commons.js`).
- **Hintergrundbild je Folie:** Im Folien-Editor „🌄 Hintergrundbild“ ablegen oder wählen (optional mit Bildnachweis,
  klein unten rechts). Das optionale **Overlay** färbt den Hintergrund weiß oder schwarz. Deckkraft (0–100 %) und
  Unschärfe (0–24) sind unabhängig einstellbar. Ausschalten behält die Werte. Die Textkästen lassen sich separat
  hell oder dunkel gestalten. Das Bild füllt die ganze Folie; Titel und Text liegen darüber in halbtransparenten
  **Glas-Kästen** mit leichtem Rand, Unschärfe und Schatten – bei Titel-, Kapitel-, Text- und Zitatfolien gemeinsam in
  einem Kasten, bei „Text + Bild“ und „Bild“ einzeln. **Kästen über dem Bild: ☀️ Hell** (weiß, ca. 40 % deckend,
  dunkle Schrift) oder **🌙 Dunkel** (für helle, unruhige Bilder; weiße Schrift). Gilt am Beamer, in Vorschau und
  Miniaturen und auf den Handys. Gespeichert als `bg`, `bgCredit`, `bgStyle: 'dark'` (nur hochgeladene Bilder).
- **Folienübergänge (2D-Beamer):** Beim Weiterschalten blendet erst die alte Folie ganz aus (leicht nach links),
  nach einer kurzen Pause blendet die neue ein (leicht von rechts) – nacheinander, nicht überlappend; beim
  Zurückschalten umgekehrt. Eigene Animationen der neuen Folie (Listen, Antworten) warten, bis sie sichtbar wird.
  Die alte Folie bleibt beim Ausblenden genau so stehen, wie sie war: Jede Folie hat ihre eigene Fläche (`.st-inner`),
  Platz für Timer und QR-Code hängt an ihr und nicht an der Bühne. Randanzeigen (Timer, Abschnitt, Material) blenden mit aus.
  Steht die Animation still (Fenster im Hintergrund), erscheint die neue Folie trotzdem nach gut einer Sekunde.
  Gilt für Folien und Fragen; nicht in der Referentenansicht, nicht bei Videos und nicht im 3D-Modus. Bei
  „Bewegung reduzieren“ im Betriebssystem ohne Animation.
- **Frage im Kasten (2D-Beamer):** Die Frage steht am Beamer, in der Presenter-Vorschau und beim Lesen/Countdown in
  einem abgerundeten Kasten mit deckendem, klar abgesetztem Grund und feinem Rahmen – immer mittig, auch lange Fragen,
  passend zum jeweiligen Design (Klar weiß und sachlich, Nacht mit feiner Lichtkante, Tafel als dunkle Schiefertafel mit Kreiderahmen,
  Magazin wie Papier mit Farbkante oben, Pop und Farbe als weiße Karte, Formen mit Kontur und farbigem Versatz-Schatten, Heft als Zettel mit
  Klebestreifen). Nicht in 3D.
- **Zeilenumbrüche im Titel:** Im Titelfeld (Frage, Folienüberschrift) setzt **Enter** oder der Knopf **↵** einen
  Umbruch an der gewünschten Stelle (höchstens 3) – so werden lange Titel am Beamer und auf den Geräten schön umbrochen.
  Wirkt in Überschriften; in der Folienliste, auf Knöpfen usw. steht dafür ein Leerzeichen.
- **Mit KI erstellen:** Bundesland, Schulart, Klasse, Fach, Thema und Niveau (leicht/mittel/schwer oder **4 Stufen**) wählen –
  die App erzeugt einen Prompt, mit dem die KI (z. B. Claude, ChatGPT oder Gemini mit Websuche) zuerst den Lehrplan des Landes und
  typische Fehlvorstellungen recherchiert und dann Folien, Quizfragen und Formeln liefert. Grafiken setzt die KI
  selbst dort ein, wo sie beim Verstehen helfen (nicht bei jeder Frage): Schematisches (Geometrie, Graphen,
  Diagramme) zeichnet sie als SVG, Echtes (Tiere, Orte, Kunstwerke) als Foto von Wikimedia Commons mit
  Bildnachweis; auch Bilder als Antwortoptionen sind möglich. Notizen schreibt die KI keine. Die Antwort einfach einfügen: Bilder werden auf den eigenen Server
  geladen, SVGs bereinigt, Antworten von Quizfragen neu gemischt, auffällige Muster (richtige Antwort immer die
  längste, zu viele Karten beim Zuordnen) als Hinweis angezeigt. Die KI kennt alle Aufgabenarten und wählt nach dem Inhalt: Paare →
  Zuordnen, Kategorien → Gruppieren, feste Reihenfolge → Ranking mit Punkten, mehrere richtige → Mehrfachauswahl; Multiple Choice
  bleibt der Normalfall. Der Schwierigkeitsgrad bestimmt Umfang **und** Inhalt jeder Aufgabe (`UMFANG` in `ki.js`, z. B. Zuordnen mit
  3/4/5/6 Paaren: vom Begriff mit Bild bis zu Ursache und Wirkung); über den Connector meldet QuizE der KI, wenn eine Aufgabe nicht
  zur Stufe passt oder in zwei Stufen gleich ist. Bei **4 Stufen** liefert die KI vier gut abgestufte Fassungen (Anzahl je Stufe,
  jedes Element mit `"level"`): Grundlegend ist so einfach, dass es fast alle schaffen (Ziel etwa 9 von 10 richtig), Leicht
  etwas schwerer (3 von 4), Mittel spürbar anspruchsvoller (6 von 10), Schwer fordert auch die Stärksten (4 von 10). Grundlegend und Leicht ohne Hilfen, Scaffolding (Tipp, vorgegebener Zwischenschritt,
  in Teilfragen zerlegt) erst ab Mittel und Schwer – jede Frage bleibt in ihrer kurzen Zeit lösbar.
  In Organisationen der Art Universität fragt der Dialog statt Bundesland, Schulart und Klasse nach Studienphase und Studiengang, bei
  „Sonstige“ nach Vorwissen und Zielgruppe (beides freiwillig). Die KI recherchiert dann verlässliche Quellen statt des Lehrplans.
  Das gilt auch für den KI-Connector.
  Prompt-Text: [`ki.js`](ki.js), Format: [`public/SCHEMA.md`](public/SCHEMA.md)
- **Vorhandene Folien nutzen:** PowerPoint, Keynote oder Google Slides als PDF speichern und in den Editor ziehen.
  Jede Seite wird eine Folie, ihr Text landet in den Notizen.
- **Bilder:** per Upload, Drag & Drop, Strg+V oder Weblink. Bilder werden automatisch verkleinert und
  **immer auf dem Schulserver gespeichert**, auch bei Weblinks.
- **Teilen:** per QR-Code (Umfrage steckt komplett im Code), mit Bildern per kurzem Online-QR-Code,
  oder als `.quize`-Datei (Bilder eingebettet, funktioniert auch an anderen Schulen).
- **Schlank:** ein Ordner, **keine Abhängigkeiten** (kein `npm install`), kein Datenbank-Dienst. Nur Node.js 24.24 oder neuer, empfohlen ist die neueste Langzeitversion Node 26 (Konten in SQLite, in Node eingebaut).

## Fragetypen und Folien

**Quiz ist ein Modus, kein Fragetyp:** Multiple Choice, Wahr / Falsch und Schätzfrage haben im Editor den Schalter
**🏆 Als Quiz**, ebenso das Ranking. Lückentext, Zuordnen und Gruppieren geben immer Punkte. An: richtige Antwort, Zeitlimit, Punkte, Auflösung (die richtige Säule behält die Farbe der Antwort und bekommt ein ✓, ihr Name ist in dieser Farbe hervorgehoben,
falsche Säulen und Namen treten blass zurück – ohne ✓/✕-Kästchen an den Antworten) und Bestenliste/Podest. Aus: Abstimmung
bzw. Meinungsbild ohne richtig/falsch. Neue Fragen übernehmen den Modus der vorherigen Frage. Ältere Dateien mit
`"type": "quiz"` öffnen sich als Multiple Choice mit eingeschaltetem Quiz.

**Punkte je Quizfrage:** Neben der Zeit stellt man **🏆 Punkte (max.)** ein (1–10 000, Standard **10**). Die vollen Punkte
gibt es nur kurz, je nach Aufgabentyp und Umfang: 1,5 s zum Ankommen plus 1 s je 35 Zeichen Text (Bilder zählen wie ein paar Wörter), dazu je Kreuz
bei Mehrfachauswahl 0,4 s, je Karte beim Gruppieren 0,9 s, je Paar, Lücke oder Eintrag im Ranking 1,2 s, bei Schätzfragen 1,5 s. Höchstens 40 % der Zeit.
Beispiele: kurze Multiple-Choice-Frage rund 3 s, Zuordnen mit 4 Paaren rund 9 s. In 3D kommen 3 s Weg dazu und je Teil sind es 3,5 s, bei Minispielen
(außer Ampelstart) ist es ein Viertel der Zeit. Danach gibt es sofort mindestens einen Punkt weniger, und es sinkt bis zum Ablauf der Zeit
gleichmäßig auf die Hälfte (`graceMs` und `pointsLeft` in `server.js`, gleich in `public/player-test.js`). Zeit auf **„ohne Zeit“**:
jede richtige Antwort gibt die vollen Punkte, live wie im eigenen Tempo. Das gilt überall: 2D und 3D, live und eigenes Tempo, Teams mit Einzelwertung,
Tabellen-Spiel und zweite Chance. „Gemeinsam als Klasse“ und das Team-Votum rechnen ohne Zeit (Höchstpunkte × Anteil am richtigen Tor).

**Aufgaben mit mehreren Teilen** (Lückentext, Zuordnen, Gruppieren, Ranking als Quiz, Mehrfachauswahl als Quiz) geben
Punkte anteilig: 4 von 6 Paaren richtig = zwei Drittel der Punkte. Beim Ranking zählt jeder Eintrag auf dem richtigen Platz.
Bei der Mehrfachauswahl hebt ein falsches Kreuz ein richtiges auf, alles anzukreuzen lohnt sich also nicht. Abgegeben
wird einmal. Das Zeitlimit richtet sich nach dem Umfang (`fairSec`, z. B. Zuordnen mit 4 Paaren 60 s, mit 6 Paaren 90 s)
und wächst im Editor mit, solange man es nicht selbst einstellt. Die Geräte bekommen Karten und Einträge gemischt und ohne Lösung (`publicTask` in `server.js`/`shared.js`);
Bewertung in `gradeParts` (`server.js`).

**Säulen oder Balken:** Bei Multiple Choice und Wahr/Falsch (mit und ohne Quiz) wählt man im Editor unter
**„📊 Ergebnis am Beamer als“** zwischen **Automatisch** (Standard: lange Antworten, lange Wörter oder mehr als 5
Optionen → waagerechte Balken, sonst Säulen), **▮ Säulen** und **▬ Balken**. Gespeichert als `chart: 'col'` bzw. `'bar'`.

**Lange Texte und Lesbarkeit:** Säulen stehen in einem gemeinsamen Raster. Alle starten auf derselben Linie, und lange
Beschriftungen verkürzen die Säulen, statt abgeschnitten zu werden. Passt das längste Wort nicht in die Säulenbreite,
wird die Schrift aller Beschriftungen verkleinert (`fitBarLabels`, `--lf`, min. 55 %), ohne Umbruch mitten im Wort.
Waagerechte Balken sehen aus wie das Ranking: links ein Kästchen in der Antwortfarbe mit dem Buchstaben (wie auf den
Handys, bei Wahr/Falsch ✓/✗), der Antworttext steht im Balken (bis 3 Zeilen, bei langen Antworten 4), der helle
Farbbalken wächst mit den Stimmen (meiste = volle Breite), rechts die Zahl. Die Schriftgröße (und damit die
Balkendicke) richtet sich nach der Anzahl der Antworten; passt es trotzdem nicht auf die Folie, verkleinert `fitHBars`
(`--hs`). Beim Auflösen bekommt das Kästchen der richtigen Antwort ein ✓, ihr Balken einen Rahmen in der Farbe der Antwort (nicht Grün: Die Farbe hilft, die eigene Wahl wiederzufinden; prüfen: `node test/answer-color-browser.js`), die übrigen
treten zurück. **Die richtige Antwort beim Auflösen ist immer gut lesbar.** Bei Säulen wird sie nie mitverkleinert,
ist größer als die übrigen (Mindestgröße je Folie) und reicht bis in die Abstände. Passt ihr längstes Wort dann noch nicht, wird ihre Säule breiter
(höchstens 1,8 : 0,6) und erst danach ihre Schrift kleiner (`--lfc`, min. 70 %). Beim Drehen oder bei Vollbild wird
neu angepasst. Solange die Ergebnisse verborgen sind, bleiben auch bei Balken die Zahlen unsichtbar.

| Typ | Beamer-Ansicht | Schüler-Ansicht |
|---|---|---|
| 🖼️ Folie (7 Layouts: Auto, Titel, Text, Text + Bild, Bild, Zitat, Kapitel) | Folie mit Text, Aufzählungen (Punkte, Zahlen, Buchstaben, römisch, ✓, →, mit Unterpunkten), Formeln, Bild | Folie zum Mitlesen |
| 📊 Multiple Choice (Einfach-/Mehrfachauswahl) | animierte Balken, bei langen Antworten waagerecht | farbige Antwortknöpfe |
| ⚖️ Wahr / Falsch (Aussage beurteilen) | zwei Balken ✓ Wahr / ✗ Falsch | zwei große Knöpfe |
| 🎯 Schätzfrage (Zahl mit Einheit) | Verteilung, Durchschnitt, Median | Zahlenfeld mit Bereich |
| 🧩 Lückentext (bis 4 Lücken, jedes Wort nur einmal; Lücken im Editor in [eckigen Klammern] oder per „[ ] Markiertes → Lücke“ / Strg+L) | Satz mit nummerierten Lücken im Design der Präsentation, Wortleiste darunter; beim Auflösen fliegen die Wörter nacheinander in ihre Lücken, je Lücke der Anteil richtig (grün/gelb/rot) | Wörter per Drag & Drop in die Lücken ziehen (Tauschen beim Ablegen auf eine belegte Lücke, Antippen setzt in die nächste freie Lücke bzw. zurück); immer mit Punkten, anteilig je richtiger Lücke. Nur 2D – im 3D-Abenteuer als Karte |
| ☁️ Wortwolke | wachsende Wolke, Moderation per Klick | so viele Eingabefelder wie Begriffe erlaubt (1–5), leere Felder bleiben einfach frei, ein Absenden für alle; Schalter „🔁 Immer wieder senden“: danach jederzeit weitere Begriffe (je Absenden bis zur Anzahl, insgesamt max. 60) |
| 💬 Offene Frage | Pinnwand, Moderation | Textfeld |
| 🎚️ Skala (z. B. 1–5, 0–10) | Durchschnittslinie und Säulen mit Häufigkeitsbadges (leere Werte ohne Zahl), häufigste Antwort betont | große Zahlenknöpfe mit Emoji-Feedback |
| 🎚️ Skala mit mehreren Aussagen (bis 6, Schalter „☰ Mehrere Aussagen“; Endtexte frei oder per Vorlage, z. B. „trifft nicht zu – trifft voll zu“) | je Aussage eine Zeile: farbiger Balken bis zum Durchschnitt, Wert im Kreis, Säulen ohne Häufigkeitszahlen, Ablehnung/Zustimmung am Rand | je Aussage ein Schieberegler (startet in der Mitte), alles zusammen absenden, später änderbar |
| 🥇 Ranking (als Meinungsbild oder als Quiz mit richtiger Reihenfolge) | sortierte Balken (Borda-Punkte); als Quiz die richtige Reihenfolge mit dem Anteil richtiger Plätze | ganze Zeile ziehen oder ▲▼ |
| 🔗 Zuordnen (2–6 Paare aus Text oder Bild; Einfügen aus einer Tabelle füllt beide Seiten) | Felder mit Karten daneben; beim Auflösen fliegt jede Karte an ihren Platz, dazu der Anteil richtig | Karte auf das Feld ziehen oder erst Karte, dann Feld antippen |
| 🗂️ Gruppieren (2–8 Karten in 2–4 Gruppen) | Gruppen und Karten; beim Auflösen fliegen die Karten in ihre Gruppe. Jede Gruppe hat ihre Farbe in Aufgabe, Auflösung und am Beamer (`SORT_COLORS`, ohne Rot und Grün) | Karte in die Gruppe ziehen oder antippen |
| 🎬 Video-Quiz | Video (YouTube, Vimeo, Datei), stoppt an Haltepunkten (Leertaste = Pause) | „Schau nach vorne“, dann die Fragen |

**🎚 Schwierigkeitsstufen:** Ein Quiz kann in vier Stufen angelegt werden – *Grundlegend · Leicht · Mittel ·
Schwer* (Editor → ⚙ Einstellungen → „Schwierigkeitsstufen“; vorhandene Fragen kommen in eine wählbare Stufe). Jede
Stufe hat ihre **eigene Fragenliste** (Leiste über den Folien, Anzahl je Stufe; die Zahl der Fragen darf sich
unterscheiden). Eine leere Stufe legt man per Klick an: die Fragen einer anderen Stufe kopieren und anpassen oder
leer beginnen; ⋯ an der Leiste füllt eine Stufe neu, leert sie oder schaltet die Stufen wieder aus (eine Stufe
behalten oder alle zusammenführen). **Beim Starten wählt die Lehrkraft die Stufe** (Pflicht, je Umfrage gemerkt) –
die ganze Klasse spielt dann nur diese Fassung. Die Stufe steht in der Lehrer-Übersicht, bei laufenden Sitzungen und
in den Ergebnissen („Titel · Leicht“), Schülergeräte sehen sie nicht. Quizze ohne Stufen bleiben unverändert.
Farben: Grundlegend **blau**, Leicht **grün**, Mittel **gelb**, Schwer **rot**. In der Übersicht (Kacheln, Liste,
Gruppenordner, Vorschau von Geteiltem) zeigen vier kleine Farbfelder in Schrifthöhe, welche Stufen ein Quiz hat –
vorhandene gefüllt, fehlende blass umrandet (Tooltip: Anzahl je Stufe). Auf dem Handy sitzen sie in der Liste als
Etikett auf dem Vorschaubild, damit die Zeile nicht höher wird. Daneben steht der Inhalt als **„4 Niveaus · je 15 Fragen“**
(bzw. „12–15 Fragen“) statt „4 Folien · 60 Fragen“ – jede Stufe ist eine eigene Fassung, oft mit eigener Titelfolie (`levelQs`).
Im Format: `"lvl"` 0–3 je Frage und `"levels": true`; KIs dürfen `"level": "mittel"` (auch `"stufe"`, `"niveau"`)
oder gruppiert `"levels": { "leicht": [...], … }` liefern.

**Ansicht:** Die eigenen Umfragen und die Umfragen eines Gruppenordners lassen sich zwischen **▦ Kacheln** und
**☰ Liste** umschalten (pro Gerät gemerkt). Die Liste zeigt Titel, Inhalt (Folien, Fragen, Typen), erstellt und
geändert – im Gruppenordner zusätzlich Gruppe und Code – und sortiert per Klick auf die Spaltenköpfe.

## Ordner: Übersicht wie Nextcloud oder Dropbox (`dirs.js`)

Die Übersicht hat zwei Tabs in der Kopfzeile: **📂 Umfragen** und **📈 Sitzungen** (roter Punkt, solange etwas läuft).
Im Tab Umfragen erscheinen laufende Sitzungen nur als schmale Leiste oben in der Mitte (eine: Name, Teilnehmende,
**Fortsetzen**; mehrere: Anzahl und **Anzeigen**; auf dem Handy unten). ✕ blendet sie aus, bis eine weitere Sitzung
startet. Ausführlich stehen sie im Tab **Sitzungen** unter **● Läuft gerade**, darunter unter **Beendet** die Ergebnisse
(standardmäßig 2 Tage, siehe Organisationen → Ergebnisse speichern). Weil Sitzungen im eigenen Tempo (bis 2 Tage) und Tabellen-Spiele (bis zur Endzeit) über mehrere
Tage laufen können, steht der Start mit Tag („seit gestern 07:30 · 1 Tag“, „seit Fr., 4.12., 11:30 · 2 Tage“), bei
eigenem Tempo zusätzlich „bis spätestens …“; beendete Sitzungen zeigen ihren Zeitraum (über mehrere Tage mit Dauer).
Im eigenen Tempo kommen die Teilnehmenden zu unterschiedlichen Zeiten: Karte und Leiste zeigen deshalb „x teilgenommen“,
dazu „y gerade aktiv“ und „z fertig“ (API: `online`, `done` bei `GET /api/sessions`); am Beamer steht unten rechts
„N teilgenommen“.
Die Frist für die Ergebnisse zählt erst ab dem Ende. Beendete Tabellen-Spiele bleiben ebenso lange und stehen dort für sich. Die Karten unter Läuft gerade zeigen alle laufenden Sitzungen und Tabellen-Spiele: Art
(⚡ Live, 👣 Eigenes Tempo, 🏆 Tabellen-Spiel) und Status, groß der Name, darunter Umfrage/Stufen, dann Code,
Teilnehmende, 3D/Teams/Zeit als Chips. **Fortsetzen/Öffnen** oder direkt **■ Beenden** (mit Rückfrage; die Ergebnisse
landen unter „Sitzungen“); ein beendetes Tabellen-Spiel bietet Auswertung oder **🗑 Löschen**.
**🏷 Name der Sitzung** (optional, z. B. „Klasse 5e“): im Start-Dialog ganz oben bzw. im Tabellen-Spiel-Dialog. Er steht
in der Übersicht, in der Host-Leiste, in „Sitzungen“ und im PDF/Excel-Titel; leer = Titel der Umfrage
(Tabellen-Spiel: Ordnername bzw. „Tabellen-Spiel“). API: `name` bei `POST /api/sessions`. Direkt am Ordnerpfad sitzt **＋ Neu** (Neue Umfrage, Mit KI, Importieren, Neuer Ordner, Neuer
Gruppenordner, Präsentationen einsammeln, Tabellen-Spiel mit den Quizzen dieses Ordners, Alle sichern), rechts daneben Suche und Kacheln/Liste. KI verbinden und Hell/Dunkel stehen im Konto-Menü.

- **Ordner und Unterordner:** **＋ Neu → 📁 Neuer Ordner** legt im gerade offenen Ordner einen Unterordner an
  (bis 12 Ebenen, höchstens 300 Ordner). Oben steht der **Pfad** (🏠 Meine Umfragen › Mathe › 7b), jedes Stück ist
  ein Link. Die Adresse merkt sich den Ordner (`#/d/<id>`), Zurück-Taste und Lesezeichen funktionieren.
- **Gruppenordner** (grünes Ordnersymbol mit zwei Personen, siehe unten) stehen mit im Baum und werden ebenfalls über
  **＋ Neu → 👥 Neuer Gruppenordner** im offenen Ordner angelegt.
- **Neue Umfragen** (auch Import, KI, Beispiele, Duplizieren) landen im gerade offenen Ordner.
- **Verschieben:** Menü ⋯ → **📁 Verschieben …** (Umfragen, Ordner, Gruppenordner; Zielordner aus dem Baum wählen) –
  oder am Computer mit der Maus auf eine Ordner-Kachel oder ein Stück des Pfads ziehen.
- **Suche** durchsucht den offenen Ordner **mit allen Unterordnern** (auch die Umfragen in Gruppenordnern, nach Titel,
  Gruppe und Name des Gruppenordners). Unter jedem Treffer steht, wo er liegt (Link zum Ordner). Mehrere Wörter
  müssen alle vorkommen.
- **Ordner löschen** löscht keine Umfragen: Unterordner, Gruppenordner und Umfragen rücken eine Ebene höher.
- Gemeinsam bearbeitete Umfragen anderer Lehrkräfte lassen sich ebenfalls einsortieren – jede Lehrkraft hat ihre
  eigene Ordnung.

### Fach, Klasse und Kompetenzen (`public/curriculum.js`, `public/curriculum-ui.js`)

- **Feld `curriculum`** an Präsentation, Ordner und Gruppenordner: `{ country, region, school, subject, topic, grade, goals: [{ id, text, note }] }`,
  alles freiwillig. Fragen nennen in `goal` die `id` einer Kompetenz ihrer Präsentation. Ordner vererben ihre Angaben an alles darunter,
  was selbst nichts anderes sagt; eine neue Präsentation übernimmt sie fest.
- **Fachfilter** in der Übersicht (Trichter-Knopf öffnet die Auswahl, das gewählte Fach steht daneben): Fächer aus der eigenen Liste (`PUT /api/me/subjects`), aus Ordnern und aus Präsentationen, auch geteilten.
  Ordner bleiben sichtbar, wenn darin etwas passt. Neues bekommt das gewählte Fach. Die Wahl merkt sich das Gerät je Konto.
- **Laden mit KI** (Fächer, Oberthemen als Unterordner, Kompetenzen): Auftrag kopieren, Antwort einfügen, auswählen.
  Auftrag: `POST /api/ai/curriculum` `{ was: subjects|topics|goals, staat, land, schulart, klasse, fach, oberthema }` (`ki.js` → `curriculumPrompt`).
  QuizE hat selbst keine Lehrpläne; was die KI nennt, prüft die Lehrkraft.
- **Struktur Fach > Stufe > Oberthema:** `Curriculum.plan` nutzt passende Ordner weiter (auch solche, die nur so heißen) und ergänzt Fehlendes.
  `POST /api/dirs/structure` `{ curriculum, topics: [{ title, goals }], gradeName, root }`, in der Oberfläche **＋ Neu → Ordner für ein Fach**.
  Die verbundene KI nutzt dafür das Werkzeug `create_folders`. Mit `create_presentation` Angelegtes kommt in den passendsten Ordner,
  mit `ordner: true` entstehen fehlende. Bei lokalen Organisationen legt die App die Ordner beim Abholen auf dem Gerät an.
- **Mit KI erstellen** und der KI-Connector tragen Fach, Oberthema, Jahrgang, Land, Kompetenzen und je Aufgabe `goal` mit ein.
- **Lernheft:** Abschnitt „Kompetenzen“ (Anteil richtiger Antworten, schwächste zuerst; unsicher = höchstens die Hälfte richtig),
  auch je Person, im gespeicherten Ergebnis ohne Namen und in Excel. „Neue Aufgaben mit KI“ übernimmt die schwachen Kompetenzen.
- Prüfen: `node test/curriculum-browser.js` (braucht Chrome).

Daten: `data/dirs.json` (je Lehrkraft die Ordner und welche Umfrage wo liegt), Gruppenordner merken ihren Ordner
im Feld `parent` in `data/folders.json`. API: `GET/POST /api/dirs`, `PUT/DELETE /api/dirs/:id`,
`POST /api/dirs/move` `{ to, surveys, dirs, folders }`, `POST /api/surveys` mit `dir`,
`POST /api/folders/:id/restore` `{ survey, group, code }` (Sicherung: Umfrage einer Gruppe zurück in den Gruppenordner).

## Gruppenordner: Gruppen erstellen eigene Umfragen

Schülergruppen können ohne Konto eigene Umfragen oder Präsentationen bauen und selbst vorführen (z. B. Referate).

1. In der Übersicht **＋ Neu → 👥 Neuer Gruppenordner** anlegen (z. B. „7b Referate Klima“). Der QR-Code erscheint sofort,
   **🖨 Groß zeigen / drucken** öffnet ihn als eigene Seite für Beamer oder Aushang.
2. Die Gruppe scannt den Code, wählt **＋ Neue Umfrage** und gibt ihre Namen ein (mindestens 2 Buchstaben,
   Leerzeichen erlaubt, auch eine einzelne Person). Sie bekommt einen **4-stelligen Code** aus Buchstaben und
   Ziffern (ohne verwechselbare Zeichen wie O/0, I/1).
3. Später wieder hinein: QR-Code scannen → **🔑 Code eingeben**. Der Code steht auch oben im Editor.
   Mit „Gruppenzugang merken“ bleibt die Präsentation im Browser **30 Tage** erreichbar. Sonst gilt der Zugang für diese Browsersitzung.
4. Die Gruppe sieht **nur ihre eigene Umfrage**: bearbeiten (mit Bildern, ohne KI und Teilen) und als Host
   präsentieren – mit allen Startoptionen, auch **mehrere Sitzungen gleichzeitig** (z. B. zum Ausprobieren,
   höchstens 5). Übersicht, andere Umfragen und Ergebnisse anderer gibt es nicht.
5. Die Lehrkraft sieht im Ordner alle Umfragen mit Gruppe und Code, kann sie ansehen, ändern, selbst starten,
   in die eigenen Umfragen kopieren oder löschen. Laufende Sitzungen der Gruppen stehen in der Übersicht,
   Ergebnisse im eigenen Archiv (Titel mit Gruppenname).
6. **Freigabe beenden** (Menü ⋯ des Ordners, dort auch „Wieder freigeben“) = niemand kommt mehr hinein (auch nicht
   mit Code), die Umfragen bleiben; der Zustand steht klein unter dem Ordnernamen. **Neuer QR-Code**
   macht den alten Link ungültig; die Codes der Gruppen bleiben gleich.

**Mehrere Umfragen auf einem Gerät:** Arbeitet ein Gerät an mehreren Umfragen (z. B. bei verschiedenen
Lehrkräften am selben Tag), kann es bis zu 8 Zugänge gleichzeitig verwenden. Beim Aufruf von QuizE
stehen sie unter **📁 Eure Umfragen** auf der Startseite; `/teacher` zeigt die Liste mit Code, laufenden
Sitzungen (**Fortsetzen**) und **Vergessen** (nur dieses Gerät). Jeder Zugang gilt nur für seine eine Umfrage.

**Gleichzeitig bearbeiten:** Mehrere Geräte (Gruppe und Lehrkraft) können dieselbe Umfrage zugleich bearbeiten.
Oben im Editor stehen die anderen als farbige Kreise mit zwei Buchstaben, in der Folienliste sitzt ihr Kreis auf der Folie, die sie
gerade bearbeiten; sind zwei auf derselben Folie, erscheint ein Hinweis. Gespeichert wird mit Versionsnummer:
Hat ein anderes Gerät inzwischen gespeichert, führt der Editor Folie für Folie zusammen (eigene Änderungen
gewinnen nur bei den selbst geänderten Folien) und speichert erneut – nichts wird überschrieben. Den eigenen
Namen legt die Gruppe per Klick auf die Kreise für die aktuelle Editoransicht fest.

Sitzungscookie `ms_pupil_session`, bei gewünschtem Wiederzugriff `ms_pupil` (HttpOnly, signiert). Falsche Codes werden gebremst (20 Versuche pro Gerät in 10 Minuten).
Daten: `data/folders.json`, die Umfragen liegen im Konto der Lehrkraft.

## Einsammeln per QR-Code und Bauen ohne Anmeldung (`collect.js`, `public/local.js`)

**Lehrkraft:** **＋ Neu → Präsentationen einsammeln**. Im Dialog den Ordner für die Kopien festlegen (vorgewählt ist der offene, ein neuer
Unterordner lässt sich gleich anlegen), dann **Einsammeln starten**. Die Ansicht zeigt QR-Code und Code für den Beamer und daneben live,
was angekommen ist. Sie darf geschlossen werden: Das Einsammeln läuft weiter (Karte unter „Sitzungen“), bis die Lehrkraft es beendet,
höchstens 24 Stunden. Grenzen: 5 gleichzeitig je Lehrkraft, 200 Abgaben, 25 MB je Präsentation.

**Teilnehmende** brauchen kein Konto. QR-Code oder Code führen zu „Präsentation abgeben“: Präsentation wählen, ihr einen Namen geben,
eigenen Namen eintragen, **Abgeben**. Die Lehrkraft bekommt eine Kopie mit dem Titel „Vulkane (Lena und Tom)“, das Original bleibt auf dem
Gerät. Noch einmal abgeben ersetzt die eigene vorige Kopie; hat die Lehrkraft sie schon geändert, kommt eine zweite dazu.

**Start:** Wer angemeldet ist, kommt über die Adresse der Plattform (`/`) direkt in die Übersicht. Einer Sitzung tritt man dort über den QR-Knopf neben dem Konto oder über **Sitzung beitreten** im Konto-Menü bei. Links mit Code (`/123456`) führen weiter zur Teilnahme.

**Auf dem Gerät** öffnet die gleiche Übersicht und den gleichen Editor wie im Konto. Über **Erstellen** gelangt man in der App zur verbundenen Schule oder direkt in die Geräteansicht. Im Browser prüft QuizE beim Einstieg die Anmeldung an dieser Adresse. Den verbundenen Server zeigt nur die App, klein im Kontomenü. Ohne Anmeldung heißt dieses Menü **Lokal** und enthält **Mit Server verbinden** (im Browser **Anmelden**) und **Session-Server**. Solange in der App ein Konto angemeldet ist, öffnet „Erstellen“ die Schule; rein lokale Präsentationen stehen dort als „Lokal“ in der Übersicht. Der direkte Weg zur Geräteansicht ist `/bauen.html`. Die App enthält die Oberfläche, der Browser muss sie vom jeweiligen Server laden.

**Automatischer Abgleich in der App.** Auf privaten Geräten „Dieses Gerät merken“ aktivieren und auf allen Geräten dasselbe Schulkonto verwenden. Eigene Präsentationen werden beim Speichern zuerst lokal gesichert und bei bestehender Verbindung übertragen. Die geöffnete Übersicht prüft alle 20 Sekunden auf Änderungen. Eine in den Logofarben getönte Kopfzeile unterscheidet „Offline“ bei unterbrochener Schulverbindung von „Lokal“ beim Arbeiten ohne Schulkonto. Nur ausstehende Änderungen sind mit „Lokal geändert“ markiert. Nach ihrer Übertragung erscheint „Synchronisiert“ für drei Sekunden. Details und **Abgleichen** stehen bei Bedarf im Kontomenü. Bei „Konflikt“ die lokale Fassung über „Als Kopie sichern“ erhalten. Der Abgleich umfasst Präsentationen mit ihren Medien. Sitzungsergebnisse und Zugangsdaten gehören nicht dazu. Der externe KI-Connector und Organisationszugänge erfordern eine erreichbare vollständige Plattform. Die lokale native App unterstützt auch direkte Anfragen mit eigenem Zugang.

### Integrierter KI-Chat

Unter „KI verbinden“ wählen Lehrkräfte ihre eigene oder eine freigeschaltete Verbindung. Die Organisationsleitung richtet diese unter „KI-Zugänge“ ein. Neue gemeinsame Verbindungen sind deaktiviert. Jede Anfrage benötigt eine Textfreigabe. Bitte personenbezogene Angaben entfernen.

Der Linux-Installer erzeugt den KI-Hauptschlüssel unter `/etc/quize-ai/<Installationskennung>/`. Die Verwaltung zeigt den Status. Bei Verlust bleiben die Zugänge gesperrt. Nach dem Update lässt sich der Wechsel mit E-Mail-Code für Serveradmins im Installationsordner über `sudo bash install.sh --enable-ai-rotation` freischalten (Dienstneustart). Alternativ erzeugt `sudo /etc/quize-ai/<Installationskennung>/rotate --disconnect-all` eine neue Generation. Alle bisherigen Server-KI-Zugänge werden ungültig. Auch beim Anbieter widerrufen und in QuizE neu einrichten. Hinweise zu Einrichtung, Datenschutz und Wiederherstellung stehen im Quellprojekt unter KI-Betrieb.

Im Konto öffnet **Mehr → Auf dem Gerät kopieren** eine unabhängige Kopie einer eigenen Präsentation mit Bildern, Links und Anhängen. Diese Kopie bleibt auch nach dem Abmelden auf dem Gerät sichtbar. In der App unter **Erstellen → Lokal → Mit Server verbinden** den Zielserver wählen und die gewünschten Präsentationen übernehmen. In einem Browser gilt der Speicher nur für die jeweilige Webadresse. Für einen Wechsel der Adresse **Als Datei sichern** und am Ziel **Importieren** in der Geräteansicht verwenden. Wenn die App entfernt oder der Webspeicher gelöscht wird, gehen die lokalen Inhalte verloren.

Für die Übernahme gelten 25 MiB pro Übertragung einschließlich eingebetteter Medien und die Dateiregeln des Zielservers. Ein Server ohne Unterstützung für Anhänge kann eine solche Kopie nicht übernehmen. Ordner, Freigaben, Konten, Sitzungsergebnisse und Zugangsdaten gehören nicht zur Präsentationskopie. Abgeben per Sammelcode überträgt wie bisher Bilder und Links, keine Dateianhänge.

**Ins eigene Konto:** Ist eine Lehrkraft angemeldet, gleicht die Übersicht den Gerätespeicher ohne Rückfrage ab (`sync` in `public/local-import.js`).
Das läuft nach der Anmeldung immer, einen Schalter dafür gibt es nicht.

- Lokale Präsentationen, neue und geänderte, werden hochgeladen. Das Original bleibt auf dem Gerät. Achtung bei geteilten Geräten: Was dort ohne Anmeldung gebaut wurde, kommt ins Konto der Person, die sich als Nächstes anmeldet.
- Im Konto gelöscht (auch auf einem anderen Gerät): Die unveränderte Kopie verschwindet auch hier. Hier danach Geändertes bleibt und wird neu hochgeladen. Der Server merkt sich Löschungen in `data/deleted.json` (`GET /api/deleted`, höchstens 3000 je Konto); was ohne solchen Vermerk fehlt, etwa nach dem Einspielen einer alten Sicherung, bleibt auf dem Gerät erhalten.
- Auf beiden Seiten geändert: Die spätere Bearbeitung gilt, die andere bleibt als „… (ältere Fassung)“ im Konto.
- Noch nicht Hochgeladenes (ausgeschaltet, keine Verbindung, Speicher voll) steht oben in der Übersicht mit der Markierung **Lokal** oder **Lokal geändert**. **Starten** und **Bearbeiten** fragen vorher und laden erst dann hoch (`need`).
- Nie von selbst: Präsentationen aus einem Konto auf einem anderen Server (stehen als **Lokal** da, **Hochladen** bietet alle zur Auswahl an), die einer anderen Person am selben Gerät (erscheinen nicht) und bewusst angelegte Gerätekopien, solange sie unverändert sind (`copyOf`).

In der App liegen Gerätespeicher und Schulansicht getrennt: Die Startseite gibt je
Präsentation eine kurze Zeile ohne Bilder hinter `#` mit und lädt nach dem Ja
mit einem Einmal-Schlüssel hoch (`/api/device`, 10 Minuten gültig).

Sicherheit: Der Server nimmt nur Inhalte aus dem Editor an (Prüfung wie beim Import), Bilder nur eingebettet, Material nur als Link. Er ruft
keine Adressen aus Abgaben ab. Die App darf `/api/c/<Code>/submit` von ihrer eigenen Herkunft aus aufrufen (CORS), ohne Cookies.

## Chat und Kommentare im Editor (`talk.js`, `public/talk.js`)

Arbeiten mehrere an einer Präsentation (Gruppenordner oder „Gemeinsam bearbeiten“), stehen im Kopf des Editors der **Chat** und über der
Vorschau **Kommentieren**.

- **Kommentar:** hängt an einer Folie (über ihre Kennung, er wandert beim Verschieben mit) und steht dort unter der Vorschau, bis er
  erledigt ist. Gelesen, beantwortet und abgehakt wird er an der Folie. Der Bereich lässt sich ein- und ausklappen (je Gerät gemerkt).
- **Chat:** läuft streng nach der Zeit. Jeder Kommentar und jede Antwort erscheint dort als eigene neue Nachricht, mit der Nummer der Folie; ein
  Klick darauf öffnet sie. Wird die Folie gelöscht, bleibt die Nachricht. Der Chat lässt sich einklappen und ist beim Öffnen einer
  Präsentation immer zu.
- **Antworten, Reaktionen** (👍 ❤️ 👏 😄 💡 🤔) und **Erledigt** stehen allen offen, die mitarbeiten. Erledigtes ist an der Folie zugeklappt und lässt
  sich wieder öffnen. Löschen kann man Eigenes; wem die Präsentation gehört, der kann alles löschen.
- **Zahlen:** In der Folienliste und an den Stufen zählen nur offene Kommentare, am Chat-Knopf das Ungelesene (je Gerät).
- **Aussehen:** Das Fenster übernimmt Farbe und Design der Präsentation. Ab 1400 px steht es als eigene Spalte neben dem Inspektor, darunter liegt
  es darüber, auf dem Handy füllt es den Bildschirm.

**Datenschutz:** Nichts davon steht in der Präsentation, in Kopien, Exporten oder Sitzungen. Die Daten liegen getrennt in
`data/talk/<Konto>_<Präsentation>.json`: Text, Zeit, Kürzel (höchstens drei Zeichen) und eine Prüfsumme statt Name oder Konto. Lehrkräfte bekommen ihr
Kürzel vom Server, Gruppen geben es beim ersten Schreiben ein; ein Zufallsschlüssel im Browser (`ms:talkKey`) erkennt eigene Nachrichten
wieder. Gelöscht wird automatisch: Chat und erledigte Kommentare nach 30 Tagen, offene nach 180 Tagen ohne neue Antwort, alles sofort mit
der Präsentation, dem Ordner oder dem Konto. Verliert jemand den Zugriff, enden auch offene Verbindungen.

Schnittstelle: `GET/POST /api/surveys/:id/talk`, `POST/DELETE /api/surveys/:id/talk/:mid`; live über den Kanal des Editors
(`/api/surveys/:id/live`, Nachricht `talk`).

## Umfragen mit Lehrkräften teilen (`teamshare.js`)

Im Editor unter **⋯ → Teilen** (oder ⋯ an der Umfrage in der Übersicht → Teilen) Kolleg:innen
auswählen und festlegen, wie geteilt wird:

- **📨 Kopie schicken:** Die anderen bekommen den Stand von jetzt als eigene Kopie. Spätere Änderungen bleiben
  getrennt.
- **🤝 Gemeinsam bearbeiten:** Es gibt nur eine Umfrage – im Konto der Erstellerin. Alle Eingeladenen arbeiten darin
  (live, wie bei Schülergruppen: Kreise zeigen, wer auf welcher Folie ist). Wer eine Sitzung startet, dem gehören
  Sitzung und Ergebnisse. **Löscht die Erstellerin die Umfrage, ist sie für alle weg.**

Geteiltes erscheint bei den anderen unter der **Glocke** im Kopf der Übersicht, mit der Zahl der offenen Einträge. Ein Klick auf
einen Eintrag öffnet eine Vorschau aller Folien (`GET /api/invites/:id`, nur für die Empfängerin), dort **Übernehmen**
oder **Verwerfen**. Mit der Entscheidung ist die
Benachrichtigung weg, „Später“ lässt sie stehen. Auf dem Handy ersetzt die Glocke das „?“, solange etwas vorliegt.
Ist der E-Mail-Versand eingerichtet, geht außerdem eine E-Mail mit Link (`/teacher#/invite/<id>`) an die Anmelde-Adresse
(höchstens 10 je Stunde und Personenpaar; scheitert der Versand, bleibt das Teilen davon unberührt).
Gemeinsame Umfragen anderer sind in Kachel- und Listenansicht türkis markiert („👥 von Name“), damit
klar ist, dass sie nicht zur eigenen Sammlung gehören; eigene Umfragen mit Mitarbeitenden zeigen „👥 +n“. In einer
gemeinsamen Umfrage stehen unter **⋯**: **Kopie in meine Umfragen** (öffnet die eigene Kopie) und
**Zusammenarbeit verlassen**. Die Erstellerin sieht im Teilen-Dialog unter „Geteilt mit“, wer eingeladen ist oder
mitarbeitet, und kann den Zugriff mit ✕ wieder entziehen. Umfragen aus Gruppenordnern lassen sich nicht teilen
(erst kopieren). Daten: `data/invites/invites.json`.

**Per Link oder QR-Code** (Teilen → **🔗 Link & QR**): Der Link (`/i/…`) funktioniert **nur für angemeldete
Lehrkräfte** – ohne Konto (auch mit einem als Schülergruppe angemeldeten Gerät) erscheint nur „Als Lehrkraft
anmelden“, danach die Vorschau. Beim Teilen legt die Erstellerin fest, was **Übernehmen** bewirkt:
**📨 Kopie** (eigene Kopie, Stand beim letzten Öffnen des Teilen-Dialogs) oder **🤝 Gemeinsam bearbeiten**
(mitarbeiten in derselben Umfrage, wie oben; die Vorschau zeigt den aktuellen Stand). Die Art lässt sich jederzeit
umstellen, der Link bleibt gleich. **Link abschalten** macht Link und QR-Code ungültig; wer schon mitarbeitet oder
eine Kopie hat, behält sie. Umfragen aus Gruppenordnern lassen sich nur als Kopie per Link teilen.

## Interaktive Präsentationen

1. **＋ Neu → 📝 Neue Umfrage** anlegen, Folien hinzufügen (oder PDF importieren). Es gibt nur einen Typ: Folien und
   Fragen lassen sich in jeder Umfrage beliebig mischen.
2. Bei einer Folie **„+ Frage zur Folie“**. Beim Präsentieren heißen sie **Aufgaben** (zur Unterscheidung von
   „Frage stellen“ der Teilnehmenden an die Lehrkraft) und starten erst mit dem Knopf **„▶ Aufgabe stellen“** unten
   rechts (Taste `A`). Er öffnet immer erst die Liste „1., 2., …“, dort wählt man die Aufgabe; mehrere können gleichzeitig laufen.
3. Jede gestellte Aufgabe steht als **kleines Fenster unten rechts** (läuft · Antworten 18/25). Klick darauf zeigt sie
   **groß** als Karte über der Folie (rund 80 %, die Folie schimmert durch). Unten rechts steht wie bei Fragen die Leiste
   mit Antworten (z. B. 3/10) und Symbolknöpfen: ■ beenden bzw. 🔓 wieder öffnen, 👁 Ergebnisse verbergen, ✕ zurück.
   Ist die Aufgabe beendet (■, Timer oder Weiter), steht dort das Ergebnis. `Esc` oder ein Klick neben die Karte führt zurück zur Folie. „Ausblenden“ über den Fenstern lässt nur einen kleinen Knopf
   („3 Aufgaben · 2 laufen“) stehen, der sie wieder einblendet; eine neu gestellte Aufgabe blendet sie von selbst ein.
4. **Weiter** auf der Folie: laufende Aufgaben beenden → Ergebnis groß → zurück zur Folie → noch nicht groß gezeigte
   Ergebnisse nacheinander zeigen → nächste Folie. Ein Quiz wird beim Beenden aufgelöst; solange sein Ergebnis groß
   steht, zeigen die Handys „Richtig/Falsch“. Auch **Werkzeuge ▸ Abfrage hinzufügen** (spontan) startet so eine Aufgabe.
5. **Zeit für eine Aufgabe** (Editor ▸ Ablauf & Anzeige, z. B. 30 s; auch bei „Abfrage hinzufügen“): Die Uhr startet mit
   „Aufgabe stellen“ und steht als runder Countdown im kleinen Fenster und groß oben rechts in der Karte, auf den Handys
   oben. Nach Ablauf endet die Aufgabe von selbst (Quiz wird aufgelöst); die anderen laufen weiter.
6. **Im 3D-Abenteuer** gibt es kein „Aufgabe stellen“: Fragen zur Folie werden dort wie normale Fragen nacheinander
   gespielt (Folie → Frage 1 → Frage 2 → nächste Folie), jede in ihrem eigenen Raum.
   Normale Fragen zwischen den Folien funktionieren wie gewohnt.
5. **📱 Referentenansicht** (Taste `R`, auch auf dem Handy als Fernbedienung): aktuelle und nächste Folie,
   Notizen, Stoppuhr, Fortschritt, Fragen aus der Klasse.
6. **💬 Fragen aus der Klasse** sind standardmäßig aktiviert. Die Lehrkraft kann die Anzeige der Spitznamen einschalten.
   - **Je Folie:** im Editor bei einer Folie den Schalter **„💬 Fragen erlauben“** einschalten – dann geht es nur,
     solange diese Folie läuft (im eigenen Tempo: solange die Person auf dieser Folie ist).
   - **Ganze Sitzung:** ⚙ Einstellungen → „Fragen aus der Klasse in der ganzen Sitzung“ (dann gilt der Schalter
     je Folie automatisch und ist ausgegraut).
   - Am Beamer steht bei solchen Folien oben rechts der Knopf **„💬 3 Fragen“**; ein Klick öffnet die Liste
     (auch in der Referentenansicht), ein Eintrag je Frage mit der Folie, auf der sie gestellt wurde (Nummer und Titel, eine Farbe je Folie; `qaSlide`/`qaRow` in `teacher.js`). Die Leiste trägt den Folienhintergrund der Präsentation (Design, Farbe, Helligkeit), dahinter wird die Bühne abgedunkelt. Prüfen: `node test/qa-browser.js`. Unter **⋯** an jeder Frage: „📺 Am Beamer zeigen“, „✓ Erledigt“,
     **„🗑 Entfernen“** löscht unpassende Fragen (kommen nicht ins Ergebnis), **„🚫 Sperren“** wirft die Person
     aus der Sitzung, löscht ihre Fragen und Antworten und lässt das Gerät nicht wieder beitreten. Die Lehrkraft
     erfährt dabei nie, wer die Frage geschickt hat.
     **„Fragen verbieten“** ist die mildere Stufe: Die Person bleibt in der Sitzung und antwortet weiter. Auf ihrem Gerät blendet der
     Fragen-Knopf aus, ein animierter Hinweis sagt es ihr (`syncQaMuted` in `student.js`; auch nach erneutem Beitreten mit demselben Gerät), beim Host gleiten ihre Fragen aus der Liste (`qaLeave` in `teacher.js`). In der Liste der Teilnehmenden (`P`)
     steht bei jeder Person eine Sprechblase, durchgestrichen = verboten; ein Klick schaltet um, danach sind auch die Fragen wieder da. Im Warteraum
     geht es über das Menü am Namen. **Ohne Namen** steht die Sperre unter der Fragenliste („Erlauben“), damit die Teilnehmerliste nicht verrät,
     wer gefragt hat. Ausgeblendete Fragen bleiben im Ergebnis. Server: `qaMute`/`qaAllow` mit Frage (`id`) oder Person (`pid`), gespeichert in `s.qaMuted`.
   - **Warteraum (Beamer):** Ein Klick auf einen Namen öffnet ein kleines Menü: **„Team wechseln …“** (nur bei Teams: Auswahl als Popup; alternativ den Namen mit Maus oder Finger in eine andere Team-Spalte ziehen, auch über die Teilnehmendenliste `P`; bei Team-Pace nur vor dem Start), **„Neutralen Namen geben“** (zufällig, z. B. „Komet“ – gegen unpassende Namen; das Gerät bekommt ihn auch beim erneuten Beitreten wieder), **„Entfernen“** (darf wieder beitreten) und **„🚫 Sperren“** (mit Rückfrage; Gerät kommt nicht wieder rein).
6. **Handy während einer Folie (live):** über der Folienkarte steht „👀 Folge der Präsentation vorne“; ist
   „Fragen aus der Klasse“ erlaubt, steht darunter ein großer Knopf **„💬 Frage stellen“** (statt des kleinen
   „💬 Frage“ oben in der Leiste). Im eigenen Tempo gibt es den Hinweis nicht.

## Minispiele zwischendurch und zum Einfügen

Unter **Sitzung starten → Minispiele** (nur im Ablauf „Live“) schaltest du Spiele zwischendurch ein (Voreinstellung: aus). Sie kommen immer zufällig und werden wahrscheinlicher, je weiter das Quiz ist (Regeln: [Minispiele im Live-Quiz](#minispiele-im-live-quiz)). Eingestellt wird nur, wer das Spiel dann auswählt:

- **Zufall** – QuizE lost eines der 15 Live-Spiele aus und startet es von selbst.
- **Host wählt** – es stehen vier ausgeloste Spiele zur Auswahl, die Spielleitung entscheidet per Klick, Touch oder Taste 1 bis 4. „Andere Wahl“ führt zurück zu denselben vier Spielen.
- **Abstimmung** – es stehen ebenfalls vier ausgeloste Spiele zur Auswahl, alle stimmen ab.

Kein Minispiel kommt in einer Sitzung zweimal: Gelost wird nur unter Spielen, die noch nicht dran waren und nicht fest im Ablauf stehen. Das gilt auch für die Auswahl des Hosts, Abstimmungen und **Zufälliges Spiel**. Sind weniger als vier übrig, stehen nur diese zur Wahl. Waren alle dran, kommt von selbst keines mehr. Von Hand lässt sich jedes Spiel wiederholen.

Der Schalter ist immer da, auch bei weniger als fünf Quizfragen (dann kommt ohnehin keins von selbst). Ausgeschaltet kommt kein Spiel von selbst; im Editor eingesetzte bleiben.

Spielt die Klasse gemeinsam (Spielweise „Klasse“), stehen nur Ampelstart, Klangfolge, Licht aus und Sternpfad zur Wahl. API: `miniMode: 'random' | 'host' | 'vote'` bei `POST /api/sessions`.

Bei **Abstimmung** haben alle gemeinsam zehn Sekunden, um aus vier zufällig ausgelosten Spielen zu wählen. Auch im Team zählt eine Stimme pro Person. Sie lässt sich bis zum Ablauf ändern. Danach werden die Stimmen pro Spiel sichtbar. Das Spiel mit den meisten Stimmen gewinnt. Bei Gleichstand lost der Server unter den führenden Spielen aus, ohne Stimmen unter allen vier. Die Geräte zeigen die Auslosung synchron an.

Die quadratische Animation zeigt den Ablauf auf dem Beamer und auf den Geräten. Erst „Spiel starten“ öffnet die Runde und startet die Uhr. Nach einem der 15 Live-Spiele führt „Weiter“ zur nächsten Folie. Ist niemand verbunden, wird das Spiel übersprungen.

Während der Präsentation startet **Werkzeuge → Minispiel starten** jederzeit ein Spiel: **Zufälliges Spiel**, **Klasse abstimmen lassen** oder selbst auswählen. In der Übersicht unter **＋ → Minispiel starten** stimmt die Klasse mit der Abstimmung vor jeder Runde neu ab (API: `game: { kind: 'vote', teams }`).

Host-Auswahl und Abstimmung bekommen einen eigenen Platz hinter der aktuellen Folie, nur in der laufenden Sitzung. Folien mit zugehörigen Fragen bleiben zusammen, während eines Videos wartet das Spiel bis danach. Fest eingefügte Spiele bleiben erhalten. Im eigenen Tempo und bei Team-Pace gibt es keine zufälligen Minispiele.

Im Editor unter **Hinzufügen → Minispiele** auf die animierte Kachel klicken. Unter **👑 Mit Spielleitung** findest du auch Lava-Inseln und Pizza-Panik, unter **Team gegen Team** Tauziehen, Drachenboot und Ballonfahrt. Die 15 Live-Spiele starten in der Präsentation als Spielpause. Im eigenen Tempo und bei Team-Pace werden sie übersprungen. In der Spielweise „Klasse“ wählst du stattdessen ein gemeinsames Spiel.

Unter **Spiel noch offen** lässt sich ein Platz ohne festes Spiel einsetzen (`type: 'content'`, `mini: 'random'` oder `'vote'`): **Zufälliges Minispiel** lost QuizE beim Start der Sitzung aus, möglichst kein Spiel doppelt. Im eigenen Tempo, bei Team-Pace und in der Spielweise „Klasse“ wird nur unter den vier gemeinsamen Spielen gelost. Bei **Abstimmung** wählen alle aus vier zufälligen Spielen, sobald die Folie dran ist; im eigenen Tempo wird sie übersprungen.

Bei den folgenden vier Spielen kannst du Zeit und Punkte einstellen und sie in der Handyvorschau ausprobieren. Auch im 3D-Abenteuer erscheinen sie als Touch-Karte. Im eigenen Tempo und bei Team-Pace steht vor jedem dieser Spiele zehn Sekunden lang die Anleitung mit Countdown auf dem Gerät (`MiniGames.INTRO`), danach beginnt das Spiel von selbst. Erst dann läuft die Spielzeit; im Team zählt der Countdown für alle gleichzeitig.

- **Ampelstart** – drei rote Lampen gehen nacheinander an, dann springt die Ampel nach einer zufälligen Pause auf Grün. Dreimal so schnell wie möglich Gas geben. Die kleinste Summe in Millisekunden gewinnt, gleiche Zeiten teilen sich den Platz. Ein Tipp vor Grün, unter 100 ms oder gar nicht innerhalb von 3 Sekunden zählt 500 ms. Auch ein langsamer Tipp kostet höchstens 500 ms, damit ein Fehlstart nie besser ist als eine späte Reaktion. Wer mindestens einmal trifft, bekommt je nach Gesamtzeit die Hälfte bis alle Punkte. Ohne einen gültigen Treffer gibt es keinen Einzelplatz. Der Teamdurchschnitt schließt fehlende Abgaben mit 1.500 ms ein. Die Einzelgeräte messen die Zeiten, der Server prüft Anzahl und Wertebereich. Unterschiedliche Geräte können die Messung beeinflussen.
- **Klangfolge** – vier, sechs oder acht aufleuchtende Tasten in der richtigen Reihenfolge wiederholen. Ton ist optional. Im Team kann jede Person einen Abschnitt übernehmen.
- **Licht aus** – ein Tipp schaltet das Feld und seine waagerechten und senkrechten Nachbarn um. Gemeinsam einen Weg zum dunklen Feld planen.
- **Sternpfad** – die Stationen in aufsteigender Reihenfolge antippen oder mit dem Finger verbinden. Jedes Feld muss genau einmal besucht werden.

Die drei Rätsel sind innerhalb einer Frage für alle gleich. Die Gruppe darf sich absprechen, jede Person gibt auf dem eigenen Gerät ab. Beim Lösen wird automatisch gesendet. Die übliche Quizwertung gilt für Rätsel. Beim Ampelstart vergibt QuizE zusätzlich zum Zeitvergleich gerundete Quizpunkte proportional zur verbleibenden Zeit von 9.000 ms bis 300 ms. Ist der Ampelstart die einzige gewertete Aufgabe, zählt für den Endstand die genaue Zeit. In gemischten Präsentationen entscheidet die Gesamtpunktzahl.

Zum lokalen Ausprobieren `test/minigames.html` öffnen. Die Prüfungen laufen mit `node test/minigames.js` und `node test/smoke.js --mini`.

## Tabellen-Spiel (`league.js`)

Ein Wettbewerb über mehrere Quizze eines Ordners, im eigenen Tempo – für eine Doppelstunde oder über mehrere Tage.

1. Ordner öffnen → **＋ Neu → 🏆 Tabellen-Spiel mit den Quizzen dieses Ordners** (ohne Quiz im Ordner gibt es einen Hinweis). Der Dialog hat drei Schritte: **Quizze → Ablauf → Design**.
   **Das erste gewählte Quiz entscheidet die Art:** Quiz **mit Schwierigkeitsgraden** → je Stufe eine Tabelle
   (einzelne Stufen abwählbar), Quizze ohne Stufen sind dann gesperrt. Quiz **ohne** Stufen → eine einzige Tabelle
   „Wertung“; Quizze mit Stufen dürfen dazu, für jedes wird in seiner Zeile **eine Stufe gewählt** (Pflicht, je Umfrage
   gemerkt). API: `single: true` + `pick: { surveyId: Stufe }`, sonst entscheidet das erste Quiz in `surveyIds`.
   Dauer festlegen (5 Minuten bis 30 Tage, später verlänger- oder kürzbar). **🎨 Design** wählen (Farbe + eines der
   Folien-Designs, mit Vorschau): Es gilt für die Tabellen am Beamer, die Stufenwahl auf den Handys und **alle Quizze**
   des Spiels; änderbar unter **⋯ → Design ändern**. **🔀 Antworten mischen** (Standard an) mischt die Antworten
   bei jedem Durchlauf neu.
2. Der Beamer zeigt **eine Tabelle pro Stufe**. Platzwechsel und Aufstiege werden animiert (die Zeile fliegt in die
   neue Tabelle), unten läuft ein Ticker. Bei langen Tabellen bleiben die ersten drei Plätze stehen, der Rest blättert
   alle 6 s weiter; eine geänderte Zeile wird kurz hervorgehoben. Wer ein Quiz startet, steht sofort in der Tabelle; am Namen zeigen Stift, Quiz und Balken
   („3/10“), woran jemand gerade arbeitet und wie weit (`activity` in `league-host.js`).
   Tabellen, Zeilen und Köpfe tragen Form und Material des gewählten Designs, die Stufenfarben sind immer dieselben wie in der
   Übersicht (Grundlegend blau, Leicht grün, Mittel gelb, Schwer rot). Prüfen: `node test/league-browser.js` (`--only=auswertung`: Auswertung in allen Designs, `--only=meldung`: Meldungen und Teilnehmerliste, `--only=ergebnis`: „Geschafft!“ und Endstand am Gerät in sieben Größen, `--only=qr`: der große QR-Code in Präsentation und Tabellen-Spiel, `qrDialog()` in `teacher.js`).
3. Schüler treten mit Code/QR bei und sehen alle Stufen. Eine Stufe antippen → Liste der Quizze mit Bestwert.
   Jedes Quiz kann beliebig oft trainiert werden, **es zählt nur das beste Ergebnis**. Punkte wie in jedem Quiz
   (Höchstpunkte je Frage, mit Zeitabzug); die Höchstpunktzahl einer Stufe ist die Summe aller Quizfragen.
   **Minispiele:** Fest eingesetzte Rätsel (Ampelstart, Klangfolge, Licht aus, Sternpfad) spielen und werten für alle
   gleich. Zufällige Spiele, Abstimmungen und Spiele für die ganze Gruppe entfallen, sie würden die Wertung verfälschen.
4. Das Ergebnis wird beim Weiterblättern nach der letzten Frage abgeschickt (Abbrechen zählt nicht). In die Tabelle einer
   Stufe kommt man schon **mit dem Start** des ersten Quiz. **Der erste Start in einer höheren Stufe** (vorher mit Rückfrage)
   ist sofort ein Aufstieg, auch wenn das Quiz dann abgebrochen wird (`enter` in `league.js`). Jeder steht immer nur in einer Tabelle.
   **Leichtere Stufen** bleiben offen und zählen mit, je Stufe Abstand halb so viel: In „Schwer“ zählen Punkte aus
   Mittel 50 %, aus Leicht 25 %, aus Grundlegend 12,5 %. Beim Aufstieg geht also nichts verloren (`weight` in `league.js`).
   Die Höchstpunktzahl einer Tabelle enthält diese Anteile.
   **Beamer in „Legende“, „PixelArt“, „Comic“, „Papierwelt“, „Filz & Faden“, „Nacht“, „Sanft“, „Tafel“, „Heft“, „Pinnwand“, „Pop“, „Formen“, „Magazin“, „Klar“, „Prisma“ und „Standard“:** Jede Tabelle ist ein gerahmtes Bild ihrer Landschaft (`data-land` in `league-host.js`, dieselben Bilder wie auf der Landkarte).
   Knöpfe und Schilder am Beamer und in der Übersicht folgen der Farbwahl (`--tk`, Schrift `--tt` in `style.css`), die Stufenfarben bleiben fest.
   **Lernlandkarten:** Der Schalter „Lernlandkarten“ beim Start (Standard: an) und später unter „Design ändern“ zeigt Quizze und Tabellen mit Landschaften. Er braucht das Feature-Paket „Lernlandkarten“;
   ohne Paket ist er ausgegraut, und alles läuft als Liste (`mapsOf` in `league.js`, `LearnMaps` in `shared.js`). In allen Designs ersetzt dann eine Karte die Stufen- und Quizliste (`public/league-map.js`):
   Grundlegend Dorf, Leicht Wald, Mittel Wüste, Schwer Dschungel, ohne Stufen das Dorf. Jedes Quiz ist ein Hotspot am Weg, die
   eigene Figur läuft hin. Bis 5 Quizze gilt die Nahansicht, bis 12 die Weitansicht, darüber gibt es mehrere Karten. Die Hotspots verteilen sich bei jeder Anzahl
   gleichmäßig: jeder bekommt ein gleich langes Stück des Weges (`setRoute`, Wege und Verteilung in `public/map-routes.js`). Handys und
   hochkante Tablets zeigen dieselben Schilder als Liste, alle Quizze untereinander. Die Kopfzeile bleibt dort einzeilig, die Stufen klappen aus einem Knopf auf (`.gm-lvb`, `.gm-nav`). Oben stehen die Punkte je Stufe und die Gesamtpunkte wie in der Tabelle
   am Beamer; ein Tipp darauf zeigt die Zusammensetzung und die eigene Tabelle (erste fünf Plätze und direkte Nachbarn, nie alle). Medaillen: Bronze ab 50 %, Silber ab 75 %, Gold ab 90 %. Nach einem
   besseren Ergebnis zählen Kreis, Stufe und Gesamtpunkte animiert hoch. Bilder: `public/img/landkarte-<Land>-{nah,weit,klein}.webp` und
   `landkarte-comic-…`, `landkarte-papier-…`, `landkarte-filz-…`, `landkarte-nacht-…`, `landkarte-sanft-…`, `landkarte-tafel-…`, `landkarte-heft-…`, `landkarte-pinnwand-…`, `landkarte-pop-…` (auch für „Standard“), `landkarte-formen-…` (auch für „Prisma“), `landkarte-magazin-…` (auch für „Klar“) ebenso, `landkarte-pixel-<Land>-{nah,weit}.webp` (480 × 270, verlustfrei, ein Bildpunkt = 4 px; Hintergrund „Abenteuer“ mit den Nachtbildern `landkarte-pixelnacht-…`). Wege je Design: `ROUTES`;
   wer eines austauscht, misst den Weg in `map-routes.js` neu. Prüfen: `node test/league-browser.js --only=karte [--map=legende,pixel,pixel-abenteuer,comic,papier,filz,nacht,sanft,tafel,heft,pinnwand,pop,formen,magazin,klar,campus,standard]`.
   **Wortwahl:** In den Texten des Tabellen-Spiels heißt es „trainieren“, nicht „spielen“ (der Name bleibt).
5. **Auswertung** (Taste `A`): je Spieler und Quiz/Stufe der Bestwert, z. B. „30/41“, mit Balken, erreichten Prozent und Anzahl der Versuche (Form und Farben folgen dem Design, Verbesserungen wachsen sichtbar);
   bei Ergebnissen aus leichteren Stufen steht, zu wie viel Prozent sie zählen. Klick auf eine Zeile zeigt Details (dort auch
   „Entfernen“). **Excel-Export** mit einem Blatt pro Tabelle.
6. **Teilnehmende** (Klick auf die Anzahl unten rechts oder Taste `P`): Seitenmenü im Design des Spiels mit Stufe, Platz, Punkten und Fortschritt;
   ein Klick auf den Namen zeigt Details, ✕ entfernt die Person nach Rückfrage. **Ereignisse** (Knopf unten oder Taste `E`) listet daneben die letzten Ergebnisse, Einstiege und Aufstiege. Neue Ergebnisse meldet unten kurz ein Schild mit Name, Quiz und Zuwachs („+50 Punkte“).

**Regeln erklären:** Das „?“ über den Tabellen startet ein Tutorial zu Tabellen, Aufstieg und Punkteregel
(`leagueplay` in `public/tutorials.js`). Es richtet sich an alle, die mitspielen, und passt zum Vorführen am Beamer.

Nur der Beamer ist live verbunden; die Schülergeräte senden nur beim Abschicken. Läuft die Zeit ab, zählen fertige
Versuche, angefangene nicht. Die Auswertung bleibt danach standardmäßig 2 Tage abrufbar (je Organisation einstellbar), Host und Mitspielende sehen eine Warnung mit dem Löschzeitpunkt (**⋯ → Weiter trainieren** öffnet das Spiel
wieder) und wird dann samt Namen gelöscht (`keep` am Spiel, `endLeague` in `league.js`). Grenzen: 5 laufende Tabellen-Spiele pro Lehrkraft, 500 Spieler,
30 Quizze. Daten: `data/leagues.json`, beendete Spiele in
`data/leagues-ended.json`.

**Lernheft** (Schalter im Ablauf oder ⋯, Standard: aus; je Organisation abschaltbar unter Verwaltung → Organisationen → Datenschutz): Falsch, teilweise oder nicht rechtzeitig beantwortete Fragen stehen je Person als „offen“ im Heft, eine spätere richtige Antwort streicht sie. Punkte und Tabelle ändern sich nicht.
Mitspielende sehen nur ihr eigenes Heft (Auswahl, Ergebnis, Reiter **Fehler** im Endstand; Lösungen erst nach dem Ende). Der Host schaltet in der Auswertung zwischen **Ergebnisse** und **Lernheft** um: **Übersicht** (Rangliste ohne Namen, häufigste mögliche Fehlvorstellungen) und **Einzelansicht** je Person. Ein Klick auf eine Person zeigt ihr Heft auch in den Tabellen, Lösungen zugeklappt. Excel enthält nur die Anzahl.
Gespeichert wird je offener Frage bei Multiple Choice auch die zuletzt gewählte falsche Antwort, bis die Frage richtig ist.
Gespeichert werden je Frage nur offen/verbessert und die Fehlversuche (`book` in `league.js`), nie die Antwort. Ausgeschaltet wird nichts erhoben, Ausschalten löscht sofort alles, sonst endet es mit dem Spiel. Text dazu in `public/datenschutz.html`.

**Lernheft in Sitzungen** (live, eigenes Tempo, Teams; Schalter in den Startoptionen, Standard: aus): Am Ende sieht jede Person ihre falschen und nicht beantworteten Quizfragen mit Lösung und eigenen möglichen Fehlvorstellungen. Der Host sieht über **Lernheft** (⋯ oder nach dem Ende in der Leiste) die Übersicht und die Einzelansicht, in der Teilnehmendenliste das Heft einer Person. Live zählt eine Frage erst nach der Auflösung. Die Übersicht (`public/error-host.js`, auch im Tabellen-Spiel und bei gespeicherten Ergebnissen) beginnt mit **Noch behandeln**: häufigste Fehlvorstellung oder häufigster Fehler, Anteil, für wen es sich lohnt (ab 50 % mit allen, ab 20 % in einer Gruppe, sonst einzeln) und eine Frage zum Einstieg. Daneben stehen die Fehlvorstellungen als Balken, häufigste zuerst, in den Formen des Designs (`--v-…`, `--b-…` in `style.css`).
Es wird nichts Zusätzliches gespeichert, die Auswertung nutzt die Antworten der laufenden Sitzung. In den gespeicherten Ergebnissen bleibt nur die Rangliste ohne Namen (Übersicht der Sitzungen, Excel-Blatt „Lernheft“). Auswertung: [`error-book.js`](error-book.js), Ansicht: [`public/error-host.js`](public/error-host.js).

**Didaktik je Frage** (Editor → Abschnitt **Didaktik**, nur für die Lehrkraft): Zweck, was die Antworten zeigen und mögliche Fehlvorstellungen, bei Multiple Choice und Wahr/Falsch höchstens eine je falscher Antwort (leer, wenn keine passt). Lückentext, Zuordnen, Gruppieren, Reihenfolge und Schätzen haben höchstens **eine** je Aufgabe mit einem Zeichen, an dem sie in der Antwort zu erkennen ist (`sign`, z. B. `1 → Mond`, `Wal → Fisch`, `10–20`; `public/slip-signs.js`). Alle anderen Fehler zählen dort nur als Fehler, ohne Vermutung. **Sammlung der Fehlvorstellungen** je Präsentation (Buch-Symbol über der Folienliste, Seite **Didaktik & Fehlvorstellungen**, dort auch Zweck, Erkenntnisse und zugeordnete Fehlvorstellungen aller Fragen mit Punkten): jede ein Satz mit Quelle, Umbenennen gilt für alle Fragen, die sie nutzen. Zugeordnet wird mit einer Auswahlliste je falscher Antwort, in der Frage oder im Fenster; „Neue Fehlvorstellung …“ legt eine an. Die KI erstellt das zu jeder Aufgabe mit Punkten aus der fachdidaktischen Recherche (Felder `aim`, `insights`, `misconceptions`, siehe SCHEMA.md). Fehlvorstellungen der KI müssen fachdidaktisch belegt sein: Ohne `source` entfernt QuizE sie (`sourcedOnly` in `ki.js`, beim Einfügen `aiSourced`). Ob die Quelle stimmt, prüft die Lehrkraft. Zweck und Aspekte kommen nie auf die Geräte der Teilnehmenden, eigene mögliche Fehlvorstellungen nur mit Lernheft und erst am Ende.

**Neue Aufgaben mit KI** (Lernheft, Übersicht und Einzelansicht, ab einer Person): übergibt Fehlvorstellungen, schwache Kompetenzen und Fehler ohne Namen an „Mit KI erstellen“. Mit KI-Zugang entstehen die Aufgaben direkt dort, sonst über den kopierten Auftrag. Fehlvorstellungen kommen im Wortlaut und mit Quelle zurück (`aiKnown` in `public/teacher.js`), damit das nächste Lernheft sie wiedererkennt. Ablauf und Datenschutz: `docs/KI-Betrieb.md`.

**Diagnose:** Das Lernheft zählt dieselbe Fehlvorstellung über alle Fragen zusammen. „Wahrscheinlich“ heißt: in mindestens 2 und mindestens der Hälfte der Fragen dazu gezeigt. Gezählt werden je Person nur Fragen, die sie beantwortet hat, im Tabellen-Spiel über alle Quizze und Stufen (Fundorte `where`, Kompetenzen je Stufe `steps`). Verbesserte Fragen zählen weder dafür noch dagegen, eine andere Schreibweise desselben Satzes zählt mit. Ein Hinweis erscheint ab einem Drittel der Fragen dazu, sonst wäre er bei vielen Fragen meist Zufall. Im eigenen Heft und in der Einzelansicht stehen die Fragen bei ihrer Fehlvorstellung (`errFocus` in `public/shared.js`), alle übrigen zugeklappt darunter. Wahr/Falsch, zwei Gruppen, zwei Lücken und Reihenfolge trifft man oft zufällig: Kommen die Treffer nur daraus, braucht es 3. `test/diagnosis.js` prüft das mit simulierten Lerngruppen: Ein einzelner Treffer stimmt dort in 49 bis 71 % der Fälle, der wahrscheinliche Hinweis bei 2 bis 4 Fragen in 88 bis 96 %; gefunden werden mit 2 Fragen 63 %, mit 3 Fragen 86 %. Bei den anderen Aufgabentypen stimmt „wahrscheinlich“ in 86 bis 99 % der Fälle, gemischt mit Multiple Choice in 90 bis 98 %. Das sind Modellannahmen, keine Messung an echten Gruppen. Über **Neue Aufgaben mit KI** geht die Zusammenfassung ohne Namen in den KI-Auftrag.

**Quiz abbrechen:** Über dem laufenden Quiz steht keine Leiste. Heraus geht es über das Menü am Namen (**Quiz abbrechen** mit Rückfrage), in der Auswahl steht dort **Sitzung verlassen**.

**Endstand am Gerät:** Oben stehen Platz (runder Ring: innen der Platz, außen der Anteil an den möglichen Punkten, ebenso in jeder Zeile) und Punkte mit **Neuer Code**, darunter (auch im Querformat, nie daneben) wechselt ein Umschalter zwischen **Tabelle** und **Quizze** (Bestwerte), auch per Wischen.
Alles passt auf einen Bildschirm, nur die Listen scrollen. Ein Tipp auf „Wird am … gelöscht“ erklärt die Frist und bietet **Vom Gerät entfernen** (`lgEnded` in `public/league.js`).

**Wieder einsteigen:** Jedes Gerät merkt sich seine Tabellen-Spiele und laufenden Sitzungen (`ms:games`: Code, Titel, Fristen, zufällige
Zugangsdaten, kein Name) und zeigt sie auf der Beitrittsseite als Karte in der Farbe der Sitzung, mit Avatar, Name und bei
Tabellen-Spielen Platz und Punkten (`lgCard` in `public/league.js`): die neueste laufende über der Code-Eingabe, der Rest darunter.
Läuft das Spiel mit Lernlandkarten, zeigt sie die Landschaft des Designs. Wer den Code noch einmal eingibt, macht als dieselbe Person
weiter oder tritt als andere bei. Sitzungen verschwinden mit ihrem Ende, spätestens nach 2 Tagen. „Vom Gerät entfernen“ löscht nur den Eintrag. Ist der Server beim Laden nicht erreichbar,
bleibt der Zugang erhalten und die Seite versucht es von selbst erneut (gilt für alle Sitzungen). Nach dem Ende löscht der Server
Einzelantworten sofort, den Verlauf der Durchläufe nach 24 h; ab dann sehen Mitspielende nur noch die eigene Zeile. In der App
hat jedes Profil seine eigenen Spiele. Prüfen: `node test/league-keep-browser.js`.

## Minispiele im Live-Quiz

Zufällige Spielrunden schaltet **Sitzung starten → Minispiele** ein. Die Einstellung ist zunächst aus und wird wie
die anderen Startoptionen gespeichert. Nur die Quizfragen der gewählten Stufe zählen. Je fünf Quizfragen ist
höchstens ein zufälliges Minispiel möglich, abgerundet: bei 12 Fragen zwei, bei 7 eines, unter fünf keines. Wann es kommt,
entscheidet das Los, nicht jeder Fünferblock. Selbst gestartete und abgebrochene
Runden zählen mit, von Hand starten geht aber immer.

Beim Weitergehen nach einer aufgelösten Aufgabe steigt die Chance von rund 2 % zu Beginn
auf 54 % bei der letzten Aufgabe. Jede Aufgabe bekommt nur einen Versuch, auch beim Zurückblättern.
Eine Runde ist nicht garantiert. Bei der Auswahl **Zufall** läuft sie so ab:
Das Schild **Minispiel** kündigt eines der 15 Spiele an. Alle spielen auf
ihren Geräten, der Beamer zeigt die Live-Wertung. Bestehende Quizteams spielen zusammen.
Die Wertung bleibt auch im 3D-Modus stehen, bis der Host **Weiter** wählt. Abbrechen führt zur
bisherigen Frage zurück. Ist **Rangliste nach jeder Frage** eingeschaltet, erscheint nach jeder
beendeten Runde statt der Tabelle des Spiels direkt die Rangliste, auch nach selbst gestarteten Minispielen: kurz der alte
Stand, dann kommen die Bonuspunkte dazu, währenddessen wechseln die Plätze (`straightToBoard` in `server.js`, `TALLY_GAME`
in `public/shared.js`). Auf den Geräten steht solange das eigene Spielergebnis.
Diese Rangliste steht nur vorne: Nach einer Frage bleibt auf den Geräten „Richtig“ oder „Falsch“ (bei Wahr/Falsch „Daneben“ und „Die richtige Antwort ist: …“, damit „Falsch“ nicht zweimal etwas anderes meint) stehen, bis alle zusammen
zur nächsten Folie gehen (`boardFrontOnly` in `server.js`). Die Siegerehrung am Ende sehen weiterhin alle.
Nach der letzten Frage folgt direkt die Siegerehrung.

**Ohne Präsentation:** In der Übersicht **＋ → Minispiel starten** wählen, Spielfeld und Wertung einstellen
und ein Spiel antippen. Danach öffnet sich der Warteraum mit QR-Code. **Minispiel starten** (→) beginnt die
Runde, danach geht es zurück in den Warteraum: noch einmal spielen oder unter **Werkzeuge → Anderes Minispiel**
wechseln. Diese Sitzungen erscheinen nicht in den Ergebnissen.
Ampelstart, Klangfolge, Licht aus und Sternpfad laufen dabei immer auf den eigenen Geräten. Nach den drei
Rätseln zeigt **Rangliste** die Punkte, dann führt **Zum Warteraum** zurück. API: `game: { kind, local, teams }` statt
`surveyId` bei `POST /api/sessions`.

In der unteren Leiste öffnet die Lehrkraft über **Werkzeuge → Minispiel starten**
die Spielauswahl. Jede Kachel zeigt eine kurze animierte Vorschau; 📱 heißt: läuft
immer auf den Handys, 👑: Spiel mit Spielleitung (siehe unten). Ampelstart, Klangfolge, Licht aus und Sternpfad kommen als zusätzliche Aufgabe hinter die
aktuelle Folie (nur in dieser Sitzung) und zählen wie eine Quizfrage bis zu 10 Punkte; danach geht die
Präsentation weiter. Solange ein Video-Quiz läuft, sind sie nicht verfügbar. Bei den übrigen 15 Spielen kann die Lehrkraft bei einer offenen Frage das Schließen und Auswerten
vor dem Start bestätigen. Das funktioniert in 2D und 3D mit Einzelwertung oder konkurrierenden
Teams. Im eigenen Tempo, bei gemeinsamer Klassenwertung und im Tabellen-Spiel gibt es keine Spielrunde.
Alle beim Start verbundenen Geräte bekommen eine Nummer und die passenden Tasten.
Unter **Spielfeld** stehen zwei Ansichten zur Auswahl. Auf dem Beamer bleiben die
Spielfelder an festen Plätzen. Gold umrandete Felder führen.
Beim Spielen auf dem Handy sieht jede Person nur das eigene Spielfeld. Der Beamer
zeigt die acht Führenden mit ihren Fortschrittsbalken. Am Ende erscheint die gesamte Rangliste.

Unter **Wertung** lässt sich einzeln, in den bestehenden Quizteams oder in zwei bis sechs
neu ausgelosten Teams spielen. Die Auslosung gilt nur für die Runde. Der Durchschnitt
der Treffer (beim Kopfrechnen und im Drehwerk: der Punkte) pro Teammitglied entscheidet über den Teamsieg. Bei Gleichstand gewinnen
alle Erstplatzierten mit mindestens einem Treffer. Der Quizbonus bleibt individuell.

Vor der Runde zeigt der Beamer sechs Sekunden lang ein bebildertes Beispiel.
Danach zählt er von drei herunter. Die Spielzeit beginnt erst bei „Los!“.
Nach dem Spiel erscheinen der Glückwunsch und anschließend die Wertung.
Jedes Spiel hat eine eigene, lokal erzeugte Musik und eigene Trefferklänge.
Die Schalter im Spiel steuern Musik und Stummschaltung am Beamer.
Zum Ausprobieren ohne Server lässt sich `test/arcade.html` im Browser öffnen.

* **Drehwerk** – in 60 Sekunden Felder lückenlos mit Teilen füllen. Es beginnt mit zwei Feldern aus
  2 Teilen, dann kommen zwei aus 3, zwei aus 4 und so weiter bis 6 Teile. Ein gelöstes Feld zählt so
  viele Punkte, wie es Teile hat. Jede Runde zählt für sich und ohne Obergrenze. Antippen dreht ein
  Teil, in der Ablage und auf dem Feld. Passt ein Teil an der abgelegten Stelle nicht, bleibt es dort
  liegen und rastet beim Weiterdrehen ein. **↻ Drehen** dreht das gewählte Teil. Beim Ziehen geht das
  auch mit einem zweiten Finger, am Computer mit Mausrad oder R. **⟲ Neu** leert das aktuelle Feld.
* **1×1-Sprint** – in 30 Sekunden möglichst viele Aufgaben des kleinen Einmaleins lösen.
  Alle bekommen dieselbe zufällige Reihenfolge und wählen im eigenen Tempo aus drei Ergebnissen.
  Bei einem Fehler erscheint kurz die richtige Lösung.
* **Zahlenblitz** – in 20 Sekunden möglichst oft die größere von zwei Rechnungen erkennen.
  Die Aufgaben nutzen Plus und Minus im Zahlenraum bis 20.
* **Wolkenlauf** – in 30 Sekunden möglichst oft auf die goldene Wolke springen. Je 5 erreichte Wolken
  gibt es 1 Punkt. Platz 1 bekommt zusätzlich 2 Punkte und 1 Punkt je angefangene 2 Wolken Vorsprung
  auf die nächstniedrigere Höhe (gezählt bis 20 Wolken). Beispiel: 60, 58 und 40 Wolken ergeben 15, 11
  und 8 Punkte. Ab etwa 300 Quizpunkten wachsen alle Beträge mit (Faktor Quizpunkte ÷ 200, gerundet).
  Jede Runde zählt für sich.
* **Perlentaucher** – einmal pro Welle tippen, wenn die Perle im Ring ist. Ziel sind 25 Fänge.
* **Sternenflug** – für jeden der 25 Sterne eine Spur von 1 bis 3 wählen, auch für die Mitte.

Auf dem eigenen Gerät liegen die Tasten in jeder Ausrichtung unter dem Spielfeld. Jede gibt es nur einmal: Rechnungen und Ergebnisse stehen auf den Tasten, das Spielfeld zeigt keine Nummern
und Pfeile (`g.pad` in `arcade-tile.js`). Bei Wolkenlauf, Perlentaucher und Sternenflug zählt auch ein Tipp aufs Spielfeld.

Während der Beamer die Anleitung zeigt, steht auf jedem Gerät eine Startkarte mit Spiel, Nummer, Name und Team; wer nur zuschaut, behält sie. Schild, Startkarte, Countdown,
Funken nach Treffern und die Bewegungen stehen in `ArcadeFx` (`shared.js`) und im Block „Minispiele · Bewegung“ (`style.css`). Bei „Weniger Bewegung“ bleiben die Inhalte, die Animationen entfallen.

### Team gegen Team

In **Tauziehen**, **Drachenboot** und **Ballonfahrt** treten immer zwei, drei oder vier Teams gegeneinander an. Der Beamer zeigt das
animierte Spielfeld mit den Figuren der Klasse, die Handys sind die Tasten. Unter **Team gegen Team** stellst du beim Start ein, wie viele
Teams QuizE auslost; in einem Quiz mit Teams lassen sich stattdessen die Quizteams übernehmen. Vor einer Spielpause steht dieselbe
Auswahl neben „Spiel starten“. Im Einzelmodus gelten die ausgelosten Teams nur für das Minispiel, danach spielt wieder jede Person für sich.
Bis zum Start leuchtet jedes Handy und Tablet ganz in der Teamfarbe, damit sich die Teams finden; während des Spiels bleibt ein farbiger Rahmen. Ohne Auswahl richtet sich die Zahl nach der Gruppe: zwei Teams, ab 6 Personen drei, ab 12 vier.

* **Tauziehen** – so schnell tippen wie möglich, drei Runden zu höchstens 12 Sekunden. Wer den Ring über die eigene Linie zieht, gewinnt
  die Runde, sonst liegt am Ende das Team vorn, zu dem der Ring weiter gerutscht ist. Bei drei und vier Teams laufen die Taue in der Mitte
  zusammen. Zu viert wechseln die Gegenüber, sodass jedes Team einmal direkt gegen jedes andere zieht.
* **Drachenboot** – genau im Takt der Trommel tippen, zwei Rennen zu 20 Sekunden. Auf dem Handy schließt sich dazu ein Ring. Je genauer der
  Schlag, desto weiter fährt das Boot. Treffen mindestens drei Viertel des Teams denselben Schlag, gibt es extra Schub („Im Takt!“). Das
  Tempo steigt. Musik läuft hier nicht, damit die Trommel gut zu hören ist.
* **Ballonfahrt** – gemeinsam steuern, zwei Flüge zu 20 Sekunden. Halten heizt, Loslassen lässt sinken; je mehr aus dem Team halten, desto
  schneller steigt der Ballon. Jeder Stern zählt 1, eine Gewitterwolke kostet 1. Alle Teams fliegen dieselbe Strecke.

In jeder Runde bekommen alle im besten Team 3 Punkte. Bei drei oder vier Teams gibt es für Platz 2 noch 2 Punkte, sonst 1 Punkt; ein Team,
das nichts geschafft hat, bekommt keinen. Die Punkte zählen direkt als Quizpunkte. Überall zählt der Durchschnitt der verbundenen
Personen, daher haben kleine und große Teams dieselben Chancen: Beim
Tauziehen zieht zum Beispiel in einem Dreierteam gegen ein Fünferteam jeder Tipp 1,7-mal so stark. Der Beamer zeigt den Ausgleich unter
dem Teamnamen („3 Pers. · Zug ×1,7“), das Handy vor jeder Runde. Er passt sich an, wenn jemand die Verbindung verliert. Mehr als zwölf Tipps pro Sekunde und Person zählen nicht. Wer allein ist
oder im Training spielt, tritt gegen die Automatik an.

Regeln und Fristen stehen in `public/team-rules.js`, die Anzeige in `public/team-play.js`. Der Server rechnet und schickt dem Beamer zehn
Zwischenstände pro Sekunde. Prüfung: `node test/teams.js`, im Browser `node test/teams-browser.js [--all] [--shots=ORDNER]`.

### Spiele mit Spielleitung (👑)

In **Ampelstart mit Spielleitung**, **Ochs am Berg**, **Hütchenspiel**, **Kommando!**, **Lava-Inseln** und **Pizza-Panik** lost QuizE vor jeder Runde eine Spielleitung aus. Sie löst
auf dem Handy etwas aus, die anderen reagieren darauf. Niemand leitet zweimal, bevor alle dran waren. Gespielt werden 3 oder
5 Runden (Auswahl **Runden bei 👑**, API: `rounds`; in Spielpausen und Zufallsrunden 3), erst dann steht der Sieger fest.

Jede Runde bringt bis zu 3 Punkte (Hütchenspiel: 5, Ochs am Berg: 5 + 2), sie zählen direkt als Quizpunkte. Damit die Spielleitung keinen Nachteil hat, wählt sie zu
Beginn der Runde eine **Vertrauensperson** und bekommt dieselben Punkte wie sie. Wen sie gewählt hat, zeigt erst das Rundenergebnis.

* **Ampelstart mit Spielleitung** – die Spielleitung schaltet auf Grün und darf einmal mit Gelb antäuschen. Wer vorher tippt, hat einen Fehlstart.
  Das schnellste Drittel bekommt 3 Punkte, die übrigen 2.
* **Ochs am Berg** – Knopf halten zum Laufen. Der Ochse schaut weg, dreht sich halb um und schaut dann hin. Wen er laufen sieht, der muss
  ein Stück zurück. Halb gedreht bleibt er höchstens 3 Sekunden: Die Spielleitung tippt noch einmal, wenn er hinschauen soll, sonst schaut er
  von selbst. Leitet die Automatik, ist der Moment zufällig (0,6 bis 3 s). Danach schaut er mindestens 1 Sekunde weg. Die erste Person im Ziel
  beendet die Runde. Je 20 % der Strecke gibt es 1 Punkt (höchstens 5), für den Sieg 2 dazu. Ohne Zieleinlauf endet die Runde nach etwa
  35 Sekunden. Die Frist kennt nur das Gerät der Spielleitung.
* **Hütchenspiel** – zwei Perlen, drei Hütchen. Die Spielleitung legt die Perlen, alle sehen kurz, wo sie liegen. Dann vertauscht sie
  die Hütchen live und darf einmal antäuschen. Jede Runde wird öfter und schneller getauscht (`SWAPS`, `PACE`). Danach tippt jede
  Person auf ein Hütchen: Liegt dort eine Perle, gibt es 5 Punkte, egal wie schnell. Macht die Spielleitung beim Mischen eine Pause,
  mischt die Automatik weiter, bis sie selbst wieder tippt.
* **Kommando!** – drei Befehle je Runde, mindestens einer ist echt. Nur mit „Kommando!“ zählt der Tipp, sonst heißt es stillhalten.
  Je richtigem Befehl 1 Punkt. Wer nie tippt, bekommt keinen.
* **Lava-Inseln** – die Spielleitung versenkt heimlich eine Insel. Nach einer ersten Zählung dürfen alle wechseln. Die sichere Insel mit weniger Leuten bringt 3 Punkte, die andere 1. Bei Gleichstand gibt es je 2 Punkte.
* **Pizza-Panik** – die Spielleitung wählt den Belag. Wer die drei passenden Zutaten ohne Fehlgriff antippt, erhält einen Punkt. Für die drei Bestellungen bleiben jeweils 3,8, 3 und 2,3 Sekunden.

**Automatik als Sicherung:** Jede Aufgabe der Spielleitung hat eine Frist mit Restzeit auf dem Handy: Vertrauensperson 8 s, Ampel und
Ochse 5 s, Perlen legen 6 s, Kommando 4 s. Danach löst der Server selbst aus, zu einem zufälligen Zeitpunkt oder mit einer
zufälligen Wahl. Ist ihr Gerät nicht mehr verbunden, geschieht das schon nach gut einer Sekunde. Geht die Vertrauensperson, lost er eine
andere aus. Beim Ampelstart können sich schon zwei Personen an der Ampel abwechseln und gemeinsam Punkte sammeln. Sind weniger als drei Personen (beim Ampelstart zwei) verbunden, leitet von Anfang an die Automatik und alle spielen mit.

Regeln und Fristen stehen in `public/leader-rules.js`, die Anzeige in `public/leader.js`. Der Server filtert, was ein Gerät wissen
darf: Die Vertrauensperson kennt bis zum Ergebnis nur die Spielleitung. Welches Hütchen leer ist, schickt er nur beim Zeigen und im Ergebnis. Prüfung: `node test/leader.js`.

In Wolkenlauf, Perlentaucher und Sternenflug spielt jede Person mit ihrer Emoji-Figur aus dem 2D-Modus (Arme in
ihrer Farbe, im Teamspiel in Teamfarbe), auf dem Beamer und auf dem Handy; beim Ampelstart sitzt sie am Steuer. Wer
keine gewählt hat, bekommt die Emoji-Figur zum Namen. Mit 3D-Figur sowie in Vorschau und Beispiel bleibt die neutrale
Spielfigur.

Perlentaucher und Sternenflug dauern je 30 Sekunden. Die ersten 14 Wellen werden von 2,8 auf
0,64 Sekunden kürzer, dann folgen 11 schnelle mit 0,6 bis 0,48 Sekunden.

Beim Kopfrechnen (**1×1-Sprint** und **Zahlenblitz**) gibt es je richtiger Aufgabe einen Quizpunkt,
je falscher wird einer abgezogen. Eine Runde bringt nie weniger als 0 Punkte. Jede Runde zählt für sich
und ohne Obergrenze. Nach diesen Punkten richten sich auch Platz und Teamsieg.

Für Perlentaucher und Sternenflug gilt: Der Server rundet 10 % der maximalen Quizpunkte multipliziert mit dem erreichten Zielanteil
auf ganze Punkte. Bei 200 Quizpunkten ergeben 15 von 25 Sternen also 12 Bonuspunkte.
Über alle Runden zählt pro Person das beste Ergebnis. Eine Verbesserung auf 25 Sterne
bringt weitere 8 Punkte. Abgebrochene Runden zählen nicht.

Ohne **Rangliste nach jeder Frage** (und nach der letzten Frage) folgt auf ein Minispiel seine eigene Tabelle. Sie steht im Design der Präsentation auf der Bühne: Die Punkte zählen hoch, dann
rücken die Zeilen auf ihre Plätze. Unten liegt dieselbe Leiste wie sonst; → oder ein Klick auf die Bühne führt weiter
(Prüfen: `node test/arcade-end-browser.js`). Sie zeigt nur die Punkte aus diesem Spiel. Die Gesamtpunkte stehen in der
Rangliste: Sie startet mit dem alten Stand, zählt den Zugewinn sichtbar dazu und ordnet dann die Plätze neu.
Auf den Geräten verkleinert `fitArcadeResult` (`public/student.js`) das eigene Ergebnis, bis es ohne Scrollen passt.

Danach steht die Erklärung, bis der Host den Countdown startet: **Spiel starten** unter der Erklärung, in der unteren Leiste oder in der Fernbedienung, sonst →, Leertaste oder Enter
(`arcadeGo`, `beginArcade` in `server.js`). Das gilt für ausgeloste und selbst gestartete Runden. Die Oberfläche verlangt es beim Start der Sitzung mit `arcadeWait: true`.
Ohne diese Angabe (ältere Apps) beginnt der Countdown nach sechs Sekunden von selbst.

Vor einem zufälligen Minispiel liegt 2,4 s lang die Ansage „Minispiel“ durchsichtig über der Frage (`ArcadeFx.sign`). Danach öffnet sich
aus dem Symbol ein Kreis zum Spiel (`ArcadeFx.reveal`). Prüfen: `node test/arcade-sign-browser.js`.

## Bedienung

**Tutorials:** Das **?** oben neben dem Konto erklärt die offene Ansicht Schritt für Schritt: Übersicht, Sitzungen,
Gruppenordner, Organisationen, Editor und die Dialoge (dort steht ein eigenes **?**). Ein Element wird hervorgehoben, der Rest
abgedunkelt; weiter mit Klick oder `←`/`→`, beenden mit `Esc`. Die Touren ändern keine Daten. Ohne Konto (**Lokal**, auch in der App) gelten dieselben
Touren mit eigenen Texten (`local` in `public/tutorials.js`), dazu eine für das Abgeben.

**Editor:** Live-Vorschau **🖥 Presenter** (Beamer), **Tablet** (Querformat, echtes Maß 1024 × 768 verkleinert) oder
**📱 Smartphone** (390 × 844). Tablet und Smartphone zeigen die **echte Teilnehmer-Seite** im Design und in der Farbe der
Umfrage (eingebettet als `/?preview`, Stand per postMessage) – genau so, wie es die Klasse sieht
(das Tablet immer mit der vollen Folie). Antworten lassen sich
dort ausprobieren (z. B. „Eingeloggt!“ nach einer Quizantwort); gesendet oder gespeichert wird dabei nichts. Folien per Drag & Drop sortieren (Folien nehmen ihre Fragen
mit), automatisches Speichern, mehrzeilige Listen in ein Antwortfeld einfügen = mehrere Antworten.
Tastenkürzel: `Strg+Z`/`Strg+Y` Rückgängig/Wiederholen, `Strg+D` Duplizieren, `Strg+M` Hinzufügen
(dann `1`–`9` für den Typ), `Alt+↑/↓` verschieben, `↑/↓` Folie wählen, `Entf` löschen (mit „Rückgängig“),
`Strg+B`/`Strg+I` fett/kursiv, `Strg+S` speichern.

**Präsentation:** Pfeiltasten/Leertaste (auch Presenter-Fernbedienung), `F` Vollbild, `T` hell/dunkel,
`H` Ergebnisse verbergen, `L` Bestenliste, `Q` großer QR-Code, `P` Teilnehmende, `I` Bild groß/klein,
`R` Referentenansicht, `A` Aufgabe stellen, `Esc` Aufgabe groß → zurück zur Folie, `M` Ton aus/an, `Leertaste`/`K` Video Pause. Nach dem Ende gibt es die Ergebnisse als **PDF** (alle Ergebnisfolien genau wie auf dem Beamer, mit
Titelfolie samt Bild – falls die Präsentation damit beginnt –, Übersicht, Fragen aus der Klasse und Bestenliste) oder als **Excel-Datei** (.xlsx: Übersicht, alle Zahlen
mit Anteilen, Freitext-Antworten, Fragen aus der Klasse, Bestenliste). Zusammengefasste Ergebnisse (ohne Namen)
bleiben im Dashboard unter „Sitzungen“ – **standardmäßig 2 Tage** nach dem Ende (je Organisation einstellbar), danach löscht der Server sie
automatisch. PDF und Excel entstehen im Browser der Lehrkraft (`public/export.js`, ohne Bibliotheken); der
PDF-Export braucht einen aktuellen Browser (Chrome, Edge, Firefox, Safari).

## Sprachen

Die Oberfläche gibt es auf Deutsch, Englisch, Französisch (Anrede „vous“) und Spanisch (Spanien, Anrede „tú“). Welche erscheint, entscheidet sich in dieser Reihenfolge:

1. **Sprache der Präsentation:** Wählt man sie im Startdialog (Symbol oben, auch beim Tabellen-Spiel), gilt sie für Host und alle Teilnehmenden, auch vor der eigenen Wahl.
   Die Weltkugel (*Automatisch*, Standard) lässt es bei den folgenden Regeln. Nach der Sitzung gilt wieder die übliche Sprache (Cookie `qz_play`).
   Der lokale Test und die Host-Ansicht im lokalen Modus der App bleiben in der Sprache der Oberfläche.
2. **Eigene Wahl am Gerät:** oben rechts beim Beitreten und Anmelden (Flagge mit Kürzel), im Konto-Menü oder ohne Konto im Menü *Lokal*. Gilt 30 Tage (Cookie `qz_lang`), in der App dauerhaft.
3. **Organisation:** bei einem Sitzungscode die der Person, die gestartet hat, sonst die des angemeldeten Kontos. Einstellen unter
   *Verwaltung → Organisationen → Aussehen → Sprache*. Weicht sie von der Plattform ab, merkt sich das Gerät das Kürzel, bis der
   Browser schließt (Cookie `qz_org`). Bei Organisationen mit verschiedenen Sprachen gilt die der Plattform.
4. **Plattform:** Sprache der Standard-Organisation, sonst `language` in `config.json` (wählt man in `install.sh`; fehlt der Wert: Deutsch).

Nicht übersetzt werden eigene Inhalte, Datenschutz, Impressum, E-Mails, `admin.js` und die Startseite der App.

**Weitere Sprache:** `lang/<Kürzel>.json` nach dem Vorbild von `lang/en.json` anlegen (deutscher Text → Übersetzung). Sie erscheint
von selbst in jeder Auswahl. Die Flagge steht in `FLAGS` (`public/shared.js`), ohne Eintrag erscheint eine Weltkugel. Prüfen: `node test/lang.js`.

**Wahr/Falsch** wird immer deutsch gespeichert und verschickt; `tfWords()` in `shared.js` setzt beim Empfang die Wörter der Sprache des Geräts ein.

## Installation auf dem Server

QuizE läuft auf einem eigenen Server mit **Ubuntu, Debian oder Raspberry Pi OS** (64 Bit, mit systemd), egal ob direkt auf dem Rechner,
in einer VM oder auf einem VPS. Mehr als dieses Paket ist nicht nötig: Node.js und für HTTPS Caddy holt `install.sh` selbst, einen Datenbank-Dienst gibt es nicht.

1. **Für eine eigene Domain:** A-Record (bei IPv6 auch AAAA) auf die IP des Servers setzen und Port 80 und 443 öffnen
   (Firewall beim Anbieter, im eigenen Netz Portfreigabe im Router).
2. **Paket bauen** – auf dem eigenen Rechner im Projektordner: `npm run release`. Ergebnis ist der Ordner **`deploy/`** (nie mit `data/` oder `config.json`):
   - `ANLEITUNG.md`: aktuelle Installationsanleitung (Vorlage: `tools/deploy/ANLEITUNG.md`)
   - `upload.ps1`: hochladen und installieren von Windows aus, mit einem Befehl
   - `quize.tar.gz` und `quize/`: das Programm als Archiv und entpackt
   - `www/` und `QuizE-Website.zip`: die Website quize.net mit den Downloads dieser Version, entpackt und als ZIP (siehe `website/UPLOAD.md`)
   - `app/`: die QuizE-App in derselben Version, soweit eingerichtet (siehe `app/README.md`). Ohne App:
     `npm run release -- --no-app` bzw. `upload.ps1 -NoApp`. Die App wird nicht auf den Server geladen.
3. **Hochladen und installieren** von Windows aus (Benutzer mit `sudo` oder root):
   ```
   powershell -ExecutionPolicy Bypass -File deploy\upload.ps1 -Server <benutzer>@<server> -Domain quize.meine-schule.de
   ```
   Oder `quize.tar.gz` mit `scp` kopieren und auf dem Server:
   ```bash
   sudo mkdir -p /opt/quize
   sudo tar xzf quize.tar.gz -C /opt/quize && rm quize.tar.gz
   cd /opt/quize
   sudo bash install.sh --domain quize.meine-schule.de
   ```

Am Ende zeigt das Skript die Adresse und bei Ausgabe im Terminal den **Registrierungscode** für die Lehrkräfte. Bei umgeleiteter Ausgabe steht der Code nur in `config.json`. Schüler gehen auf `https://quize.meine-schule.de`,
Lehrkräfte auf `https://quize.meine-schule.de/teacher`.

Ohne `--domain` fragt `install.sh` beim ersten Mal, wie sich die Geräte verbinden sollen:

| Auswahl | Wofür | Option ohne Rückfrage |
| --- | --- | --- |
| **1 Eigene Domain** | Server oder VPS, der aus dem Internet erreichbar ist. Caddy holt das HTTPS-Zertifikat und erneuert es. KI-Connector möglich | `--https domain --domain quize.meine-schule.de` |
| **2 Kostenlose Adresse** `name.duckdns.org` | Server nur im Heim- oder Schulnetz, ohne Warnung auf den Geräten | `--https free --domain name.duckdns.org` und `DUCKDNS_TOKEN` |
| **3 Netz ohne Internet** | selbst-signiertes Zertifikat, jedes Gerät zeigt eine Warnung | `--https offline` |
| **4 Ohne HTTPS** | `http://<Server>:<Port>`, zum Ausprobieren oder hinter einem Webserver auf einem anderen Rechner | `--public` |

Bei **1** fragt das Skript nach der Domain (`meine-schule.de`) und dem Namen davor: Enter nimmt `quize.meine-schule.de`, mit `game` wird es `game.meine-schule.de`,
mit `-` nur `meine-schule.de`. Der DNS-Eintrag muss zur gewählten Adresse passen. Ohne Rückfrage: `--domain game.meine-schule.de`.

Läuft auf dem Server schon nginx, Apache oder ein eigener Caddy, entfällt die Frage: Bei nginx richtet `install.sh` die Domain ein
(HTTPS danach mit `certbot --nginx -d <domain>`), für die anderen liegen fertige Vorlagen in `webserver/`.

Das Skript fragt beim ersten Mal auch die Standardsprache und den Namen der Schule. Ohne Rückfragen: `--lang de --school "Goethe-Gymnasium"`.
Sprache später ändern: `sudo bash install.sh --lang en`. Alle Optionen: `bash install.sh --help`.

- **Port:** `install.sh` nimmt den Port, an den ein vorhandener nginx weiterleitet, sonst den bisherigen, sonst 3000. Ist er von einem
  anderen Programm belegt, wählt es den nächsten freien und passt Caddy bzw. nginx an. Fester Port: `--port 3005`.
- **Autostart:** QuizE läuft als Systemdienst `quize-<domain>` und startet nach einem Neustart oder Absturz von selbst.
- **Firewall:** Ist `ufw` aktiv, öffnet das Skript die nötigen Ports. Die Firewall beim Anbieter stellst du selbst ein.
- **Node.js:** Das Skript lädt die neueste Langzeitversion (Node 26) von nodejs.org, prüft die Prüfsumme und legt sie nur für QuizE in `.node/` ab.
  Jeder weitere Lauf frischt sie auf. Ein Node.js des Systems bleibt unverändert.
- **Automatische Systemupdates:** Bei der Erstinstallation spielt das Skript alle aktuellen Paketupdates ein und richtet `unattended-upgrades` ein. Danach kommen jede Nacht
  ab 3:00 Uhr alle Updates der laufenden Systemversion und von Caddy, nicht nur die für Sicherheit. Verlangt ein Update einen Neustart, startet der Server um 4:30 Uhr neu (Serverzeit).
  - Bestehende Server: einmal `sudo bash install.sh --system-updates on` (oder `--install`), vorher weist das Skript nur darauf hin. Abschalten: `--system-updates off`.
    Die Wahl steht als `systemUpdates` in `config.json`.
  - Node.js in `.node/` erneuert ein eigener Timer (`quize-node-….timer`) jede Nacht ab 2:30 Uhr innerhalb seiner Reihe (z. B. 26.x), mit geprüfter Prüfsumme. QuizE startet dann kurz neu.
    Antwortet es mit der neuen Fassung nicht, kommt die alte zurück und diese Fassung wird übersprungen. Protokoll: `journalctl -u 'quize-node-*'`. Eine neue Reihe holt erst `install.sh`.
  - Nicht dabei: der Wechsel auf die nächste Systemversion (z. B. Debian 13 → 14), andere fremde Paketquellen und QuizE selbst (Verwaltung → Update).
  - Von dir geänderte Einstellungsdateien bleiben bei Paketupdates erhalten, auch bei `apt upgrade` von Hand. Einstellungen: `/etc/apt/apt.conf.d/52quize-updates`,
    Protokoll: `/var/log/unattended-upgrades/`.
- **Ohne root-Rechte im Betrieb:** Gehört der Ordner root, legt das Skript den Benutzer `quize` an (keine Anmeldung möglich) und übergibt ihm den Ordner.
  Dafür braucht QuizE einen eigenen Ordner wie `/opt/quize`. Kann das Dienstkonto den Ordner oder Node.js nicht erreichen, bricht die Einrichtung ab. Konten verwalten:
  `sudo runuser -u quize -- .node/bin/node admin.js help` im QuizE-Ordner.
- **Frühere Installation mit PM2:** Der nächste Lauf stellt auf den Systemdienst um und entfernt den alten PM2-Prozess, sobald QuizE läuft.

#### Betrieb prüfen und Sicherungen wiederherstellen

Ohne gespeicherte Bindung oder ausdrückliche Freigabe lauscht QuizE auf `127.0.0.1`. Das gilt auch beim direkten Start mit Node.js.
Ein vorhandener Eintrag `host` in `config.json` oder die Variable `HOST` bleibt wirksam. Für einen Proxy auf demselben Rechner
`--local` verwenden. Bei bestehenden Installationen nach dem Softwareupdate im Wartungsfenster `sudo bash install.sh` erneut
ausführen, damit die Änderungen am Systemdienst greifen. Vorher sichern. Für `data` und `config.json` reguläre Pfade oder Mounts verwenden.
Der Installer setzt die Verzeichnisse unter data auf 700 und Dateien auf 600. Bei gemeinsam genutzten Datenträgern vorher prüfen,
ob weitere Dienste Zugriff benötigen. Direkte Starts und Container mit einem eigenen unprivilegierten Benutzer betreiben.

Auf einem Linux-System mit systemd im QuizE-Ordner unter dem Dienstkonto prüfen. Dienstnamen und Domain anpassen.

```bash
bash operations.sh check quize-quize.meine-schule.de quize.meine-schule.de
```

Der Befehl prüft den laufenden Prozess, die Dateirechte, TCP-Listener, HTTPS für `/api/info` und die Update-Timer der Standardinstallation.
`OFFEN` ergibt einen Fehlerstatus. Bei abweichendem Paketmanager, getrennter TLS-Terminierung oder eigener Updateverwaltung die
entsprechenden Punkte vor Ort abgleichen. Auch bei grüner Ausgabe Firewall für IPv4 und IPv6, Zertifikatserneuerung und
erfolgreiche Patchläufe prüfen. Bei lokalem Proxy keinen externen Zugriff auf den internen Port zulassen.
QuizE-Updates separat in der Verwaltung prüfen. Standardquelle ist `https://updates.quize.net/latest.json`.

**Verschlüsselte Sicherung** für die Standardpfade mit Bash, GNU tar, GNU Coreutils und GnuPG 2.2 oder neuer.
In einem geschützten Ordner außerhalb der Installation einmalig eine Schlüsseldatei mit einer zufälligen Zeile erzeugen.
Eine getrennte Kopie des Schlüssels sicher verwahren. Verlust des Schlüssels macht die Sicherung unbrauchbar.
Die folgenden Beispiele setzen voraus, dass das Sicherungskonto auf die angegebenen Verzeichnisse zugreifen kann.

```bash
(umask 077; set -C; openssl rand -hex 32 > /sicher/quize.key)
```

Für einen konsistenten Stand eine ruhende Kopie von `data/` und `config.json` verwenden, etwa einen gemeinsamen
Dateisystem-Snapshot nach dem Stoppen des Dienstes. Bei eigenen Pfaden die Kopie entsprechend anordnen.
Aus dem Ordner dieser Kopie regelmäßig sichern und das Archiv auf einen getrennten Datenträger übertragen.

```bash
bash /opt/quize/operations.sh backup "/backup/quize-$(date +%Y%m%d-%H%M%S).gpg" /sicher/quize.key
```

**Wiederherstellungsprobe** in einem privaten Arbeitsverzeichnis außerhalb der Installation und des Schlüsselordners.
Nur eigene vertrauenswürdige Archive verwenden. Genügend Platz für das entschlüsselte Archiv und den entpackten Inhalt vorsehen.

```bash
bash /opt/quize/operations.sh restore /backup/quize-DATUM-UHRZEIT.gpg /sicher/quize.key
```

Das Skript gibt ein neu erzeugtes Verzeichnis aus. Dort liegen die Daten im Klartext. Mit dem Snapshot vergleichen und
in einer isolierten Installation derselben Version ohne externen Mailversand die Konten und Präsentationen prüfen.
Für eine echte Rücksicherung den Dienst stoppen, den bisherigen Stand sichern, beide Pfade zusammen übernehmen,
Eigentümer und Rechte des Dienstkontos wiederherstellen und den Dienst starten. Wiederherstellungszeit protokollieren,
Testkopien anschließend entfernen und die Löschfrist für ältere Sicherungen festlegen.

**Webserver auf einem anderen Rechner** (z. B. vor der VM): mit `--public --port 3000 --domain quize.meine-schule.de` installieren und QuizE die Adresse dieses
Rechners nennen, sonst haben für QuizE alle Geräte dieselbe IP und Anmeldesperren treffen alle zugleich. Mit
`sudo systemctl edit quize-quize.meine-schule.de` eintragen, danach den Dienst neu starten:

```ini
[Service]
Environment=QUIZE_TRUSTED_PROXIES=192.0.2.10
```

Der Webserver leitet alles (auch `/.well-known/`) an `http://<VM>:3000` weiter, ohne Pufferung und mit `X-Forwarded-For` und
`X-Forwarded-Proto` (wie in `webserver/nginx.conf`). Port 3000 per Firewall nur für diesen Rechner öffnen.

### Fehlersuche

| Meldung | Lösung |
| --- | --- |
| `https://… noch nicht erreichbar` | Zeigt der DNS-Eintrag auf diesen Server? Sind Port 80 und 443 offen (Firewall des Anbieters, Portfreigabe im Router)? Ursache: `journalctl -u caddy -e` |
| `Die App antwortet nicht auf Port …` | Das Protokoll steht darüber, sonst `journalctl -u quize-<domain> -e` |
| 502 Bad Gateway | `sudo bash install.sh` erneut ausführen: startet die App und wählt bei Bedarf einen freien Port |
| `Node.js ließ sich nicht von nodejs.org laden` | Internetzugang prüfen oder Node.js 26 selbst installieren |
| `Das ist ein 32-Bit-System` | Die 64-Bit-Fassung des Systems installieren (Raspberry Pi Imager: „Raspberry Pi OS (64-bit)“) |
| Die KI (Claude, ChatGPT, Gemini) kann sich nicht verbinden | `sudo bash install.sh` ausführen und den Abschnitt „KI-Connector“ lesen. Ein eigener Webserver muss auch `/.well-known/` weiterleiten |
| `3D-Dateien fehlen in der App` | `public/` wurde nicht vollständig hochgeladen. Archiv erneut entpacken |

### HTTPS im Heim- oder Schulnetz (z. B. Raspberry Pi)

Für einen Server, der nur im eigenen Netz erreichbar ist, wählst du bei der Installation **2** (`free`) oder **3** (`offline`). Für die Einrichtung ist
einmal Internet nötig. Bei `free` fragt das Skript Name und Token von DuckDNS ab. **Updates** mit `sudo bash install.sh` fragen nichts. Haben sich Netz,
Adresse oder Zugangsdaten geändert, stellt dieser Aufruf alle Fragen erneut (Enter behält jeweils den bisherigen Wert):

```bash
sudo bash install.sh --install
```

| | `free` | `offline` |
| --- | --- | --- |
| Adresse | `https://<name>.duckdns.org` | `https://<IP>` oder `https://<Rechnername>.local` |
| Zertifikat | Let's Encrypt (DNS-Prüfung, keine Portfreigabe) | selbst-signiert, 825 Tage, wird nach gut zwei Jahren neu erzeugt |
| Warnung auf den Geräten | nein | ja; nach jedem neuen Zertifikat erneut |
| QuizE-App, Passkeys | ja | App nein, Passkeys nicht zu erwarten |
| Internet später | ab und zu zum Erneuern | nicht nötig |

- **Vorher für `free`:** Auf [duckdns.org](https://www.duckdns.org) den Namen anlegen. Den Token fragt das Skript ab;
  er liegt nur für root lesbar in `/etc/systemd/system/caddy.service.d/quize.conf`. Caddy bekommt das DuckDNS-Modul und ist danach
  von normalen Systemupdates ausgenommen (`apt-mark hold`). Mit automatischen Systemupdates erneuert `caddy-upgrade.timer` es jeden Sonntag, von Hand geht `sudo caddy upgrade`.
- **Feste IP** für den Server im Router einstellen. Ändert sie sich, `sudo bash install.sh` erneut ausführen.
- **Name wird nicht gefunden:** Viele Router verwerfen Antworten mit internen Adressen (FRITZ!Box: DNS-Rebind-Schutz, Ausnahme eintragen).
- **`offline`** verschlüsselt, weist aber die Echtheit des Servers nicht nach. Ohne Internet braucht ein Raspberry Pi eine
  Echtzeituhr, sonst kann die falsche Uhrzeit das Zertifikat ungültig machen.
- Der KI-Connector ist in beiden Fällen nicht nutzbar, weil die KI-Dienste den Server nicht erreichen.

Die Wahl steht als `httpsSetup` in `config.json` und gilt auch bei späteren Läufen.

## KI-Connector: Claude, ChatGPT, Gemini und andere (KI direkt verbinden)

Lehrkräfte können ihr QuizE-Konto mit ihrer KI verbinden. Danach legt die KI im Chat Präsentationen,
Quizze und Umfragen direkt an, mit Lehrplan-Recherche, Skizzen und Formeln (Anleitung aus [`ki.js`](ki.js)).
Das MCP-Werkzeug `search_images` sucht standardmäßig parallel bei Wikimedia Commons, The Met, Art Institute of Chicago,
Cleveland Museum of Art und Openverse. Mit `quelle` lassen sich `commons`, `met`, `artic`, `cleveland` und `openverse` einzeln abfragen.
Die Suchbegriffe gehen vom Server an die Anbieter. Keine sensiblen oder personenbezogenen Angaben eingeben.
Openverse ist ein Suchindex. Nur Treffer, die sich bei unterstützten Originalquellen mit passender Lizenz bestätigen lassen, werden übernommen.
Für den Import `imageUrl` verwenden, nie `preview`. Vor dem Download werden die Originalangaben erneut geprüft.
Die Museumssuche verwendet nur öffentliche Freigaben (CC0 oder Public Domain). Bei CC BY und CC BY-SA auf Commons werden
Urheber und Lizenzlink verlangt. Die Quellenangaben bleiben am jeweiligen Bild einschließlich Antwortbildern erhalten.
Bei Änderungen Bearbeitung angeben und ggf. Share-Alike beachten. Persönlichkeits-, Marken- und sonstige Drittrechte
sowie die Eignung des Motivs sind im konkreten Unterrichtskontext gesondert zu prüfen. Nach dem Anlegen meldet QuizE der KI Fragen, bei denen eine Grafik helfen könnte
(„Bild prüfen bei Element …“); ob sie eine ergänzt, entscheidet die KI. Von der KI neu angelegte Elemente
werden ohne Notizen gespeichert; Notizen, die die Lehrkraft selbst eingetragen hat, bleiben erhalten.
Technisch ist das ein MCP-Server mit OAuth-Anmeldung unter `https://quize.meine-schule.de/mcp`
([`mcp.js`](mcp.js)). Er unterstützt automatische Client-Registrierung (DCR) und Client-Steckbriefe (CIMD),
öffentliche Clients und solche mit Geheimnis sowie `offline_access` – damit klappt er mit Claude, ChatGPT,
Gemini und anderen KI-Apps, die MCP-Connectors mit OAuth unterstützen.

**Auf dem Server:** Nötig ist eine aus dem Internet erreichbare Domain mit HTTPS. Mit Caddy aus `install.sh` ist sonst nichts zu tun.
Ein eigener Webserver muss auch `/.well-known/` an QuizE weiterleiten (außer `/.well-known/acme-challenge`, falls er dort sein Zertifikat prüfen lässt).
`install.sh` prüft das und meldet „KI-Connector bereit“.

**Lehrkräfte:** Im Lehrer-Bereich zeigt **Konto-Menü → 🔌 KI verbinden** die Adresse und die Schritte für die gewählte KI.
Danach stimmt die Lehrkraft auf einer QuizE-Seite mit ihrem Konto zu.
Ist eine KI verbunden, weist **✨ Mit KI erstellen** oben darauf hin, direkt in ihrem Chat zu erstellen, mit Knopf zum Chat.
Was die KI anlegt, erscheint beim Zurückkehren von selbst in der Übersicht.

| KI | Wo hinzufügen | Wer kann es nutzen |
| --- | --- | --- |
| **Claude** | links *Anpassen (Customize) → Connectors → + → Benutzerdefinierten Connector hinzufügen*, dann *Verbinden* | alle Tarife (Free: ein eigener Connector). Team/Enterprise: eine Owner-Person fügt ihn unter *Organisationseinstellungen → Connectors* einmal für alle hinzu |
| **ChatGPT** | im Browser *Plugins → + → Add custom MCP server*, Authentifizierung *OAuth*, *Create as a plugin*; im Chat mit `@QuizE` | Anlegen/Ändern: Business, Enterprise, Edu (Admin richtet es für die Schule ein). Pro: nur lesen |
| **Gemini** | im Browser *Settings → Connected Apps → Custom apps → Add a custom app* | laut Google bisher nur private Konten (ab 18, USA, Englisch), keine Schul-/Workspace-Konten |
| **Gemini CLI** | `gemini mcp add --transport http quize https://quize.meine-schule.de/mcp`, dann in der CLI `/mcp auth quize` | jedes Google-Konto |
| **Andere** | in der App einen eigenen MCP-Server mit der Adresse `…/mcp` hinzufügen, Anmeldung *OAuth* | jede App, die MCP-Server über HTTPS mit OAuth unterstützt |

> ⚠️ **Gemini – bitte beachten**
> - **Nur private Google-Konten:** Eigene Apps gibt es laut Google bisher nur für private Konten (ab 18, USA, Sprache Englisch),
>   nicht für Schul- oder Workspace-Konten. Fehlt *Custom apps* in den Einstellungen, liegt es am Konto, nicht an QuizE.
> - **„Automatic registration with this server failed“:** bekannter Fehler auf Seiten von Gemini (QuizE nimmt die Registrierung an).
>   Später erneut versuchen oder die Gemini CLI bzw. *✨ Mit KI erstellen* nutzen.
> - **Gemini CLI:** Für kostenlose und Google-One-Konten hat Google sie im Juni 2026 durch die *Antigravity CLI* ersetzt;
>   dort QuizE als MCP-Server mit derselben Adresse (`…/mcp`) hinzufügen.

ChatGPT und Gemini fragen vor jeder Änderung nach. Wo der Connector nicht verfügbar ist, bleibt
**✨ Mit KI erstellen**: Prompt kopieren, in Claude, ChatGPT oder Gemini einfügen, Antwort zurückkopieren.
Verbindungen lassen sich im Dialog *KI verbinden* trennen; eine Passwortänderung trennt alle Verbindungen.

**Die KI kann** Quizze, Umfragen und Präsentationen mit oder ohne Quizfragen erstellen.
Bei mehreren Themenblöcken kann sie Abschnitte anlegen und nach dem Titel eine automatische
Gliederungsfolie einfügen. Kurze Präsentationen und Quizze kommen meist ohne Gliederung aus.
**Video-Quiz:** Zu einem angegebenen Video legt die KI Fragen und Folien an passenden Stellen an (`art: "video"`, Anleitung `VIDEO` in `ki.js`).
Sie braucht dafür den Inhalt mit Zeitangaben, also ein Video, das sie selbst auswerten kann, oder das Transkript. Sonst fragt sie danach.
QuizE prüft Link, Reihenfolge und Zeiten der Stopps (`checkVideos`), aber nicht, ob eine Stelle inhaltlich passt. Links zu Dateifreigaben und
nicht gelisteten Vimeo-Videos zeigt `get_presentation` der KI nicht (`linkHidden`); beim Ändern bleiben sie erhalten.

Der MCP-Server gibt der KI beim Verbinden kurze Hinweise. Die Werkzeugliste beschreibt die verfügbaren Felder.
Die Anleitung für den gewählten Unterrichtstyp ruft die KI vor dem Erstellen ab.
Dabei kann sie den Gesprächsverlauf aufgreifen, etwa ein vorher erstelltes Arbeitsblatt, zu dem ein Quiz als Einstieg oder
zur Ergebnissicherung entstehen soll (Werkzeug `get_authoring_guide` mit `art`, `einsatz` und `kontext`).

**Eigene Bilder:** In ChatGPT lädt die Lehrkraft Bilder einfach in den Chat (Werkzeug `import_chat_images`). Für Claude,
Gemini und andere gibt es die **Bilder-Ablage** (*KI verbinden → Bilder-Ablage öffnen* bzw. `/teacher#/ki-bilder`, die KI
nennt den Link selbst): Die KI sieht die Bilder mit Kürzel und Vorschau (`list_uploaded_images`), setzt sie an passender
Stelle ein und schneidet sie zu bzw. dreht sie (`crop`, `rotate` – ohne Bildbibliothek als SVG-Ausschnitt gespeichert).
Bilder bleiben 14 Tage in der Ablage (höchstens 60); was in einer Präsentation steckt, bleibt dort erhalten.
Vor dem Hochladen bestätigt die Lehrkraft, dass sie die Rechte an den Bildern hat.

**Von der KI erzeugte Bilder (ChatGPT):** Auf Wunsch („Erzeuge Bilder passend zur Aufgabe“) erzeugt ChatGPT die Bilder im Chat und
übergibt sie mit `import_chat_images` und `generated: true`. Das kostet keine API-Gebühren, ist aber von OpenAI nicht dokumentiert:
Manchmal liefert ChatGPT nur einen internen Pfad (`/mnt/data/…`) statt eines Download-Links. Dann versucht die KI es einmal erneut, legt
die Präsentation sonst ohne Bild an und nennt den Link zur Bilder-Ablage. QuizE schreibt „KI-generiert“ in den Bildnachweis
(`markAi` in `mcp.js`), auch bei hochgeladenen Bildern mit typischem Dateinamen („ChatGPT Image …“) oder Herkunftsangabe in der Datei.
Nach einem Update muss die Werkzeugliste in ChatGPT aktualisiert werden (Plugin-Einstellungen → *Refresh*, sonst neu verbinden).

**Rechte an Bildern:** An jeder Stelle, an der Bilder hochgeladen werden (Bildfeld im Editor, Folien aus PDF/Bildern,
Bilder-Ablage), steht der Hinweis *„Nur Bilder hochladen, an denen du die Rechte hast“* mit Einzelheiten zum Aufklappen:
Urheberrecht und freie Lizenzen, Nutzung im Unterricht (§ 60a UrhG), Schulbücher (Gesamtvertrag), Personen (Recht am
eigenen Bild, DSGVO) und – in der Bilder-Ablage – die Weitergabe an den KI-Anbieter. Die KI weist ebenfalls darauf hin.

**Was die KI darf:** Neue Präsentationen und Umfragen jederzeit anlegen. Vorhandene sieht und ändert sie nur, wenn die
Lehrkraft sie freigibt: in der Übersicht oder im Editor über **⋯ → Für KI freigeben**, jeweils für 2 Stunden. Ein Kennzeichen
„KI“ mit Restzeit steht an der Präsentation; Antippen beendet oder verlängert die Freigabe. Was die KI selbst anlegt, ist
2 Stunden lang freigegeben, damit sie nachbessern kann. Nicht freigegebene Präsentationen tauchen auch in der Liste der KI
nicht auf. Die Freigabe gilt für alle verbundenen KI-Apps des Kontos; Präsentationen von Schülergruppen sind ausgeschlossen.
Löschen ist nicht möglich.

**Welche Präsentation ist gemeint?** Ist nur eine freigegeben, arbeitet die KI damit. Bei mehreren nennt `list_presentations` zu jeder Titel,
erste Inhalte, Zeitpunkt der Freigabe und ob sie von der Lehrkraft freigegeben oder von der KI angelegt wurde, dazu die Regel: Titel, ID oder
Editor-Link gilt, sonst die zuletzt in diesem Chat bearbeitete, sonst die einzige, deren Thema passt. Ist es nicht eindeutig, soll die KI
nachfragen und bis dahin nichts ändern. Beim Ändern schickt sie neben der ID den jetzigen Titel mit (`current_title`). Passen beide nicht
zusammen, speichert QuizE nichts. KI-Apps, die vor Änderungen nachfragen, zeigen der Lehrkraft so den Titel statt nur einer ID.
Ob die KI wirklich nachfragt, entscheidet sie selbst; QuizE kann es nicht erzwingen.

Teilnehmende, Antworten und Ergebnisse aus Sitzungen kann die KI nicht abrufen. Freigegebene
Präsentationen sieht sie ohne Notizen, aber mit Namen, die im Titel oder Text stehen (z. B. bei eingesammelten Präsentationen).
Ändert sie ein Element, bleiben dessen Notizen erhalten.
Die Bilder-Ablage sieht sie ohne weitere Freigabe. Für Lehrkräfte erklärt das `/datenschutz#ki`. Tokens werden nur als
Hash gespeichert (beim Konto, siehe „Datensicherung“); ein Zugriff gilt 1 h und wird automatisch erneuert, bis er getrennt wird.

## Update

Auf dem eigenen Rechner `npm run release` (erneuert `deploy/` samt Anleitung), dann denselben Weg wie bei der
Installation, z. B.:

```
powershell -ExecutionPolicy Bypass -File deploy\upload.ps1 -Server <benutzer>@<server> -Domain quize.meine-schule.de
```

**Anforderungen:** Ein Update startet erst, wenn der Server alles mitbringt: Node-Version (`engines` in `package.json`), Schreibrechte und freien
Speicherplatz. Sonst bleibt alles, wie es ist:

- **Verwaltung → Update** zeigt schon beim Abgleich der Version alle Anforderungen: was nötig ist, was der Server mitbringt und was bei Lücken zu tun ist. Der Knopf zum
  Installieren erscheint erst, wenn alles passt. Bei einer Update-Datei reicht dafür die Kopfzeile, sie wird sonst gar nicht erst hochgeladen.
  Die Node-Version steht dafür schon in `latest.json` (`node`), verbindlich ist die Angabe im signierten Paket.
- **`install.sh`** listet auf: „Folgendes muss vor dem Update aktualisiert werden“ und fragt „Soll es jetzt durchgeführt werden? [Ja/Nein]“. Bei **Ja** holt es
  Node.js 26 nach `.node/`. Bei **Nein** bricht das Update ab, das laufende QuizE bleibt an.
  Die neuen Dateien liegen dann schon im Ordner, deshalb vor dem nächsten Neustart `sudo bash install.sh` erneut ausführen. Ohne Terminal bricht es ebenfalls ab,
  außer mit `sudo bash install.sh --yes`. Schreibrechte und Speicherplatz kann das Skript nicht selbst beheben.

**Sicherheit:** Updates und Feature-Pakete sind signiert (`updater.js`, `features.js`). `update-key.pem` enthält die öffentlichen Schlüssel: zuerst den Hauptschlüssel, dann den Notfallschlüssel.
Die privaten sind mit Passwort verschlüsselt (`tools/signing.js`, `tools/update-keygen.js`). Bietet die Adresse eine ältere Version an als schon einmal (`data/update-seen.json`), zeigt die Verwaltung eine Warnung.
`npm run update-check` prüft, was online liegt. Prüfen: `node test/update-signing.js`. Ablauf im Notfall: `tools/deploy/ANLEITUNG.md`.

**Fortschritt:** `progressDialog` in `teacher.js` begleitet QuizE-Updates und Feature-Pakete. Beim Hochladen misst der Browser, beim Online-Weg meldet der Server den Stand unter
`/api/admin/update/progress` und `/api/admin/features/progress`.

**Alles aktualisieren:** Der Knopf oben unter **Verwaltung → Update** sucht frisch und bringt nach einer Rückfrage erst alle installierten Feature-Pakete, dann QuizE auf den neuesten Stand
(`updateAll` in `teacher.js`; QuizE zuletzt, weil es danach neu startet). Nicht installierte Pakete kommen nicht dazu. Scheitert ein Paket, läuft der Rest weiter und das Fenster nennt es am Ende.

**Feature-Pakete:** Große Zusätze liegen außerhalb des Updates, zurzeit Lumas Stimme (je Sprache ein Paket `luma-de`, `luma-en` …) und die Lernlandkarten (`karten`: Bilder `public/img/landkarte-…`). Fehlt ein Paket, läuft alles weiter:
Der Lautsprecher bei Luma fehlt, Tabellen-Spiel und Gliederung erscheinen als Liste. Beim Entwickeln zählen lose Bilder in `public/img/` wie ein installiertes Paket. Admins installieren sie unter **Verwaltung → Update**, ohne Neustart. `features.js` prüft Signatur, Prüfsumme und Dateiarten und legt sie in `features/<Kennung>/` ab, also
außerhalb von `public/`, das jedes Update austauscht. `/luma-clips.js` nennt immer nur die Aufnahmen, die der Server hat; geänderte Texte bleiben stumm, bis das neue Paket da ist.
Gebaut werden die Pakete von `tools/features.js` (Teil von `npm run release`). Eine weitere Art von Paket braucht einen Eintrag in `KINDS` (`features.js`), einen in `contents()` (`tools/features.js`)
und einen Namen in der Verwaltung (`drawFeats` in `teacher.js`). Prüfen: `node test/features.js`.

**Versionen aktuell halten:** Die Mindestversion in `package.json` (`engines.node`) ist der letzte Stand mit Sicherheitsupdates der ältesten zugelassenen Reihe. Vor einem Release
auf https://nodejs.org nachsehen und sie anheben; die Reihe für neue Installationen steht als `NODE_MAJOR` in `install.sh`.
Zum Testen und für `node test/release-update.js` braucht auch der eigene Rechner diese Node-Version.

**Zurück zu einer älteren Version:** Ab der Umstellung auf SQLite kennt eine ältere Version die Konten nicht und würde **ohne Konten starten; das nächste neue Konto wäre dann Admin**.
Deshalb vor dem Neustart in `data/` die Dateien `teachers.json.vor-sqlite`, `orgs.json.vor-sqlite` und `oauth.json.vor-sqlite` (soweit vorhanden)
wieder ohne `.vor-sqlite` benennen und `plattform.db`, `plattform.db.bak` und `orgs/` aus `data/` heraus sichern. Das geht nur 14 Tage lang, und Änderungen
an Konten seit der Umstellung fehlen dann.

`data/` und `config.json` bleiben unberührt. **Laufende Sitzungen überstehen den Neustart.** Sie werden alle
5 s und beim Herunterfahren gesichert, und die Schülergeräte verbinden sich automatisch neu. Browser laden neue
Dateien sofort (automatische Versionierung, kein Cache-Problem).

**Tabs, die beim Update offen waren,** laden die Teilnehmeransicht still neu: nach der Eingabe des Codes und vor dem Namen, in einer laufenden
Sitzung erst im Warteraum, im Menü des Tabellen-Spiels oder zwischen zwei Fragen. Code, Name und Punkte bleiben erhalten. Während einer offenen Frage, eines Minispiels,
beim Tippen und in der 3D-Welt nach dem Warteraum wird nicht neu geladen. Das gilt für Tabs, die schon mit dieser Fassung oder einer späteren geladen wurden.

- **Fingerabdruck:** Jede Datei bekommt ihren Inhalt als Kennung in die Adresse (`?v=`). Passt sie, behält der Browser die Datei dauerhaft, nach einem Update lädt er nur geänderte Dateien.
  Den Stand der ganzen Teilnehmeransicht nennt der Server als `front.v` in `/api/s/<Code>`, als `app.player.v` in `/api/info` und beim Aufbau der Live-Verbindung (`assetVersions` in `server.js`, `player-version.js`, `Front` in `public/shared.js`).
- **Mindestversion:** `PLAYER_API` steht in `server.js` und `public/shared.js` und muss gleich sein. Nur erhöhen, wenn alte und neue Teilnehmeransicht nicht mehr zusammen spielen können,
  dann auch `PLAYER_MIN` in `server.js` anheben. Zu alte oder zu neue Ansichten bekommen beim Beitritt einen Hinweis, Apps ohne Angabe zählen als Version 1.
- **App:** Sie nimmt ihre eingebaute Teilnehmeransicht, wenn der Fingerabdruck passt, sonst die des Servers (`app/README.md` → Teilnehmeransicht und Serverstand). Gerechnet wird beides in `player-version.js`.
- **Prüfen:** `node test/front-version-browser.js` spielt in einer Kopie ein echtes Update ein.

## Auf eine andere Schule/Domain kopieren

Am saubersten bekommt jede Schule eine eigene VM oder einen eigenen Server. Auf demselben Server geht es auch: jede Schule in einen eigenen Ordner
(`/opt/quize-b`) mit eigener Domain installieren. Beide teilen sich sonst den Benutzer `quize`; zum Trennen dem Ordner vorher mit `chown -R` einen eigenen Benutzer geben.
Hat die erste Installation Caddy eingerichtet, die zweite so anbinden:

```bash
cd /opt/quize-b && sudo bash install.sh --local --domain quize.schule-b.de
sudo cp webserver/Caddyfile /etc/caddy/weitere/quize.schule-b.de.caddy && sudo systemctl reload caddy
```

Dateien in `/etc/caddy/weitere/` fasst `install.sh` nicht an. Jede Installation bekommt einen eigenen Registrierungscode, ein eigenes Geheimnis und eigene Daten.

Umfragen zwischen Schulen tauschen: unter **Teilen → Link & QR → ⤓ Datei (.quize)** die Datei speichern und
weitergeben, dann in der anderen Installation über **Import** einlesen. Alle Bilder sind darin enthalten
(Fragebild, Hintergrundbild, Antwortbilder – als data-URL in `imageData`, `bgData` bzw. `optionImages`). Geteilte
Links (`/i/…`) öffnen nur Lehrkräfte mit Konto auf derselben Installation.

**Alle Präsentationen sichern:** In der Übersicht **＋ Neu → 💾 Alle Präsentationen sichern** lädt eine Datei `QuizE-Sicherung-JJJJ-MM-TT.quize`
herunter: alle Umfragen der Übersicht (auch Gruppenordner und gemeinsame) mit Fragen, Folien, Einstellungen und
Bildern – **ohne Ergebnisse** und ohne Teilnehmende – und immer mit der **ganzen Ordnerstruktur**: Ordner und
Unterordner, Gruppenordner (mit Freigabe-Status) und wo jede Umfrage liegt; bei Umfragen der Gruppen auch Gruppe und
Code (`format: "quize-backup"`, `version: 2`, `dirs: [{ id, name, parent }]`, `folders: [{ id, name, parent, open }]`,
`surveys: [...]` mit `dir` bzw. `folder`, `group`, `pupilCode`).

Wiederherstellen über **＋ Neu → ⤓ Importieren**: Nach einer Rückfrage entstehen die Ordner wieder unter „Meine
Umfragen“ – gleichnamige Ordner an derselben Stelle werden zusammengeführt, nicht verdoppelt. Gruppenordner bekommen
einen **neuen QR-Code** (ein geschlossener bleibt geschlossen); die Umfragen der Gruppen kommen mit Gruppe und Code
zurück (ist der Code im Ordner schon vergeben, gibt es einen neuen). Jede Umfrage wird neu angelegt, vorhandene bleiben
unverändert. Ältere Sicherungen ohne Ordner (Version 1) landen wie bisher im gerade offenen Ordner.

## Umzug auf einen anderen Server oder eine neue Domain

Konten, Umfragen und Ergebnisse stecken in `data/` und `config.json` und ziehen vollständig um. Das geht auch von einem Server mit
CloudPanel: Dort liegt QuizE in `/home/<site-user>/htdocs/<domain>`.

1. **Neuen Server vorbereiten:** DNS-Eintrag der Domain erst in Schritt 4 umstellen, wenn sie gleich bleibt.
2. **Altes QuizE anhalten und Daten einpacken** (auf dem alten Server im QuizE-Ordner; das Beenden speichert laufende Sitzungen):

   ```bash
   sudo systemctl disable --now quize-<domain>     # läuft es mit PM2, stattdessen als dessen Benutzer: pm2 stop all && pm2 save
   tar czf ~/umzug.tar.gz data config.json
   ```

3. **Daten zum neuen Server bringen** (PowerShell auf dem eigenen Rechner):

   ```powershell
   scp <benutzer>@<alter-server>:umzug.tar.gz .
   scp umzug.tar.gz <benutzer>@<neuer-server>:
   ```

4. **DNS umstellen** (A-Record, bei IPv6 auch AAAA) auf den neuen Server. Warten, bis er wirkt.
5. **Auf dem neuen Server installieren.** `--https domain` ist hier nötig, weil die mitgebrachte `config.json` als bestehende Installation gilt:

   ```bash
   sudo mkdir -p /opt/quize
   sudo tar xzf quize.tar.gz -C /opt/quize && sudo tar xzf umzug.tar.gz -C /opt/quize
   cd /opt/quize && sudo bash install.sh --https domain --domain quize.meine-schule.de
   rm ~/quize.tar.gz ~/umzug.tar.gz
   ```

   Steht in `config.json` eine feste `publicUrl` der alten Adresse, warnt das Skript: anpassen oder löschen.
6. **Nur bei neuer Domain:** Die alte Adresse weiterleiten, damit gedruckte QR-Codes und geteilte Links (`/i/…`) weiter funktionieren.
   Mit Caddy in `/etc/caddy/weitere/alt.caddy` (die alte Domain muss auf diesen Server zeigen), danach `sudo systemctl reload caddy`:

   ```
   umfrage.meine-schule.de {
       redir https://quize.meine-schule.de{uri} permanent
   }
   ```

   Lehrkräfte melden sich unter der neuen Adresse einmal neu an. Passkeys gelten nur für die alte Adresse und werden neu angelegt.
   Den KI-Connector in Claude, ChatGPT oder Gemini entfernen und mit `https://quize.meine-schule.de/mcp` neu hinzufügen, die Web-App auf dem Startbildschirm neu anlegen.
7. Wenn alles läuft: `umzug.tar.gz` überall löschen (enthält die Daten der Schule) und das alte QuizE entfernen.

## Admins (Verwaltung im Browser)

Das **erste Konto**, das sich registriert, ist **Admin**. Weitere Admins lassen sich jederzeit ernennen – es
kann beliebig viele geben, es sollen aber **mindestens zwei** sein: Admin-Rechte entziehen und Admins löschen
geht nur, solange danach noch zwei Admins übrig sind (Server, Oberfläche und `admin.js` prüfen das). Gibt es
weniger als zwei (z. B. direkt nach der Installation), zeigen Übersicht und Verwaltung einen Hinweis, eine
weitere Lehrkraft zu ernennen – die zweite wird nicht automatisch ernannt (nur wenn es gar keine Admin mehr
gibt, wird das älteste Konto Admin, siehe unten).

**Zweite E-Mail-Adresse (Pflicht für Admins):** Admins tragen unter **Mein Konto → 🛟 Zweite E-Mail-Adresse**
eine private bzw. andere Adresse ein (nicht die Anmelde-E-Mail, keine Adresse eines anderen Kontos; mit
Passwort). Ist der E-Mail-Versand eingerichtet, wird sie mit einem 6-stelligen Code bestätigt (15 Minuten,
5 Versuche); ohne E-Mail-Versand wird sie gespeichert und später bestätigt. Fehlt sie, fragt QuizE die Admin
bei jedem Öffnen danach; der Dialog lässt sich mit ✕ schließen. Ebenso Pflicht ist eine **Meldeadresse für Verstöße** (einmal für die
ganze Plattform): Solange sie fehlt, fragt QuizE jede Admin danach. **„Passwort vergessen“ funktioniert auch mit der zweiten
Adresse:** Der Link geht dann an diese, und die Anmelde-E-Mail bekommt einen Hinweis, sobald das Passwort darüber
zurückgesetzt wurde. Andere Lehrkräfte können eine zweite Adresse freiwillig eintragen und wieder entfernen.

Admins erstellen ganz normal Umfragen und haben
zusätzlich unter **Konto → Verwaltung** neun Bereiche, gruppiert nach **Personen** (Konten, Organisationen,
Einladen), **Plattform** (Plattform, E-Mail, Rechtliches, Sperren) und **System** (Update, Auslastung). Am Computer stehen sie in
einer Seitenleiste, auf Handy und Tablet öffnet der Knopf „Alle Bereiche“ das Menü. Der gewählte Bereich steht in
der Adresse (z. B. `#/admin/email`) und bleibt beim Neuladen erhalten:

- **👥 Konten** (Start): alle Lehrkräfte, je Eintrag höchstens zwei Zeilen: Name mit Hinweisen, darunter E-Mail und Organisationen, rechts der Wert zur
  gewählten Sortierung (ein fast voller Speicher geht vor). Alles Weitere, auch App-Code und Passkeys, steht im Menü ⋯ unter **Details**. Ab fünf Konten
  mit Suche (Name/E-Mail) und Sortierung (Name, zuletzt angemeldet, neueste, meiste Umfragen). Im Menü ⋯ je Konto:
  **⭐ Zur Admin ernennen** bzw. **Admin-Rechte entziehen**, **✉️ E-Mail-Adresse ändern** (z. B. wenn das Postfach
  nicht mehr erreichbar ist; die alte Adresse bekommt einen Hinweis, danach direkt „Neues Passwort senden“ möglich),
  **Neues Passwort senden** (per E-Mail, alte Anmeldungen werden ungültig) und **Konto löschen** (samt Umfragen
  und Ergebnissen). Am eigenen Konto: **Meine Admin-Rechte abgeben** – nur, wenn danach noch zwei Admins bleiben.
  Bei weniger als zwei Admins erscheint eine Warnung; Admins ohne zweite E-Mail-Adresse sind mit **2. E-Mail fehlt**
  markiert. „+ Lehrkraft einladen“ springt zum Bereich Einladen.
- **Schülerkonten und Kurse** sind je Organisation standardmäßig ausgeschaltet. Unter **Organisationen → Einladen** aktivieren Admins den Zugang und wählen Kennung, E-Mail oder beides. Lehrkräfte erstellen unter **Kontomenü → Meine Kurse** Kurse, zeigen den Kurs-QR-Code und bestätigen Anfragen. Mitglieder sehen nur Nicknames. Die Kursleitung kann Namen korrigieren und unter **Passwort vergessen?** eine Änderung auf dem Gerät der betroffenen Person freigeben. Beim Abschalten werden alle Schüleranmeldungen widerrufen. Die Profile bleiben gespeichert.
- **Organisationen** (`#/admin/orgs/<id>`): Liste aller Organisationen; in einer geöffneten gibt es die Reiter
  **Mitglieder**, **Einladen**, **Gast-Sitzungen**, **Netz**, **Datenschutz** und **Aussehen**. Erklärungen dazu stehen im Tutorial (**?**).
  **Mitglieder** lässt sich nach Name und E-Mail durchsuchen. Hinzufügen kann niemand, auch keine Admin und auch nicht unter **Konten**: Wer dazugehört, tritt
  selbst über den QR-Code oder Link unter **Einladen** bei. So sieht in der Organisation niemand die Konten anderer.
  Anlegen, löschen, Standard festlegen und Leitungen ernennen können nur Admins. Leitungen verwalten unter
  **Konto → Meine Organisation** (`#/org/<id>`) dieselben Bereiche und den Namen, aber nur bei ihren eigenen Organisationen.
  **Als Leitung ansehen** zeigt Admins diese Ansicht; Änderungen darin werden wirklich gespeichert. Zurück geht es mit
  **Zurück zur Admin-Ansicht**.
  - **Netz** (Admins und Leitung): bis zu 50 Adressen oder Bereiche, IPv4 und IPv6, eingetragen über einen Dialog („von – bis“
    oder Kurzform wie `192.0.2.0/24`, das eigene Netz per Klick). Damit lassen sich zwei Grenzen einschalten:
    **Anmelden nur aus diesen Netzen** gilt für Browser und App, auch laufende Sitzungen und gemerkte Geräte gelten draußen nicht.
    **Beitreten nur aus diesen Netzen** (strengste Stufe) gilt für Sitzungen, Tabellen-Spiele und das Einsammeln aller Mitglieder.
    Wer in mehreren Organisationen mit Grenze ist, darf aus jedem ihrer Netze. Admins sind bei der Anmeldung ausgenommen, und
    eine Leitung kann sich nicht selbst aussperren. Verbundene KIs (Connector) sind nicht betroffen, sie fragen von ihren eigenen Servern.
  - **Ergebnisse speichern** (unter Datenschutz, Standard: 2 Tage; ändern nur Admins, die Leitung sieht den Stand): 24 Stunden
    oder 2 Tage nach dem Ende, für Sitzungen und Tabellen-Spiele. Obergrenze und Standard ist die Einstellung des Servers: `"resultDays"` in
    `config.json` (0 bis 30 Tage, ohne Eintrag 2, wirkt nach einem Neustart). Mit einem höheren Wert stehen auch 7, 14 oder 30 Tage zur Wahl, länger als der Server geht nie. Bei mehreren Organisationen gilt die kürzeste Dauer (`keepDays` in
    `orgs.js`). Die Frist steht am Ergebnis bzw. Spiel (`keep`): Verkürzen gilt auch für schon Gespeichertes, Verlängern nur für Neues.
    **Nicht speichern** (0): Beim Ende schickt der Server den offenen Geräten ein letztes Mal alles (Endstand, Export, Lernheft; `letGo` in
    `server.js` und `league.js`) und löscht Sitzung oder Spiel sofort aus Speicher und Datei. Host und Teilnehmende sehen es, bis sie die Seite
    verlassen. Während der Sitzung gibt es die Sicherungsdatei weiterhin. „Beenden“ in der Übersicht öffnet dann die Ansicht, damit der Host die Ergebnisse sieht.
    **Länger auf dem Gerät:** In der App wählt jeder Host unter *Sitzungen → Auf diesem Gerät behalten* 30 Tage, 90 Tage oder 1 Jahr. Die App holt dann
    Kopien aller Ergebnisse, solange sie auf dem Server liegen (`pull` in `app/local-org.js`). Bei **Nicht speichern** gibt es die Auswahl nicht.
  - **Nur auf den Geräten speichern** (unter Datenschutz, Standard: aus; ändern nur Admins): die lokale Organisation, siehe unten.
  - **Lernheft erlauben** (unter Datenschutz, Standard: an; ändern nur Admins, die Leitung sieht den Stand): Abgeschaltet fehlt der
    Schalter beim Start, und der Server lehnt es auch von älteren Oberflächen ab (`noErrors` in `orgs.js`). In laufenden Sitzungen und
    Tabellen-Spielen endet das Lernheft sofort, Gesammeltes wird gelöscht; Übersichten ohne Namen in beendeten Sitzungen bleiben so lange
    wie deren Ergebnisse. Bei mehreren Organisationen genügt eine, die es abschaltet. Für Gast-Sitzungen zählt die Organisation des Schlüssels.
    Gesperrt ist nur das Erheben: Didaktik und Fehlvorstellungen in Fragen lassen sich weiter anlegen, im Editor und mit KI.
    Das Abschalten steht im Protokoll der Organisation.
  - **Logo** (Admins und Leitung, unter Aussehen): PNG, JPG, WebP oder SVG bis 1 MB, nur mit bestätigten Rechten am Bild
    (gespeichert wird, wer wann bestätigt hat). Mitglieder sehen es beim Laden gerahmt über dem QuizE-Logo, höchstens drei.
    Wie alle Bilder unter `/media/` ist es für jeden abrufbar, der die Adresse kennt.
  - **Art der Organisation** (nur Admins, unter Aussehen und beim Anlegen): Schule, Universität oder Sonstige. Danach richten
    sich die Bezeichnungen, zum Beispiel Lehrkraft, Lehrperson oder Moderation. Sie gelten für die Mitglieder und für alle, die
    an ihren Sitzungen teilnehmen. Bei Organisationen verschiedener Art und bei isolierten Konten sind sie neutral.
    Bestehende Organisationen gelten als Schule. Wortschatz: `public/words.js`.
  - **Sprache** (nur Admins, unter Aussehen und beim Anlegen): Standardsprache für die Mitglieder und alle, die an ihren Sitzungen
    teilnehmen (siehe [Sprachen](#sprachen)).
  - **Farbe** (nur Admins): färbt die Organisation in den Listen der Verwaltung, sonst ist sie nirgends zu sehen.
- **📨 Einladen:** QR-Code und Link mit eingetragenem Registrierungscode (`/teacher#/register/CODE`,
  der Code steht hinter `#` und landet nicht in Server-Logs). Ist der E-Mail-Versand eingerichtet, tragen
  Eingeladene nur **Name und E-Mail** ein – das Passwort kommt per E-Mail. Ohne E-Mail-Versand wählen sie
  selbst ein Passwort. „Neuen Code erzeugen“ macht alte Links/QR-Codes ungültig. Der allgemeine Link legt immer **isolierte
  Konten** an (in keiner Organisation). In eine Organisation führt nur deren eigener QR-Code, darunter aufgelistet. Ausnahme ist
  das allererste Konto: Es kommt in die Standard-Organisation. Deren Sprache gilt vor dem Anmelden, und neue Organisationen
  übernehmen ihre Art und Sprache.
- **✉️ E-Mail** (Punkt im Menü: grün = eingerichtet und getestet, orange = fehlt/ungetestet) – Versand per SMTP: Server, Port, Verschlüsselung (465 = SSL/TLS, 587 = STARTTLS), Benutzer,
  Passwort und Absender-Adresse, mit „Test-E-Mail an mich“. Gespeichert in `data/mail.json`, das Passwort
  verschlüsselt mit dem Geheimnis aus `config.json`.
- **🏫 Schule:** Schulname.
- **Sperren** (`moderation.js`, `data/sperren.json`): für gemeldete Verstöße. Gesucht wird nach Bildadresse, Link zum Teilen,
  Editor-Adresse oder Code einer laufenden Sitzung. Admins sehen nur die gefundene Präsentation, ohne private Notizen.
  - **Bild sperren:** Überall erscheint ein Platzhalter, auch für Zuschnitte daraus. Dieselbe Datei lässt sich nicht erneut hochladen, eine
    veränderte schon. Browser speichern Bilder nur eine Minute ohne Rückfrage, offene Seiten zeigen es bis zum Neuladen.
  - **Präsentation sperren:** Laufende Sitzungen und Tabellen-Spiele enden, Starten und Teilen ist gesperrt, offene Links und Einladungen ruhen.
    Bearbeiten, Kopieren und Sichern als Datei bleibt möglich. Bereits verschickte Kopien sind eigene Präsentationen.
  - Der Grund steht im Editor, alles lässt sich wieder freigeben. Ansehen, Sperren und Freigeben stehen im Protokoll.

**Bildrechte:** Vor dem ersten eigenen Bild (Datei, Strg+V, Link, Import, KI-Ablage) bestätigt jede Lehrkraft einmal eine Erklärung.
Am Konto stehen Zeitpunkt und Fassung (`imageRights`), der Server nimmt vorher keine Bilder an. Bei einem neuen Wortlaut in `moderation.js`
(`RIGHTS`) und `public/teacher.js` (`IMAGE_RIGHTS`) die Fassung erhöhen, dann fragt QuizE alle erneut. Gruppen und Geräte ohne Konto bestätigen
nur auf dem Gerät. Bilder, die eine verbundene KI einsetzt oder die beim Einsammeln ankommen, lösen keine Rückfrage aus.

**Eigenes Konto löschen:** unter **Mein Konto → Profil → Mein Konto löschen**, im Browser und in der App. Ist der E-Mail-Versand eingerichtet
und getestet, gibt ein Code an die Anmelde-E-Mail das Löschen frei (15 Minuten, fünf Versuche). Ohne Versand reicht die Bestätigung, ein
Passwort wird nicht abgefragt. Die letzten zwei Admins müssen die Administration vorher übertragen.

Alle Lehrkräfte können unter **Konto → Mein Konto** ihr Profil (Vor- und Nachname, E-Mail – die E-Mail nur mit
Passwort) und ihr Passwort ändern. Gibt es (z. B. nach dem Löschen per `admin.js`) keine Admin mehr,
wird automatisch das älteste Konto Admin; per SSH geht es auch gezielt: `node admin.js make-admin name@schule.de`.

### Lokale Organisation (`localorgs.js`, `app/local-org.js`)

*Organisation → Datenschutz → Nur auf den Geräten speichern*: Präsentationen, Ordner, Favoriten und Ergebnisse liegen nur in der QuizE-App der Mitglieder.
Auf dem Server bleiben Konto, Organisation und Protokoll. Bei mehreren Organisationen genügt eine lokale.

| Zustand | Wer | Was geht |
|---|---|---|
| Frist läuft | hat noch Inhalte auf dem Server, 14 Tage | alles wie bisher, dazu der Hinweis „Jetzt sichern“ (App) oder „App installieren“ (Browser) |
| Gesperrt | Frist vorbei, nicht gesichert | Anmelden nur in der App, dort nur Sichern. Gelöscht wird nichts |
| Lokal | gesichert oder neu | Anmelden nur in der App ab 1.0.156. Admins dürfen zum Verwalten auch in den Browser |

- **Umstellen:** Alle Mitglieder bekommen eine E-Mail (falls eingerichtet) mit Frist und Schritten. Unter *Mitglieder* steht, wer noch nicht gesichert hat.
- **Sichern:** Die App lädt alles, prüft es und meldet die Liste mit Prüfsummen. Der Server löscht nur, wenn sie genau zum Bestand passt und keine Sitzung läuft.
  Wer an einer Präsentation mitarbeitet, behält eine eigene Kopie.
- **Sitzungen:** Die App schickt die Präsentation beim Start mit. Sitzung, Bilder und Dateien leben nur im Arbeitsspeicher (keine `sessions.json`), ein Neustart
  des Servers beendet sie. Das Ergebnis wartet im Arbeitsspeicher, bis die App es abholt, längstens bis zur Speicherdauer der Organisation, mindestens 24 Stunden.
- **KI:** Statt des Passworts gilt ein Einmal-Code aus der App (*KI verbinden → Code anzeigen*). Freigegebene und neue Präsentationen liegen im Arbeitsspeicher, die App holt sie ab.
  Haben KI und App dieselbe Präsentation geändert, bleiben beide Fassungen.
- **Nicht dabei:** Teilen und gemeinsames Bearbeiten, Gruppenordner, Einsammeln, Tabellen-Spiel, Chat und der Abgleich zwischen mehreren Geräten.
- **Gerät weg, Daten weg:** Mitglieder brauchen eigene Sicherungen (*＋ → Alle Präsentationen sichern*, ohne Ergebnisse). Ältere Backups des Servers enthalten die Inhalte, bis sie ersetzt sind.
- **Zurückstellen:** Konten speichern sofort wieder auf dem Server. Was auf den Geräten liegt, kommt erst mit „Jetzt hochladen“ zurück.
- **Neue Wege in der API:** Für lokale Konten ist alles gesperrt, was nicht in `OPEN` (`localorgs.js`) steht. `test/localorg.js` prüft jeden Weg.

### Notfall: Die (letzte) Admin kommt nicht mehr in ihr Konto

Typischer Fall: Das E-Mail-Postfach der Admin ist weg (Schulwechsel, Adresse gelöscht). Dann kommen weder der
Anmeldecode für ein neues Gerät noch der „Passwort vergessen“-Link an die Anmelde-E-Mail.

1. **Zweite E-Mail-Adresse:** Auf der Anmeldeseite „Passwort vergessen“ mit der **zweiten Adresse** – der Link
   kommt dort an, zählt als zweiter Faktor, danach unter *Mein Konto* die Anmelde-E-Mail ändern.
2. **Die andere Admin** (es gibt immer mindestens zwei) ändert in der Verwaltung die E-Mail-Adresse (✉️) und
   schickt ein neues Passwort – fertig, ohne Server-Zugang.
3. **Noch auf einem gemerkten Gerät angemeldet?** Dort unter *Mein Konto* die E-Mail-Adresse ändern (mit Passwort).
4. **Sonst über den Server** (per SSH, im QuizE-Ordner, z. B. `cd /opt/quize`) – wer den
   Server verwaltet, hat immer das letzte Wort:
   ```bash
   node admin.js list                                    # Konten und Admins ansehen
   node admin.js set-email alt@schule.de neu@schule.de   # erreichbare Adresse eintragen
   node admin.js reset-password neu@schule.de            # neues Passwort, wird angezeigt
   node admin.js make-admin kollegin@schule.de           # oder: eine andere Lehrkraft zur Admin machen
   node admin.js mail-off                                # nur falls gar keine E-Mail mehr ankommt (SMTP kaputt)
   ```
   Nach der Installation mit `install.sh` jeweils `sudo runuser -u quize -- .node/bin/node` statt `node` schreiben. Die Änderungen gelten sofort, ohne Neustart.

### Auslastung messen (`metrics.js`)

Verwaltung → **📊 Auslastung** ist ein Dashboard für die Leistungsdaten des Servers:

- **Lage des Servers:** Ampel („Alles in Ordnung“, „Auffällig“, „Kritisch“ mit Grund) und runde Anzeigen für CPU,
  Verzögerung der Event-Loop (p99 – über ~100 ms merken alle Geräte Ruckler), Arbeitsspeicher des Rechners und
  Speicherplatz im Datenordner (`fs.statfsSync`, ab Node 18.15).
- **Jetzt:** getrennte Karten für **Sitzungen mit Konto** und **Gast-Sitzungen** (laufend, Teilnehmende, heute gestartet,
  Spitze; bei Gästen belegte Plätze von 5, an/aus und über welche Organisation gestartet wurde) sowie Verkehr
  (Live-Verbindungen, Datenvolumen, Anfragen, Serverfehler).
- **Verlauf**, umschaltbar: **24 Stunden** (10-Minuten-Schritte) oder **7 Tage** (je Stunde, dazu eine Tabelle je Tag).
  Sitzungen und Teilnehmende als gestapelte Säulen (Konto / Gast), Grenzlinien bei CPU und Verzögerung.
- **Sitzungen** (direkt unter „Jetzt“), filterbar nach Organisation und Alle / Mit Konto / Gast: laufende als Kacheln mit
  Teilnehmenden, Verlauf der Anfragen und Anteil an der Last; darunter als Zeilen offene ohne verbundene Geräte und
  beendete (24 Stunden, zunächst die letzten 5). Antippen öffnet direkt darunter Verlauf, Aufschlüsselung nach
  Schnittstelle (z. B. `POST /api/s/:code/answer`) und Hinweise auf Auffälliges.

**Speicherdauer und Datenschutz** (`data/metrics.json`; gelöscht wird nach Alter, laufend und beim Start):

| Daten | höchstens |
|---|---|
| je Sitzung, über die ganze Dauer (auch mehrere Tage): Code, Art, Beginn/Ende, Anzahlen, Datenvolumen, Rechenzeit; bei Gast-Sitzungen die ID der Organisation, deren Schlüssel benutzt wurde | 24 Stunden nach dem Ende |
| ganzer Server je Minute | 24 Stunden |
| ganzer Server je Stunde, ohne Angaben zu einzelnen Sitzungen | 7 Tage |

Die Messwerte enthalten keine Namen, Konto-IDs, Titel, IP-Adressen oder Geräte. Der Server verwirft beim ersten Start die Sitzungsmesswerte früherer Versionen mit personenbezogenen Angaben. **Backups** von `data/` enthalten
den Stand zum Zeitpunkt der Sicherung: `data/metrics.json` am besten davon ausnehmen. Test: `node test/metrics.js`.

Gezählt werden die Bytes, die der Server schreibt (vor nginx; ohne HTTP-Header). Seiten, Bilder und Skripte lassen sich
keiner Sitzung zuordnen und stehen unter „Schnittstellen des ganzen Servers“.

Reicht ein Prozess eines Tages nicht mehr: Worauf zu achten ist und wie sich Sitzungen verteilen ließen, steht in
`docs/Skalierung-Plan.md` (Möglichkeit für später, nicht umgesetzt).

## Anmeldung: gemerkte Geräte, E-Mail-Code, Passwort vergessen (`logins.js`)

- **Gerät merken (365 Tage):** Wer beim Anmelden „Dieses Gerät merken“ auswählt, bekommt ein
  eigenes Cookie (`ms_dev`, HttpOnly), auf dem Server liegt nur dessen Hash. Die eigentliche Sitzung
  (`ms_auth`) gilt 12 Stunden bzw. bis der Browser schließt; danach meldet das gemerkte Gerät automatisch
  wieder an und bekommt dabei ein **neues Geheimnis (Rotation)**. Wird später ein altes Geheimnis benutzt
  (kopiertes Cookie), sperrt QuizE das Gerät sofort. Nach 365 Tagen ist wieder eine volle Anmeldung nötig.
- **Falsche Passwörter:** Gezählt werden nur Fehlversuche in 15 Minuten: 10 je E-Mail und Netz, 30 je E-Mail aus allen Netzen,
  200 je Netz. Browser, in denen sich das Konto schon einmal angemeldet hat (Cookie `ms_seen`, 180 Tage), haben ein eigenes
  Kontingent von 10. So sperrt niemand eine Lehrkraft an ihrem Gerät aus, auch nicht aus demselben Schulnetz.
- **Abmelden** beendet die Sitzung, das Gerät bleibt aber vertrauenswürdig (kein E-Mail-Code), meldet sich
  nur nicht mehr selbst an. Ohne Häkchen bei „merken“ wird das Gerät vergessen.
- **Mein Konto → Angemeldete Geräte:** Liste mit Browser/Gerät, „gemerkt seit“, „zuletzt“, „bis“; einzelne
  Geräte abmelden oder **„Überall sonst abmelden“** (beendet auch alle anderen Sitzungen).
- **E-Mail-Code (2. Faktor):** Ist der E-Mail-Versand eingerichtet **und hat schon einmal funktioniert**
  (z. B. Test-E-Mail), verlangt die Anmeldung auf einem nicht gemerkten Gerät zusätzlich einen 6-stelligen
  Code per E-Mail (10 Minuten gültig, 5 Versuche, „Neuen Code senden“ nach 30 s). Ändert die Admin die
  SMTP-Verbindung, ist der Code erst nach dem nächsten erfolgreichen Versand wieder aktiv – so sperrt sich
  niemand mit falschen Einstellungen aus. Kommt trotzdem kein Code an: per SSH `node admin.js mail-off`.
  Die KI-Verbindung (OAuth) meldet sich dann nicht mehr mit Passwort an, sondern über die normale
  QuizE-Anmeldung im selben Browser.
- **Passwort vergessen?** (nur mit E-Mail-Versand): Link per E-Mail (Token hinter `#`, 30 Minuten, einmalig) –
  an die Anmelde-E-Mail oder an die **zweite E-Mail-Adresse**, je nachdem, welche man eingibt (bei der zweiten
  bekommt die Anmelde-E-Mail nach dem Zurücksetzen einen Hinweis).
  Danach sind alle Geräte, Sitzungen und KI-Verbindungen abgemeldet; der Link zählt als zweiter Faktor,
  man ist direkt angemeldet. Die Antwort verrät nicht, ob es die Adresse gibt. Der Link nutzt `publicUrl`
  bzw. die Domain aus `config.json`, nie den Host der Anfrage.
- Passwort ändern (Mein Konto), neues Passwort durch die Admin oder `admin.js reset-password` melden alle
  anderen Geräte ab.

- **Neues Gerät:** Meldet sich jemand auf einem nicht gemerkten Gerät an, geht ein Hinweis mit Gerät und Zeit an die Anmelde-E-Mail
  (ohne IP-Adresse). Kam gerade ein Anmeldecode per E-Mail, bleibt es bei dieser einen E-Mail.
- **Passwörter:** mindestens 8 Zeichen; sehr häufige Passwörter, reine Wiederholungen und Passwörter aus dem eigenen Namen
  lehnt QuizE ab. Bestehende Passwörter gelten weiter.

## Passkeys (`passkeys.js`)

Lehrkräfte können sich mit Fingerabdruck, Gesicht oder Geräte-PIN anmelden, ohne E-Mail, Passwort und Anmeldecode. Das
Passwort bleibt als zweiter Weg erhalten.

- **Angebot:** Nach dem Anmelden mit Passwort bietet QuizE einen Passkey an, wenn noch keiner da ist (höchstens alle 30 Tage je Gerät).
  In den ersten 10 Minuten nach dem Anmelden geht das ohne zweite Passwort-Eingabe.
- **Einrichten:** Mein Konto → **Passkeys** → „Passkey hinzufügen“ (mit Passwort). Bis zu 10 je Konto, mit Namen; umbenennen
  und entfernen an derselben Stelle. Läuft der E-Mail-Versand, kommt ein Hinweis an die Anmelde-E-Mail.
- **Anmelden:** „Mit Passkey anmelden“ auf der Anmeldeseite. „Dieses Gerät merken“ gilt auch hier.
- **Voraussetzung:** https und eine eigene Domain (zum Entwickeln auch `http://localhost`, nicht `127.0.0.1`). Sonst fehlt der
  Knopf. Die Adresse kommt aus `publicUrl` bzw. `domain` in der `config.json`, ohne beides aus der Anfrage.
- **Umzug auf eine andere Domain:** Passkeys gelten nur für die Adresse, unter der sie erstellt wurden. Danach melden sich alle
  mit dem Passwort an und richten neue ein; alte sind als „andere Adresse“ markiert. Also vor dem Umzug prüfen, ob alle ihr
  Passwort kennen oder der E-Mail-Versand für „Passwort vergessen?“ läuft.
- **Gespeichert** wird beim Konto nur der öffentliche Schlüssel mit Kennung, Zähler, Domain, Name und Zeiten.
- **Geprüft** werden Challenge (5 Minuten, einmalig), Herkunft, Domain, Signatur, Nutzerprüfung (Pflicht) und Zähler. Steigt
  der Zähler eines Geräts nicht, wurde der Schlüssel vielleicht kopiert: Die Anmeldung wird abgelehnt und steht im Protokoll.
- **Neues Passwort:** Passkeys gelten weiter, auch nach „Passwort vergessen?“ – QuizE weist dann auf sie hin. Bei Verdacht oder
  verlorenem Gerät entfernt die Lehrkraft sie selbst oder die Admin: Verwaltung → Konten → Aktionen → „Passkeys entfernen“.
- **QuizE-App:** Auf iPhone und iPad gehen Passkeys in einer App-Ansicht nur für Domains, die fest in der App stehen. Schulen haben
  eigene Domains. Deshalb öffnet die App für den Passkey kurz den Browser des Geräts und kehrt danach von selbst zurück. Das
  geht mit jeder Schul-Domain und ohne Einrichtung. Einzelheiten: `app/README.md`.
- **`/.well-known/assetlinks.json`** und **`/.well-known/apple-app-site-association`** liefert der Server aus, sobald in
  `app-links.json` ein Fingerabdruck bzw. eine Team-ID steht (sonst 404). Eine Schule mit eigener App setzt stattdessen
  `appLinks` mit demselben Aufbau in ihre `config.json`.

Tests: `node test/passkeys.js` (Server, alle Fehlerfälle) und `node test/passkeys-browser.js` (Chrome mit nachgebautem Gerät).

## Verwaltung per Kommandozeile (`admin.js`)

```bash
node admin.js make-admin name@schule.de   # Konto zur Admin ernennen (weitere Admins bleiben)
node admin.js remove-admin name@schule.de # Admin-Rechte entziehen (nur, wenn danach noch zwei Admins bleiben)
node admin.js set-email alt@schule.de neu@schule.de   # E-Mail-Adresse eines Kontos ändern
node admin.js list                        # Lehrkräfte auflisten (mit Admin und zweiter E-Mail-Adresse)
node admin.js reset-password name@schule.de   # neues Passwort (gilt sofort, alle Geräte werden abgemeldet)
node admin.js delete name@schule.de       # Lehrkraft samt Umfragen/Ergebnissen löschen (Admins: zwei bleiben)
node admin.js protokoll                   # Verwaltungsaktionen der letzten 90 Tage (wer hat was geändert)
node admin.js code                        # Registrierungscode anzeigen
node admin.js new-code                    # neuen Registrierungscode erzeugen
node admin.js school "Goethe-Gymnasium"   # Schulnamen setzen
node admin.js mail-off                    # Notfall: E-Mail-Versand aus (Anmeldung wieder ohne E-Mail-Code)
```
Nach Änderungen an `config.json` (Code, Schulname): `sudo systemctl restart quize-<domain>`.

## Datensicherung

Alles Wichtige liegt in `data/` (Konten, Umfragen, Bilder in `data/media/`, Kurzlinks, Ergebnisse)
und `config.json`. Diese beiden regelmäßig sichern, z. B. mit einem Snapshot der VM und zusätzlich einer Kopie auf einem anderen Rechner.
Bilder, die von keiner Umfrage mehr verwendet werden, löscht der Server nach 24 h automatisch.

**Vorschaubilder:** Übersicht und Folienliste zeigen kleine Fassungen der Bilder (höchstens 640 px), damit sie schnell laden und nicht ruckeln.
Der Browser berechnet sie beim ersten Anzeigen (`Thumbs` in `public/teacher.js`), der Server legt sie je Konto unter `data/thumbs/` ab. Der Ordner
muss nicht gesichert werden: Fehlt er, entstehen die Bilder neu. Er zählt nicht zum Speicherplatz eines Kontos. Gruppen und Geräte ohne Konto
berechnen sie nach jedem Laden der Seite neu.

**Konten und Organisationen (`konten.js`, SQLite):** Es läuft kein Datenbank-Dienst, die Dateien legt QuizE selbst an.
- `data/orgs/<id>/konten.db`: alles einer Organisation (Konten, Mitglieder, Codes, KI-Verbindungen, Protokoll der Verwaltung).
- `data/plattform.db`: Admins, Konten ohne Organisation und die Liste der Organisationen.
- Jedes Konto liegt nur in einer Datei. Ist es in mehreren Organisationen, kennen die anderen nur ID und Rolle. Die Dateien sind **nicht
  verschlüsselt**: Datensicherungen deshalb verschlüsselt ablegen. Wer den Server übernimmt, kommt an alle Organisationen; ganz getrennt sind
  Schulen nur mit eigener Installation und eigenem Benutzer auf dem Server.
- **Umstellung:** Beim ersten Start mit Node 22.13 oder neuer übernimmt QuizE `teachers.json`, `orgs.json` und `oauth.json`, vergleicht alles und
  benennt sie in `….vor-sqlite` um. Nach 14 Tagen werden sie gelöscht. Danach startet QuizE mit älterem Node nicht mehr.
- **Eine Organisation zurückholen:** QuizE anhalten, im Ordner der Organisation `konten.db` ersetzen, `konten.db.bak` und `konten.db-journal`
  (falls vorhanden) löschen, QuizE starten. Inzwischen gelöschte Konten aus der Sicherung sind dann wieder da.
- **Protokoll:** Wer hat Konten, Rechte, Codes oder Schlüssel geändert? 90 Tage lang, Anzeige mit `node admin.js protokoll`.

**Beschädigte Dateien (`store.js`, `konten.js`):** QuizE arbeitet nie mit leeren Daten weiter, wenn eine Datei beschädigt oder nicht lesbar ist.
- **Konten, Organisationen, Ordner, Einladungen, KI-Verbindungen und Rechtliches:** Neben der Datei liegt immer eine Kopie des letzten
  Stands (`….bak`). QuizE holt sie bei Bedarf selbst zurück und schreibt das ins Protokoll. Die beschädigte Datei bleibt als
  `….defekt` liegen (bitte löschen, wenn sie nicht mehr gebraucht wird, sie kann persönliche Daten enthalten). Ist auch die Kopie
  unbrauchbar, startet der Server nicht bzw. zeigt eine Meldung. Dann die Datei aus der Datensicherung zurückholen.
- **Nur die Datei einer Organisation ist unbrauchbar:** Diese Organisation ist gesperrt (Hinweis im Server-Protokoll und bei `node admin.js list`), ihre
  Konten können sich nicht anmelden. Alle anderen arbeiten weiter. Neue Konten und neue E-Mail-Adressen gehen erst wieder, wenn die Datei zurück ist.
- **Präsentationen einer Lehrkraft:** Es gibt keine Kopie. Diese Lehrkraft sieht eine Meldung, bis die Datei zurückgeholt ist. Alle anderen arbeiten weiter.
- **E-Mail-Einstellungen:** Solange `data/mail.json` beschädigt ist, kann sich niemand neu mit Passwort anmelden, damit der Anmeldecode nicht
  still wegfällt. Abhilfe: `node admin.js mail-off`, danach in der Verwaltung neu einrichten.

Die `.bak`-Dateien liegen auf demselben Server und ersetzen keine Datensicherung.

Hinweis zu Weblink-Bildern: Der Server lädt das Bild einmal herunter. Dafür braucht er ausgehenden
Internetzugang (Port 80/443). Links ins interne Netz (z. B. `192.168.…`) werden aus Sicherheitsgründen
abgelehnt.

## Datenschutz

- Schüler: kein Konto, nur ein frei gewählter Spitzname. Der freiwillige Schnellbeitritt speichert Name und Figur lokal für 90 Tage. Für Sperren und Umbenennungen hat jede Sitzung ihre eigene Zufallskennung. Antworten liegen während der Sitzung im RAM
  (plus Ausfall-Sicherungsdatei `data/sessions.json`). Nach Sitzungsende werden Namen und Einzelantworten
  gelöscht (beendete Sitzungen nach 15 min, vergessene nach 6 h; Tabellen-Spiele standardmäßig 2 Tage nach dem Ende, Einzelantworten sofort). Speichert die Organisation nichts, ist alles sofort beim Ende weg.
- Das Archiv enthält **zusammengefasste Ergebnisse ohne Namen**. Der direkte Export kann eine Bestenliste mit Spitznamen enthalten. Ausnahme: **eingesammelte Präsentationen**. Der eingetragene Name steht im
  Titel der Kopie, bis die Lehrkraft sie löscht oder umbenennt. Die Liste der Abgaben (`data/collects.json`) verschwindet mit dem Ende, spätestens nach 24 h.
- **Teilen in der Sitzung (Link oder Datei):** Hochgeladene Dateien werden nur durchgereicht – sie liegen ausschließlich
  im Arbeitsspeicher der laufenden Sitzung, nie auf der Festplatte, nicht in `data/sessions.json` und damit in keinem
  Backup. Sie verschwinden beim Entfernen, beim Ende der Sitzung oder bei einem Neustart des Servers. Abruf mit
  `Cache-Control: no-store`. Obergrenze für alle Sitzungen zusammen: 400 MB (`QUIZE_HANDOUT_RAM_MB`). Geteiltes
  **Material der Präsentation** wird direkt aus `data/material` gelesen (keine Kopie).
- KI-Anbindung (Prompt oder KI-Connector) hat keinen Zugriff auf Konten, Teilnehmende und Ergebnisse, nur auf freigegebene Präsentationen und die Bilder-Ablage.
  Was an den KI-Anbieter geht, entscheidet die Lehrkraft mit ihrem eigenen KI-Konto.
- Auslastungsmessung für Admins: Werte je Sitzung bis 24 Stunden nach dem Ende, Zusammenfassung des Servers höchstens 7 Tage,
  ohne Namen, Konto-IDs, Titel und IP-Adressen (siehe „Auslastung messen“).
- Schriften und Bibliotheken liegen lokal. Kein Werbetracking. Externe Videos werden erst nach Zustimmung geladen.
- Passwörter mit scrypt gehasht, signierte HttpOnly-Cookies, CSRF-Schutz, Content-Security-Policy,
  Bremsen gegen Durchprobieren (für Schul-NAT ausgelegt: viele Schüler hinter einer IP, siehe [Schutz des Beitritts](#schutz-des-beitritts)), gestaffelte Sperren bei falschen Gast- und Startschlüsseln (`keyguard.js`, Protokoll unter *Verwaltung → Sicherheit*).
- Kontodaten je Organisation in einer eigenen Datei. Verwaltungsaktionen stehen 90 Tage im Protokoll, mit den Namen der handelnden Person
  und des betroffenen Kontos (bei gelöschten Konten nur die ID).
- **Nutzungsbedingungen** (`/nutzungsbedingungen`, Vorlage `public/nutzungsbedingungen.html`): Wer sich registriert, muss zustimmen,
  auch der Server verlangt es (`terms: true`). Am Konto stehen Fassung, Zeitpunkt und bei eigenen Ergänzungen deren Prüfsumme.
  Bestehende Konten stimmen beim nächsten Öffnen einmal zu (nicht mitten in einer laufenden Sitzung), ebenso alle nach einer neuen
  Fassung. Das verlangt die Oberfläche, nicht jede einzelne Anfrage an den Server. Meldeadresse (Pflicht) und Zusätze stehen unter *Verwaltung → Rechtliches*; ändert sich
  der Text der Vorlage, `TERMS` in `legal.js` erhöhen. Den Text bitte vor dem Einsatz rechtlich prüfen lassen.
- Vorlage für den Datenschutzhinweis: `public/datenschutz.html`. Bitte die markierten Stellen ausfüllen
  und mit der/dem Datenschutzbeauftragten abstimmen. Die Bezeichnungen richten sich nach der Art der Organisationen auf der Plattform
  (verschiedene Arten: neutral). **Rechtsgrundlage und Aufsichtsbehörde** stehen unter *Verwaltung → Rechtliches*: Sind alle
  Organisationen Schulen, gilt ohne eigene Angabe der Text für staatliche Schulen in Hamburg. Sonst müssen beide eingetragen werden
  und erscheinen bis dahin gelb markiert.

## Entwicklung & Tests

```bash
node server.js        # http://localhost:3000
node test/smoke.js    # End-to-End-Test (444 Prüfungen): 40 simulierte Schüler, alle Fragetypen, Präsentationen, KI-Import, Neustart u. a.
node test/moderation.js         # Bildrechte bestätigen, Bilder und Präsentationen sperren (Teil von npm test)
node test/css.js                # Stylesheets: keine Klammer zu viel oder zu wenig (Teil von npm test)
node test/lang.js               # Sprachen: alles übersetzt, Standard je Organisation (Teil von npm test)
node test/words.js              # Bezeichnungen je Art der Organisation (Teil von npm test)
node test/tutorials.js          # Tutorials: Ziele und Beschriftungen gibt es noch, jeder Dialog hat eine Tour (Teil von npm test)
node test/tutorials-browser.js  # spielt alle Tutorials in Chrome durch, breit und schmal (--shots=ORDNER für Bilder)
node test/platform.js           # Server-Adressen nur über QZ (Browser und spätere App), Teil von npm test
node test/qr-parse.js           # App: Erkennung der QR-Codes von QuizE (app/launcher/qr.js), Teil von npm test
node test/pupil-key.js          # App: Schlüssel für Gruppen-Präsentationen, CORS, Smart App Banner, Teil von npm test
node test/passkeys.js           # Passkeys auf dem Server mit nachgebautem Gerät, alle Fehlerfälle (Teil von npm test)
node test/passkeys-browser.js   # Passkeys in Chrome mit virtuellem Gerät, auch der Weg der App (Teil von npm test, ohne Chrome übersprungen)
node test/install.js            # install.sh: Anforderungen vor dem Update, Ja/Nein-Rückfrage (Teil von npm test, ohne bash übersprungen)
node test/store.js              # Beschädigte Datendateien und Node-Prüfung beim Update (Teil von npm test)
node test/konten.js             # Konten in SQLite: Trennung, Umzug, Umstellung, beschädigte Dateien (Teil von npm test)
node test/talk.js               # Chat und Kommentare: Zugriff, Kürzel, Live-Verteilung, Fristen, Löschen (Teil von npm test)
node test/talk-browser.js       # Chat und Kommentare im Editor, Lehrkraft und Gruppe gleichzeitig in Chrome (Teil von npm test, ohne Chrome übersprungen)
node test/localorg.js           # Lokale Organisation: Frist, Sperren, Sichern, Sitzung und KI ohne Spuren in data/, E-Mail (Teil von npm test)
node test/localorg-browser.js   # dasselbe in Chrome mit nachgestellter App, auch Flugmodus und Zurückstellen (Teil von npm test)
node test/app-results-browser.js # Ergebnisse länger auf dem Gerät: Host und Mitspielende (Teil von npm test)
node test/collect.js            # Einsammeln auf dem Server: Ordner, Kopien, Grenzen, CORS, Neustart (Teil von npm test)
node test/collect-browser.js    # Einsammeln und Bauen ohne Anmeldung in Chrome, mit App-Startseite und Flugmodus (Teil von npm test, ohne Chrome übersprungen)
node test/app-cards.js          # QuizE-App: Karten der Gruppen-Präsentationen auf der Startseite (Teil von npm test, ohne Chrome übersprungen)
node test/splash-browser.js     # Laden und Anmelden ohne Brüche: Logo, bis die Übersicht vollständig ist, dann ein Übergang (Teil von npm test, ohne Chrome übersprungen)
node test/join-browser.js       # Beitritt in jedem Design und jeder Farbe: Kontraste, Kopfzeile, Platz am Handy (--shots=ORDNER für Bilder; Teil von npm test, ohne Chrome übersprungen)
node test/qa-browser.js         # Fragen-Übersicht am Beamer in jedem Design: Folie je Frage, Hintergrund wie die Folien, Kontraste, Bedienung (--shots=ORDNER, --theme=FARBE; Teil von npm test, ohne Chrome übersprungen)
node test/dock-browser.js       # Antworten immer unten und gleich groß, Tablet und Handy, Tastatur, Schalter (--shots=ORDNER; Teil von npm test, ohne Chrome übersprungen)
node test/tablet-browser.js     # Alle Aufgabentypen auf dem Tablet: kein Scrollen, Ziehen mit dem Finger (--shots=ORDNER, --design=NAME; Teil von npm test, ohne Chrome übersprungen)
```

Aufbau:

```
server.js            Backend (HTTP, Server-Sent Events, Präsentationen und Sitzungen als JSON-Dateien)
store.js             Lesen und Speichern der Datendateien: Kopie des letzten guten Stands, nie leere Daten bei Fehlern
konten.js            Konten, Organisationen, KI-Verbindungen: SQLite, je Organisation eine Datei, Umstellung von JSON
admin.js             Verwaltung per Kommandozeile
accounts.js          Admins, Einladung, Passwort ändern, SMTP-Einstellungen
logins.js            Anmeldung: Sitzung, gemerkte Geräte (Rotation), E-Mail-Code, Passwort vergessen
passkeys.js          Passkeys (WebAuthn): einrichten, anmelden, Weg über die App, /.well-known
app-links.json       Kennung der QuizE-App für /.well-known (Fingerabdruck Android, Team-ID iOS)
mail.js              E-Mail-Versand über SMTP (ohne Abhängigkeiten)
collect.js           Einsammeln per QR-Code: Kopien ohne Konto annehmen
league.js            Tabellen-Spiel (Ligen über mehrere Quizze, eigenes Tempo)
error-book.js        Lernheft: Auswertung falscher Antworten und möglicher Fehlvorstellungen
public/index.html    Schüler-App (student.js)
public/teacher.html  Lehrer-App: Login, Dashboard, Editor, Präsentation (teacher.js)
public/passkey.js    Passkeys in der Oberfläche: Anmeldeknopf, Bereich in „Mein Konto“, Seite für die App
public/league*.js    Tabellen-Spiel: Schüler (league.js, Landkarte league-map.js, Wege map-routes.js) und Beamer/Auswertung (league-host.js)
public/slip-signs.js   Zeichen für Fehlvorstellungen bei Aufgaben ohne Antwortmöglichkeiten (Server und Editor)
public/error-host.js   Lernheft für den Host: Rangliste, Fehlvorstellungen, Einzelansicht
public/collect-host.js  Einsammeln: Dialog mit Ordnerwahl und Ansicht für den Beamer
public/splash.js     Ladebild der Lehrer-App, der Mitmachen-Seite (auch per QR-Code) und der App-Startseite: Logo, bis die Ansicht vollständig ist (vor der Übersicht mindestens 1,5 Sekunden), dann ein Übergang. Beim Start der App läuft dasselbe Ladebild bis in die Übersicht durch (theme.js: Hell/Dunkel vor dem ersten Bild). Logo golden, solange die Plattform die Anmeldung bestätigt, sonst weiß (`platformLogo` in shared.js, Browser und App)
public/bauen.html    Bauen ohne Anmeldung und Abgeben (local.js, dazu teacher.js)
public/local-store.js   Gerätespeicher dafür (IndexedDB), auch für die App-Startseite
public/local-import.js  Lokale Präsentationen im Konto: hochladen, als „Lokal“ zeigen, vor dem Starten fragen
public/words.js      Bezeichnungen für Schule, Universität und Sonstige
public/tutorials.js  Texte und Schritte der Tutorials (zeigen auf data-tour="…")
public/luma.js       Luma, die Assistentin der Tutorials: Figur, Schreibanimation, Stimme (Dateien in public/luma/); begrüßt auch im lokalen Modus
features.js          Feature-Pakete: große Zusätze neben dem Update (Lumas Stimme, Lernlandkarten), landen in features/
tools/features.js    baut die Feature-Pakete, Stand in tools/features.json (behalten!)
tools/luma/voice.js  Lumas Stimme: fehlende Aufnahmen zeigen und bei ElevenLabs aufnehmen
public/tour.js       Ablauf der Tutorials („?“-Knopf, Hervorhebung, Bewegung, Tastatur)
public/shared.js     gemeinsame Helfer (QR, Komprimierung, Konfetti, Live-Verbindung, Server-Adresse QZ)
public/style.css     Design-System (hell als Standard, dunkel wählbar, mobil zuerst)
public/img/avatars.webp  Figuren-Bilder (erzeugt mit tools/avatars/render.mjs; tools/ wird nicht ausgeliefert)
public/vendor/       QR-Code (MIT), KaTeX-Formeln (MIT), pdf.js für PDF-Import (Apache-2.0),
                     Three.js (MIT, mit esbuild verkleinert, Aufruf steht in der Datei), Lucide-Auswahl (ISC/MIT)
ki.js                Anleitung/Prompt für KIs (Lehrplan-Recherche, Niveau, Bilder)
mcp.js               KI-Connector: MCP-Server + OAuth 2.1 (Anmeldung, Tokens, Werkzeuge)
public/SCHEMA.md     Datenformat (auch als Vorlage für KI-Prompts)
data/                wird automatisch angelegt (nicht ins Git)
app/                 QuizE-App für iOS/Android (Capacitor, eigene npm-Pakete, siehe app/README.md)
```

Umgebungsvariablen (optional): `PORT`, `HOST`, `DATA_DIR`, `CONFIG_FILE`.

**Server-Adresse in der Oberfläche (`QZ` in `shared.js`):** Server-Aufrufe, Bilder und Seiten des Servers laufen über
`QZ.url('/api/…')` (bzw. `api()` und `liveStream()`, die das selbst tun), Adressen für andere Geräte (Beitritts-Link,
QR-Codes, Teilen, Fernbedienung, Ordner-Links) über `QZ.link('/…')`, angezeigte Server-Namen über `QZ.host`. Im Browser
ist das genau wie bisher (relativ bzw. `location.origin`). In der geplanten App läuft die Oberfläche unter eigener
Herkunft und die Hülle gibt den Schulserver vor (`window.__QZ_SERVER__`, nur HTTPS) – deshalb nie `location.origin`
für Server-Adressen nehmen. `node test/platform.js` prüft das. Plan: `docs/App-Plan.md`.

**QuizE-App (`app/`):** Teilnehmen per Code oder QR-Code und dauerhafte Kacheln für Gruppen-Präsentationen, dazu die
Anmeldung für Lehrkräfte (Passwort oder Passkey). Die App
öffnet die Seiten des Schulservers in einer eigenen Ansicht (Kennung `QuizEApp/…`, `IN_APP` in `shared.js`). Der Server
braucht dafür nichts Zusätzliches. Optional zeigt Safari ein Smart App Banner, wenn in der `config.json`
`"appStoreId": "<Apple-ID der App>"` steht. Bauen und Einrichten: `app/README.md`.

## Schutz des Beitritts

Host und Teilnehmende haben im Schulnetz oft dieselbe öffentliche Adresse. Rechte hängen deshalb nie an der Adresse: Der Host steuert mit
Anmeldung oder Fernbedienungsschlüssel, jede teilnehmende Person hat ein eigenes Token. Den Beitritt schützt `joinguard.js` für Sitzungen und Tabellen-Spiele:

- **Codes durchprobieren:** Je Netz zählen nur *verschiedene falsche* Codes, höchstens 200 in 10 Minuten. Danach verrät der Server von dort nicht mehr,
  ob es einen Code gibt. Weiter gehen: der QR-Code des Hosts (er enthält einen Schlüssel, `?k=…`), wer schon dabei ist, und jeder Code,
  zu dem aus demselben Netz schon jemand verbunden ist, also auch der Host am Beamer. Im Klassenraum klappt das Eintippen weiter.
- **Viele Beitritte auf einmal:** Ab mehr als 60 in 5 Sekunden oder 200 in einer Minute, oder wenn sich mindestens 12 Beitritte nie verbinden, zählt jede neue
  Person erst mit, sobald ihre Seite verbunden ist. Echte Geräte merken davon nichts, einfache Skripte kommen nicht hinein.
- **Einlass:** Sind auch die verbundenen Geräte so viele, warten Neue. Wer in dieser Zeit dazukam und noch nichts beantwortet hat, wartet mit.
  Der Host sieht oben „… Personen warten auf Einlass“ und lässt sie einzeln oder zusammen ein. Nach „Alle einlassen“ greift der Schutz
  15 Minuten lang erst beim Vierfachen. Große Veranstaltungen mit mehr als 200 Beitritten in einer Minute sehen den Einlass einmal.
  Der Schalter **„Einlass bei Andrang“** beim Starten (Sitzung und Tabellen-Spiel, Standard: an) stellt das ab: Dann wartet niemand (`noGate`), Skripte ohne Verbindung bleiben trotzdem draußen.
  Ist kein Host verbunden, kommt nach 30 Sekunden alle 2 Sekunden eine Person von selbst hinein.
- **Je Person und Sitzung:** höchstens 8 offene Verbindungen je Person. Der Session-Server zählt Anfragen je Adresse *und* Sitzung, damit sich Klassen nicht gegenseitig bremsen.

Adressen stehen dafür nur im Arbeitsspeicher, als HMAC-Wert mit wechselndem Schlüssel. Nicht abgedeckt sind einzelne Störende mit wenigen falschen Namen
(Host: entfernen oder sperren) und Überlastungsangriffe auf die Leitung (Proxy oder Anbieter). Prüfen: `node test/joinguard.js`.

## Zugriff auf Schulnetze beschränken

Für den Plattformserver und den Session-Server stehen zwei optionale IP-Freigabelisten zur Verfügung. Ohne Eintrag gelten die bisherigen Zugangsregeln. Die Einstellungen liegen beim Serverbetreiber und gelten nach einem Neustart.

| Variable | Wirkung |
|---|---|
| `QUIZE_ALLOWED_IPS` | Begrenzt alle HTTP-Anfragen an QuizE, einschließlich Startseite, Anmeldung, Verwaltung, API und Teilnahme. Auch die Administration braucht Zugang aus einem erlaubten Netz. |
| `QUIZE_GUEST_HOST_IPS` | Begrenzt die Serverprüfung für Gaststarts sowie das Starten und Steuern ohne Konto. Andere Netze können weiterhin teilnehmen. Auf der vollständigen Plattform bleiben angemeldete Lehrkräfte unabhängig von dieser Liste. |
| `QUIZE_TRUSTED_PROXIES` | Einzelne IP-Adressen direkt vorgeschalteter Reverse Proxys. Bei einem solchen Absender wertet QuizE den letzten Eintrag in `X-Forwarded-For` aus. Fehlt eine gültige Angabe, greifen die Freigabelisten mit einer Sperre. |

Einzelne IPv4- und IPv6-Adressen sowie CIDR-Netze durch Komma trennen. Beide Freigabelisten können zusammen verwendet werden. Dann gelten für die Gast-Spielleitung beide Bedingungen. Die Freigabe des Gastbetriebs und der Startschlüssel des Session-Servers bleiben davon unabhängig. Leere oder fehlerhafte Listen verhindern den Start. Zum Aufheben einer Einschränkung die entsprechende Variable entfernen.

### Beispiel für einen Schulserver mit Domain

Bei systemd mit `sudo systemctl edit quize-SITE.service` eine Ergänzung für den installierten Dienst anlegen. SITE durch den tatsächlichen Installationsnamen ersetzen. Das Beispiel nimmt einen lokalen Reverse Proxy an. Die Dokumentationsadressen durch die öffentlichen Ausgangsadressen der Schulen ersetzen. Auch die IPv6-Netze der Geräte berücksichtigen.

```ini
[Service]
Environment="QUIZE_ALLOWED_IPS=192.0.2.10,198.51.100.20,2001:db8:1234::/48"
Environment="QUIZE_TRUSTED_PROXIES=127.0.0.1,::1"
```

Danach `sudo systemctl restart quize-SITE.service` ausführen. Für eine öffentlich erreichbare Plattform mit Gast-Spielleitung nur im Schulnetz oben `QUIZE_ALLOWED_IPS` durch `QUIZE_GUEST_HOST_IPS` ersetzen. Beim Session-Server die Variablen direkt als `NAME=Wert` in `/etc/quize-session.env` eintragen. Im LAN kann zum Beispiel `QUIZE_ALLOWED_IPS=192.168.10.0/24` passen. Bei direkter Verbindung ohne Proxy die Zeile für `QUIZE_TRUSTED_PROXIES` weglassen.

Der Proxy muss die tatsächliche Client-IP rechts anfügen oder den Header damit überschreiben, etwa in nginx mit `proxy_set_header X-Forwarded-For $remote_addr;`. QuizE erwartet einen direkt vorgeschalteten Proxy. Bei mehreren Stationen die Adressprüfung am äußeren Proxy konfigurieren und die geprüfte Adresse kontrolliert weiterreichen. Den Backend-Port vor direktem Zugriff schützen. Die Proxy-Adresse selbst gehört nicht in die Liste der Schuladressen. Proxy-Caches und direkt ausgelieferte Dateien separat absichern. Siehe [MDN zu X-Forwarded-For](https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/X-Forwarded-For) und [Node.js zu IP-Netzen](https://nodejs.org/api/net.html#class-netblocklist).

Nach der Änderung im Schul-WLAN und über Mobilfunk prüfen. Bei einer globalen Sperre liefert `/api/info` im erlaubten Netz HTTP 200 und außerhalb HTTP 403. Für die Gast-Spielleitung mit `/api/guest/info` prüfen. Bei einer Fehleinstellung die Liste über den Serverzugang korrigieren und den Dienst neu starten. Die Sperre gilt für neue Anfragen. Bereits auf Geräten gespeicherte Inhalte bleiben lokal verfügbar.

## Unterricht im LAN ohne Internet

Nach der Installation reicht für Live-Runden eine Verbindung zum QuizE-Server. Serverpaket, Node.js, ggf. HTTPS-Proxy und Avahi sowie die App vorab installieren. Der Node-Server benötigt beim Start keinen Paketdownload. Die Browser können auch beim ersten Besuch die Oberfläche direkt vom lokalen Server laden.

| Einsatz | Vorbereitung |
| --- | --- |
| Nur Live-Runden, Präsentationen auf dem Gerät | [Session-Server](#session-server) mit Startschlüssel und lokalem HTTPS einrichten. Die Schulplattform kann ausgeschaltet bleiben. |
| Schulkonten, gespeicherte Präsentationen und Ergebnisse | Vollständige Plattform mit lokaler HTTPS-Adresse betreiben. In der bestehenden `config.json` das Feld `"updates": false` ergänzen und neu starten, damit die automatische Online-Suche entfällt. Vorab lokale Anmeldungen testen. |

Ein WLAN-Router kann auch ohne Internetanschluss Adressen und lokale Namensauflösung bereitstellen. Eine feste Adresse oder DHCP-Reservierung für den Server vorsehen. Der Name im QR-Code muss im WLAN auf die interne Adresse zeigen. Alle Geräte müssen der HTTPS-Zertifikatskette vertrauen. Gültigkeit, Geräteuhren und Erneuerung vorab prüfen. Bei direktem TLS am Session-Server die vollständige Kette mitliefern. `localhost` bezeichnet auf dem Handy das Handy selbst.

Bilder vorab in der Präsentation speichern. YouTube, externe Links, Bildersuche im Internet und externe KI-Dienste brauchen weiterhin Zugang zum jeweiligen Dienst. Für E-Mail muss der konfigurierte Mailserver erreichbar sein.

### Probelauf vor dem Unterricht

1. In einem Test-WLAN den Internet-Uplink trennen, WLAN und lokalen DNS aktiv lassen. Am Testhandy mobile Daten abschalten und bei der Meldung „Kein Internet“ im WLAN bleiben. Server ohne Internet starten.
2. Auf einem zweiten Gerät in einem frischen Browserfenster `https://quiz.schule.example/api/info` mit dem tatsächlichen Namen und ggf. Port öffnen. Beim reinen Session-Server muss `"sessionOnly":true` erscheinen. Bei Problemen zuerst DNS, Zertifikat, Firewall und WLAN-Client-Isolation prüfen.
3. Über dieselbe Adresse eine Präsentation mit Bild und Auswahlfrage starten. In der App bei fehlendem LAN-Fund die Adresse manuell eingeben. Auf dem Handy per QR-Code oder über die lokale Startseite per Code beitreten.
4. Bild und Frage anzeigen, abstimmen und den Ergebniswechsel am Beamer prüfen. Bei verzögerter Anzeige die SSE-Pufferung am Proxy prüfen. Die Handyseite neu laden, die nächste Frage testen und die Runde beenden. Am reinen Session-Server darf der Code danach keine Sitzung mehr öffnen.

Im Quellordner prüfen `node test/session-only.js --long` und `node test/app-cards.js` (Chrome und Node ab 22) den Betrieb auf Loopback. Die Tests blockieren ausgehende TCP-Verbindungen und Fetch im Serverprozess. Der App-Test simuliert zusätzlich ein Gerät, das trotz erreichbarem Server offline meldet. WLAN, Zertifikatsvertrauen und native LAN-Suche müssen vor Ort geprüft werden.

## Session-Server

Für eine Unterrichtsrunde im LAN startet dieselbe Anwendung mit `node server.js --session-only` oder `npm run start:session`. Alternativ setzt man `QUIZE_SESSION_ONLY=1`. Der Modus liest keine Schulkonfiguration und braucht kein Datenverzeichnis. Für den normalen Schulbetrieb bleibt `npm start` unverändert.

### Auf einem Raspberry Pi einrichten

1. Eine unterstützte Node.js-LTS-Version installieren und das QuizE-Serverpaket unter `/opt/quize` entpacken. Die Systemdateien gehören root und müssen vom Dienst lesbar sein. Die Vorlage erwartet Node unter `/usr/bin/node`. Das normale `install.sh` installiert den Schulbetrieb und wird hier nicht gebraucht.
2. Einen zufälligen Startschlüssel erzeugen, etwa mit `openssl rand -hex 24`. Die Datei `/etc/quize-session.env` nur für root lesbar anlegen (Modus 0600). Die drei Zeilen unten eintragen und den Platzhalter durch den erzeugten Wert ersetzen. Nur die Spielleitung erhält den Schlüssel.
3. Den Dienst installieren und starten. Der Dienst bindet sich zunächst nur an den Rechner selbst.

```ini
QUIZE_HOST_KEY=<zufälliger Startschlüssel>
HOST=127.0.0.1
PORT=3000
```

```sh
sudo install -m 0644 /opt/quize/quize-session.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now quize-session
curl -fsS http://127.0.0.1:3000/api/info
```

Die Antwort enthält `"sessionOnly":true`. Im LAN eine intern auflösbare HTTPS-Adresse mit einem auf allen Geräten vertrauenswürdigen Zertifikat verwenden. Ein lokaler Reverse-Proxy kann Anfragen an `127.0.0.1:3000` weitergeben. Dabei SSE ohne Pufferung, mindestens 25 MiB Upload, lange Lesezeit und das Überschreiben der Header `X-Forwarded-Proto` und `X-Forwarded-For` konfigurieren. Zugriffsprotokolle und das Zwischenspeichern von Anfragen auf der Festplatte am Proxy deaktivieren. URLs von Live-Verbindungen können Zugangsschlüssel enthalten.

Alternativ HTTPS direkt in QuizE betreiben. Dazu `HOST` auf die LAN-Adresse setzen und `QUIZE_TLS_CERT` und `QUIZE_TLS_KEY` als Pfade zur PEM-Zertifikatskette und zum privaten Schlüssel setzen. In systemd lassen sich diese Dateien mit `LoadCredential` für den dynamischen Dienstbenutzer bereitstellen. Nach Änderungen den Dienst neu starten. Ohne TLS lauscht der Session-Server nur auf Loopback. Den Zugang per Firewall auf das Unterrichtsnetz begrenzen. Die App akzeptiert im regulären Build nur HTTPS.

### Unterricht durchführen

In der App **Erstellen → Lokal → Mit Server verbinden** wählen und die Adresse des Session-Servers eintragen. Im Browser die Serveradresse öffnen und **Erstellen** wählen. Über **Starten** den Ablauf festlegen und den Startschlüssel eingeben. Im Browser bleibt die Startberechtigung über ein signiertes Sitzungscookie erhalten. Mit „Server und Startberechtigung merken“ erhält das Gerät ein dauerhaft gespeichertes Token. QuizE fragt erst wieder nach, wenn sich der Schlüssel ändert oder das Gerät 365 Tage nicht gestartet hat. Die Klasse tritt per Code oder QR-Code bei.

Die Präsentation wird beim Start samt Bildern in den Arbeitsspeicher übertragen. Dateianhänge bleiben auf dem Gerät. Anmeldungen, Konten, dauerhafte Umfragen, Auswertungen und der KI-Connector sind deaktiviert. Bis zu fünf Sitzungen sind gleichzeitig möglich. **Beenden** entfernt die Sitzung und ihre Bilder unmittelbar aus dem Serverbestand. Die Spielleitung kann den angezeigten Endstand weiterhin sehen. Der Server beendet verwaiste Sitzungen nach rund zehn Minuten ohne verbundene Spielleitung, alle Sitzungen spätestens nach rund sechs Stunden. Ein Neustart beendet alle laufenden Runden. Eine Schlüsseländerung erfordert ebenfalls einen Neustart.

**Falsche Schlüssel:** Nach fünf falschen Startschlüsseln sperrt der Server das Netz der Quelle (IPv4-Adresse bzw. IPv6-/64-Netz) für 1 Minute, bei jeder weiteren Sperre länger (5, 15, 60 Minuten). Danach gibt es je zwei Versuche, nach einem Tag ohne Fehlversuch beginnt es von vorn. Zwei Versuche vor der Sperre warnt die Antwort, die App zeigt die Wartezeit an. Geräte mit Token und Browser mit Sitzungscookie brauchen keinen Schlüssel und sind nie betroffen. Ein richtiger Schlüssel setzt den Zähler zurück. Das Netz gilt dann 30 Tage als bekannt und hat zehn Versuche (Schul-NAT). Gesperrte Anfragen prüfen den Schlüssel gar nicht erst. Kommen von vielen Adressen zusammen viele falsche Schlüssel, haben unbekannte Netze 30 Minuten lang nur zwei Versuche. Sperren stehen mit Adresse im Serverprotokoll (`[Schlüsselschutz]`), etwa für fail2ban oder eine Firewall. Der Session-Server speichert nichts, ein Neustart setzt alles zurück.

Prüfung im Quellordner mit `node test/session-only.js --long`. Der Test verwendet nur Loopback und ein leeres temporäres Verzeichnis.

### Automatische Suche im LAN

In der App **Erstellen → Starten** wählen. Das Menü „Womit starten?“ sucht sofort nach angekündigten QuizE-Diensten und prüft gleichzeitig alle bekannten Server: grüner Punkt „Verfügbar“, roter Punkt „Nicht verfügbar“. Alternativ führt **Bei einer Plattform anmelden** zur Schulauswahl. Nach der Serverwahl folgen die Einstellungen der Sitzung. Wer an einer Plattform angemeldet ist, startet ohne dieses Menü direkt dort. Im Browser gilt immer der Server der geöffneten Seite, sofern er Sitzungen ohne Konto erlaubt. Die Auswahl der Adresse ist erforderlich, bevor QuizE Präsentationsinhalte überträgt. Bei der ersten Suche den Zugriff auf das lokale Netzwerk erlauben. Die Suche läuft über DNS-SD mit dem Diensttyp `_quize._tcp`. Die Plattformen verwenden [Android NSD](https://developer.android.com/develop/connectivity/wifi/use-nsd) und [Apple Bonjour](https://developer.apple.com/documentation/bundleresources/information-property-list/nsbonjourservices).

Den Server im gleichen lokalen Netz auf einem Raspberry Pi oder unter Debian wie folgt einrichten.

1. Mit `sudo apt install avahi-daemon avahi-utils` die Dienstankündigung installieren. Dann `sudo systemctl enable --now avahi-daemon` ausführen.
2. In `/etc/quize-session.env` die Zeile `QUIZE_LAN_URL=https://quiz.schule.example` ergänzen. Die Beispieladresse durch den tatsächlichen HTTPS-Namen ersetzen, bei einem anderen Port als 443 auch den Port angeben. Der Name muss im WLAN auf die erreichbare Adresse des Servers oder HTTPS-Proxys zeigen. Das Zertifikat muss für diesen Namen gültig sein.
3. Mit `sudo systemctl restart quize-session` starten. Ein Neustart beendet laufende Sitzungen. Bei der vollständigen Plattform dieselbe Umgebungsvariable im Dienst der Plattform setzen und dort zusätzlich den Gastbetrieb aktivieren.
4. Über `avahi-browse -rt _quize._tcp` auf einem zweiten LAN-Rechner prüfen, ob der Dienst mit dem TXT-Feld `url` sichtbar ist. Ohne Variable gibt es keine Ankündigung. WLAN-Client-Isolation, getrennte VLANs oder blockiertes Multicast können die Suche verhindern. Bei einem Server im Internet die HTTPS-Adresse direkt eingeben.

Nach einem erfolgreichen Start merkt sich das Gerät die letzten 20 Serveradressen. Unter **Erstellen → Lokal → Session-Server** lassen sich Adressen hinzufügen und über den Papierkorb entfernen. Die Liste enthält keine Schlüssel. Das Token des Geräts liegt daneben, der Papierkorb löscht es mit. Ein weiterhin im Netzwerk angekündigter Server kann auch nach dem Entfernen als LAN-Fund erscheinen. Browser zeigen die aktuelle Plattform, gespeicherte Adressen und die manuelle Eingabe an. Die automatische Bonjour-Suche ist eine Funktion der nativen App.

### Gast-Sitzungen auf einem vollständigen Plattformserver

Standardmäßig ist der Gastbetrieb ausgeschaltet. Die Anmeldung und alle regulären Kontofunktionen bleiben bei Freigabe erhalten. Vorab unter **Verwaltung → E-Mail** den Versand einrichten und testen. Unter **Verwaltung → Plattform → Gast-Sitzungen aktivieren** die Warnung prüfen und ausdrücklich bestätigen. QuizE sendet jedem Admin eine eigene Nachricht an die Hauptadresse. Erst wenn der Mailserver alle Nachrichten angenommen hat, wird die Freigabe gespeichert. Die Annahme durch den Mailserver ist keine Zustellgarantie.

**Schlüssel je Organisation (Pflicht):** Admins und Leitungen legen unter **Verwaltung → Organisationen** bzw. **Meine Organisation → Gast-Sitzungen** einen Schlüssel mit 10 bis 64 Zeichen fest. Zu leicht zu erratende Schlüssel lehnt QuizE ab: häufige Passwörter, Wiederholungen, Name der Organisation oder Plattform, naheliegende Wörter wie „Schule“ oder „Gast“, Jahreszahlen und eine angehängte Zahl zählen nicht mit, übrig bleiben müssen mindestens 8 Zeichen. **Zufällig** schlägt einen sicheren Schlüssel vor. Schlüssel von vor dieser Prüfung bewertet der Server beim nächsten Start damit. Ist einer zu einfach, warnen die Organisation und **Verwaltung → Sicherheit**. Ohne Schlüssel startet niemand eine Gast-Sitzung, auch nicht nach einem Update von einer Version ohne Schlüssel. Mit „Server und Startberechtigung merken“ gibt ein Gerät ihn nur beim ersten Start ein. Danach nutzt es ein signiertes Token, das 365 Tage gilt und sich bei jedem Start verlängert. Es liegt im lokalen Speicher der App oder des Browsers. Wer das Gerät benutzt, kann also starten. Ein neuer Schlüssel macht alle Token der Organisation ungültig, etwa nach dem Verlust eines Geräts. Laufende Sitzungen gehen dann weiter. Das Entfernen des Schlüssels beendet sie. Gespeichert wird in `data/orgs.json` nur ein scrypt-Hash. App-Versionen ohne passendes Eingabefeld können nicht starten.

Gespeichert ist der Schlüssel nur als Hash, dazu zum Wiedererkennen Anfang und Ende (`ab***yz`). Bei Schlüsseln aus Versionen bis 1.0.93 erscheint das nach dem nächsten Start mit diesem Schlüssel. Wird der Schlüssel festgelegt, geändert oder entfernt, bekommen alle Leitungen der Organisation eine E-Mail (ohne den Schlüssel), sofern der Versand eingerichtet ist. Beim Ändern lassen sich auf Wunsch alle laufenden Gast-Sitzungen der Organisation sofort beenden; sonst gehen sie weiter, und die Geräte brauchen den neuen Schlüssel beim nächsten Start. Darunter steht, wie viele Geräte gerade über den Gast-Zugang präsentieren und wie viele Teilnehmende verbunden sind.

**QR-Code zum Verbinden:** Sind Gast-Sitzungen aktiv und hat eine Organisation einen Schlüssel, gibt es für sie einen QR-Code: für Admins unter **Verwaltung → Plattform**, für Admins und Leitungen in der Organisation unter **Gast-Sitzungen → QR-Code anzeigen**. Die Kamera öffnet `/bauen.html` auf der Plattform, die App liest ihn über **QR-Code scannen** oder **Lokal → Session-Server**. Nach einer Rückfrage mit der Adresse ist das Gerät verbunden, ohne Eingabe des Schlüssels. Der Code enthält einen signierten Zugang (`qzq1.…`), nicht den Schlüssel. Er steht in der Adresse hinter `#` und damit in keinem Server-Protokoll. Er läuft nicht ab, gilt nur in den erlaubten Netzen und wird ungültig, sobald der Schlüssel geändert oder entfernt wird. Der QR-Code ist so geheim wie der Schlüssel: nicht ins Netz stellen, nur in abgeschlossenen Räumen aufhängen, zu denen nur Berechtigte Zutritt haben, nicht an Unbefugte weitergeben. Diese Warnungen stehen im Fenster, auf dem Ausdruck, bei der Organisation und in der E-Mail an die Leitungen, wenn der Schlüssel festgelegt oder geändert wird. Ältere App-Versionen kennen den QR-Code noch nicht.

**Erlaubte Netze (optional):** An derselben Stelle lassen sich über „Netze eintragen“ bis zu 50 Adressen oder Bereiche eintragen. Dann gehen Starten, Steuern und Beitreten bei Gast-Sitzungen dieser Organisation nur noch von dort. Geräte im Mobilfunk sind ausgeschlossen. Es zählt die Adresse, die am Server ankommt, bei einem Server im Internet also die öffentliche Adresse der Schule. Hinter einem Proxy muss dieser die Client-IP weitergeben, siehe [Zugriff auf Schulnetze beschränken](#zugriff-auf-schulnetze-beschränken). Zeigt der Knopf „Mein Netz“ die Adresse des Proxys, stimmt das noch nicht. `QUIZE_ALLOWED_IPS` und `QUIZE_GUEST_HOST_IPS` gelten zusätzlich.

Wer Schlüssel hat und den Server erreicht, kann eigene Inhalte anbieten. Auf öffentlichen Servern auch am Proxy Verbindungen und Anfragen begrenzen. Für geschützte Verbindungen die [OWASP-Empfehlungen zum Sitzungsschutz](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) beachten.

**Durchprobieren der Schlüssel:** Es gelten dieselben Sperren wie beim [Session-Server](#unterricht-durchführen). Sind alle Organisationen mit Schlüssel auf erlaubte Netze begrenzt, prüft QuizE Schlüssel von anderswo gar nicht erst. Gegen Raten aus dem Internet hilft das am meisten. Damit eine Flut den Server nicht mit scrypt auslastet, prüft er von unbekannten Netzen höchstens 60 Schlüssel je Minute. Bekannte Netze sind davon ausgenommen. **Verwaltung → Sicherheit** zeigt Sperren, Angriffsmodus und Überlastung mit Zeit, Bereich und Netz der Quelle, dazu richtige und falsche Schlüssel je Tag. Daneben stehen Hinweise, ob Gast-Sitzungen besser ausgeschaltet oder auf Netze begrenzt werden. Im Angriffsmodus erhalten alle Admins höchstens einmal am Tag eine E-Mail. Die Einträge (`data/keyguard.json`) verfallen nach 30 Tagen. Bekannte Netze stehen dort nur als HMAC-Wert, gesperrte Quellen mit Adresse.

**Gleichzeitige Gast-Sitzungen:** Die Grenze gilt je Organisation, nicht für den ganzen Server. Admins legen unter **Verwaltung → Organisationen → Gast-Sitzungen** eine Obergrenze von 0 bis 50 fest (ohne Angabe 5). Leitungen können darunter eine eigene Grenze wählen; es gilt der kleinere Wert. Mit 0 sind Gast-Sitzungen für diese Organisation ausgeschaltet: Laufende enden sofort, der Schlüssel bleibt gespeichert. Ein kleinerer Wert über 0 beendet nichts, er gilt für neue Starts. Eine gemeinsame Grenze für alle Organisationen gibt es nicht. Auf kleinen Servern die Obergrenzen entsprechend wählen, denn Gast-Sitzungen liegen samt Bildern im Arbeitsspeicher. Der Session-Server erlaubt weiterhin insgesamt fünf Sitzungen.

Erlaubt sind pro Start bis zu 8 MiB einschließlich eingebetteter Bilder. Die Plattform begrenzt Startversuche und gleichzeitige Uploads. Gäste erhalten nur für ihre eigene Sitzung einen zufälligen Steuerschlüssel. Sie dürfen keine Konten, dauerhaft gespeicherten Präsentationen oder Ergebnisse abrufen. Gast-Präsentationen und Antworten werden weder in die Wiederherstellung laufender Sitzungen noch in die Ergebnisablage aufgenommen. Der normale Schulserver behält seine allgemeine Betriebsstatistik. **Gast-Sitzungen ausschalten** beendet alle laufenden Gast-Sitzungen und stoppt die LAN-Ankündigung. Sitzungen angemeldeter Personen laufen weiter.

## Lizenz

Beim Server-Release erzeugt `npm run release` das öffentlich abrufbare Archiv `/licenses/quize-source.tar.gz` aus den ausgelieferten Programmdateien und den Build-Skripten. Die Lernlandkarten liegen weder darin noch im Update, sondern in ihrem Feature-Paket. Ist das Update größer als 60 MiB (`MAX_PACKAGE` in `updater.js`), bricht der Bau ab, weil die Server es sonst ablehnen. Nach Änderungen neu bauen und den Link „Lizenz und Quellcode“ auf der Startseite prüfen. Die lokale Entwicklungsumgebung erzeugt kein öffentliches Archiv. Zugangsdaten gehören ausschließlich in die dafür vorgesehene lokale Konfiguration.

Server und Weboberfläche stehen unter [AGPLv3](public/licenses/AGPL-3.0-only.txt). Auch kommerzielles Hosting ist erlaubt. Wer eine geänderte Fassung über ein Netzwerk betreibt, muss den Nutzern den passenden Quellcode nach Abschnitt 13 zugänglich machen. Für den eigenen Code der App-Hülle gilt Apache 2.0, für die Dokumentation CC BY 4.0. Name und Logos bleiben vorbehalten. Die [Lizenzübersicht](LICENSE.md) erklärt die Abgrenzung.

Fremde Bestandteile behalten ihre eigenen Lizenzen: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).
