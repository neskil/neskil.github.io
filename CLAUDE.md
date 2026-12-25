# neskil.github.io

Niklas Billgren's personal site: static HTML/CSS/JS on GitHub Pages, no build
step, each folder a self-contained page.

## What is being worked on — assume `golf3d/`

Almost all current work is **Rift Golf** (the 3D golf game in `golf3d/`, called
Loft Links in older docs and commits). If a request does not name a page — "the
game", "the camera", "hole 4", "the long course" — it means `golf3d/`. Read
**[golf3d/CLAUDE.md](golf3d/CLAUDE.md)** before touching it; its README and
PLAN.md are linked from there. Anything else, the owner will name.

## How the owner works — finish on `master`, every time

The owner uses Claude **only from the Claude app on a phone**, in remote
sessions. There is no laptop, no local checkout and no preview: the one way
they can see a change is the live site on GitHub Pages, after it has been
merged to `master`, pushed, and the page has refreshed. So:

- **A change is not done until it is merged to `master` and pushed.** Do it
  without being asked, once the checks below are green and anything visual has
  been looked at headlessly. A pushed feature branch is invisible to them, and
  "ready for you to review" is a dead end — they cannot review it.
- **Verify the changed behavior locally.** Follow the [testing budget](.agents/AGENTS.md#testing--verification).
  For visual changes, inspect the affected view in a browser and capture it.
  Say what you checked and what remains for CI.
- **No pull request** unless they ask for one.
- **Keep the reply short and phone-readable**: what changed, what you checked,
  that it is live (and the version number, so they can confirm their phone has
  it — golf3d shows it in its About panel).
- **One owner, several sessions at once.** Nobody else reviews or owns a
  branch. When `master` has moved under you, that is the owner's other sessions
  (Claude, occasionally another agent): merge it in, settle the conflict, re-run
  the checks and push, rather than stopping to ask.

## The ship loop

Run from the repo root. `<project>` is `golf3d` unless the work is elsewhere.

1. **Work on the session branch**; iterate with the project's focused checks
   and screenshots. For Rift Golf, follow [Verification](golf3d/CLAUDE.md#verification)
   to test changed holes and sample affected styles.
2. **Commit** (conventional prefix — AGENTS.md → "Git"). For a feature, bump
   first with `node tools/bump-version.mjs <project> minor`. A patch bump is
   step 3's job.
3. **Ship**: `node tools/ship.mjs "<feature summary>"`, on the session branch.
   It merges `origin/master` in, bumps past master's version where a visitor
   would see the change (phones keep the old JS otherwise), runs the quick
   checks, among them a real load of the game, and pushes to `master` and the
   branch. When another session pushes first it starts over by itself, so
   there is no queueing or combining work with other sessions. `--dry-run`
   stops before the push. `--trailer "Key: value"` adds a commit trailer.
   - **It stops on a conflict** it cannot settle. Combine both sides by hand,
     `git add`, commit, repeat the check of what you combined, and run it
     again. **Never resolve a file with `git checkout --ours/--theirs`**: it
     takes one side's whole file and has dropped other sessions' work again
     and again (AGENTS.md → "Merging master").
   - **It says if the last full run on `master` was red.** If that was your
     change, fix it now. If not, mention it in your reply.
4. **The full suites are CI's**, after the push. Each push gets its own run,
   which takes a few minutes and does not hold back the Pages deployment.

## Where the rest lives

The standing rules for every page — stack, styling, analytics/viewport rules,
git conventions, the merge rules in full — are in
**[.agents/AGENTS.md](.agents/AGENTS.md)**. Claude Code loads this root file on
its own but never looks in `.agents/`, which is why this file exists.

| Doc | Owns |
| --- | --- |
| [.agents/AGENTS.md](.agents/AGENTS.md) | Workspace-wide rules and the doc map of every per-project doc. |
| [README.md](README.md) | Layout table, crawler rules, OG/card screenshot recipes, the `tools/` checks. |
| [golf3d/CLAUDE.md](golf3d/CLAUDE.md) | The game's standing instructions, verification recipes, hole design rules and the traps. |
| [golf3d/RATINGS.md](golf3d/RATINGS.md) | Every score the owner has given, and the meta analysis. What is open, worst first: `node golf3d/tools/feedback.mjs open`. A pasted `FORGE FEEDBACK` copy: [golf3d/FORGE-FEEDBACK.md](golf3d/FORGE-FEEDBACK.md). |
| `*/CLAUDE.md`, `*/README.md` | The same for each other project. Read the one for the folder you are in. |

Put a fact in exactly one place and point at it rather than restating it — that
rule governs these docs too. When you learn something the next session will
need (a trap, a recipe, an owner preference), write it into the doc that owns
it in the same commit.
