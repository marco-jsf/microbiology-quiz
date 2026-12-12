# Unitori

Maskottchen und App-Icon ist der Papagei **Tori**. Speicher-Schlüssel (`neuroQuizV1` …) und die Konto-Domain
tragen weiter den früheren Namen: nicht umbenennen, daran hängen Spielstände und Anmeldungen.

Statische Lern-App (kein Build-Schritt) für mehrere **Themen** (Fächer); das erste Thema ist die
Klausur **Grundlagen der Neurobiologie**: pro Vorlesung ein Kapitel, Fragen aus den Folien und aus
Gedankenprotokollen der Altklausuren (WS23/24, WS24/25, WS25/26). Jedes Thema hat seinen eigenen
Lernstand mit Spaced Repetition; Münzen, Vogel-Garten, Tagesziel und Tagesserie gelten für alle Themen.

## Fragetypen

| Typ | Wofür | Wertung |
|---|---|---|
| Single Choice | eine richtige Antwort, auch „trifft **nicht** zu“ | alles oder nichts |
| Mehrfachauswahl | „mehrere richtig“, „(4 richtig)“ | Teilpunkte pro Option |
| Aussagen A–D | Klausur-Klassiker „nur A und C stimmen“ – hier wird jede Aussage einzeln angekreuzt statt eine Kombination gewählt | Teilpunkte pro Aussage |
| Offene Frage | „Nennen Sie 3 …“, „Beschreiben Sie …“, „Zeichnen Sie …“ – Musterlösung aufdecken und Kernpunkte selbst abhaken | Anteil Kernpunkte |
| Schaubild beschriften (derzeit nicht im Katalog) | Abbildung aus den Folien mit abgedeckten Beschriftungen; Wortbank oder Freitext (Tippfehler-tolerant, Deutsch/Englisch) | Anteil richtiger Felder |
| Reihenfolge | Synthesewege, Signalkaskaden, Entwicklungsschritte | Anteil richtig benachbarter Paare |

## Starten

Die App lädt JSON per `fetch` und muss deshalb über HTTP laufen:

```bash
cd microbio-quiz
python3 -m http.server 8799   # dann http://localhost:8799 öffnen
```

## Aufbau

```
index.html             nur das Gerüst (App-Rahmen, Stylesheets, Three.js-Importmap)
ARCHITECTURE.md        Aufbau, Speicher-Schlüssel und Regeln im Detail – vor Code-Änderungen lesen
js/
  main.js              Start: Layout, Rahmen, Themen-Liste laden, gespeichertes Thema öffnen
  core/                reine Logik ohne Oberfläche: Speicher-Schlüssel, Spaced Repetition (Leitner),
                       Münzen, Tagesziel/-serie, Rundenbau, Wertung, Statistik
  courses/             registry.js (data/courses.json, gewähltes Thema) · loader.js (Kapitel eines Themas laden)
  app/                 das `app`-Objekt (Tabs, Runde → Ergebnis, Thema wechseln), Verlauf/Zurück, Layout, Rahmen
  ui/                  DOM-Helfer, Icons, Bausteine (Münzen, Dialoge, Sheets, Toasts)
  quiz/                eine Runde (session.js) und die Fragetypen in types/ (Darstellung, Interaktion, Auflösung)
  screens/             Pfad, Themenwahl, Üben, Runde, Ergebnis, Lernstand, Garten
  garden/              Garten-Katalog (data.js), Farbvarianten (variants.js), Spielstand (store.js),
                       Pixel-Grafik, Shop + Vogelbuch, Schlüpfen, Schmutz + Waschen und
                       scene3d/ – der 2.5D-Garten (Three.js, wird erst beim Öffnen des Garten-Tabs geladen)
  cloud/               Konto (Pflicht, Willkommen → Registrieren/Anmelden) und Abgleich des Spielstands (Firebase)
  pwa.js               registriert den Service Worker, bietet bei neuer Version im Vollbild das Update an
css/                   tokens.css, base.css, shell.css, screens/*.css, garden/*.css, account.css, onboarding.css
sw.js                  Service Worker: alle App-Dateien offline, neue Version erst nach Bestätigung
manifest.webmanifest   macht die App installierbar (Name, Farben, icons/)
data/
  schema.md            Datenformat – vor dem Bearbeiten lesen
  courses.json         Themen-Liste: je Thema Name, Icon, Farbe, Kapitel-Wort und Kapitel-Dateien
  <themaId>/*.json     ein Kapitel pro Datei, z. B. data/neurobiologie/vl01-neuroglia.json
                       (Neurobiologie: VL01–VL16 ohne VL06; VL14 nur Folien 1–37,
                       der Rest ist nicht klausurrelevant)
assets/figures/        aus den Folien erzeugte Schaubilder (Beschriftungen abgedeckt); Neurobiologie
                       direkt hier, jedes andere Thema in assets/figures/<themaId>/
tools/
  figtool.py           Folien sichten (sheet/grid/words) und Schaubilder bauen (build)
  validate.py          prüft data/courses.json und alle Kapitel aller Themen gegen das Schema
  test-*.mjs           Tests der Logik (Node): for t in tools/test-*.mjs; do node "$t" || exit 1; done
  build-sw.mjs         schreibt die Dateiliste (mit Git-Hashes) in sw.js – siehe „App & Updates“
  make_icons.py        App-Icons (icons/*.png): Tori mit Doktorhut, gezeichnet in tori-icon.svg
  dove_rig.py          zeichnet Vögel auf der Animation der Türkentaube (Grundlage der make_*.py)
  make_<art>.py        Sprites der selbst gezeichneten Papageien samt Farbvarianten:
                       cockatiel (Nymphensittich), budgie (Wellensittich),
                       caique (Weißbauchpapagei), cockatoo (Kakadu)
```

