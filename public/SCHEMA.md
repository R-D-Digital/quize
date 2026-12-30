# QuizE-Format (Version 2)

Eine Umfrage oder Präsentation ist **ein JSON-Objekt** mit einer Liste `questions`. Jedes Element
ist entweder eine **Folie** (`"type": "content"`) oder eine **Frage**. Die Reihenfolge der Liste ist
die Reihenfolge im Unterricht. Dateien heißen `*.quize` und enthalten genau dieses JSON.

```json
{
  "format": "quize",
  "version": 2,
  "title": "Satz des Pythagoras",
  "theme": "ozean",
  "qa": true,
  "questions": [
    { "type": "content", "layout": "title", "title": "Der Satz des Pythagoras", "text": "Mathematik · Klasse 8" },
    { "type": "content", "layout": "text", "title": "Worum geht es?",
      "text": "- Gilt in **rechtwinkligen** Dreiecken\n- Es gilt: $$a^2 + b^2 = c^2$$" },
    { "type": "quiz", "during": true, "title": "Welche Seite ist die Hypotenuse?",
      "options": ["Die längste Seite", "Die kürzeste Seite"], "correct": [0] },
    { "type": "choice", "title": "Wie geht es dir?", "options": ["Gut", "Geht so", "Müde"] },
    { "type": "scale", "title": "Wie sicher bist du?", "min": 1, "max": 5, "labels": ["unsicher", "sicher"] },
    { "type": "wordcloud", "title": "Was fällt dir ein?", "maxEntries": 3 },
    { "type": "open", "title": "Welche Frage hast du noch?", "maxEntries": 1 },
    { "type": "ranking", "title": "Sortiere nach Größe", "options": ["Elefant", "Pferd", "Maus"] },
    { "type": "estimate", "title": "Wie hoch ist der Mount Everest?", "correct": 8849, "unit": "m", "time": 30 },
    { "type": "gap", "title": "Ergänze den Merksatz.", "text": "In einem [rechtwinkligen] Dreieck heißt die längste Seite [Hypotenuse].", "time": 45 },
    { "type": "match", "title": "Was gehört zusammen?", "options": ["Frankreich", "Italien"], "pairs": ["Paris", "Rom"] },
    { "type": "group", "title": "Welche Wortart?", "groups": ["Nomen", "Verb"], "options": ["Haus", "laufen", "Baum"], "correct": [0, 1, 0] }
  ]
}
```

## Oberste Ebene

| Feld | Pflicht | Werte | Bedeutung |
|---|---|---|---|
| `format` | – | `"quize"` | Kennung |
| `version` | – | `2` | Formatversion |
| `title` | ✓ | Text, max. 120 | Titel |
| `theme` | – | `bordeaux` `koralle` `terrakotta` `kakao` `sonne` `gelb` `oliv` `limette` `wald` `mint` `petrol` `nacht` `himmel` `ozean` `marine` `violett` `flieder` `beere` `rosa` `papier` | Farbschema |
| `qa` | – | `true`/`false` | Schüler dürfen jederzeit Fragen an die Lehrkraft schicken |
| `questions` | ✓ | Liste (max. 150, mit Stufen max. 320) | Folien und Fragen |
| `sources` | – | Liste (max. 60) | Weitere **Quellen** neben den Bildern: `{ "text": "Autor: Titel, Jahr", "url": "https://…" }`, Text oder Link genügt. Sichtbar nur auf einer Folie mit `layout: sources` |
| `outline` | – | Liste (max. 12) | **Gliederung**: Abschnitte `{ "id": "a1", "title": "Grundrechenarten", "color": "blau", "tag": "Übung" }`. `color`: `blau` `tuerkis` `gruen` `oliv` `ocker` `orange` `rot` `pink` `violett` `grau` `azur` `cyan` `petrol` `smaragd` `bernstein` `koralle` `himbeere` `flieder` `lila` `schiefer`, passend zum Folien-Design `design1` … `design5`, passend zum Farbthema `stil` `stil2` `stilhell` `stil2hell`, hell `gelb` `apricot` `rosa` `lavendel` `himmel` `mint` `limette` `hellgrau`; `tag` (Kurztext, max. 20) ist optional. Elemente verweisen mit `sec` darauf; die Reihenfolge ergibt sich aus der ersten Folie je Abschnitt. |
| `levels` | – | `true` | Quiz mit vier **Schwierigkeitsstufen** (je Stufe eigene Fragen, Stufe je Element in `level`); die Lehrkraft wählt beim Start, welche Stufe gespielt wird. Auch gruppiert möglich: `"levels": { "grundlegend": [...], "leicht": [...], "mittel": [...], "schwer": [...] }` |

