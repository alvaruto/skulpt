# SPEC: RIR-Driven Progression Engine

**Status:** Draft v0.7.1 · **Owner:** TBD · **Last updated:** 2026-12-21

**Changelog**
- v0.7.1: §5 now has a table of where each prescription value comes from (rep range from the exercise, sets from the routine, rep target from the replayed state).
- v0.7: Implemented in the app (`src/progression/`). Decisions D12–D15: a blank RIR takes the target, the routine sets the number of sets, loads use a step grid with free typing (§7 rewritten), and state is replayed from history. D11 rewritten: routines no longer store weights, rep ranges or RIR. §5, §6.1, §6.6, §6.7 and §9 updated to match.
- v0.6: Q11 answered (D11): routine rep and RIR fields are filled in from the engine. §3 says where an exercise's class comes from.
- v0.5: Q7 and Q8 answered (D7, D8). Break reductions are now "whichever cuts more" of a percentage and a step count (§6.5, §6.5.2). No open questions left.
- v0.4: Answered Q1–Q6, Q9, Q10 (see §13 decisions log). Removed double steps; `MISS_LIMIT` = 4 as an engine constant; state per exercise; scope is the current session only. Added §6.4.1 (coarse steps explained) and §6.5.1 (evidence for the break thresholds).
- v0.3: A logged weight more than 10 % away from the prescription now needs user confirmation before the engine rebases (§6.1 confirmation flow).
- v0.2: Warm-up sets are no longer logged (removed `is_warmup`). RIR calibration moved out of scope as a separate responsibility.
- v0.1: First draft.

---

## 1. Purpose and scope

The progression engine produces the **prescription for the session the user is about to do**: load, sets × reps, and target RIR for each exercise. It is computed from that exercise's previous logged sessions and its configuration. The engine works one exercise at a time and has no notion of a workout.

**In scope (v1)**
- Evaluate a logged session against its prescription, giving the outcome `PROGRESS | HOLD | MISS | NO_DATA`, or `NEEDS_CONFIRMATION` when the logged weight looks like a mistake.
- Generate the next prescription with linear progression (fixed reps) or double progression (rep range).
- Propose loads on a grid of the exercise's load step; the user can type any weight (§7, D14).
- Deload after repeated misses, and reduce load after long breaks.
- Let the user override any parameter, or the next prescription itself.
- Explain every decision with a reason code and a readable sentence.

