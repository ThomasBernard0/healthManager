# Musculation module — spec

Second module of healthManager, next to Alimentation. Same stack, same conventions (CLAUDE.md), same theme tokens, French UI, no helper text. Mockups: `design/musculation/` (`muscu-*`, `bureau-muscu-*`, `superset-*`; dark theme, as the app renders on the user's devices).

Supersets (§5) and sets/rep range on the exercise are part of this spec; it replaces `musculation-superset.md`.

**Context:** one user, about 15 exercises, 3 fixed sessions in rotation of ~5 exercises × 4 sets (Push A → Pull → Push B → …), machines and free weights, rep ranges mostly 7–10 (isolation exercises 9–12). Sessions are grouped in **programs** (e.g. a summer program and a winter one); only one is active at a time and its sessions are the rotation. No rest timer. Sport never changes food targets.

## 1. Navigation

- The module title in the top bar ("Alimentation" today) becomes a **module switcher**: title + chevron, opens a small menu listing the modules (Alimentation, Musculation). Same on mobile and desktop. Remember the last module per device and open it at launch.
- Routes under `/muscu/*`. Code in `frontend/src/modules/muscu/`, backend domains `exercises/`, `programs/`, `workouts/`, `sessions/` (one Nest module each).

## 2. Data model

```ts
// Exercise — my exercises (created in the app, editable)
Exercise { id, name, equipment: "barbell" | "dumbbell" | "machine" | "cable" | "bodyweight",
           primaryMuscles: Muscle[], secondaryMuscles: Muscle[],
           sets /* default 4 */, repMin /* default 7 */, repMax /* default 10 */,
           image? /* uploaded picture, stored in the database */, archived }

// Program — a group of workouts; exactly one is active
Program { id, name, position /* order in Mes programmes */, active, activatedAt /* last activation */ }

// Workout — a session template ("Push A"), in one program
Workout { id, programId, name, position /* order in its program's rotation */,
          items: { exerciseId, order, supersetGroup? /* shared by exactly two adjacent items */ }[] }

// Session — one performed workout
Session { id, workoutId, startedAt, finishedAt? }
SessionExercise { id, sessionId, exerciseId, order, repMin, repMax /* snapshot of the exercise at start */,
                  firstSetAt?, preFatigue?, completed, supersetGroup? /* snapshot of the workout item */,
                  easy: boolean /* "Facile" tapped */,
                  sets: { index, targetWeight?, targetReps?, weight /* kg, 0.5 step; < 0 = assistance (bodyweight only) */, reps, done, doneAt? }[] }
// The number of SessionSet rows created at start = the exercise's `sets` at that time.

// Next targets are computed from the last SessionExercise of the exercise (no stored table).
// A manual override is just editing the numbers during the session.

Muscle = "chest" | "back" | "shoulders_front" | "shoulders_side" | "shoulders_rear" | "biceps"
       | "triceps" | "forearms" | "abs" | "quads" | "hamstrings" | "glutes" | "calves"
```

- No seeded exercise bank: exercises are created in the app. An exercise can have one image, uploaded from Créer / Modifier l'exercice and stored in the database (served by the API, not with the app). Never Basic-Fit images.
- **Sets and rep range belong to the exercise**, not to the workout: the same exercise has the same scheme in every workout, so its history, chart and progression stay comparable. Each session snapshots the scheme when it starts (set rows + `repMin`/`repMax`), so changing the exercise later never rewrites past sessions.
- **Programs**: there is always exactly one active program (the existing workouts went into "Mon programme", active). A new program is created inactive. **Activer** makes it the only active one and its rotation **restarts at its first workout** (also when re-activating a program used before). The active program can't be deleted; deleting another one deletes its workouts (the history of their sessions is kept).
- **Next workout** = in the active program, the workout after the last session finished since its activation, in `position` order (wraps around); none yet → its first workout. The user can start any other workout of the active program ("Démarrer cette séance", a link at the bottom of Modifier la séance); the rotation then continues after the one finished. Workouts of an inactive program can't be started (no link, and the API refuses).

## 3. Progression rules (double progression)

**First time** an exercise is done: no target. The user types weight and reps for each set; that session becomes the reference.

**Afterwards**, targets for each set come from the last time the exercise was done (its sets, their weights and reps, and whether **Facile** was tapped). The session is judged on the **total reps**, not on the worst set, so a weaker last set (normal fatigue) neither blocks progress nor triggers a drop.

**Step 1 — harmonize a lone off-weight set.** Before judging, look at the weights of last time's sets:
- all at the same weight → nothing to do;
- **all at the same weight except exactly one set** (heavier or lighter, in the range or not) → that set was an adjustment (wrong setting, fatigue drop), not a plan. It is set aside: the session is judged on the sets at the common weight only (`N` = their count, `total` = their reps), and next time **every set** gets the common weight. The off-weight set stays in the history and its weight stays a known weight;
- no single common weight with one exception (e.g. 60 / 57,5 / 55, or 2 heavy + 2 light) → real drop sets: see "Drop sets" below.

**Step 2 — judge and set targets.** With `N` = number of (kept) sets and `total` = Σ their reps:

| Last time (first matching row wins) | Next time |
|---|---|
| **Up**: `total ≥ N × repMax − 2` (4 × 7–10 → ≥ 38, 3 × 9–12 → ≥ 34: at most 2 reps missing in total), or **Facile** with `total ≥ N × repMin` | every set: `stepUp(weight)`; target reps = `repMin` |
| **Down**: `total < N × repMin` (4 × 7–10 → < 28) in this session **and** the previous one, the second not explained by more pre-fatigue | every set: `stepDown(weight)`; target reps = `repMin` |
| `total < N × repMin` (first time) | same weights; each set keeps **last time's target** (retried, never lowered to what was done), clamped to the current range |
| Otherwise, **after a harmonization** (step 1 set a set aside) — *consolidate* | every set at the common weight; target reps = the reps done on the common-weight sets, **no +1** (the set put back to the common weight gets the same target as the others: the lowest of their reps if they differ — see the example) |
| Otherwise | same weights; each set: target reps = reps done + 1, capped at `repMax` |

- The +1 per set capped at `repMax` rebalances reps by itself: strong sets stop at the top while weaker ones catch up, until the total reaches the Up threshold.
- Harmonization doesn't change Up, Down or retry: after a harmonization, Up still moves every set to `stepUp(common weight)` × `repMin`; Down to `stepDown(common weight)` × `repMin`; retry gives every set the common weight with the common sets' last targets.
- **Drop sets / different weights per set** (no lone off-weight set, see step 1): each set keeps its own weight. All sets move together by one step (`stepUp`/`stepDown` applied to each), so the shape is kept (60/57,5/55 → 62,5/60/57,5). The app reproduces what was done; it never proposes drop sets on its own.
- The number of sets is fixed by the exercise (Modifier l'exercice); the exercise screen has no "+ Série". If the set count changes, added sets copy the last set's target and removed sets are dropped from the next targets.
- **Targets in decreasing order**: when every set has the same target weight (always true outside drop sets, and after a harmonization), the target reps are sorted **highest first** — the first sets are the fresh ones, the last ones the hardest. Done 7·8·10·10 → +1 → 8·9·10·10 → shown and stored as **10·10·9·8**. Same total, same judgement; only the order changes. Drop sets (different weights) keep each set's own reps in place.
- Changing the rep range: thresholds and targets use the new range from the next session on; weights are kept. Every target is clamped to the current `[repMin, repMax]` (a retried target of 11 on a range now 7–10 becomes 10). Reps done above the new max simply make the total reach the Up threshold, so the first session after narrowing a range usually steps up — no weight needs to be changed by hand.
- Exercises skipped in a session don't change their next target.
- An exercise **stopped early** (not every set done) doesn't move it either: next time its targets are retried (never up, never down), and it never counts as one of the two sessions in a row for a drop.
- No 1RM formula: increments must match real plates and machine stacks.
- Pure functions in `shared/` with unit tests for every row, drop sets and first time.

### Available weights (learned, no setting)
- **Known weights** of an exercise = the distinct weights already logged for it (derived from history, no table). Fixing a typo in a past set removes the wrong weight automatically.
- Default step by equipment: barbell 5, dumbbell 2, machine 4.5 (10 lb stacks), cable 2.5 (5 lb stacks), bodyweight 2.5 (added load).
- `stepUp(current, known, step)`: the first known weight above `current` if it is ≤ `current + 2 × step`, else `current + step`. `stepDown` mirrors it (never below 0).
- "+1 step" / "−1 step" in the rules always call `stepUp` / `stepDown` (only used to compute targets; no stepper in the UI).
- The app never needs to know *why* a different weight was typed: whatever was done is recorded, becomes a known weight, and the next targets start from it.
- Example: machine, 8 kg Facile → 12,5 (8 + 4,5). Dumbbells 10 kg Facile → 12; user types 12,5 because 12 doesn't exist; next time from 10 → 12,5 directly.
- Pure functions in `shared/` with tests (no known weight above, known weight too far, typo removed).

### Assistance (bodyweight exercises)
Bodyweight exercises (pull-ups, dips…) can be done with help from an assisted machine. Assistance is stored as a **negative weight**: 20 kg of help = `−20`. Less help is a heavier load, so the progression rules above apply unchanged (Up = less help).
- Only `bodyweight` exercises accept a negative weight (API: −1000 to 1000 in 0.5 steps for them, ≥ 0 for the others → 400). No schema change: `weight` is already a signed decimal.
- Step: from a negative weight, **4.5** (assisted machines are 10 lb stacks), and `stepUp` never goes above 0 (help ends at bodyweight, it never jumps straight to added load). From 0 or more, the bodyweight step (2.5, added load).
- `stepDown` never goes below 0 from 0 or more: the app never proposes help on its own. Help comes back only when the user selects **Aide** in a session; from there, help is lowered as usual.
- Learned weights work as before on the signed values (known −4.5 when stepping up from −9 → −4.5).
- Example (4 × 7–10): −9 × 10·10·10·8 (total 38) → −4.5 × 7·7·7·7; −4.5 × 10·10·10·9 → 0 × 7·7·7·7 (bodyweight); 0 × 10·10·9·9 → 2.5 × 7·7·7·7.

### Tonnage
- Tonnage of a set = weight × reps, **× 2 for `dumbbell` exercises** (one dumbbell in each hand; the weight typed stays the weight of one dumbbell, and the progression keeps using it). Done sets of finished sessions only.
- `bodyweight` exercises are **ignored entirely**: no tonnage on their page, not counted in the total.
- Accueil: all-time total of every non-bodyweight exercise, plus the part done this week (Monday→Monday, Europe/Paris, by session date).
- Display: ≥ 1 000 kg → tonnes with one decimal ("48,6 t", "1,0 t"); below → kg ("850 kg"); "+0 kg" weeks show "+0 kg".
- The volume bars of the exercise chart use the same weight × reps (× 2 for dumbbells), so the chart and the tonnage agree.
- Pure functions in `shared/` (e.g. `setTonnage`, `formatTonnage`).

### Order and skipped exercises (fatigue)
Exercises can be done in any order and some can be skipped, so the same exercise is not always done in the same state.
- The app records the real order (time of the first set of each exercise).
- **Pre-fatigue** of an exercise = sets already done earlier in the same session that hit its muscles: an earlier exercise sharing one of its primary muscles counts 1 per set if that muscle is primary there, ½ if secondary. Example: bench press after 3 sets of dips → 3; after curls → 0; with dips skipped → 0.
- The rules always compare with the **last** time the exercise was done (no data is thrown away). Pre-fatigue **only protects against going down**:
  - more pre-fatigue than last time and the result is under the range → not a failure: weights unchanged, not counted toward the two-sessions-in-a-row drop;
  - it never blocks the +1 nor Up: today's targets are computed the same way whatever today's pre-fatigue.
- No fatigue percentage or coefficient.
- In a superset, `doneAt` of each set tells which sets of the partner came earlier; partners on independent muscles add 0.
- No superset special case: an exercise done in a superset is judged exactly like a solo one (only pre-fatigue from the partner's earlier sets applies).
- Not displayed: pre-fatigue only feeds the rules above (no battery icon, no "{muscle} déjà travaillé" tag).

### Showing target vs done
- Each set row shows **Objectif** (e.g. "60 × 10", muted) then the two inputs. Inputs are empty with the target as placeholder; ✓ with empty inputs records the target as done, so a set done as planned is one tap.
- Once validated: weight and reps in full colour; reps ≥ target in accent, reps < target in the "over" colour (orange). Tapping ✓ again reopens the row.
- First time: Objectif shows "—" and inputs have no placeholder.

## 4. Screens

### Accueil (mobile `muscu-1-accueil`, desktop `bureau-muscu-accueil`)
- **Prochaine séance** card: workout name, its exercise names (desktop: each with its target), date of the last time, big **Démarrer**.
- **Tonnage soulevé** (right under Prochaine séance, mobile and desktop left column; mockups updated): a small card with a dumbbell icon, "Tonnage soulevé" and the all-time total ("48,6 t"), and on the right "+2,4 t / cette semaine" (current Monday→Monday week, Europe/Paris). See "Tonnage" below.
- **Mes programmes** (where Mes séances was):
  - the **active program** on top: its name with an "Actif" tag (→ its Programme page), then its workouts in rotation order with exercise count and last date, the next one tagged "Suivante" (tap → edit), then a last row **"+ Nouvelle séance" inside the same card** (divider above, dashed "+" badge in the position column, accent text; added to the active program — mockup `muscu-1b-mes-programmes`);
  - the **other programs** below: name and workout count (→ its Programme page) and an **Activer** button (asks "Activer « X » ?" first);
  - "+ Nouveau programme": a sheet asking for the name, then the new program's page.
- **Mes exercices** (mobile: between Prochaine séance and Mes programmes; desktop: right column, Prochaine séance and Mes programmes stacked on the left): each exercise once, by name → its Fiche exercice, in two tabs (segmented control, shown only when the second one has exercises): **Programme actif** (default: the exercises of the active program) and **Autres programmes** (exercises used only in inactive programs). No link to the bank on Accueil (it is reached from Modifier la séance).
- No session history on this page (progress lives in each exercise page).

### Séance — liste (mobile `muscu-2-seance-liste`; desktop: same screen centred, max 560 px)
- Opens on **Démarrer**. Header: close (confirm if sets were logged), workout name, "2 / 5 faits".
- One card per exercise, any order: thumbnail, name, and status only (✓ when done — name muted —, "En cours" outlined, chevron when to do). **No targets and no results in the list**; they appear when the exercise is opened.
- **Terminer la séance** sends the whole session in one call; exercises not done are ignored.
- No pencil / no link to Modifier la séance during a session.
- **Offline** (see "Session without connection" below; mockup `muscu-2b-seance-liste-sans-connexion`): a crossed-cloud icon (`role="img"`, `aria-label="Pas de connexion"`, warning colour) at the right of the header; the close button and **Terminer la séance** are disabled (Terminer keeps its label, with the crossed cloud before it). Everything else works.

### Exercice en cours (mobile `muscu-3-exercice-en-cours`)
- Back arrow → list (progress kept). Image, name, "4 × 7–10" — **not a link** (no Fiche exercice during a session). Identical with or without connection.
- Bodyweight exercises only: a segmented **Lest | Aide** control at the top of the set card (mockups `aide-1-tractions-avec-aide`, `aide-2-aide-a-zero`). No setting on the exercise: the session opens in **Aide** when today's targets are negative, else in **Lest**. In Aide the weight column is titled "Aide kg" and every number (targets, inputs, Dernière fois) is shown and typed **positive**; the app stores the negative value. Switching mode during a session flips the sign of the sets already logged for that exercise. One mode per exercise per session.
- Set rows: Objectif | kg | Reps | ✓ (see 3, "Showing target vs done"). All rows have the same height; weight and reps are typed manually (no − / + buttons). Sets are done **in order**: only the next set has inputs, later ones are locked (their target, read-only); any validated set can be reopened to fix it.
- "Dernière fois · date": sets in the compact format below.
- **Facile**: one optional toggle (outlined button with a bolt icon, `aria-pressed`), off by default. On = "I had a clear margin": the weight goes up next time if the total is at least in the range. No OK / Dur: reps already tell a missed or met target.
- **Terminé** (once every set is done) → back to the list. Not the usual flow: a small "Terminer l'exercice plus tôt" link (after at least one set) asks "Terminer avec 2 / 4 séries ?" first.

### Fiche exercice (mobile `muscu-4-fiche-exercice`, desktop `bureau-muscu-exercice`)
- Name, equipment · workout · sets × rep range (from the exercise), pencil → Modifier l'exercice.
- **Tonnage of the exercise** (not for bodyweight exercises): a small box at the right of the name, "12,4 t" / "soulevées" (mobile: same line as the name; desktop: in the header, just before the pencil). Bodyweight exercises (with or without assistance) show nothing.
- One image of the exercise with the muscles as pills overlaid at its bottom: primary filled accent, secondary outlined. No muscle map, no next-target block.
- **Progression**: one combined chart per session over the last 12 weeks — bars = volume (Σ weight × reps), line = **average weight weighted by reps** (Σ weight × reps / Σ reps over the done sets, signed for assistance). No summary numbers. Tapping a bar highlights it and shows a small callout above it: date, sets (compact format), volume. Tap elsewhere to hide.
- **Bodyweight exercises** (mockup `aide-3-fiche-tractions`): bars = **total reps** (Σ reps, no weight), legend "Reps", callout "45 reps"; the line is the signed weight (help below, added load above) with a dashed line at 0 labelled "Poids du corps". Desktop history: the volume column becomes "Reps" for them.
- **Historique**: date, sets in the compact format, "Facile" when it was tapped (desktop: table, one column per set + volume + Facile). A session done in a superset gets a small link icon next to the date (`aria-label="En superset"`).

### Programme (`/muscu/programmes/:id`; desktop: same screen centred, max 560 px)
- Séances only (no exercises; they are on Accueil and in Modifier la séance). Header: back, "Programme", delete (inactive programs only; confirm "Supprimer « X » et ses séances ?").
- Name field; Enregistrer appears once it is changed.
- **Activer ce programme** (inactive programs only; asks "Activer « X » ?" first) → back to Accueil, which proposes its first workout.
- **Séances**: its workouts in rotation order ("Actif" tag if it is the active one), tap → Modifier la séance; "+ Nouvelle séance" adds one to this program.

### Modifier la séance (mobile `muscu-5-modifier-seance`)
- Name, ordered exercise list (drag handle), each showing its "sets × min–max" as **muted read-only text** (set in Modifier l'exercice) and a chevron → its Fiche exercice, swipe to remove, "+ Ajouter un exercice" → my exercises in picking mode. Delete workout in the header.
- "Démarrer cette séance" link at the bottom: only in the active program, when no session is in progress.

### Exercices (mobile `muscu-6-exercices`)
- Search (accent/case-insensitive) and the list (thumbnail, name, muscles · equipment). No filters. Opened from a workout (picker in Modifier la séance): "+" adds to it; exercises already in it show the workout name; "+ Créer un exercice" creates a custom exercise and adds it to the workout.

### Compact set format
Consecutive sets at the same weight are grouped: "60 kg × 10 · 9 · 9 · 8". Bodyweight exercises: negative → "Aide 20 kg × 9 · 9 · 8 · 8", 0 → "Poids du corps × 9 · 8 · 8 · 8", positive → "5 kg × …" as usual. A weight change starts a new line (mobile) or group: "57,5 kg × 11 · 10" / "55 kg × 10 · 9". Keeps 4–5 sets readable on a phone.

### Modifier l'exercice (mobile `muscu-7-modifier-exercice`)
- Name; **Séries et répétitions**: three number inputs Séries × Min – Max (defaults 4 × 7–10; API rejects `sets < 1`, `repMin < 1`, `repMin > repMax`); muscles as toggle pills (tap: none → secondary (outlined) → primary (filled) → none), legend Principal / Secondaire; image (change / take photo). Enregistrer. No weight settings (weights are learned).

### Session without connection
The gym has no network. Only **Démarrer**, **Terminer la séance** and **Quitter la séance** (close) need the connection; everything in between runs on the phone.
- **Démarrer** (online): the server creates the session and returns a **session bundle**: the session, and for each exercise everything needed to compute today's targets on the phone — the exercise (name, equipment, muscles, sets, rep range, image), its last and previous logs (sets, pre-fatigue, completed, easy), its known weights and step, plus the superset groups. The images are downloaded once at that moment and kept with the bundle.
- **During the session** (no API call at all): opening an exercise computes its targets with the same `shared/` functions as the server (`preFatigue` from the sets already done in this session, `nextTargets`, assistance). Validating a set, reopening it, Facile, Lest | Aide, "Terminer l'exercice plus tôt" and Terminé only update the local copy. Each set keeps its `doneAt` (phone clock).
- **Local copy**: one active session only, stored on the device (IndexedDB), written after every change, so closing the tab, a reload, a lock or a restart lose nothing. At Démarrer the app calls `navigator.storage.persist()` (best effort). The Séance screens read the local copy, never the API.
- **Terminer la séance** (online): one request with the whole session (every exercise: sets with targets, weight, reps, done, doneAt; easy; completed; Lest | Aide sign). The server stores it, recomputes pre-fatigue from `doneAt` as today, marks the session finished. The local copy is deleted only after a success. Idempotent: sending the same session again after a lost response returns success, not 409.
- **Quitter la séance** (online): deletes the session on the server, then the local copy.
- **No connection** = `navigator.onLine` is false, or the request fails on the network: the action is refused (button disabled when offline; a failed request shows "Pas de connexion" and keeps everything). Démarrer offline is disabled too.
- Accueil: a session in the local copy shows as the session in progress ("Reprendre"), even offline. Starting on another device while one is in progress is still refused by the server (409).
- Fiche exercice, Modifier la séance and the rest of the app are not reachable from a session; they keep needing the connection as today.

## 5. Supersets

Two exercises of the same workout done alternately, set by set (A1, B1, A2, B2…), usually on independent muscle groups. Planned in the workout, never created during a session.

- Exactly **2 adjacent** items of a workout share a `supersetGroup` (opaque id). Unlinking clears it on both. The API rejects a group of ≠ 2 items or non-adjacent items (400).
- Each exercise keeps its own sets and rep range (from the exercise), e.g. A 4 × 12–15, B 4 × 10–12.
- **Order**: `interleaveSets(a, b)` alternates while both have sets left, then the rest of the longer one (A1 B1 A2 B2 A3 A4). Pure function in `shared/`.
- **Progression** unchanged: each exercise is judged on its own sets; pre-fatigue as in §3 (no superset special case).
- The session snapshots the group on each `SessionExercise`; if the partner is skipped, the exercise counts as solo.

### Modifier la séance (`superset-1-modifier-seance`)
- Between two consecutive exercises that are not in a superset, a small round **link** button (icon only, `aria-label="Relier en superset"`) overlaps the divider.
- A superset is one block: accent vertical bar, "SUPERSET" label, **Délier** (link-off icon + text), then the two rows with badges **A** (accent) and **B** (protein colour), each with its "sets × min–max" as muted read-only text.
- Dragging moves the whole block. No exercise can be inserted inside a superset (unlink first).

### Séance — liste (`superset-2-seance-liste`)
- A superset is **one card**: stacked double thumbnail, "SUPERSET" label, both names with their A/B badges, one status for the pair (to do / En cours / ✓ when both are done). It counts as one item in "x / y faits".

### Superset en cours (`superset-3-superset-en-cours`)
- Header: back to list, "{workout} · Superset". Top: the two exercises side by side (image with badge, name, "sets × range"), not links.
- One set table in interleaved order: badge + set number ("A1", "B1"…), then Objectif | kg | Reps | ✓, same behaviour as Exercice en cours (sets in order, placeholder = target, ✓ on empty records the target, under-target reps in orange).
- "Dernière fois" once per exercise, prefixed by its badge; one **Facile** toggle per exercise (badge + bolt + "Facile"), side by side.
- **Terminé** once every set is done; "Terminer le superset plus tôt" otherwise (same rule as stopping an exercise early, per exercise).

## 6. Build order

1. Module switcher + empty Musculation module and routes.
2. Exercises: schema, Exercices screen, Fiche exercice without chart.
3. Workouts: create/edit, rotation, Accueil.
4. Séance: list, exercise logging with target vs done, resume after reload, Terminer.
5. Progression rules in `shared/` + targets.
6. Combined chart, history, desktop layouts.
7. Programs: group workouts, one active (rotation restarts on activation), Programme page.
8. Supersets: schema, link/unlink, list card, Superset en cours, superset context.
9. Sets and rep range on the exercise.
10. Assistance on bodyweight exercises.
11. Session without connection.
12. Rep ranges 7–10 / 9–12, Up at N × max − 2, pre-fatigue only against Down, no superset rule, tonnage (see the README of this handoff).
13. Records (§8): `RecordLift` / `RecordAttempt`, `recordWarmup` / `nextRecordTarget` / `attemptTonnage` in `shared/`, `records` module, attempts in the tonnage, Record card on Accueil, record session `/muscu/records/:id` (local attempt in IndexedDB).

## 7. Acceptance checks
- Same weight, done 7·8·10·10 (4 × 7–10, total 35: progress) → targets **10·10·9·8**; done 9·10·10·10 (39 ≥ 38) → Up × 7·7·7·7.

- Tonnage: barbell 60 × 10·10·10·8 → 2 280 kg; dumbbells 14 × 10·10·9·9 → 2 × 14 × 38 = 1 064 kg; tractions (bodyweight, assisted or not) → not counted, no box on their page.
- Accueil total = Σ of every non-bodyweight exercise's tonnage; "cette semaine" counts only sessions since Monday 00:00 (Europe/Paris).
- 48 600 kg shows "48,6 t"; 850 kg shows "850 kg".
- Dumbbell exercise chart: bars = weight × reps × 2.

- Tractions 4 × 7–10: aide 32 × 5, then aide 41 × 10 · 10 · 10 → harmonized, judged on 41 × 10 · 10 · 10 (total 30 over 3 sets ≥ 3 × 10 − 2 = 28) → Up → **aide 32 × 7 · 7 · 7 · 7** (32 is a known weight, exactly 2 assist steps above 41: stepUp takes it; with 32 not known it would be aide 36,5).
- 4 × 7–10: 60 × 9 · 9 · 8 then a last set at 50 × 10 → harmonized (26 < 28, ≥ 21) → consolidate → **60 × 9 · 9 · 8 · 8**.
- 60 × 8 then 50 × 10 · 10 · 10 (barbell, 7–10) → judged on 50 × 10 · 10 · 10 (30 ≥ 28) → Up → **55 × 7 · 7 · 7 · 7**.
- 60 × 9 · 8 · 8 then 70 × 4 (7–10) → 25 < 28 → consolidate at 60 with targets 9 · 8 · 8 and 8 for the harmonized set → **60 × 9 · 8 · 8 · 8**.
- Drop sets 60 / 57,5 / 55 or 60 · 60 · 50 · 50 → not harmonized, shape kept as before.
- Chart line for 32 × 5 + 41 × 10 · 10 · 10 (aide) = −(5 × 32 + 30 × 41) / 35 ≈ −39,7.

- Démarrer online, then airplane mode: every exercise opens with its targets and image, sets are validated, Facile and Terminé work, the list shows ✓; a reload keeps everything.
- Opening Développé couché after 3 sets of Dips offline gives the same targets as the server would (pre-fatigue computed on the phone).
- Offline, Terminer la séance and the close button are disabled and the crossed cloud shows; back online, Terminer sends the session once and the history shows it with the right doneAt order.
- Terminer sent twice (lost response) → one session, no 409.
- No link to the Fiche exercice or to Modifier la séance anywhere in a session.

- After finishing Push A, Accueil proposes Pull; after Push B, it proposes Push A.
- Exercises can be done in any order from the list; skipped ones keep their target.
- 4 × 7–10, 50 kg, done 10·10·10·8 (total 38) → next time one step up, targets × 7·7·7·7.
- Done 10·10·9·8 (total 37) → 50 × 10·10·10·9; done as targeted (total 39) → step up the time after.
- Done 10·10·10·6 (total 36) → 50 × 10·10·10·7; never counts toward a drop.
- Target 50 × 8·8·8·8, done 8·8·8·7 → 50 × 9·9·9·8.
- Done 7·7·6·6 (total 26, < 28) the first time → targets retried: 50 × last targets.
- Reps rebalance: 8·8·8·7 → 9·9·9·8 → 10·10·10·9 (total 39) → next weight (Facile never tapped, targets met).
- 57,5 × 10·10·9·9 (total 38) → 60 × 7·7·7·7, with or without Facile.
- Done 8·7·7·6 (total 28, ≥ 28) "Facile" → step up.
- Done 7·6·6·6 (total 25) twice in a row, same pre-fatigue → every weight one step down, targets × 7; the second time with more pre-fatigue → no drop.
- Target 50 × 8·8·8·8, done 8·8·8·8 with more pre-fatigue than last time (exercise moved later in the session) → 50 × 9·9·9·9: pre-fatigue never blocks the +1.
- 3 × 9–12: done 12·11·11 (total 34 ≥ 34) → Up × 9·9·9; done 12·11·10 (33) → 12·12·11.
- Dumbbells 10 kg "Facile", user logs 12,5 → next time a step up from 10 kg gives 12,5.
- Known weights {8, 30}: stepping up from 8 (machine) gives 12,5, not 30.
- Barbell 60 kg × 10·10·10·8 (7–10), no known weight above → 65 × 7·7·7·7.
- Drop set 60×10 · 57,5×10 · 55×10 (3 × 7–10, total 30 ≥ 28) → 62,5 · 60 · 57,5, targets × 7.
- ✓ on an empty row records the target; a set done under target shows its reps in orange.
- Reloading the page in the middle of a session keeps every validated set.
- Existing workouts end up in one active program, "Mon programme", and the next workout doesn't change.
- Activating program B proposes B's first workout; after finishing it, B's second. Re-activating A proposes A's first workout, whatever was done last in A.
- Mes exercices shows the active program's exercises; the "Autres programmes" tab shows those only in inactive programs. The Programme page lists no exercises.
- Every exercise row of Modifier la séance opens its Fiche exercice.
- A workout of an inactive program has no "Démarrer cette séance" link, and starting it through the API is refused (400).
- The active program can't be deleted (409); deleting another one removes its workouts.
- Linking two 4-set exercises gives A1 B1 A2 B2 A3 B3 A4 B4; 4 + 3 sets → A1 B1 A2 B2 A3 B3 A4.
- Unlinking keeps both exercises, their targets and their order; the API rejects a group of 3 items or two non-adjacent items.
- The list shows one card for a superset; it gets ✓ only when both exercises are done.
- Exercise done solo last time at 25 kg × 9·9·8·8: in a superset today its targets are 25 × 10·10·9·9 (no special case).
- The same exercise in two workouts shows the same "sets × range" in both.
- Changing Rowing from 4 × 7–10 to 3 × 7–10: the next session has 3 sets; past sessions still show 4 sets in history and chart volume.
- Changing a range to 6–10 with 3 sets: Up threshold 28 reps, Down threshold 18; weights unchanged.
- Range migration (8–12 → 7–10): last time 60 × 12·12·11·10 → total 45 ≥ 38 → **65 × 7·7·7·7**; last time 60 × 8·8·8·8 → 32 → **60 × 9·9·9·9**; a retried target of 11 → 10.
- Range migration (10–15 → 9–12, 4 sets): last time 20 × 15·15·14·13 → 57 ≥ 46 → **22,5 × 9·9·9·9**.
- Tractions, Aide 20 × 9·9·8·8 (total 34) → targets Aide 20 × 10·10·9·9; inputs show 20, the API stores −20.
- Aide 4,5 × 12·12·11·10 → next session opens in Lest with targets 0 × 8·8·8·8; from 0 × 7·7·6·6 twice → stays 0 (no help proposed).
- Selecting Aide mid-session on a set logged 10 → stored −10. Sending −10 for a barbell exercise → 400.
- Chart of a bodyweight exercise: bars = total reps; a 0 kg session isn't a zero bar.
- Food pages are unchanged except the switcher in the top bar.

- Records (§8):
  - `recordWarmup(100)` → 20×10, 50×5, 70×3, 80×1, 90×1 with rests 60/90/150/180/300 s; `recordWarmup(105)` → 20, 55, 75, 85, 95; `recordWarmup(110)` → 20, 55, 75, 90, 100.
  - Réussi at 100 (best 95) → target 105, best 100. Raté at 105 → target 105, best 100. Raté again → still 105.
  - Same attempt posted twice → second call 200, target raised only once.
  - Attempt with `targetKg` 100 when the record is at 105 → 409.
  - Tonnage of an attempt at 100, 5 warm-ups ticked, success: 20×10 + 50×5 + 70×3 + 80 + 90 + 100 = 930 kg. Same with Raté: 830 kg. Abandoned: 0 (not stored).
  - Prochaine séance / Dernière on Accueil unchanged after an attempt; the bench's targets in the normal séance unchanged.
  - Close the app during a rest, reopen → same ticked sets, timer still counting from the same end time.

## 8. Records (one-rep-max attempts)

A **record session** is a one-rep-max attempt on one exercise. It sits **outside the rotation**: it can be started at any time, it is not a `Session`, and it changes neither "Prochaine séance" nor "Dernière". It has a fixed warm-up (shown, not logged) and a single real set: the final bar at the target weight. The user only says **Réussi** or **Raté**.

For now there is exactly one record: **Développé couché, target 100 kg, current record 95 kg** (created in production by SQL when the feature shipped). There is no screen to create, edit or delete a record yet.

Mockups: `design/musculation/record-*.html`, next to the other Musculation mockups (static states of one screen; the canvas version is interactive).

| File | State |
|---|---|
| `record-0-accueil.html` | Accueil with the Record card (only the card is new; the rest of Accueil stays as it is in the app today, ignore any difference) |
| `record-1-seance.html` | Record session, start: nothing done, timer idle on 1:00 |
| `record-2-repos-en-cours.html` | Two warm-up sets done, rest running (1:12 left): focus on the timer, no row highlighted |
| `record-3-barre-finale.html` | Warm-up finished, final card highlighted in gold |
| `record-4-reussi.html` | Réussi tapped: "Nouveau record · Prochain objectif 105 kg", Terminé enabled |
| `record-5-rate.html` | Raté tapped: "Objectif maintenu à 100 kg", Terminé enabled |
| `record-6-abandonner.html` | ✕ tapped: bottom sheet "Abandonner la séance ?" |

### 8.1 Data model

```prisma
model RecordLift {
  id         String          @id @default(uuid())
  exerciseId String          @unique
  exercise   Exercise        @relation(fields: [exerciseId], references: [id], onDelete: Restrict)
  /// Weight of the next attempt (kg, multiple of 5).
  targetKg   Decimal         @db.Decimal(6, 1)
  /// Best successful attempt (or the known record entered at creation); null = none.
  bestKg     Decimal?        @db.Decimal(6, 1)
  createdAt  DateTime        @default(now())
  updatedAt  DateTime        @updatedAt
  attempts   RecordAttempt[]
}

model RecordAttempt {
  /// Generated on the phone at start → the finish request is idempotent.
  id           String     @id @db.Uuid
  recordLiftId String
  recordLift   RecordLift @relation(fields: [recordLiftId], references: [id], onDelete: Cascade)
  /// Snapshot of the target attempted.
  targetKg     Decimal    @db.Decimal(6, 1)
  success      Boolean
  /// Number of warm-up sets ticked (0…n, in order).
  warmupDone   Int
  startedAt    DateTime   @db.Timestamptz
  finishedAt   DateTime   @db.Timestamptz

  @@index([recordLiftId, finishedAt])
}
```

Abandoned attempts are not stored at all.

### 8.2 Rules (pure functions in `shared/`, with tests)

#### Target
- **Réussi** → `bestKg = max(bestKg, targetKg)`, `targetKg += 5`.
- **Raté** → nothing changes. **The target never goes down.**
- Abandon → nothing is stored.

#### Warm-up: `recordWarmup(targetKg): { weight, reps, restSec }[]`
| Step | Weight | Reps | Rest after it |
|---|---|---|---|
| 1 | 20 kg (empty bar) | 10 | 1:00 |
| 2 | 50 % of target | 5 | 1:30 |
| 3 | 70 % | 3 | 2:30 |
| 4 | 80 % | 1 | 3:00 |
| 5 | 90 % | 1 | 5:00 |

- Percentages are rounded to the **nearest multiple of 5 kg** (half up: 52,5 → 55): `Math.round(x / 5) * 5`.
- A step whose rounded weight is ≤ 20 kg, ≥ the target, or equal to the previous step's weight is dropped (with its rest). Only matters for very low targets.
- Examples: 100 → 20×10, 50×5, 70×3, 80×1, 90×1. 105 → 20×10, 55×5, 75×3, 85×1, 95×1. 110 → 20×10, 55×5, 75×3, 90×1, 100×1.

#### Tonnage
A finished attempt counts in the tonnage (Accueil total, "cette semaine", and the exercise's own tonnage box), with `setTonnage` and the exercise's equipment:
- the first `warmupDone` warm-up sets (weight × reps), recomputed from the attempt's `targetKg` with `recordWarmup`;
- plus the final bar (`targetKg × 1`) if `success`.

Record attempts do **not** feed the routine: not in the exercise's history/chart, "Dernière fois", known weights, or the progression of the bench in the normal séances.

### 8.3 API (`@ApiTags('records')`, fully decorated DTOs)

- `GET /api/records` → `RecordLiftDto[]`: `id, exerciseId, exerciseName, equipment, targetKg, bestKg | null, lastAttemptAt | null`. Ordered by exercise name.
- `POST /api/records/:id/attempts` body `{ id (uuid), targetKg, success, warmupDone, startedAt, finishedAt }` → the updated `RecordLiftDto`.
  - Idempotent: an attempt with that `id` already stored → return the record as it is now (200), change nothing.
  - `targetKg` must equal the record's current target, else 409 (stale attempt, e.g. from another device).
  - `warmupDone` between 0 and `recordWarmup(targetKg).length`, else 400.
  - Attempt insert + target/best update in one transaction.
- Run `npm run api:sync` and use the generated client.

### 8.4 Screens

#### Accueil (mobile; desktop: same card in the left column, under Tonnage soulevé)
- One card per record (one today), between **Tonnage soulevé** and the program card. The whole card is a link to the record session.
- Gold trophy tile (soft gold bg `#3A2F17`, icon `#E8C46A`), small label "Record · Développé couché", big "Objectif 100 kg", right side "Record" / "95 kg" (muted), chevron.
- `bestKg` null → nothing on the right (no "jamais tenté").
- New tokens: `recordGold #E8C46A`, `recordGoldSoft #3A2F17`. Danger button colour `#E26D5C` (reuse the existing danger token if there is one).

#### Record session (`/muscu/records/:id`, full screen like Séance; desktop: centred, max 560 px)
- Header: **✕** on the left (opens the Abandonner sheet), "Record" muted. Title = exercise name, subtitle "Record actuel 95 kg" (`bestKg`; hidden if null).
- **Échauffement** card (weight, "× reps"): done rows ticked and greyed, upcoming rows muted. **No inputs**.
- **Timer** (big button, 84 px high, under the list). **One focus at a time.** If no rest is running, the set to do is highlighted (green outline box, normal text) and the timer is idle (green outline), showing the rest that will follow that set (1:00 at the start). If a rest is running, no row is highlighted and the timer is filled green and counting down.
  - Tap while idle: the highlighted set is ticked and its rest starts. **A tap during a countdown does nothing** (a rest can't be restarted or cut short).
  - At 0: back to the set to do. No vibration, no sound.
  - Every set ticked and the last rest over → disabled, "0:00", muted.
  - The countdown uses an end timestamp, so it survives the screen locking / app in background.
- **Barre finale** card: "Barre finale" + trophy (gold), "100 kg × 1" big. Border gold once the warm-up is all ticked, neutral before. **Raté** (outline) / **Réussi** (gold) are always available (the warm-up can be skipped).
  - After Réussi: the buttons are replaced by a gold strip "Nouveau record · Prochain objectif 105 kg".
  - After Raté: a neutral strip "Raté · Objectif maintenu à 100 kg".
- **Terminé**: disabled until Réussi or Raté is tapped; then sends the attempt and goes back to Accueil (which shows the new target).
- **Abandonner sheet** (✕): "Abandonner la séance ?", **Abandonner** (danger, filled) → deletes the local attempt, back to Accueil, nothing sent; **Continuer** (outline) closes the sheet.

#### Offline
Same principle as the séance without connection, but simpler:
- Starting needs nothing from the server beyond the record already loaded on Accueil (target, best, exercise name, equipment): the attempt is created on the phone with a uuid, and written to the device at its first change (a tick or Réussi / Raté): opening the screen and going back starts nothing.
- The attempt in progress (ticked count, timer end timestamp, result) is kept in IndexedDB next to the session store, so closing the app loses nothing; Accueil then links the card to the attempt in progress. One attempt in progress at a time.
- Terminé needs the connection (disabled offline; a network failure shows "Pas de connexion" and keeps everything). The local copy is deleted only after a success.
- A record attempt and a normal séance can't both be in progress: starting one while the other is in progress is refused (the other Démarrer button is disabled).

#### Strings (`fr.ts`)
"Record", "Record · {exercise}", "Objectif {kg}", "Record actuel {kg}", "Échauffement", "Barre finale", "Réussi", "Raté", "Nouveau record", "Prochain objectif {kg}", "Objectif maintenu à {kg}", "Terminé", "Abandonner la séance ?", "Abandonner", "Continuer". Weights formatted with `core/format.ts` ("102,5 kg" style if ever needed).