## Gemeinsame Felder aller Elemente

| Feld | Bedeutung |
|---|---|
| `type` | `content`, `video`, `choice`, `quiz`, `truefalse`, `wordcloud`, `open`, `scale`, `ranking`, `estimate`, `gap`, `match`, `group` |
| `at` | nur Fragen und Folien direkt nach einem `video`: Haltepunkt im Video (siehe Video-Quiz) |
| `title` | Frage bzw. Folienüberschrift (max. 400 Zeichen) |
| `creditTitle` | Titel des Bilds mit Link zur Fundstelle, z. B. `[Kreuzspinne](https://commons.wikimedia.org/wiki/File:…)`; steht fett neben dem Bildnachweis und auf der Quellenfolie. Bei Quizfragen erscheint er am Bild erst mit der Auflösung, weil er die Lösung verraten könnte. Mehrere Bilder wie bei `credit` mit „ / “ trennen. Für `image2` und `bg`: `credit2Title`, `bgCreditTitle` |
| `sec` | Abschnitt der Gliederung (`id` aus `outline`): steht beim Präsentieren als farbiges Badge unten links. Fragen zu einer Folie (`during`, `at`) übernehmen den Abschnitt der Folie. |
| `notes` | Notizen nur für die Lehrkraft (Referentenansicht), nie auf Schülergeräten. Optional – von einer KI nicht nötig. |
| `during` | nur Fragen: `true` = erscheint schon **während der vorherigen Folie** auf den Handys; danach folgt automatisch die Ergebnisfolie. Gilt nur direkt nach einer Folie (oder nach weiteren `during`-Fragen derselben Folie). |
| `level` | nur bei Quizzen mit Stufen: `"grundlegend"`, `"leicht"`, `"mittel"` oder `"schwer"` (auch `0`–`3`; gespeichert als `lvl`). Fehlt es bei einem gestuften Quiz, gilt `"mittel"`. |
| `taskTime` | nur Fragen mit `during`: Zeit in Sekunden (1–600) ab „Aufgabe stellen“; danach endet die Aufgabe von selbst. Am Beamer als runder Countdown (klein und groß), auf den Handys oben. Quiz: Punkte sinken bis Ablauf auf die Hälfte. Fehlt = ohne Zeit. |
| `readTime` | nur Fragen: Lesezeit in Sekunden (`5`, `7` oder `10`): Die Frage steht schon da, die Antworten sind verdeckt, der Quiz-Timer startet danach. Andere Werte werden gerundet (alte `3` → `5`). Fehlt = keine Lesezeit. Bei `during` ignoriert. |
| `image` | wird von QuizE gesetzt (hochgeladenes Bild). In Dateien stattdessen `imageData` (data-URL). |
| `svg` | Skizze als SVG-Code (z. B. von einer KI). Wird beim Speichern bereinigt (nur Zeichenelemente, keine Skripte/Links) und als Bild abgelegt. |
| `imageUrl` | Link zu einem Bild (auch Wikimedia-Commons-Dateiseite). Wird einmal auf den Server geladen – Schülergeräte kontaktieren nie fremde Server. |
| `credit` | Bildnachweis (z. B. „Urheber · Lizenz · Wikimedia Commons“), klein am Bild angezeigt; bei mehreren Antwortbildern mit „ / “ getrennt; Links als `[Linktext](https://…)` – angezeigt wird nur der Linktext |
| `optionImages` | nur `quiz`, `choice`, `ranking`, `match` (linke Seite) und `group` (Karten): Bilder zu den Antwortoptionen, gleiche Reihenfolge wie `options` – je Eintrag SVG-Code, ein Bild-Link (z. B. Wikimedia-Commons-Dateiseite), eine data-URL oder `""` für kein Bild |
| `aim` | nur Aufgaben mit Punkten: didaktischer Zweck in einem Satz (max. 300). Sieht nur die Lehrkraft, wie `insights` |
| `insights` | Liste mit bis zu 4 kurzen Aspekten, was sich an den Antworten erkennen lässt (je max. 160) |
| `misconceptions` | mögliche Fehlvorstellungen (je ein Satz, max. 160) für das Fehlerheft, als Text oder `id` aus der Sammlung. Bei `quiz` und `truefalse` gehört `misconceptions[i]` zu `options[i]`, richtige und zufällige Antworten bekommen `""`. Bei `gap`, `match`, `group`, `ranking` und `estimate` höchstens ein Eintrag, dazu `sign`. Die Sammlung steht neben `questions`: `"misconceptions": [{"id": "a", "text": "…", "source": "Autor: Titel, Jahr, Link"}]` |
| `sign` | Erkennungszeichen dieser einen Fehlvorstellung bei `gap` (`"1 → Wort"`), `match` (`"Eintrag → falscher Partner"`), `group` (`"Karte → falsche Gruppe"`), `ranking` (`"zuerst → danach"`, verdreht) und `estimate` (`"12"` oder `"10–20"`). Nur wenn die Antwort es zeigt, zählt die Fehlvorstellung; alle anderen Fehler bleiben ohne Vermutung. Texte wie in der Aufgabe, die richtige Lösung zählt nicht als Zeichen |

