# Pre-registration: removing the brain's market echo (worker pass-333)

Written 2026-11-16 (evening ET), before pass-333 is deployed and before any call is made under it.

## What was found (data up to 11/16, 118 graded days, 9,024 calls)

- On 58 of 118 days the brain called 90% or more of its names the same way.
- Its daily share of UP calls has no relation to how many names rose over the next 5 days (correlation -0.02): no
  timing skill. Within a day its higher-rated names rose no more often (+0.007, standard error 0.022): no picking skill.
- Its daily share of UP calls correlates **+0.66** with the share of names that rose among the calls it made **6
  sessions earlier** (lag 3: +0.24, 4: +0.34, 5: +0.51, 7: +0.47, 8: +0.26, 10: +0.03). Calls are graded about a
  week after they are made, in the same 3-4 PM ET window as the day's new calls, and each graded call was fed to the
  model as one SGD step (learning rate 0.05) on its own error. A tick's graded calls come from one day and share one
  market week, so a week in which most names rose pushed the bias and every weight toward UP before the next calls.

## The change

The live update measures each graded call's error against the mean error of its tick's batch (at least 3 calls) and
steps on that difference. The demeaned errors sum to zero, so the bias and the inputs held constant cannot move; the
model learns only what separated names that rose from names that fell in the same week. The base rate stays where
the weekly 120-day retrain sets it. (Also in pass-333, unrelated to this test: live bar history 40 -> 60 bars, so the
50-day inputs f9/f10 are computed live as they are in training; they were 0.5 on 100% of live calls.)

## Predictions (measured with `echoByLag` in worker/src/lean.js, served at /brain/lean)

Evaluated on calls made from the first full trading day after the deploy, once 40 such days are graded
(around mid-January 2027):

1. **Primary.** The correlation at lag 6 between the daily share called UP and the share that rose in the batch
   graded just before falls below **+0.25** (from +0.66). Pass if below +0.25; fail otherwise.
2. The day-to-day swing of the share called UP shrinks: the standard deviation of the daily share called UP over the
   first 40 post-change days is below **0.338**, its value over the last 60 pre-change days (8/25 to 11/16/2026,
   population standard deviation, mean share called UP 0.568), computed on 11/16 from the live journal.
3. **Not predicted:** skill. Timing and picking skill are expected to stay at zero; this change removes a noise
   source, it does not add information. If picking skill appears it will be reported, not credited to this change,
   until it passes its own test.

The weekly retrain and the per-symbol bias layer are unchanged. Nothing about the live record's grading changes.
If the prediction fails, the result is published on the Edge Scorecard with the numbers, and the change is reviewed.

## Amendment, 2026-11-29 (written before worker pass-335 is deployed; it changes the start day, not the predictions)

What happened after the change: on every session from 11/17 to 11/27 the brain called UP on 0-13% of names (0, 0, 7,
0, 0, 0, 2, 13, 0%). The pass-333 update did stop the echo (the bias and constant inputs cannot move), but the level it
froze was a leftover: the intercept the old per-call updates had pushed to by the evening of 11/16 (bias -0.158, raw
median ~0.22, published median ~0.30). The design assumed the weekly retrain would reset the base rate; it did not,
because its promotion guard compared the candidate's walk-forward accuracy on the current window (0.5035 on 11/26)
with the incumbent's accuracy stored from an older window (0.6019, when ~60% of names rose). Different windows, different
base rates: the incumbent could not lose, so the retrain never replaced it.

Those nine sessions are void for this test. A lean pinned near 0% has almost no day-to-day variance, so its echo and its
standard deviation would "pass" without saying anything about the change. They are reported, not counted.

Fix (worker pass-335): the incumbent is scored on the same window as the candidate before the guard compares them, and a
kept incumbent's intercept is reset so its published probabilities average the 120-day window's share of names that
rose. One retrain runs under the fixed guard as soon as pass-335 is live.

Restart: the test counts calls made from the first full trading day after that first fixed-guard retrain (served as
`echo_test.change_day` at /brain/lean). Same predictions, same thresholds, same 40 days: lag-6 echo below +0.25; s.d. of
the daily share called UP below 0.338. Skill is still not predicted.

## Note, 2026-11-29 (guard) (written the same day, before any post-change session has been scored; predictions unchanged)

The first retrain under pass-335 ran on Sun 11/29 (no session in between). It KEPT the incumbent and reset its level
(mean published probability 0.27 -> 0.46). A replay of that retrain on the same Yahoo history
(`_research/replay-retrain.js`) showed the comparison that kept it was still unfair, in two ways:

1. The incumbent was re-scored with today's weights. The live update trains on every graded call, so those weights had
   already learned from the test window's outcomes: in sample. Re-scored, its AUC on the 1,881 test rows was 0.571. Its
   calls as it actually made them, live, on those same name-days: AUC 0.447 (published probability) / 0.455 (raw).
2. The measure was raw accuracy. The incumbent called DOWN on all 1,881 rows in a window where 59.8% of names fell, so
   it "hit" 0.5976 with zero skill against its own mix; the candidate (called UP 54.7%) hit 0.4662 (own-mix chance
   0.4908, AUC 0.478).

Worker pass-336 changes the guard: the incumbent is judged on its own journaled calls (logged before the outcome), the
candidate on its walk-forward predictions, on the name-days they share, by AUC (tolerance 0.01; under 300 shared
name-days the new fit deploys). The daily "edge recovery" retrain now arms on the deployed model's out-of-sample AUC
under 0.45 instead of accuracy under 0.50. One retrain runs under this guard as soon as pass-336 is live. On the 11/29
replay it deploys the new fit (0.478 vs 0.447). Neither number is skill: both are under 0.5.

Effect on this test: none on the predictions, thresholds or the 40-day count. The start day stays the first full
trading day after the first pass-335 retrain (Mon 11/30/2026, `echo_test.change_day`). If pass-336 goes live after
that session's calls are logged, the model can change once more inside the test window, as it can at any weekly
retrain; that is part of normal operation and is not a reason to restart the count.

## Note, 2026-11-29 (a pinned lean is not a pass) (same day, still before any post-change session has been scored)

After the level reset the brain's published probabilities average the 120-session share of names that rose (46.5%),
not 50%. On the 11/27 inputs the live model puts 11% of names above 0.5 (mean 0.42, 10th-90th percentile 0.36-0.50);
the new fit that pass-336 would deploy is flatter still and put 0.05% of its random-split test rows above 0.5. A model
with no skill and a base rate under one half calls DOWN on nearly everything, legitimately. That is the same shape as
the void 11/17-11/27 sessions: a lean with no swing has a low s.d. and no echo to measure, and would "pass" for nothing.

Rule added now, before the data: a test day is one-sided when at least 90% of its calls go the same way (the pass-351
definition). If more than 20 of the 40 test days are one-sided, the verdict is "not testable" and is reported as that,
with the count: not a pass, not a fail. `/brain/lean` `echo_test` carries `one_sided_days`, `pinned` and the verdict
`not_testable` (worker/src/lean.js, pass-336). The two predictions and their thresholds are unchanged for a test that
is readable.