**Out of scope (v1)**, see §13
- Planning which days to train (calendar, frequency, recovery).
- **Designing the workout plan** (choosing exercises, balancing muscle groups, volume). This is a separate responsibility; the engine only sees one exercise and its history.
- Scheduled deload weeks and periodisation blocks (mesocycles).
- Learning each user's fatigue curve from their own data (planned for v2, §13 D10).
- **RIR calibration** (for example prompting occasional AMRAP sets to check the user's RIR estimates). This belongs to a separate module. The engine's interface should leave room for it to accept a calibration result later, such as a per-user RIR bias, but the engine never produces or schedules calibration itself.

### Design principles
1. **Pure function.** `next = f(state, config, last_log, equipment, today)`. No hidden state, so it can be fully unit-tested (§11).
2. **Deterministic and explainable.** The same inputs always give the same output, along with a reason.
3. **The log is the source of truth.** If the user lifted something other than the prescription, the engine rebases on what they actually did.
4. **Conservative by default.** When data is missing or unclear, hold the load. Never progress on a guess.
5. **Rule number one: don't get injured.** An injury costs far more progress than a few slow sessions. So the load only ever goes up by **one step at a time**, however easy the last session felt, and beginners get no larger steps (§13 D4, D9).

---

## 2. Glossary

| Term | Definition |
|---|---|
| **RIR** | Reps In Reserve: how many more clean reps were possible when the set ended. Integer, 0–5 (and "5+" is stored as 5). |
| **Working set** | A set that counts towards the prescription. Every logged set is a working set, because warm-ups are never logged (§5). |
| **RTF** | Reps To Failure = `reps + RIR`, an estimate of what the set could have been at 0 RIR. |
| **Rep range** | `[rep_min, rep_max]`. If `rep_min == rep_max`, the exercise uses **linear progression**; otherwise it uses **double progression**. |
| **Rep target** | The reps per set prescribed for the current session, with `rep_min ≤ target`. It may go above `rep_max` only in the coarse-step case (§6.4). |
| **Load step** | The load increase the user wants, e.g. 1.25 or 2.5 kg. It is snapped to achievable loads (§7). |
| **Rep cost** | The predicted number of reps lost when the load goes up by one step (§6.3). |
| **Progress gate** | The minimum RIR needed to count a session as `PROGRESS` (default 2). |

---

## 3. Exercise classes and defaults

Each exercise belongs to a class. The class supplies defaults; any field can be overridden per exercise.

| Class | Examples | Rep range | Sets | Target RIR | Progress gate | Load step |
|---|---|---|---|---|---|---|
| `compound` | squat, bench, deadlift, OHP, barbell row | 6–8 | 3 | 2 | ≥ 2 | 2.5 kg |
| `secondary` | curls, machine press, leg extension, cable row | 8–12 | 3 | 2 | ≥ 2 | 2.5 kg |
| `isolation_small` | lateral raise, rear-delt fly, face pull | 12–15 | 3 | 2 | ≥ 2 | 1.25 kg |

**Where an exercise's class comes from.** The exercise catalogue is generated from an external dataset that has no class, so the class is resolved when it's read, never stored in the catalogue. The first of these that gives one wins:
1. **The user's choice**, in the `exercise_progression` table (§4). The catalogue seed never touches it.
2. **The curated patch** `assets/data/exercise-class-overrides.json`: catalogue exercises where the rules are wrong, keyed by catalogue id, each with its name and a reason. Only exceptions belong there; tests reject unknown ids, renamed entries and entries that agree with the rules.
3. **The rules** in `src/progression/classify.ts` (exercise name, equipment, muscles). They also cover user-created and imported exercises. A snapshot test lists the class of every catalogue exercise, so a rule change shows up as a reviewable diff.

Exercises that don't track weight get no class (the engine has no load to progress) unless the user picks one. `bun run exercise-classes` prints the whole catalogue as CSV for review.

> **Why ranges and not fixed 8 / 10 / 12?** A fixed rep target works only while one load step costs about one rep or less. For small exercises a step costs far more (§6.3), so a fixed target means you can never progress. Your original targets sit inside these ranges. To get pure linear progression, set `rep_min = rep_max` (for example 8–8 for compounds).

---

## 4. Configuration (per exercise)

| Field | Type | Default | Notes |
|---|---|---|---|
| `exercise_class` | enum | — | Supplies the defaults above |
| `sets` | int | class | Number of working sets |
| `rep_min`, `rep_max` | int | class | `rep_min == rep_max` means linear |
| `target_rir` | int | 2 | RIR shown in the prescription |
| `progress_rir` | int | 2 | The gate: min RIR across working sets must be ≥ this |
| `load_step` | decimal | class | One step on the load grid (§7). Stored in thousandths of the exercise's unit; pound exercises default to twice the kg value in lb (2.5 kg → 5 lb). |
| `rebase_confirm_pct` | decimal | 0.10 | A logged weight differing from the prescription by more than this needs user confirmation (§6.1) |
| `landing_tolerance` | int | 1 | How many reps below `rep_min` a load jump may land and still be accepted |
| `rep_overflow` | int | 5 | Maximum reps above `rep_max` while waiting out a coarse step |
| `deload_pct` | decimal | 0.10 | Load reduction on deload |
| `gap_days_minor` / `gap_pct_minor` / `gap_steps_minor` | int / decimal / int | 14 / 0.05 / 1 | Break-in-training reduction: whichever of the % and the steps cuts more (§6.5) |
| `gap_days_major` / `gap_pct_major` / `gap_steps_major` | int / decimal / int | 28 / 0.10 / 2 | |
| `k_epley` | decimal | 30.0 | Fatigue-curve constant (§6.3). To be learned per user in v2 (§13 D10). |

### 4.1 Engine constants (not user settings)
These are fixed in the code. They are easy to change there, but the user never sees them.

| Constant | Value | Notes |
|---|---|---|
| `MISS_LIMIT` | 4 | Consecutive misses before a deload (§13 D5) |

---

## 5. Data model

```text
SetLog          { weight, reps, rir: int|null }
SessionLog      { date, sets: [SetLog], prescribed_sets: int|null, rebase_confirmed }
Prescription    { load, rep_target, target_rir, reason, flags: [Flag] }
ExerciseState   { load, rep_target, consecutive_misses, consecutive_holds,
                  last_session_date }
```

**Only working sets reach the engine.** The app lets the user log warm-ups and drop sets, but the engine ignores them: a session is the exercise's completed `working` and `failure` sets, in order.

**State is replayed, not stored (D15).** `ExerciseState` is the result of applying §6.1–6.4 to every completed session of the exercise, oldest first. Editing or deleting a past workout therefore updates every later prescription, and imported history works as the starting point.

**Where each prescription value comes from:**

| Value | Source |
|---|---|
| Rep range `[rep_min, rep_max]`, target RIR, gate, load step | The exercise: its own settings in `exercise_progression`, else its class defaults (§3, §4). Never the routine (D11). |
| Number of sets | The routine (`prescribed_sets`, D13). |
| Rep target `T` and load | `ExerciseState`, replayed from the exercise's history. `T` starts at `rep_min` (§6.7) and only the rules of §6.4 move it; a changed range clamps it back (§6.6). |

When a workout is created, the current `T` and load are copied into `workout_exercise` as a snapshot (`rep_min = rep_max = T`). That snapshot is what the workout screen shows; the engine itself never reads reps from a routine.

**Where things live in the app:**
- `exercise_progression`: the user's own settings for an exercise (§4); every field is nullable and null means "use the default".
- `workout_exercise`: a snapshot of what the engine prescribed when the workout was created: `prescribed_sets` (the routine's number of working sets, the input the session is evaluated against), `prescribed_load`, `progression_reason`, `rebase_confirmed`, and the rep target and target RIR in `rep_min = rep_max` and `rir_min = rir_max`.

**Storage:** loads are **integer thousandths of the exercise's unit** (grams for kg exercises). 1.25 is exact in binary floating point, but kg↔lb conversions are not, and `82.49999` would break equality checks. Sets logged in the other unit are converted to the exercise's unit before the engine sees them.

---

## 6. Algorithm

### 6.1 Pre-evaluation: rebase on what was actually done
1. Take the first `sets` logged sets in the order they were logged; extra back-off sets are ignored.
2. Let `w_log` be the **lowest weight logged** across those sets (the conservative choice), and `dev = |w_log − state.load_kg| / state.load_kg`.
   - `dev == 0`: no rebase.
   - `0 < dev ≤ rebase_confirm_pct`: rebase silently. Set `state.load_kg = w_log`, evaluate against it, and flag `REBASED`. This covers small, deliberate changes such as one plate step.
   - `dev > rebase_confirm_pct`, in either direction: **the user must confirm before anything changes.** The engine returns `NEEDS_CONFIRMATION` and leaves the state untouched. A large difference is more likely a logging error (a stray warm-up, or 800 typed for 80) than a real change.

#### Confirmation flow
The engine is a pure function and cannot ask questions, so the app asks **live, while the user logs**:

1. When a working set is completed with a weight more than `rebase_confirm_pct` away from the prescribed load, the app asks: *"You logged 40 kg, but the plan was 80 kg. Continue from 40 kg?"*
2. **Yes:** `rebase_confirmed` is set on the workout exercise and the set is completed. On replay, the engine rebases, flags `REBASED`, and evaluates normally.
3. **No:** the set stays unchecked so the user can fix the weight.
4. **Sessions the engine didn't prescribe** (no `prescribed_load`: workouts from before the engine, imports, the first session of an exercise) count as confirmed, since there was no plan to deviate from.
5. **Sets completed from the watch or a notification** can't ask. If their weight is far from the plan, the session stays unconfirmed and the engine skips it (`NEEDS_CONFIRMATION`): the next prescription is the unchanged previous one, and the session counts as neither progress, hold nor miss.

### 6.2 Session evaluation, giving the outcome

Let `W` be the working sets, `T` the rep target, and `G` the `progress_rir` gate.

| # | Condition (checked in order) | Outcome |
|---|---|---|
| 1 | `len(W) < sets` | `NO_DATA` (session incomplete; state unchanged, not counted as a miss) |
| 2 | any `set.reps < T` | `MISS` |
| 3 | any `set.rir is null` | `HOLD` (reason: "log RIR to unlock progression"). Rare in the app: a set completed without a RIR is saved with the target RIR (D12). |
| 4 | `min(set.rir) ≥ G` | `PROGRESS` |
| 5 | otherwise | `HOLD` |

**Why the minimum RIR across sets, and not the last set's or the average?** Fatigue builds up across sets, so the lowest RIR is usually the last set and is the binding constraint. Using the minimum also guards against sandbagging the early sets.

### 6.3 Rep cost: deciding how a load jump lands

The engine uses Epley's 1RM estimate with RTF in place of reps:

```
e1RM = w · (k + RTF) / k        (k = 30)
```

Keeping e1RM constant between two loads gives the predicted RTF at the new load:

```
RTF_new = (w_old / w_new) · (k + RTF_old) − k
reps_new = RTF_new − target_rir
```

A useful rule of thumb: **rep cost ≈ (Δw / w) · (k + RTF)**. The relative jump matters, not the absolute one.

| Exercise (at the top of its range, RIR 2) | Load | Step | Rep cost |
|---|---|---|---|
| Squat 8 reps | 100 kg | +2.5 | ~1.0 |
| Bench 8 reps | 80 kg | +2.5 | ~1.2 |
| OHP 8 reps | 40 kg | +2.5 | ~2.4 |
| Cable curl 12 reps | 30 kg | +5 (stack) | ~6.3 |
| DB lateral raise 15 reps | 8 kg | +1.25 | ~6.4 |
| DB lateral raise 15 reps | 8 kg | +2 (next DB) | ~9.4 |

Consequences:
- Linear progression is workable only where rep cost is about 1.5 or less (heavy compounds).
- Ranges must be wider than the rep cost, or progression has to go through reps for a while (§6.4).
- **Config validator:** warn when `rep_cost(load_step, load, rep_max) > rep_max − rep_min`.

*Caveat:* Epley gets less accurate above roughly 12–15 reps and varies between people and exercises. That is why `k_epley` is a parameter.

### 6.4 State transitions

```mermaid
stateDiagram-v2
    [*] --> Evaluate
    Evaluate --> AddRep: PROGRESS and T < rep_max
    Evaluate --> TryLoadJump: PROGRESS and T ≥ rep_max
    TryLoadJump --> LoadUp: landing ≥ rep_min − tolerance
    TryLoadJump --> AddRep: landing too low and T < rep_max + overflow (COARSE_STEP)
    TryLoadJump --> LoadUp: landing too low and overflow exhausted (COARSE_STEP_FORCED)
    Evaluate --> Same: HOLD / NO_DATA
    Evaluate --> Same: MISS and misses < MISS_LIMIT
    Evaluate --> Deload: MISS and misses ≥ MISS_LIMIT
```

| Outcome | Action |
|---|---|
| `PROGRESS`, `T < rep_max` | `T += 1`, same load. `misses = 0`, `holds = 0`. |
| `PROGRESS`, `T ≥ rep_max` | Try a load jump: `w_new = next_load(w, step)`, always exactly one step. `landing = round(reps_new)`, with `RTF_old = T + min_rir`. If `landing ≥ rep_min − landing_tolerance`, set `load = w_new`, `T = clamp(landing, rep_min, rep_max)`. Otherwise, while `T < rep_max + rep_overflow`, keep the load, `T += 1`, flag `COARSE_STEP`. If the overflow is used up, jump anyway with `T = rep_min` and flag `COARSE_STEP_FORCED`. |
| `HOLD` | Same prescription. `holds += 1`. If `holds ≥ 3`, flag `STALLED` (information only). |
| `MISS` | `misses += 1`. If `misses ≥ MISS_LIMIT`, deload: `load = round_down(load × (1 − deload_pct))`, keep `T`, reset counters, flag `DELOAD`. Otherwise keep the same prescription. |
| `NO_DATA` | No change. |
| `NEEDS_CONFIRMATION` | No change; evaluation is paused until the user confirms or corrects the log (§6.1). |

Notes:
- In linear mode (`rep_min == rep_max`), the clamp always gives `T = rep_min`, and the tolerance lets normal compound jumps through (bench: landing 7 against 8 is accepted).
- The landing uses the **actual min RIR**. A session done at RIR 4 lands at higher reps than one at RIR 2, so this is where the autoregulation comes in.
- Rounding is half-up (`floor(x + 0.5)`). Python's built-in `round()` rounds half to even and must not be used here.

#### 6.4.1 Coarse steps, explained
**The problem.** Sometimes the smallest possible weight increase is too big a jump for the exercise. This happens with light exercises, where one step is a large *percentage* of the load.

Take a dumbbell lateral raise, range 12–15, at 8 kg, where the next weight is 9.25 kg. That step is +16 % of the load. You've just done 3 × 15 at 8 kg with RIR 2, so by the normal rule it's time to go up. But §6.3 predicts only **about 9 reps** at 9.25 kg with RIR 2, far below the bottom of the range (12). If the engine simply went up, you would miss your reps, and keep missing them.

**What the engine does (the "extend reps" policy).** It keeps the weight and lets the rep target go *past* the top of the range, one rep per successful session. Each extra rep you can do at 8 kg means you are stronger, so the predicted landing at 9.25 kg rises. Once the prediction is within one rep of the bottom of the range (`landing_tolerance`), the weight goes up:

| Session at 8 kg (all sets RIR 2) | Predicted reps at 9.25 kg | Decision |
|---|---|---|
| 3 × 15 | 9 | Too low → aim for 16 at 8 kg (`COARSE_STEP`) |
| 3 × 16 | 10 | Too low → aim for 17 |
| 3 × 17 | 10 | Too low → aim for 18 |
| 3 × 18 | 11 (≥ 12 − 1) | Go up → **9.25 kg × 12** |

To stop this going on for ever, the rep target can go at most `rep_overflow` (5) reps past the top of the range, here 20. If that is reached, the weight goes up anyway (`COARSE_STEP_FORCED`).

**The alternatives considered.** Option (A) was chosen (§13 D7):
- **(A) Extend reps** — as described above. *Pro:* fully automatic; you never miss reps because of the equipment. *Con:* you temporarily train outside the range you set.
- **(B) Widen the range automatically** — permanently change the exercise's range, e.g. 12–15 to 12–20. *Pro:* honest about what's happening. *Con:* the engine silently edits a user setting.
- **(C) Just warn and go up anyway** — *Con:* you'd land at about 9 reps, miss, and after `MISS_LIMIT` misses deload back to 8 kg. The engine would loop between the two weights without making progress.

Whichever policy is used, the real fix is **finer equipment**: 0.5 kg add-on plates (magnetic plates for dumbbells), or a cable machine with smaller steps. The app should suggest this whenever it flags `COARSE_STEP`.

### 6.5 Pre-session adjustment (break in training)
This is applied when the prescription is **displayed**, not when the previous session is evaluated:
- `days_since ≥ gap_days_major`: `load = min(round_down(load × (1 − gap_pct_major)), step_down(load, gap_steps_major))`, flag `GAP_MAJOR`
- otherwise, `days_since ≥ gap_days_minor`: same with `gap_pct_minor` and `gap_steps_minor`, flag `GAP_MINOR`

In words: **take whichever reduction is larger**, the percentage or the number of steps. With the defaults:

| Break | Rule | Bench at 80 kg (2.5 kg steps) | Lateral raise at 8 kg (1.25 kg steps) |
|---|---|---|---|
| 14–27 days | max(5 %, 1 step) | 75 kg (the % wins) | 6.75 kg (both give the same) |
| 28+ days | max(10 %, 2 steps) | 70 kg (the % wins) | 5.5 kg (the steps win) |

The percentage dominates on heavy loads and the step count on light ones, and a longer break always reduces at least as much as a shorter one. The rest is explained in §6.5.1.

#### 6.5.1 Why these thresholds
**28 days (major break).** This comes from the detraining literature:
- Mujika & Padilla's reviews split detraining into **short-term (under 4 weeks)** and **long-term (over 4 weeks)** of insufficient training stimulus, and treat these as separate cases ([Sports Med 2000, Part I](https://pubmed.ncbi.nlm.nih.gov/10966148/)). Their review of muscular changes also reports that strength performance is generally maintained for up to about 4 weeks of inactivity ([Med Sci Sports Exerc 2001](https://pubmed.ncbi.nlm.nih.gov/11474330/)).
- Bosquet et al.'s meta-analysis of 103 studies ([Scand J Med Sci Sports 2013](https://pubmed.ncbi.nlm.nih.gov/23347054/)) found that strength loss depends on how long training stops. Maximal strength was largely unaffected up to about 28 days and declined faster after that. Older adults (65+) lost roughly twice as much.
- So 28 days is the point where the evidence says real strength loss starts. Before it, losses are small.

**14 days (minor break).** The evidence for this one is weaker, and it's mostly a safety margin:
- Short breaks barely affect strength or muscle. In a study of previously untrained men, a 3-week break caused no significant loss of muscle size or 1RM, and the gains after returning matched the initial ones ([Ogasawara et al., 2011](https://pubmed.ncbi.nlm.nih.gov/21771261/)).
- The reasons for a small cut at 2 weeks are practical: technique and the feel for the movement get rusty, RIR estimates are less reliable after a break, and older lifters may start losing strength sooner (around 2 weeks, an expert estimate rather than a measured result).

**Why reducing too much is the safe error.** The two possible mistakes don't cost the same:
- *Too light:* you report high RIR, and the engine progresses you back within a few sessions. Gains also come back quickly after a break, as Ogasawara's retraining results show.
- *Too heavy:* missed reps at best, an injury at worst. That conflicts with design principle 5.

The RIR feedback makes the engine self-correcting in the "too light" direction, so it can afford to be cautious.

#### 6.5.2 Why "whichever cuts more" (§13 D8)
- **It follows from the asymmetry above.** When in doubt, the engine should pick the larger reduction, because that is the cheaper mistake.
- **The cost of over-cutting is bounded and small.** Each step that turns out to be unnecessary is won back in roughly one to three sessions: the user reports RIR ≥ 2, adds reps, and the load goes back up through the normal rules. Even the worst case after a major break (two extra steps) costs only a couple of weeks.
- **It keeps the policy consistent.** A step-only rule makes a long break cut *less* than a short one on heavy loads (−1 step for a major break against −2 steps from 5 % at 80 kg). A percentage-only rule barely touches light loads, where a percentage is smaller than one step. Taking the larger of the two fixes both: reductions always grow with the length of the break.
- **It fits design principle 5.** The rule never errs towards "too heavy".

### 6.6 Manual overrides
- **Settings:** any §4 field can be changed on the exercise screen (stored in `exercise_progression`). It takes effect from the next prescription. If the rep range changes, the rep target is brought back inside `[rep_min, rep_max + rep_overflow]`.
- **The prescription itself:** during a workout, the prescribed weight and reps are pre-filled and stay editable. What the user actually logs is what the engine builds on: a small change rebases silently, a large one is confirmed first (§6.1). There is no separate override state.

### 6.7 Cold start (no history)
1. With no history, the prescription has no load and `T = rep_min`. The user picks a weight.
2. The first logged session sets the load to its lowest weight, with `T = rep_min`, and is then evaluated normally.

---

## 7. Achievable loads (step grid, D14)

v1 has no equipment profiles. The engine proposes loads on a grid of whole `load_step`s, and the user can always type any weight instead; the log is the source of truth (§6.1).

Functions (all in thousandths of the exercise's unit):
- `next_load(w, step) = w + step`.
- `round_down_from(w, x, step)`: the heaviest of `w, w − step, w − 2·step, …` that is ≤ `x`, never below 0. The grid is anchored at the current load, so a user at 8 kg with 1.25 kg steps is offered 6.75 or 5.5, never 6.25.
- `step_down(w, n, step) = max(0, w − n·step)`.

> The defaults (2.5 kg for compounds and secondary exercises, 1.25 kg for small isolation) suit a barbell with 1.25 kg plates and most machines. Where they don't, the user changes `load_step` for that exercise, or types the weight they actually used. Equipment profiles (plate sets, dumbbell lists, machine stacks) may come later.

---

## 8. Explainability

Every prescription carries a `reason_code` and a template sentence:

| Code | Example text |
|---|---|
| `REP_UP` | "All 3 sets hit 10 reps with ≥2 RIR → aim for 11." |
| `LOAD_UP` | "Hit the top of the range (8) with ≥2 RIR → +2.5 kg, aim for 7." |
| `HOLD_RIR` | "Reps hit, but the last set was RIR 1 → repeat." |
| `HOLD_NO_RIR` | "Reps hit, but RIR wasn't logged → repeat. Log RIR to progress." |
| `MISS` | "Set 3 got 6/7 → repeat (1/4 before deload)." |
| `DELOAD` | "4 misses in a row → −10 % to 72.5 kg." |
| `COARSE_STEP` | "The next weight up costs ~6 reps → build reps to 16 first. Consider microplates." |
| `NEEDS_CONFIRMATION` | "You logged 40 kg, but the plan was 80 kg. Use 40 kg as your new working weight?" |
| `REBASED` | "You lifted 77.5 kg instead of 80 kg → progression continues from 77.5 kg." |

---

## 9. Edge cases

| Case | Behaviour |
|---|---|
| Mixed weights across working sets | Rebase to the lowest one (§6.1), asking for confirmation if it's beyond `rebase_confirm_pct` |
| A warm-up logged by mistake | Usually far below the prescription, so it triggers `NEEDS_CONFIRMATION`; the user deletes the set |
| Extra sets beyond the prescription | Ignored |
| Unilateral exercises | Reps are per side; the lower side counts. Load is per hand for dumbbells. |
| Same exercise in two different workouts | They share one state. The engine has no notion of workouts (§13 D6). |
| Exercise swapped mid-block | A new exercise gets a cold start; no state is transferred |
| RIR "5+" | Stored as 5. The load still goes up by only one step (§13 D4). |
| Units | Each exercise has a unit (kg or lb); loads are in thousandths of it, and sets logged in the other unit are converted |
| Warm-ups and drop sets | Logged by the app, ignored by the engine |
| Set completed from the watch with a far-off weight | Can't ask, so the session stays unconfirmed and is skipped (§6.1) |
| Past workout edited or deleted | Later prescriptions follow, since state is replayed (D15) |

---

## 10. Reference pseudocode (Python)

The original sketch, kept for reference. The implementation is `src/progression/` (TypeScript): `step.ts` is `next_prescription`, with loads on the step grid of §7 instead of `equip`, and `replay.ts` folds it over the history (D15).

```python
import math
from enum import Enum

class Outcome(Enum):
    PROGRESS = "progress"; HOLD = "hold"; MISS = "miss"; NO_DATA = "no_data"
    NEEDS_CONFIRMATION = "needs_confirmation"

def round_half_up(x: float) -> int:
    return math.floor(x + 0.5)

def predicted_reps(w_old, rtf_old, w_new, target_rir, k=30.0) -> float:
    rtf_new = (w_old / w_new) * (k + rtf_old) - k
    return rtf_new - target_rir

def evaluate(work_sets, state, cfg) -> tuple[Outcome, int | None]:
    if len(work_sets) < cfg.sets:
        return Outcome.NO_DATA, None
    if any(s.reps < state.rep_target for s in work_sets):
        return Outcome.MISS, None
    rirs = [s.rir for s in work_sets]
    if any(r is None for r in rirs):
        return Outcome.HOLD, None
    min_rir = min(rirs)
    return (Outcome.PROGRESS if min_rir >= cfg.progress_rir else Outcome.HOLD), min_rir

def next_prescription(state, cfg, log, equip, rebase_confirmed=False):
    work = log.sets[: cfg.sets]          # every logged set is a working set
    # §6.1 rebase
    if work:
        w_log = min(s.weight_kg for s in work)
        dev = abs(w_log - state.load_kg) / state.load_kg
        if dev > cfg.rebase_confirm_pct and not rebase_confirmed:
            return state, Outcome.NEEDS_CONFIRMATION   # state untouched; the UI asks
        if dev > 0:
            state.load_kg = w_log                      # REBASED

    outcome, min_rir = evaluate(work, state, cfg)
    w, t = state.load_kg, state.rep_target

    if outcome is Outcome.PROGRESS:
        state.misses = state.holds = 0
        if t < cfg.rep_max:
            t += 1
        else:
            w_new = equip.next_load(w, cfg.load_step)   # always one step (principle 5)
            landing = round_half_up(
                predicted_reps(w, t + min_rir, w_new, cfg.target_rir, cfg.k_epley))
            if landing >= cfg.rep_min - cfg.landing_tolerance:
                w, t = w_new, max(cfg.rep_min, min(landing, cfg.rep_max))
            elif t < cfg.rep_max + cfg.rep_overflow:
                t += 1                       # COARSE_STEP
            else:
                w, t = w_new, cfg.rep_min    # COARSE_STEP_FORCED
    elif outcome is Outcome.MISS:
        state.misses += 1
        if state.misses >= MISS_LIMIT:           # engine constant, = 4
            w = equip.round_down(w * (1 - cfg.deload_pct))
            state.misses = state.holds = 0   # DELOAD
    elif outcome is Outcome.HOLD:
        state.holds += 1

    state.load_kg, state.rep_target = w, t
    return state
```

---

## 11. Test vectors

Common setup: 3 sets, target RIR 2, gate 2, k = 30, tolerance 1, overflow 5, barbell in 2.5 kg steps.

| # | Exercise / range | State in | Logged (reps @ RIR) | Expected out | Code |
|---|---|---|---|---|---|
| 1 | Bench 6–8 | 80 kg × 8 | 8@3, 8@2, 8@2 | 82.5 × 7 | `LOAD_UP` |
| 2 | Bench 6–8 | 82.5 × 7 | 7@2, 7@2, 7@1 | 82.5 × 7 | `HOLD_RIR` |
| 3 | Bench 6–8 | 82.5 × 7 | 7@2, 7@1, 6@0 | 82.5 × 7, misses = 1 | `MISS` |
| 4 | Bench 6–8 | 82.5 × 7, misses = 3 | 7@1, 6@0, 6@0 | 72.5 × 7 (4th miss) | `DELOAD` |
| 5 | Bench 8–8 (linear) | 80 × 8 | 8@2, 8@2, 8@2 | 82.5 × 8 (landing 7 ≥ 8 − 1) | `LOAD_UP` |
| 6 | Lat. raise 12–15, 1.25 step | 8 × 13 | 13@3, 13@2, 13@2 | 8 × 14 | `REP_UP` |
| 7 | Lat. raise 12–15, 1.25 step | 8 × 15 | 15@2, 15@2, 15@2 | 8 × 16 (landing 9 < 11) | `COARSE_STEP` |
| 8 | Bench 6–8 | 80 × 8 | 8@2, 8@null, 8@2 | 80 × 8 | `HOLD_NO_RIR` |
| 9 | Bench 6–8 | 80 × 8 | 8@2, 8@2 (2 sets) | 80 × 8 | `NO_DATA` |
| 10 | Bench 6–8, very easy session | 80 × 8 | 8@5, 8@4, 8@4 | 82.5 × 8 (one step only) | `LOAD_UP` |
| 11 | Bench, 20 days since last | 80 × 8 shown | — | 75 × 8 (5 % → 75; 1 step → 77.5; take 75) | `GAP_MINOR` |
| 15 | Bench, 30 days since last | 80 × 8 shown | — | 70 × 8 (10 % → 70; 2 steps → 75; take 70) | `GAP_MAJOR` |
| 16 | Lat. raise, 1.25 kg steps, 30 days since last | 8 × 13 shown | — | 5.5 × 13 (10 % → 6.75; 2 steps → 5.5; take 5.5) | `GAP_MAJOR` |
| 12 | Bench 6–8 | 80 × 8 | 40@0×10, 80@2×8, 80@2×8 (warm-up logged by mistake; dev = 50 %) | 80 × 8, state unchanged | `NEEDS_CONFIRMATION` |
| 13 | Bench 6–8 | 80 × 8 | 8@2 ×3 at 77.5 kg (dev = 3 %) | 80 × 7 (rebased to 77.5, then a load jump) | `REBASED`, `LOAD_UP` |
| 14 | Same as #12, user confirms | 80 × 8 | as #12, `rebase_confirmed = true` | rebased to 40 kg; all reps ≥ 8 but min RIR is 0 → 40 × 8. Correct by the rules, and it shows why rejecting the prompt is the right answer here | `REBASED`, `HOLD_RIR` |

Worked example for #1: RTF_old = 8 + 2 = 10. RTF_new = (80 / 82.5) · 40 − 30 = 8.79. Reps = 8.79 − 2 = 6.79, which rounds to 7.

Worked example for #10: RTF_old = 8 + 4 = 12. RTF_new = (80 / 82.5) · 42 − 30 = 10.73. Reps = 10.73 − 2 = 8.73, which rounds to 9, then clamps to 8. The extra RIR doesn't buy a bigger jump; it shows up as a higher landing.

---

## 12. Open questions / decisions needed

None at the moment. Question numbers are kept stable: an answered question moves to §13 with the same number (Q5 → D5).

---

## 13. Decisions log

| # | Decision | Reason |
|---|---|---|
| D1 | Rep ranges are the default per class; linear progression (`rep_min = rep_max`) is available per exercise. | A single load step costs more than one rep on light exercises (§6.3). |
| D2 | The engine prescribes **only the current session**, from the exercise's previous sessions. No calendar, frequency or deload-week planning. | Scope; other modules own scheduling. |
| D3 | The progress gate uses the **minimum** RIR across working sets. | Fatigue builds up across sets, so the hardest set is the real limit. |
| D4 | **No double steps.** The load only ever rises by one step, however high the RIR. | Rule number one: don't get injured. A few extra sessions are cheaper than an injury. |
| D5 | Deload after **4** consecutive misses (`MISS_LIMIT`). It's an engine constant, not a user setting. Rep target is unchanged on deload. | More tolerant of a single bad day (sleep, stress). Easy to tune in code. |
| D6 | State is kept **per exercise**. The engine has no notion of workouts or templates. | Building a good, balanced plan is a separate responsibility. |
| D7 | Coarse steps use the **"extend reps"** policy: keep the load and add reps past `rep_max` (up to `rep_overflow`) until the jump is predicted to land within `landing_tolerance` of `rep_min` (§6.4.1). The app suggests finer equipment. | Fully automatic and never sets up a miss, unlike "warn and go up anyway", which loops between two weights. |
| D8 | Break reductions take **whichever cuts more**: 14–27 days max(5 %, 1 step), 28+ days max(10 %, 2 steps). Thresholds 14 / 28 days. | Cutting too much is the cheaper mistake, because RIR feedback wins it back in a few sessions. The 28-day threshold follows the detraining literature (§6.5.1, §6.5.2). |
| D9 | No larger steps for beginners on lower-body compounds; standard steps for everyone. | Beginners progress fast anyway; spending a few sessions learning the movement beats risking injury. |
| D10 | Learning `k_epley` per user and exercise from logged sets (least squares on reps vs load at known RIR) is planned for **v2**. | Epley's constant varies between people and exercises. |
| D11 | **Routines store no weights, rep ranges or RIR targets**; those columns are removed. The rep range and target RIR come from the exercise's class or its own settings (§3, §4). When a workout is created from a routine, a repeat or a hand-added exercise, the engine fills the workout exercise (`rep_min = rep_max = T`, `rir_min = rir_max = target_rir`) and the working sets' weight, and keeps a snapshot of the prescription. The TrueLift import keeps only the planned number of sets. | One source of truth per exercise, as D6 requires. The existing workout screens read the workout exercise, so they show the prescription without changes. |
| D12 | **A set completed without a RIR is saved with the target RIR**, and the engine treats it as real. | Faster logging, kept from the app's existing behaviour. Trade-off: checking every set without typing means "target reached", so the load moves up whenever all reps are hit. Type the real RIR when a set was harder. |
| D13 | **The routine decides how many sets.** Its number of working sets is the engine's `sets` for that session (`prescribed_sets`). A hand-added exercise uses last session's count, else the class default. | Set count is a planning choice, which belongs to the plan (D6 scope). |
| D14 | **Loads use a step grid, and any weight can be typed** (§7). No equipment profiles in v1. | Simple and right for most barbells and machines. The log is the source of truth, so a weight the grid can't propose is still handled. |
| D15 | **State is replayed from history**, not stored. Sessions the engine didn't prescribe count as confirmed. | Edits to past workouts and imported history are handled for free, and there is no stored state to drift out of sync. Cost: one query and a loop over the exercise's sessions. |
| — | Warm-up sets don't count. (v0.2 said they were never logged; the app does log them, and the engine ignores them, v0.7.) | They don't drive hypertrophy. |
| — | RIR calibration (AMRAP checks) is out of scope for the engine. | Separate responsibility; the engine may later accept its result (v0.2). |
| — | A logged weight more than 10 % from the prescription needs user confirmation before the engine rebases. | Large differences are more likely logging errors (v0.3). |