## App & Updates

Die Seite ist eine installierbare App (Android/Chrome: „App installieren“, iPhone: Teilen → „Zum Home-Bildschirm“)
und läuft danach auch offline. Der Service Worker (`sw.js`) hält alle App-Dateien vor, jeweils unter ihrem Git-Hash.
Eine neue Version erkennt der Browser daran, dass sich `sw.js` ändert; er lädt nur geänderte Dateien nach,
und `js/pwa.js` zeigt dann einen Vollbild-Hinweis mit „Jetzt aktualisieren“ und „Später“ (nicht mitten in einer
Runde, sondern danach). Bis dahin läuft die alte Version weiter.

Darum muss die Dateiliste in `sw.js` zu jedem Commit passen:

```bash
git config core.hooksPath .githooks   # einmalig: Hooks einschalten
```

- `pre-commit` schreibt die Liste neu (`node tools/build-sw.mjs`) und nimmt `sw.js` mit in den Commit.
- `pre-push` lehnt einen Push ab, dessen `sw.js` nicht zum Commit passt.

Auf `localhost` registriert sich der Service Worker nicht, damit Änderungen beim Entwickeln sofort sichtbar sind.
Zum Testen dort `localStorage.neuroQuizSwDev = '1'` setzen und neu laden.

## Garten

Münzen gibt es für (teilweise) richtige Antworten; im Garten-Tab werden sie ausgegeben.

- **Eier** (einfach / selten / episch) kommen ins Nest (max. 3). Jede Antwort im Quiz wärmt alle Eier
  um die erreichte Punktzahl; ist ein Ei warm genug, schlüpft es per Antippen im Garten.
- **Neue Vogelarten** gibt es nur aus Eiern; Arten, die man noch nicht hat, zählen beim Schlüpfen 3×
  so viel wie schon entdeckte (die Ei-Kachel im Shop zeigt die Chance auf eine neue Art).
  Im „Vogelbuch“ (eigener Knopf 📖 neben dem Shop) sind unentdeckte Arten schwarze Silhouetten. Vögel gibt es (vorerst) nur aus Eiern,
  nicht zu kaufen. Vögel antippen → Steckbrief, Name vergeben.
- **Verkaufen** (auf der Vogelkarte, der Knopf zeigt den Wert; mit Rückfrage): der Vogel fliegt davon, dafür
  gibt es 25 % seines Werts (`cost`) als Münzen, bei seltenen Farbvarianten das Doppelte. Der letzte Vogel
  bleibt; Art und Variante bleiben im Vogelbuch (`discovered` im Spielstand).
