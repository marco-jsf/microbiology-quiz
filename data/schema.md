# Datenmodell — Themen und Kapitel

Die App kennt mehrere **Themen** (Kurse, z. B. `neurobiologie`). Jedes Thema hat
einen Ordner `data/<themaId>/`; jede JSON-Datei darin ist ein Kapitel (bei
Neurobiologie = eine Vorlesung). Registriert werden Themen und Kapitel-Dateien in
`data/courses.json` (Reihenfolge = Reihenfolge in der App). Alle Inhalte sind **deutsch**;
Fachbegriffe, die auf den Folien englisch stehen, stehen in Klammern dabei
(z. B. „Axoninitialsegment (AIS)“, „Gliogenic Switch“).

## Themen-Liste `data/courses.json`

```jsonc
[
  {
    "id": "neurobiologie",            // = Ordnername; a–z, 0–9, "-" (2–40 Zeichen), nie umbenennen
    "title": "Neurobiologie",         // Themenauswahl
    "subtitle": "Vorlesungen & Altklausuren",
    "icon": "brain",                  // Name aus js/ui/icons.js
    "color": "#0D79C9",
    "unit": "Vorlesung",              // wie ein Kapitel in diesem Thema heißt
    "examLabel": "Altklausur",        // optional: Name für Fragen mit source "exam"
    "chapters": ["vl01-neuroglia.json", "vl02-neurone.json"]   // Dateien in data/<id>/
  }
]
```
Neues Thema: Ordner `data/<id>/` anlegen, Eintrag hier ergänzen, `python3 tools/validate.py`.
Der Lernfortschritt eines Themas liegt unter `nq:srs:<id>` (Neurobiologie: weiter `neuroQuizV1`).
Alle Fragen aller Themen zusammen sollten unter ca. 4000 bleiben (Größengrenze des
Cloud-Spielstands); `validate.py` warnt vorher.

## Kapitel `data/<themaId>/<datei>.json`

```jsonc
{
  "id": "vl01",                       // eindeutig im Thema
  "title": "VL01 · Neuroglia",        // Kapitelauswahl / Dashboard
  "short": "Glia",                    // kurzes Label
  "color": "#3fa7a0",                 // Akzentfarbe
  "topics": ["Zellzahlen & Glia-Typen", "Oligodendrozyten & Myelin", "..."],  // Reihenfolge fürs Dashboard
  "questions": [ /* Fragen, siehe unten */ ]
}
```

## Gemeinsame Felder jeder Frage

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `id` | ✓ | stabil, kebab-case, mit Kapitelpräfix: `vl01-mikroglia-ursprung`; eindeutig im Thema, ohne `:`. Fortschritt hängt an der ID, also nie umbenennen. Zieht eine Neurobiologie-Frage in ein anderes Kapitel um, alte → neue ID in `ID_ALIASES` (js/core/srs.js) eintragen. |
| `type` | ✓ | `single` · `multi` · `combo` · `open` · `label` · `order` |
| `topic` | ✓ | genau einer der Einträge aus `topics` |
| `source` | ✓ | `exam` (aus Gedankenprotokoll) · `slides` (aus den Folien erstellt) · `book` (Lehrbuchwissen, nur wo Folien fehlen) |
| `exam` | bei exam | z. B. `"WS23/24"`, `"WS24/25"`, `"WS25/26"`; mehrere: `"WS23/24, WS25/26"` |
| `ref` | ✓ | Folienbezug zum Nachschlagen: `"VL01 · Folie 20"` (bzw. `"Folien 20–22"`) |
| `stem` | ✓ | Fragetext. Erlaubtes Inline-HTML: `<b> <i> <sub> <sup> <br>` |
| `explanation` | ✓ | kurze Begründung / Merksatz (1–3 Sätze), wird nach dem Antworten gezeigt |
| `note` | – | z. B. „Antwortoptionen im Protokoll unvollständig – sinnvoll ergänzt“ |
| `stemSrc` | – | Bild im Fragetext (z. B. „Wie heißt die dargestellte Struktur?“), siehe Bild-Ausschnitte |
| `answerSrc` | – | Bild in der Auflösung (z. B. Strukturformel bei „Zeichnen Sie Serotonin“) |