## Typen

„Quiz“ ist kein eigener Fragetyp, sondern ein Modus: Multiple Choice, Wahr/Falsch, Schätzfragen und Ranking gibt es als
**Quiz** (mit richtiger Lösung, Punkten, Bestenliste) oder als **Abstimmung** (ohne Wertung). Im Editor ist das der
Schalter „🏆 Als Quiz“; in der Datei heißt Multiple Choice als Quiz aus historischen Gründen `"type": "quiz"`.
Mit `"quiz": false` lässt sich der Modus bei jeder dieser Fragen ausdrücklich ausschalten.

| `type` | Zusätzliche Felder |
|---|---|
| `content` (Folie) | `text` (max. 4000, Formatierung s. u.), `layout`: `auto` `title` `text` `split` `image` `quote` `section` `agenda` (Gliederungsfolie: zeigt die Abschnitte aus `outline`, mit oder ohne Bild; `text` entfällt) `sources` (Quellenfolie: zeigt Bildnachweise mit Foliennummer und die Einträge aus `sources`; `text` und Bilder entfallen, lange Listen bekommen von selbst Folgefolien mit `srcPart: true`) `duo` (zwei Bilder nebeneinander) `titelbild` (Titel + Bild: Titel im Kasten über dem Bild, mit `valign: bottom` darunter; bei Hochformat neben dem Bild, `imageFirst` = Bild links); zweites Bild in `image2` (bzw. `image2Url`, `svg2`), Bildnachweis `credit2` – geht auch bei `split`, `image` und `title`: die Bildfläche zeigt dann beide Bilder |
| `choice` (Multiple Choice als Abstimmung) | `options` (2–8 Texte), `multi` (`true` = Mehrfachauswahl) |
| `quiz` mit `mini` (Minispiel) | `mini` ist `sprint` (Ampelstart), `echo` (Klangfolge), `lights` (Licht aus) oder `trail` (Sternpfad). Die drei Rätsel unterstützen `difficulty` von 0 bis 2. QuizE setzt die Ergebnisoptionen selbst. `points` und `time` gelten für das gesamte Spiel. |
| `quiz` (Multiple Choice als Quiz) | `options` (2–8), `correct` (Liste von Indizes ab 0), `multi` (`true` = alle richtigen ankreuzen, Punkte anteilig, ein falsches Kreuz hebt ein richtiges auf; fehlt = eine richtige genügt), `time` (Sekunden, 0 = ohne Zeit; bei `during` ignoriert), `points` (Höchstpunktzahl 1–10000, fehlt = 10; sinkt mit Ablauf der Zeit bis auf die Hälfte) |
| `truefalse` (Wahr / Falsch) | `title` = Aussage, `correct`: `true` oder `false` → Quiz mit Punkten (`time` wie bei `quiz`); ohne `correct` eine Abstimmung. Gespeichert wird es als `choice`/`quiz` mit `"tf": true` und den Antworten „Wahr“/„Falsch“ |
| `scale` | `min` (0–9), `max` (bis 10), `labels`: `[Text bei min, Text bei max]`, optional `statements`: bis 6 Aussagen – jede bekommt einen eigenen Schieberegler |
| `wordcloud` | `maxEntries` (1–5 Begriffe pro Person, als Eingabefelder; leere bleiben frei), optional `repeat: true` (immer wieder senden – je Absenden bis `maxEntries`) |
| `open` | `maxEntries` (1–5 Antworten pro Person) |
| `ranking` | `options` (2–8, Schüler sortieren). Mit `quiz: true` gibt es Punkte je Eintrag auf dem richtigen Platz; `options` stehen dann in der richtigen Reihenfolge, dazu `time` und `points` |
| `match` (Zuordnen) | `options` (linke Seite, 2–6) und `pairs` (rechte Seite, `pairs[i]` gehört zu `options[i]`), `time`, `points`. Immer mit Wertung, Punkte anteilig je Paar. Die Geräte mischen selbst |
| `group` (Gruppieren) | `groups` (2–4 Namen), `options` (2–8 Karten), `correct` (je Karte der Index ihrer Gruppe ab 0), `time`, `points`. Immer mit Wertung, Punkte anteilig je Karte |
| `estimate` (Schätzfrage) | `correct` (die richtige Zahl), `min`, `max` (fester Bereich; am besten beide weglassen: dann `rangeAuto: true`, der Bereich passt zur Lösung und liegt bei jedem Start anders, die Lösung ist also nicht immer in der Mitte), `unit` (z. B. `"m"`), `decimals` (0–3), `time` (Sekunden), `quiz` (`false` = ohne Punkte, nur Verteilung; dann ohne `correct`/`time`). Punkte nach Nähe (Normalverteilung, σ = 6 % des Bereichs): genau = volle Punkte (`points`, fehlt = 10; mit Ablauf der Zeit bis auf die Hälfte), ab 15 % des Bereichs daneben = 0 |
| `gap` (Lückentext) | `text` = Satz mit Lücken in eckigen Klammern: `"Die [Photosynthese] findet in den [Chloroplasten] statt."` – höchstens **4 Lücken**, jedes Wort nur **einmal** (doppelte bzw. überzählige Klammern werden normaler Text). `title` = Anweisung (fehlt = „Ergänze die Lücken.“), `time` (Sekunden, fehlt = passend zur Zahl der Lücken), `points`. Immer mit Wertung: Punkte anteilig je richtiger Lücke. Die Wörter erscheinen gemischt und werden per Drag & Drop in die Lücken gezogen. Lücken = Fachbegriffe der Kernaussage, eindeutig zuzuordnen – keine Artikel oder Füllwörter. Tolerant: auch `"text"` mit `___` und `"gaps": ["…", "…"]` in Reihenfolge. Nur 2D (im 3D-Abenteuer als Karte). |
| `video` (Video-Quiz) | `video` (YouTube-Link oder ID, Vimeo-Link oder https-Adresse einer Videodatei, auch Nextcloud-Freigabe), `start`, `end` (Sekunden oder `"1:23"`, 0 = bis Schluss), `rewind` (0–60: so viele Sekunden setzt das Video nach einem Stopp früher wieder ein, Standard 2) |