- **Waschen**: Ab und zu wird zufällig ein Vogel schmutzig – im ganzen Garten etwa einer alle 8 Stunden,
  höchstens ein Viertel der Vögel gleichzeitig (1 bis 3), nie kurz nach dem Schlüpfen oder Waschen; Teich-Liebhaber
  erwischt es etwas öfter. Die Vogelkarte eines schmutzigen Vogels zeigt „Waschen“: im Vollbild sitzt er in einer
  Badeschale und man sprüht ihn mit der Sprühflasche sauber (gedrückt halten und bewegen; mit der Tastatur
  Leertaste halten). Ist er sauber, freut er sich (keine Münzen). Regeln und Werte in `js/garden/dirt.js` und
  `js/garden/data.js`.
- **Seltene Farbvarianten** gibt es nur aus Eiern: je Art drei echte Farbformen (Mutationen wie Lutino
  oder Leuzismus, Jugendkleider, bei Gattungen auch nahe Verwandte), definiert in `js/garden/variants.js`
  als Farbtausch der Sprite-Palette. Spätestens jedes 8. Ei bringt eine Variante. Das
  **Vogelbuch** zeigt jede Art mit ihren drei Varianten (Namen erst, wenn sie geschlüpft sind). Alte Fantasiefarben (Gold, Weiß,
  Mitternacht, Rosé, Mint) aus früheren Spielständen werden beim Laden in eine echte Variante umgewandelt.
- **2.5D-Garten**: Ein Gartentag dauert 10 Minuten (Sonne und Schatten wandern, abends gehen die Laternen an,
  nachts schlafen die Vögel in Bäumen und Büschen – der Kiwi tagsüber). Die Tageszeit wird aus der echten Uhr
  berechnet (Stelle im aktuellen 10-Minuten-Abschnitt), läuft also weiter, wenn der Tab zu ist, und ist nach
  dem Neuladen dieselbe. Im Modus 🌾 **Füttern**
  streut ein Tipp auf den Rasen eine Handvoll Körner (kostet 1 Münze), Vögel in der Nähe kommen picken.
  Ziehen = schwenken, Mausrad / zwei Finger = zoomen.
  Zum Testen: `?gartenzeit=21.5` hält die Uhrzeit fest.
- **Deko**: Gartenobjekte kann man mehrfach kaufen (Höchstzahl je Objekt in `js/garden/data.js`, `max`) und
  selbst platzieren: nach dem Kauf stellt man sie im Garten auf, mit ✏️ **Gestalten** lassen sich Deko und
  Nest verschieben oder Deko ins 📦 Lager räumen und später wieder aufstellen. Der Teich ist Landschaft
  (einmal kaufen, ein-/ausblenden), Effekte ebenso.
- **Neu anfangen** (ganz unten im Vogelbuch, mit Rückfrage): löscht Vögel, Eier, Deko und das Vogelbuch,
  zurück bleibt eine Stadttaube. Münzen und Lernfortschritt bleiben. Der alte Garten wird einmalig unter
  `microbioBirdsV1-backup` gesichert (Wiederherstellen per Konsole:
  `localStorage.setItem('microbioBirdsV1', localStorage.getItem('microbioBirdsV1-backup'))`).

Spielstand im Browser (`localStorage`): `microbioCoinsV1` (Münzen), `microbioBirdsV1` (Garten).
Beide Schlüssel stammen noch aus der Mikrobio-Version und dürfen nicht umbenannt werden. Im
Garten-Schlüssel bleibt `owned` ({Art: Anzahl}) erhalten und wird mitgeschrieben. Platzierte Deko steht in
`items` ([{uid, id, pos: {x, z} | null}], `pos: null` = im Lager), der Nest-Platz in `nestPos`; `decor[id].on`
wird für ältere Versionen weiter gepflegt (an = mindestens eins aufgestellt). Alte Spielstände bekommen
beim ersten Laden ihre Deko an Standardplätzen (`spot`), ausgeblendete Deko landet im Lager.

## Inhalte pflegen

Format aller Dateien: `data/schema.md`. Frage- und Kapitel-IDs nie umbenennen – der Lernstand hängt an
den Frage-IDs.

