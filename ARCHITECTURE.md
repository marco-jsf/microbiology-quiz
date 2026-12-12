# Architecture

Static web app, no build step: plain ES modules served as files (GitHub Pages), installable PWA.
UI language is German. A real player has a save in localStorage and in the cloud: **never rename, move or
reshape an existing key or field; only add.** Old installed builds keep running next to the new one for days.

## Words

| Code | UI | Meaning |
|---|---|---|
| course | Thema | a whole subject (like a language in Duolingo). Own learning progress. |
| chapter | per course `unit`, e.g. "Vorlesung" | one JSON file; a unit on the learning path |
| topic | Unterthema | `question.topic`; one stop on the path |

Coins, garden, eggs, daily goal and day streak are shared by all courses.

## Layout

```
index.html              shell only (see "index.html")
data/courses.json       course registry
data/<courseId>/*.json  chapters of that course (format: data/schema.md)
assets/figures/         figures of neurobiologie (flat). Other courses: assets/figures/<courseId>/
js/main.js              boot
js/core/                pure logic, no DOM, runs in Node: keys storage srs wallet activity rounds scoring stats
js/courses/             registry.js loader.js
js/app/                 app.js (the `app` object) router.js shell.js layout.js
js/ui/                  dom.js icons.js components.js mascot.js
js/quiz/                session.js types/{index,choice,open,label,order}.js
js/screens/             path courses-sheet practice lesson done progress garden
js/garden/              store data variants art ui shop hatch sprites dirt wash lights  scene3d/*
js/cloud/               config saves sync account-ui onboarding
js/pwa.js               import-free, own script tag (it is how a broken deploy gets replaced)
css/tokens.css base.css shell.css mascot.css screens/*.css garden/*.css account.css onboarding.css
tools/                  validate.py figtool.py build-sw.mjs test-*.mjs
```

Dependencies point downward: `core` ← `courses` ← `quiz`/`ui` ← `screens` ← `app`. `core` imports only `core`.
`garden` and `cloud` import `core` and `ui`, never `screens` or `app`. Screens never import each other; they
get everything cross-screen through `app`. `quiz` may import `garden/store.js` (egg warming).

## Storage

| Key | Content | Owner |
|---|---|---|
| `neuroQuizV1` | SRS map of course `neurobiologie` | core/srs |
| `nq:srs:<courseId>` | SRS map of every other course | core/srs |
| `microbioCoinsV1` | wallet `{coins,streak,bestStreak,earnedTotal,spentTotal,soldTotal?,days?,dayStreak?}` | core/wallet, core/activity |
| `microbioCoinsV1-backup` | an unreadable wallet string, copied before it is first replaced (only if empty) | core/wallet, cloud |
| `microbioBirdsV1`, `microbioBirdsV1-backup` | garden (contract in garden/store.js unchanged; no new writes on load). The backup also takes an unreadable garden string (only if empty) before load writes the starter garden; if that copy fails, load writes nothing | garden/store |
| `neuroQuizPrefs` / `nq:prefs:<courseId>` | practice filters per course (neurobiologie keeps the old key) | screens/practice |
| `nq:course` | course open on this device | courses/registry |
| `neuroLabelMode` | `bank` or `text` | quiz/types/label |
| `neuroCloudV1`, `neuroCloudBackupV1` | sync bookkeeping | cloud |
| `microbioQuizV1` | old microbiology progress. **Never read, written or deleted.** | nobody |

Dirt (garden/dirt.js), all optional: a garden bird may carry `dirtyAt` (ms) + `dirt` (0..1) and `washedAt` (ms); it
is dirty while `dirtyAt` is later than `washedAt`. The garden's `dirtRollAt` (ms) is when dirt last changed. Loading
writes none of them.

String lights (garden/lights.js): the garden's `poles` (`[{uid:'l<N>', id:'lightpole', at, pos}]`, pos null = Lager)
and `strands` (`[{uid:'s<N>', a, b, at}]`, a/b = uids of two placed poles) are top-level lists of their own, never in
`items`/`decor` (an older build cleans up `items` but keeps unknown fields). A save without them gets no write on
load; load, placing and storing drop strands without two placed poles 1.2–8.5 units apart.

SRS entry `{level,due,seen,correct,wrong,scoreSum,last?,aced?}`, format unchanged. "Last answered" is derived:
`due - INTERVALS[level]*day` (both builds set `due` on every answer).