Beim `quote`-Layout ist `text` das Zitat und `title` die Quelle.

### Video-Quiz

Fragen und Folien (außer Quellenfolien) **direkt nach** einem `video`-Element mit dem Feld `at` (Zeitpunkt, z. B. `"1:23"` oder `83`)
sind Haltepunkte: Das Video stoppt dort auf dem Beamer, die Frage erscheint auf den Handys, nach dem
Ergebnis läuft das Video ab dieser Stelle weiter. Im eigenen Tempo und bei Team-Pace
läuft das Video auf den Geräten und hält dort an den Fragen.

```json
{ "type": "video", "title": "Photosynthese erklärt", "video": "https://youtu.be/XXXXXXXXXXX", "start": "0:00", "end": "4:30" },
{ "type": "quiz", "at": "1:15", "title": "Was entsteht bei der Photosynthese?", "options": ["Sauerstoff", "Stickstoff"], "correct": [0] },
{ "type": "open", "at": "3:40", "title": "Was hat dich überrascht?" }
```

## Textformatierung (in allen Texten)

- `**fett**`, `*kursiv*`, `__unterstrichen__`
- Formeln in LaTeX: `$x^2$` im Text, `$$\frac{a}{b}$$` abgesetzt. **Im JSON jeden Backslash verdoppeln:** `"$\\frac{1}{2}$"`
- Folien mit `"layout": "split"` (Text + Bild): `"imageFirst": true` = Bild links bzw. auf dem Handy oben, `false` = Text zuerst
- Folien: `"askStart": true` = die Fragen zur Folie (`during`) erscheinen nicht gleich mit der Folie, sondern erst, wenn die Lehrkraft beim Präsentieren auf „Aufgabe starten“ (unten rechts) drückt. Im eigenen Tempo kommen die Fragen ohnehin nach der Folie.
- Folien: `"titleSize"` und `"textSize"`: 50 bis 200 = Größe von Titel und Text in Prozent der automatischen Größe (fehlt = automatisch; `textSize` kennt auch `"s" | "m" | "l" | "xl"`), `"valign": "top" | "middle" | "bottom"` = senkrechte Ausrichtung (fehlt = wie das Layout: „Text“ oben, sonst Mitte)
- Nur in Folientexten: Zeilen mit `- ` = Aufzählung, `1. ` / `1) ` = Nummerierung, `a) ` / `A) ` = Buchstaben, `i) ` / `I) ` = römische Zahlen, `✓ `, `→ `, `– ` = Häkchen, Pfeile, Striche; zwei Leerzeichen davor = Unterpunkt (bis zu drei Ebenen), `# ` = Zwischenüberschrift, `> ` = Zitat, Leerzeile = neuer Absatz