- Fragen in `data/<themaId>/<kapitel>.json` bearbeiten, danach `python3 tools/validate.py`.
- Schaubild-Fragen nach Änderungen an `src`/`labels` neu bauen:
  `python3 tools/figtool.py build data/<themaId>/<kapitel>.json --pdf-dir <Ordner mit den Folien-PDFs>`.
  Die Bilder landen in `assets/figures/` (Neurobiologie) bzw. `assets/figures/<themaId>/`.

**Neue Vorlesung (neues Kapitel) in einem Thema**

1. Kapitel-Datei anlegen, z. B. `data/neurobiologie/vl17-gedaechtnis.json` (`id`, `title`, `short`,
   `color`, `topics`, `questions` – siehe `data/schema.md`; die `id` muss im Thema eindeutig sein).
2. Dateinamen im Eintrag des Themas in `data/courses.json` unter `chapters` ergänzen – die Reihenfolge
   dort ist die Reihenfolge im Pfad.
3. Bei Schaubild-Fragen `figtool.py build` wie oben.
4. `python3 tools/validate.py`, dann die App lokal öffnen und das Kapitel durchklicken.
5. Neue Dateien vor dem Commit mit `git add` aufnehmen: der `pre-commit`-Hook baut die Offline-Liste in
   `sw.js` aus dem Git-Index; was dort fehlt, fehlt offline.

**Neues Thema**

1. Eine Themen-ID wählen: Kleinbuchstaben, Ziffern und `-`, 2–40 Zeichen, z. B. `botanik`. Sie ist
   Ordnername und Speicher-Schlüssel (`nq:srs:botanik`) und darf später nie geändert werden.
2. Ordner `data/botanik/` mit den Kapitel-Dateien anlegen (wie bei „Neue Vorlesung“).
3. In `data/courses.json` einen Eintrag ergänzen: `id`, `title`, `subtitle`, `icon` (Name aus
   `js/ui/icons.js`, z. B. `book`), `color`, `unit` (wie ein Kapitel heißt, z. B. `Kapitel`),
   optional `examLabel` (wenn es Fragen mit `"source": "exam"` gibt) und `chapters` (Dateinamen).
4. Schaubilder mit `figtool.py build data/botanik/<kapitel>.json …` bauen; sie landen in
   `assets/figures/botanik/`.
5. `python3 tools/validate.py`, App lokal öffnen, oben über den Themen-Knopf wechseln und prüfen.
6. `git add data/courses.json data/botanik assets/figures/botanik` vor dem Commit (siehe oben, `sw.js`).

Mehr zu Speicher-Schlüsseln und Regeln: `ARCHITECTURE.md`.

### Prüfungsumfang (Stand 08.12.2026)

Nicht mehr in den Katalog aufnehmen:

- **Schaubild beschriften** (`label`) – der Fragetyp bleibt in der App, der Katalog nutzt ihn nicht mehr;
  im Format-Filter erscheinen nur Formate, die es gibt.
- **Geschichtliches** (Entdecker, Jahreszahlen, Nobelpreise) und in VL16 **Phylogenie**.
- **VL04** Modelle & Techniken (Organoide, Sphäroide, Assembloide, Xenotransplantation), Mikroglia in Organoiden,
  Zellersatz; **VL06/VL03** PINK1/Parkin-Mitophagie, Qualitätskontrolle, Entkopplung, Mitochondrientoxine;
  **VL08** GABA-Transporter; **VL10** dopaminerge Bahnen, Volumentransmission, tonisch/phasisch, Ko-Freisetzung;
  **VL11** NOS-Isoformen, Neuroinflammation; **VL12** Einteilung & Struktur der Kanäle, klinische Genetik,
  Expressionssysteme, Elektrophysiologie; **VL13** erbliche Netzhautdegeneration & Gentherapie.
  Diese Abschnitte kamen im Tutorium nicht vor und nie in Altklausuren.
- **VL15**: TMS, tDCS, tACS und tFUS nur als „nicht-invasiv“ (DBS ist das invasive Verfahren).
- **VL16**: Methoden (Gal4/UAS, split-Gal4, Morpholinos, CRISPR/Cas9, Tol2) nicht im Detail – nur, welche es gibt
  und zu welchem Modellorganismus sie gehören.
