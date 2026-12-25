# Feedback copies: what to do with one

For Claude, when the owner pastes a block starting `FORGE FEEDBACK` (copied
from the game's Dev menu). This page is the whole job. Do not read README.md,
HANDOFF.md or all of RATINGS.md for it: the tool prints what they hold about
each hole.

## The steps

1. **File it.** Save the paste to a scratch file, word for word, and run

   ```sh
   node golf3d/tools/feedback.mjs add /tmp/paste.txt
   ```

   It writes the new lines into the ledger in [RATINGS.md](RATINGS.md) and
   prints a brief for each hole: the score and note, earlier scores and notes,
   the last rework, where the hole is written and how to open it. Older copies
   work too, and a line already filed is not filed twice. If it says it could
   not read a line, add that line to the ledger by hand.
2. **Rework the holes, worst first.** Do what the note says and keep what the
   comments like. A note that comes back after a rework means the rework
   missed: change the idea, not a number. Score 7 or more: only what the note
   asks for. "Nice" or no note: nothing. How to rework is CLAUDE.md →
   "Designing a hole".
3. **Mark each reworked hole**, which resets its score in the game and puts it
   under To review:

   ```sh
   node golf3d/tools/feedback.mjs done world-pins:0 "One plain sentence on what changed."
   ```

4. **Ship** once per few holes with `tools/ship.mjs`, and tell the owner in one
   line a hole what changed.

A `NEW MAPS` part (maps made by the forge) is the only thing that needs more:
[FORGE-BATCHES.md](FORGE-BATCHES.md).

## What is left to do

```sh
node golf3d/tools/feedback.mjs open              # every score not yet answered, worst first
node golf3d/tools/feedback.mjs hole parkland:4   # all that is known about one hole
```

The list is worked out from the ledger and `REWORKED` (`js/forge.js`), so there
is no queue to re-rank and no "what changed" to write. A hole is open while its
newest score is of the version that is live.

## Reading a line

```
world-pins:0 · <title> · <course> · par 3 · score 1/10 · took 8 (par 3) · comment: … · played 4 · best 1 (-2) · avg 2 · gave up 1 · cards 1,1,4,x · on v1.548.3
```

- The number counts from 0: `world-pins:0` is `courseById('world-pins').holes[0]`.
- `cards` are the last plays, oldest first; `x` is a hole given up.
- `on v…` is the build it was scored on. `rated before the rework in v…` means
  that hole is gone, so the line is history and not a request.
- Only notes not sent before are in a copy, so a missing hole is not a change
  of mind.
- Another thread may be working from the same copy. Check `git log origin/master`
  for the hole before starting.