## Fragetypen

### `single` — Single Choice (eine richtige Antwort)
Auch für „Was trifft **nicht** zu?“ (dann ist die falsche Aussage die richtige Option;
das Wort **nicht** im Stem fett: `<b>nicht</b>`). Wertung: alles oder nichts.
```json
{ "type": "single", "options": [ {"t": "GABA", "correct": true}, {"t": "EDTA", "correct": false} ] }
```

### `multi` — Mehrfachauswahl („mehrere richtig“, „4 richtig“)
Gleiche `options`-Struktur, mehrere `correct:true`. Wertung: Anteil korrekt
klassifizierter Optionen (Teilpunkte). Wenn das Protokoll die Anzahl nennt,
in den Stem schreiben: „(4 richtig)“.

Bei `single` und `multi` mischt die App die Optionen in jeder Runde (Optionen wie
„Alle diese“ bleiben unten, reine Zahlen mit gleicher Einheit stehen aufsteigend).
Erklärungen und Hinweise nennen Optionen daher nach Inhalt, nie nach Position
(„Option 2“).

### `combo` — Aussagen A, B, C … (Klausur-Klassiker „A und C sind richtig“)
Im Protokoll werden Aussagen A, B, C, D … aufgelistet und eine Kombination gewählt.
Die App stellt sie als **Mehrfachauswahl**: jede Aussage wird einzeln angekreuzt,
die Aussagen erscheinen gemischt und nummeriert. Erst nach „Prüfen“ zeigt jede
Aussage ihren Buchstaben, Erklärungen dürfen sich also auf „Aussage C“ beziehen.
Jede Aussage muss für sich verständlich sein (kein „Dabei …“, das sich auf A bezieht).
```json
{
  "type": "combo",
  "stem": "Welche Aussagen zu Mikroglia treffen zu?",
  "statements": [
    {"t": "Sie regulieren die Myelin-Homöostase.", "correct": true},
    {"t": "Sie phagozytieren Synapsen.", "correct": true},
    {"t": "Sie sind die einzigen Makrophagen im Gehirn.", "correct": false}
  ],
  "combos": ["A", "B", "AB", "ABC"]     // optional; Kombinationen wie im Protokoll, "" = keine
}
```
`combos` dokumentiert nur die Antwortmöglichkeiten aus dem Protokoll (wird von
`validate.py` geprüft, in der App aber nicht angezeigt); die richtige Kombination
aus den `correct`-Flags muss darin enthalten sein. Mindestens eine Aussage muss
zutreffen. Wertung: Anteil korrekt beurteilter Aussagen (Teilpunkte).

### `open` — Offene Frage mit Musterlösung & Selbstbewertung
Für „Nennen Sie …“, „Beschreiben Sie …“, „Wie werden NMDA-Rezeptoren aktiviert?“,
„Zeichnen Sie …“. Sie schreibt/denkt die Antwort, deckt die Musterlösung auf und
hakt ab, welche Kernpunkte sie hatte.
```json
{
  "type": "open",
  "stem": "Nennen Sie 3 Funktionen von Astrozyten.",
  "points": ["K⁺-Pufferung (spatial buffering)", "Glutamat-Aufnahme (EAAT1/2) & Glutamin-Glutamat-Zyklus", "Blut-Hirn-Schranke (Endfüße)", "Laktat-Shuttle zu Neuronen", "Synapsenbildung/-eliminierung"],
  "need": 3,                 // „Nennen Sie 3“ → 3 von points genügen; ohne need = alle
  "answer": "Optionaler Fließtext, falls die Punkte allein nicht reichen."
}
```
`points` = einzelne, kurze, abhakbare Kernaussagen (ein Punkt = ein Gedanke).
Wertung: `min(abgehakt, need) / need`.