## Tolerantes Einlesen (für KI-Ausgaben)

QuizE versteht auch typische Abweichungen und wandelt sie automatisch um:

- Statt `questions` geht auch `slides`, `items` oder einfach eine Liste
- Synonyme: `question`/`prompt` → `title`, `answers`/`choices` → `options`, `body`/`content` → `text`
- Typnamen wie `multiple-choice`, `word-cloud`, `rating`, `true-false`, `lückentext`, `cloze`, `Folie`, `Umfrage`, …
- `correct` als Index, Liste, Buchstabe (`"B"`), Antworttext (`"Paris"`) oder Optionen als Objekte
  `{"text": "Paris", "correct": true}` (eine richtige Antwort macht daraus ein Quiz)
- `"type": "quiz"` ohne `options`, aber mit `[Lücken]` in `text` → Lückentext (`gap`)
- `match` mit Paaren als Objekten (`{"left": …, "right": …}`), Listen oder `{"Hund": "dog"}`; `group` mit Karten je Gruppe (`{"name": "Obst", "items": ["Apfel"]}`)
- `"type": "quiz"` ohne `options`, aber mit Zeilen `A ↔ B` bzw. `Gruppe: a, b` in `text` → Zuordnen bzw. Gruppieren
- `true-false`/`"answer": true` → Quiz mit „Wahr“/„Falsch“
- Code-Blöcke (```` ```json ````) und Text um das JSON herum werden ignoriert, einfache LaTeX-Backslashes repariert

## Prompt-Vorlage für eine KI

> Erstelle eine interaktive Präsentation zum Thema „…“ für Klasse … mit 10 Elementen auf Deutsch.
> Antworte NUR mit gültigem JSON im QuizE-Format (siehe Beispiel oben). Folien kurz mit
> Stichpunkten, nach wichtigen Folien 1–2 Fragen mit `"during": true`. Formeln in LaTeX zwischen `$`,
> Backslashes im JSON verdoppeln.
>
> Für ein Video-Quiz: Gib den Link und das Transkript mit Zeitangaben dazu. Zeitpunkte (`at`) nur aus dem Transkript.

In der App: **✨ Mit KI** kopiert einen fertigen Prompt. Die Antwort der KI einfach wieder einfügen.