`wallet.streak` stays the run of correct answers. New: `wallet.days = {"YYYY-MM-DD": answers}` (local date,
newest 30) and `wallet.dayStreak = {count, last:"YYYY-MM-DD"}`.

### Reset marker
`resetProgress()` writes `{"__reset": {"seen":0,"due":<now ms>}}` (not `{}`) to the open course's key. After
every load and split, entries of that course whose last-answered time is `<= __reset.due` are dropped.
Old builds carry the marker along harmlessly. Code that counts SRS entries ignores ids starting with `__`.
Merges apply markers per course **before** comparing entries, in one of two ways:
- **Shared history** (`mergeSharedMaps`; a linked device and its cloud copy, `applyResult`, `adoptPackedProgress`,
  composing/splitting on one device): the newer marker of both inputs settles each input, then entries are
  merged. Answers after a reset survive with a lower `seen` than the old entry. In `mergeChanged` a local marker
  equal to `base`'s is no news: it is replaced by the remote's (or dropped) before the merge. When only the
  cloud changed, a course with a marker in the cloud is still merged this way if the device holds answers
  after that marker which the cloud lost (an old build's seen-only merge); courses without a marker are taken
  as they are.
- **First link** (`mergeUnrelatedMaps`, via `mergeFirstLink`; a device with no link to this account: never
  linked, after "Gerät trennen", sign-out or another account): each side is settled by its own marker only. A
  marker stays only if it drops nothing the other side holds (the newer one if both may stay).
A link counts as shared only with `meta.uid` of the signed-in account, an integer `rev` and a `base`. A pending
"which save?" answer is void once the device is linked (another tab answered first): plain sync, no backup.

### Cloud
Firestore `saves/{uid}` keeps exactly `{srs,wallet,garden,rev,user,updatedAt}`: the deployed rules reject any
other field and old builds drop unknown ones. **No rules change, no new field, default (unnamed) Firebase app,
same USER_DOMAIN and persistence.** Every player has an account: a device that is not linked
(no `uid` in `neuroCloudV1`) shows the onboarding instead of the app (see cloud below).

- Progress of other courses travels inside the `srs` string as flat entries `"<courseId>:<questionId>"`
  (question ids never contain `:`); neurobiologie entries stay bare.
- With no other course, the composed string is **byte-identical** to `neuroQuizV1`. With others: bare entries
  first, then courses sorted by id. Compose/merge collisions use the same rule as `mergeSrs`.
- **Packed entries:** an old build writes the whole cloud string into `neuroQuizV1`. `adoptPackedProgress()`
  (core/srs) moves every `"<courseId>:<qid>"` entry from `neuroQuizV1` into `nq:srs:<courseId>` (write the
  target first, strip the source only if that succeeded). It runs at boot, before open/read/reload of progress,
  and inside the cloud's `readLocal`. After an apply, `base` is the recomposed local string.
- A course with **no entries** in an incoming `srs` means "no information": its local key stays (an old build's
  reset writes `{}`).
- `mergeWallet` and `mergeFirstLink` always take `days`/`dayStreak` from `mergeActivity(local, remote)`,
  whichever side wins coins/garden; applying a cloud wallet keeps the device's activity.
- `writeLocal` returns `{wrote, failed}`. If anything failed: meta `{rev:0, base: readLocal()}`, status `error`,
  never push stale data. If writing meta fails, drop the backup key and retry; if it still fails, stop the sync
  loops and replace the link by `{uid, user}` (no base: the next sync asks "which save?" instead of counting
  the pushed coins again), or remove it if even that cannot be written. When the device holds the result's
  srs string itself (unsettled, written by an old build), that string is the base. A linked device whose save
  equals the cloud's takes it without a merge (a stale base never counts coins twice).
  `writeLocal` copies an unreadable wallet/garden string to its `-backup` key (if empty) before replacing it.
- Either answer to "Welcher Spielstand soll gelten?" first writes `neuroCloudBackupV1`
  `{at, device, cloud, reason:'choice'}` inside the transaction, before anything is written; if that fails,
  nothing is written (error, the choice stays pending).
- Sign-out: `hasUnsynced()` = `meta.base ? local differs from base : !isEmptySave(local)`; push first, ask if it
  cannot, back up before a forced wipe. `clearLocal` also removes every `nq:srs:<id>` found in storage and
  both `-backup` keys; keeps
  `microbioQuizV1`, `nq:course`, prefs.
- A pending "which save?" choice stays on screen through `syncing`/`offline` and never auto-opens during a
  lesson. The `expired` view offers "Gerät trennen" (removes only `neuroCloudV1`, keeps the save).

## Module APIs (names and shapes are fixed)

### core
```js
// keys.js (no side effects)
export const DEFAULT_COURSE = 'neurobiologie';
export const COURSE_ID_RE = /^[a-z0-9][a-z0-9-]{1,39}$/;
export const KEYS = { wallet:'microbioCoinsV1', garden:'microbioBirdsV1', gardenBackup:'microbioBirdsV1-backup',
  course:'nq:course', labelMode:'neuroLabelMode', cloud:'neuroCloudV1', cloudBackup:'neuroCloudBackupV1' };
export function srsKey(courseId); export function prefsKey(courseId);
export function courseIdOfSrsKey(key);                 // null if not an SRS key (microbioQuizV1 → null)
export function listSrsCourseIds(storage = globalThis.localStorage);  // uses length/key()

// storage.js
export function readRaw(key); export function writeRaw(key, str) /* boolean */; export function removeKey(key);
export function readJSON(key, fallback); export function writeJSON(key, value) /* boolean */;
export function backupUnreadable(key, readable?);      // before overwriting: copy an unreadable string (default:
   // not a JSON object) to '<key>-backup' if that is empty → false only if the needed copy failed
// a failed write dispatches window 'save:failed' {key}

// srs.js — one course is open at a time; re-reads its key before every mutation; 'storage' listener for it
export const MASTER_LEVEL = 4; export const INTERVALS = [0,1,3,7,14,30];
export function openProgress(courseId);  export function progressCourseId();
export function reloadProgress();                      // no-op before openProgress
export function adoptPackedProgress();
export function mergeSrsMaps(a, b);                    // pure; the cloud merge rule (more seen, then later due)
export function applyReset(map);                       // pure; drops entries older than map.__reset
export function mergeSharedMaps(a, b);                 // pure; one course, shared history (see Reset marker)
export function mergeUnrelatedMaps(a, b);              // pure; one course, first link (see Reset marker)
export function getSRS(); export function cardState(id);
export function isNew(id); export function isDue(id); export function isWeak(id); export function masteryLevel(id);
export function gradeScore(id, score);                 // → {firstFullCorrect}; behaviour unchanged
export function resetProgress();                       // open course only, writes the marker
export function lastAnsweredAt(id);                    // 0 if unseen
export function readProgress(courseId);                // read-only map of any course
// ID_ALIASES applies to neurobiologie only.

// wallet.js
export function getWallet(); export function getCoins(); export function spendCoins(n); export function addSaleCoins(n);
export function awardCoins(score, {firstFullCorrect, weight});   // → {base,streakBonus,milestone,total,streak}
export function updateWallet(fn);                      // re-read, mutate, save, notify
export function onWalletChange(fn);                    // → unsubscribe; own writes, other tabs, notifyWalletChanged
export function notifyWalletChanged();

// activity.js (stored in the wallet)
export const DAILY_GOAL = 20;
export function dateKey(date);                         // local 'YYYY-MM-DD'
export function recordAnswer(now = new Date());        // → {today, dayStreak, goalJustReached}
export function todayCount(now); export function dayStreak(now);  // 0 once a whole day was skipped
export function lastDays(n, now);                      // → [{date, count}] oldest first
export function mergeActivity(walletA, walletB);       // pure → {days, dayStreak}: per-day max; streaks are date
   // ranges [last-count+1, last]: touching/overlapping ranges unite, else the later one wins; 30 days kept
export function backfillActivity(srsMaps, now);        // days answered on an old build (from last-answered dates);
   // days[d] = max(existing, entries); extends dayStreak; writes only when something changes

// rounds.js
export const FORMAT_GROUPS;                            // mc | open | label | order, labels as before
export function shuffle(a);
export function filterQuestions(chapters, {chapterSel='mixed', topicSel='', format='all', examOnly=false});
   // → question copies + {chapter, chapterTitle, chapterShort, chapterColor}; topicSel ignored when mixed
export function scopeCounts(items);                    // → {all,new,weak,due}
export function buildQueue(items, {scope, size});      // behaviour unchanged
export const ROUND_SIZES = [15,30,60,0]; export const DEFAULT_ROUND_SIZE = 30;   // Üben sizes, 0 = all
export function savedRoundSize(courseId);              // read only: size in prefsKey(courseId), else 30
export function chapterLabel(chapter);                 // → {no, name}: fields `no`/`name` or title split at ' · '
   // ('VL13 · Visuelles System' → no '13', name 'Visuelles System'; 'VL03 + VL06 · X' → '3+6'; else no '')

// scoring.js (pure; same results as the old qtypes.js except the listed fixes)
export function matchesLabel(label, input); export function labelOk(item, i, fill, mode);
export function pointGroups(item);
export function scoreChoice(item, selectedSet); export function scoreOpen(item, checkedSet);
export function scoreLabel(item, fills, mode);  export function scoreOrder(n, seq);

// stats.js
export function distribution(questions);               // → {new,weak,learning,mastered}
export function accuracy(questions);                   // → {acc, answered, scoreSum}
export function topicStops(chapter);                   // → [{chapterId, topic, questions, total, seen, mastered,
   // dist, status}] status 'mastered' (mastered/total >= .8) | 'done' (all seen) | 'started' | 'new'
export function currentStop(chapters);                 // stop of the latest answered question; if mastered the next
   // unmastered stop after it (wrapping); all mastered → that latest stop; no progress → first stop
```

### courses
```js
// data/courses.json: top-level array of {id,title,subtitle,icon,color,unit,examLabel?,chapters:[file]}
// registry.js
export async function loadRegistry();
export function savedCourseId(list);                   // nq:course if listed, else DEFAULT_COURSE, else list[0]
export function saveCourseId(id);
// loader.js
export async function loadCourse(meta);                // → {...meta, chapters:[json]}; fetch data/<id>/<file>
   // {cache:'no-cache'}; skips a missing, unparsable or malformed file (needs string id, topics[] and
   // questions[]) with a warning; throws when none loads
```
Chapter and question ids are unique within a course. Progress hangs on question ids: never rename them.

### ui
```js
// dom.js
export function esc(s); export function el(html) /* → first Element */;
export const $ = (sel, root=document) => …; export const $$ = (sel, root=document) => […];
// icons.js
export function icon(name, size = 24);                 // → inline <svg> string, aria-hidden
// names: tab-path tab-practice tab-garden tab-progress account flame coin check cross chevron-left chevron-right
//   chevron-down close play star crown book list info plus shop birdbook feed design brain zoom
// components.js
export function coinPill(opts);                        // html; contains <b data-coins>current coins</b>
export function fillCoins(root);                       // sets every [data-coins] under root
export function goalRing(count, goal, size);           // html
export function progressBar(value, max, label);        // html
export function eggSvg(tier, size, {cracked}={});      // html
export function toast(text, {ms}={});
export function confirmDialog({title, text, ok, cancel, danger});  // → Promise<boolean>; <dialog>, Esc/backdrop = cancel
export function openSheet({title, className});         // <dialog> bottom sheet / centered when wide
                                                       // → {dialog, body, close(), onClose(fn)}
```
Dialogs are real `<dialog>` elements (keyboard handling and the PWA prompt look for `dialog[open]`).

### app
```js
app.courses; app.course;                 // registry list; loaded course
app.layout;                              // 'compact' | 'wide' (also body.is-compact / body.is-wide)
app.tab;                                 // 'path' | 'practice' | 'garden' | 'progress' (also body[data-tab])
app.go(tab, params);                     // no-op for the current tab without params; params {chapterId} for path
app.refresh();                           // re-mount the current tab screen (never automatic for garden)
app.on(event, fn);  app.emit(event, detail);   // → unsubscribe. 'progress' 'course' 'layout' 'cloud'
app.startRound(spec);                    // {title, items} used as given (items from filterQuestions/summary.wrong)
                                         // or {title, filter, scope='all', size=0}. Never reads or writes prefs;
                                         // callers other than the path Start card pass savedRoundSize(course.id).
                                         // → false (toast says why) if empty, switching, or a lesson is open
app.switchCourse(id);                    // async, latest call wins, refused while a lesson is open: load, then
                                         // openProgress + app.course in one step, saveCourseId, emit 'course', go path.
                                         // On failure keep the current course and report it.
app.cancelSwitch();                      // drops a pending switch (courses sheet closed while loading)
app.openCourses(); app.openAccount();
app.openShop(section);                   // 'eggs'|'decor' → go('garden'), wait for the scene, then open; 'birds' anywhere
```

Boot order (main.js): layout classes → shell → app listeners ('cloudsave:applied', storage, wallet, garden) →
adoptPackedProgress → loadRegistry → loadCourse(saved), falling back to DEFAULT_COURSE without overwriting
`nq:course`, else an error screen with retry → openProgress → backfillActivity → mount path (the garden
after its retry reload, see garden) →
initAccount (also after a load failure). `initOnboarding` runs before loadRegistry, so signing in works
even when the content does not load; `greetOnce` is skipped while the onboarding is open.
On 'cloudsave:applied': adoptPackedProgress, reloadProgress, reloadGarden, backfillActivity,
notifyWalletChanged, emit 'progress' and 'cloud'.

Layout: wide = `(min-width: 900px) and (min-height: 520px)`, else compact. Written only in app/layout.js;
CSS uses `body.is-compact` / `body.is-wide`. A layout change only toggles classes and emits 'layout'; it never
rebuilds a screen or a lesson.

### shell and router
`.wrap#app` holds the whole app (the hatch show makes `.wrap` inert; pwa.js reads that). Inside:
`nav.tabbar` (bottom bar when compact, side rail when wide), `main#screen`, `div#overlay` (lesson/done, covers
everything). While an overlay is open, `nav` and `main#screen` are `inert` and focus is inside the overlay.

- Wide rail: course button on top (replaces a brand), 4 tabs, Konto at the bottom with status dot. On the
  garden tab the rail is slim (icons, short labels).
- Tab bar: Pfad, Üben, Garten, Lernstand with colour icons. Garten shows a news dot (with accessible text) while
  an egg is ready.
- The shell updates all `[data-coins]` in `document` on wallet change (with a small bump when it grows), shows one
  toast per session on 'save:failed'.

A tab screen that throws shows "Nochmal versuchen" and "Thema wechseln" (so a broken course never traps the player).

router.js alone owns history. Opening the overlay pushes one entry (never two; a stale overlay entry reached with
Forward is reused); lesson → done → retry reuses it;
closing does one guarded `back()` and any following push waits for its popstate. On popstate with an overlay
open: re-push, then call the overlay's back handler (ignored while its confirm is open). Reload mid-round lands
on the path.

### screens
Tab screens: `export function mount(root, app) → cleanup` (synchronous return; unsubscribe everything).
- `lesson.js`: `openLesson(host, app, session, {onFinish(summary), onQuit(summary)}) → {requestExit(), destroy()}`
- `done.js`: `mountDone(root, app, summary, {onContinue, onRetry}) → cleanup`
- `courses-sheet.js`: `openCoursesSheet(app)`
- app.js alone swaps lesson → done. A round with nothing answered closes without a done screen. Back on done =
  continue.

### quiz
```js
// session.js
export function createSession({title, items, courseId}); // prepares items (types/index.prepare)
   // → {title, courseId, queue, idx, answered, results:[{id,score,item}], coins, bestRun, goalReached}
export function currentItem(s);
export function gradeCurrent(s, score);   // exactly once per question; ignores it if courseId != progressCourseId():
   // gradeScore, awardCoins (weight 2 for label), recordAnswer, warmEggs → {score, reward, activity, hatchReady}
export function advance(s);               // → false when the round is over (skip = advance without grading)
export function summarize(s);             // → {title, seen, total, acc, coins, bestRun, goalReached, wrong:[items score<1]}
// types/index.js
export function prepare(question);        // combo → lettered multi; shuffles; as before
export function typeFor(item);
// type module
{ createState(item), html(item, state), sync(item, state, root), onClick(item, state, target) /* 'rerender'|true|false */,
  onInput(item, state, target), onDigit(item, state, n), onEnter?(item, state, target) /* handled? */,
  hint(item, state), actionLabel(item, state), canAct(item, state), preSubmit(item, state, root) /* phase only */,
  score(item, state), reveal(item, state, root), verdict(item, state, score) /* {detail} extra line or null */ }
```
After grading, `reveal` sets `state.revealed = true`; clicks are still forwarded but may only change what is
shown. Never a retry of a graded question.

### garden
`js/garden/*` keep their old export names; the scene exports `mountGarden(el)`, `unmountGarden()` and a new
`openEgg(uid)`. Only a scene hatches (never call `hatchEgg` from a screen). Whoever creates a `[data-coins]`
element fills it; garden code never writes coin numbers elsewhere (the shop may animate its own counter).
The garden screen never remounts the scene on layout/progress/cloud events, cancels a pending lazy load on
leave, and unmounts the scene before mounting it again. 3D stays a lazy import. If it cannot load or throws while
mounting, the stage shows a calm message with "Nochmal versuchen" (nest: eggs and shop slot disabled): a mount is
retried in place; a failed download stays failed for the page, so it reloads, and boot opens the garden tab again
(`takeReload`, sessionStorage `nq:gardenReload`).

### cloud
```js
// account-ui.js
export function initAccount();            // once: starts sync and listeners
export function openAccountDialog();
export function onAccountStatus(fn);      // → unsubscribe; called at once with
   // {state:'off'|'syncing'|'ok'|'pending'|'offline'|'error'|'expired'|'choice', user, at, error}
// onboarding.js
export function initOnboarding();         // once, at boot before the course loads
export function onboardingOpen();         // → true while it covers the app
// sync.js writes localStorage, then dispatches window 'cloudsave:applied' {parts}
// sync.js signIn(user, pass, {create}) → {ok} | {error, code}; code 'username' 'password' 'taken'
//   'credentials' 'offline' 'rate' 'storage' 'other'. passwordProblem(p) next to usernameProblem(name).
```
Wording: "Konto", "Anmelden", "Registrieren".

**Onboarding** (onboarding.js, css/onboarding.css): welcome (wordmark `assets/brand/unitori.svg`, shapes and
colour unchanged; `unitori-white.svg` for blue surfaces; "Los geht’s" / "Ich habe schon ein Konto") →
"Konto erstellen" (name, password, repeat) → "Konto erstellt" → Weiter → app; or "Willkommen zurück!" → app
(a "which save?" question opens on top as the account dialog). It is the only registration UI; the account
dialog keeps its signed-in, expired (sign in again / "Gerät trennen") and save-choice views and has no view
for an unlinked device (it closes when the device becomes unlinked).
- **Gate:** shown exactly while the device is not linked (no `uid` in the sync meta); a linked device never
  sees it, also offline or expired. index.html sets `html.ob-gate` before the first paint (same check), so
  neither the app nor the onboarding flashes. Re-checked on every sync status change and when another tab
  links/unlinks the device (storage event on `neuroCloudV1`, only when the uid changes; then `startCloud()`
  here too). While its own `signIn()` runs it waits for the result.
- Not a `<dialog>` (the save-choice dialog and the pwa.js update prompt open on top). `html.ob-gate` hides
  `.wrap` with `visibility`, never `inert` on `.wrap` (pwa.js would hold back the update prompt).
- Forms are built once and updated in place (focus and values never lost); validation from `usernameProblem`/
  `passwordProblem`; "name taken" under the name, wrong credentials under the password, other errors in the
  form; busy "Einen Moment …"; Escape = back.

## Screens: behaviour
**Lesson** (focus mode on every size): fixed top bar (close, progress, coins); one scrolling body (kicker
"chapter · topic", "Altklausur <exam>" chip when `source=='exam'`, stem, stem image with tap-to-zoom, hint,
interaction); pinned footer: Überspringen (every type, until graded; not graded) + Prüfen, then the verdict
sheet (≤ ~50dvh, content scrolls inside, button always visible): Richtig / Teilweise richtig (points) / Leider
falsch, with icon, +coins, run of correct answers, egg line ("noch N Antworten" / "Ein Ei ist bereit"),
explanation, note folded in `<details>`, ref, Weiter or Fertig. Open: typed text stays read-only after reveal.
Label: figure with pins; wide figures stay readable (min width, horizontal scroll, active pin scrolled into
view); Wortbank/Freitext on every size (Freitext = 16px input, Enter → next, last → check); duplicate answers
as before; after grading every field shows own answer and correct term. Landscape phone: figure left.
Keyboard (one listener, removed on destroy): ignored while a `dialog[open]` exists or with modifiers (Cmd/Ctrl+
Enter works in the textarea); focused buttons/links keep native Enter, except an answer control inside the
interaction that is not `:focus-visible` (clicked, not reached by keyboard); digits only before grading and not
while typing; Enter = main action.
Exit: nothing answered → leave; last question graded → done; otherwise confirm "Runde beenden?" (default:
weiter üben). Emit 'progress' after each grade.

**Path:** header (compact): course button, streak, coins, daily goal, account. Chapters as units with sticky
banners; banner button opens a chapter list (progress, "Ganze Vorlesung üben"). Stops with distinct icon and
caption per status (never colour alone); `currentStop` gets the card with "Start" (`size:15`). No locked stops,
no decorative bird. Wide ≥ 1100px: right column with streak, coins, daily goal, Fällig/Schwach, garden card
(static `assets/garden-preview.jpg`). "Ganze Vorlesung üben" and Fällig/Schwach use the saved Üben size.
**Üben:** Alle/Fällig/Schwach/Neu with counts; chapter and sub-topic choice; format; size 15/30/60/Alle
(default 30); "Nur Altklausur" (hidden if the course has none); empty reasons with "Filter zurücksetzen".
Unknown saved ids fall back.
**Done:** Tori cheering (no other birds), result ("Ø Punkte"), coins, best run,
egg card (ready / warming with the same egg and count as the verdict's egg line / hidden), daily goal / streak line, Weiter, "N Fehler wiederholen".
**Lernstand:** day streak, coverage, mastery bar with counts, average points, exam questions practised, last 7
days vs goal, Altklausur button, chapters (expand: topics with mastery and practise; whole chapter; all these
rounds use the saved Üben size), and at the
foot "Fortschritt zurücksetzen" (confirm names the course; coins, birds, streak, other courses stay).
**Courses sheet:** every registry course with icon, title, subtitle, practised count; current marked. Closing it
while a course loads cancels that switch (`app.cancelSwitch`).
**Garten:** scene fills the screen; coin pill; nest (3 slots: ready → "Schlüpfen!" via `openEgg`, warming bar
"n von m", empty → shop); scene buttons Shop, Vogelbuch, Füttern, Gestalten; keep the other scene HUD
(clock, edit bar, Lager, cards, fullscreen) clear of the new chrome; no instruction caption; no bird list.
Wide: the nest is only a small card with the three slots, top right (owner's wish: as much garden as possible);
Shop and Vogelbuch are scene buttons there too, not part of the nest.
Shop stays `dialog.shop-dialog` (tabs Eier/Deko, every existing state), Vogelbuch and hatch show are dark like the
rest. On entering fullscreen before a hatch, leave fullscreen first.
**Washing:** now and then, at random, a bird gets dirty (garden/dirt.js; data.js: about one bird per
`DIRT_MEAN_HOURS` in the whole garden, at most `dirtCap(n)` = a quarter of the flock, 1–3, at once, none within
`DIRT_GRACE_HOURS` of coming or of its last wash). Hours are rolled with a generator seeded per hour, so re-checking
gives the same result; `store.rollDirt` (on every garden visit and every 2 minutes while it runs) saves only when a
bird got dirty. The 3D sprite shader draws the mud (scene3d/sprites.js, same pattern as dirt.js), the bird card's
portrait too. A dirty bird's card shows "Waschen" → the washing show (garden/wash.js, css/garden/wash.css loaded by
it): full screen like the hatch show (`.wrap` inert, garden loop stopped), the bird in a bath bowl, a spray bottle
that follows finger or mouse while pressed (Space/Enter on the stage sprays the dirtiest spot). At 96 % of the mud
gone, `store.washBird` saves `washedAt`; the bird shakes, hops, hearts rise, "In den Garten". No coins. Closing
earlier changes nothing.
**String lights:** the shop's "Lichtermast" (70 coins) is placeable decor; the strands between poles are free. A
pole put down from the Lager links up by itself with the nearest pole holding fewer than 2 strands (store.placeDecor
→ 'decor' `{hung, dropped}`). Gestalten: a selected pole's "💡 Verbinden", then a tap on another pole hangs or takes
down a strand (at most 3 per pole); a tapped strand offers "Abnehmen". A strand of a dragged pole turns red when too
long or short and comes down on release. scene3d/lights.js draws them (wire, glass bulbs; from dusk the bulbs light
up one after another, glow and light the ground; small birds perch on the wire).

## Design
Tokens (css/tokens.css; use these names):
`--c-bg --c-surface --c-surface-2 --c-track --c-seg --c-line --c-line-strong --c-ink --c-muted --c-faint --c-icon-off`
`--c-primary(#0D79C9) --c-primary-edge(#095A96) --c-primary-ink --c-primary-tint --c-primary-light --c-primary-shine`
`--c-good --c-good-edge --c-good-tint --c-good-ink` `--c-bad --c-bad-edge --c-bad-tint --c-bad-ink`
`--c-part --c-part-tint --c-part-ink --c-part-fill --c-part-edge` `--c-coin --c-coin-edge --c-coin-ink --c-coin-tint`
`--c-streak --c-streak-ink --c-streak-tint` `--font-head --font-body --safe-t --safe-b --tabbar-h --rail-w`.
Legacy names `--bg --panel --panel2 --line --txt --mut --accent --good --bad --warn --appbar-h --nav-h` stay as
aliases for garden/account CSS.
base.css owns: reset, `[hidden]{display:none!important}`, `.btn` (`.primary .ghost .good .bad .block`),
`.coin-ico`, `.card .chip .seg .switch .bar .toast .sr-only`, sheets/dialogs and the pwa.js update screen
`.upd-*` (a full-screen `<dialog>`; it waits while a round, the hatch show or another dialog is open).
Dark theme only (no light theme, no switch). `--c-primary/-good/-bad` fill surfaces that carry white text; blue,
green or red text and icons on dark use the `-ink` shades. Depth and see-through colours are tokens too:
`--c-raised --c-line-dash --c-edge-off --c-shadow --c-backdrop --c-glass --c-bg-clear --c-sky-1 --c-sky-2`.
Lecture figures are white slides: they, and the pins and boxes on them, stay on white. Chunky controls: solid 4–5px bottom edge (never blurred), radius 14–18, cards 20–26, touch
targets ≥ 44px, inputs ≥ 16px font. Fonts `Fredoka` (headings, buttons, numbers) and `Nunito` (text) with
`ui-rounded`/system fallbacks; no web requests for fonts. Text contrast ≥ 4.5:1. Correct/wrong never by colour
alone. Safe-area insets; reduced motion respected. No labels or hints that only repeat what is visible.
Birds never talk: no speech bubbles, no mascot next to feedback or questions.
**Tori**, the mascot (js/ui/mascot.js, css/mascot.css), appears in these places only: after boot Tori peeks up on the
path, waves once and leaves (`greetOnce`, never blocks a tap; not under the onboarding), cheers on the done
screen (`mascot({anim:'cheer'})`), and in the onboarding: waves on the welcome screen, sits idle above the
forms (eyes closed, `data-pose="shy"` from css/onboarding.css, while a hidden password field has focus) and
cheers on "Konto erstellt"; a tap on Tori replays wave/cheer. Tori also waves on the update screen
(js/pwa.js imports the mascot dynamically, so the screen works without it).

## index.html
Keeps: the `three` import map (three@0.170.0) before module scripts, manifest and icon links,
`viewport-fit=cover`, and the small inline script in `<head>` that sets `html.ob-gate` on an unlinked device. Dark: `theme-color #111A24` (= `--c-bg`, also both colours in manifest.webmanifest), apple status bar `black`, `color-scheme dark`.
Stylesheets in this order: fonts, tokens, base, shell, mascot, screens/{path,courses,practice,lesson,label,done,progress,garden},
garden/{garden,scene,world}, account, onboarding. (`css/garden/hatch.css` is loaded by garden/hatch.js,
`css/garden/wash.css` by garden/wash.js.)

## Adding things
- **Course:** folder `data/<id>/`, entry in `data/courses.json`, `python3 tools/validate.py`.
- **Chapter:** JSON in the course folder, filename added to the registry entry.
- **Question type:** module in `js/quiz/types/`, register in `types/index.js`, scoring in `core/scoring.js`.
- **New file:** under `js/ css/ data/ assets/ icons/` so `tools/build-sw.mjs` precaches it.

## Tests
`for t in tools/test-*.mjs; do node "$t" || exit 1; done` and `python3 tools/validate.py`.
`tools/test-imports.mjs` checks that every relative import and named binding resolves.