Fragen nach „je einem“ aus mehreren Kategorien („Nennen Sie ein ROS und einen
antioxidativen Mechanismus“): `points` als Objekte mit Kategorie `g` (dann kein `need`):
```json
"points": [ {"t": "Superoxid (O₂•⁻)", "g": "ROS"}, {"t": "H₂O₂", "g": "ROS"},
            {"t": "Superoxid-Dismutase", "g": "Antioxidativer Mechanismus"} ]
```
Wertung: Anteil der Kategorien, in denen mindestens ein Punkt abgehakt ist.

### `label` — Schaubild beschriften (neu)
Ein Schaubild aus den Folien; die Beschriftungen werden abgedeckt und müssen
ergänzt werden (Wortbank oder Freitext).
```json
{
  "type": "label",
  "stem": "Beschriften Sie das myelinisierte Axon.",
  "src": {"pdf": "VL01Neuroglia 2026.pdf", "page": 20, "crop": [60, 85, 700, 460],
          "hide": [[x0, y0, x1, y1]]},           // optional: weitere Stellen abdecken (z. B. Legende, die verrät)
  "labels": [
    {"find": "inner tongue", "answer": "innere Zunge (inner tongue)", "accept": ["inner tongue", "innere Zunge", "inner loop"]},
    {"box": [462, 245, 590, 262], "answer": "Ranvier-Schnürring", "accept": ["Node of Ranvier", "Ranvier", "Schnürring"]}
  ],
  "bank": ["Paranodium"]                          // optional: zusätzliche Ablenker für die Wortbank
}
```
- Koordinaten in **PDF-Punkten** (Folie = 960 × 540), Ursprung oben links.
- `find` = Beschriftung, die als echter PDF-Text auf der Folie steht (Wortfolge, exakt
  wie auf der Folie; `"nth": 1` für das zweite Vorkommen). `box` = Beschriftung, die
  im Bild eingebrannt ist → Rechteck um den Text, abgelesen mit `figtool.py grid`.
- `answer` = kanonische Lösung (wie in der Vorlesung benannt). `accept` = weitere
  akzeptierte Schreibweisen (englisch/deutsch, Abkürzungen). Groß-/Kleinschreibung,
  Bindestriche und kleine Tippfehler toleriert die App selbst.
- `python3 tools/figtool.py build data/<themaId>/<kapitel>.json --pdf-dir <Folienordner>` rendert das
  Bild nach `assets/figures/<id>.webp` (Neurobiologie) bzw. `assets/figures/<themaId>/<id>.webp`
  (alle anderen Themen) und schreibt `image`, `iw`, `ih` und je Label
  `x, y, w, h` (Prozent des Bildes) zurück in die JSON. Diese Felder nie von Hand pflegen.
- Wertung: Anteil richtig beschrifteter Felder.

### `order` — Reihenfolge
Für Synthesewege, Signalkaskaden, Entwicklungsschritte.
```json
{ "type": "order", "stem": "Bringen Sie die Katecholamin-Synthese in die richtige Reihenfolge.",
  "items": ["L-Tyrosin", "L-DOPA", "Dopamin", "Noradrenalin", "Adrenalin"] }
```
`items` in **richtiger** Reihenfolge (3–7 Elemente); die App mischt.
Wertung: Anteil richtig benachbarter Paare.

## Bild-Ausschnitte für `stemSrc` / `answerSrc`
Gleiches Format wie `src` bei `label` (`pdf`, `page`, `crop`, optional `hide`).
`figtool.py build` erzeugt daraus `stemImage` bzw. `answerImage`.

## Konventionen
- Altklausur-Fragen (`source:"exam"`) möglichst nah am Protokoll-Wortlaut; fehlende
  Optionen („…“) sinnvoll ergänzen und das in `note` vermerken. Die Lösung muss durch
  die Folien (oder gesichertes Lehrbuchwissen) gedeckt sein.
- Jede `single`/`multi`-Frage hat ≥ 1 richtige Option; `single` genau eine.
- Prüfen: `python3 tools/validate.py` (Themen-Liste, Schema, IDs je Thema, Topics, Bilder).
