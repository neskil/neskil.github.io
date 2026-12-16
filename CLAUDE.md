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
- **Your own verification is the only verification before it ships.** They
  cannot test anything before it is live, so run the suites, drive the page in
  headless Chromium, and screenshot what changed. Say plainly what you checked
  and what you could not.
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
2. **Bump the cache-busting version** on any user-visible change, or phones
   keep the old JS: `node tools/bump-version.mjs <project>` (patch) or
   `… <project> minor` for a feature. It writes every place the version lives,
   home-page links included; `tools/versions.mjs` is the list. Projects without
   a version (most of the small pages) skip this.
3. **Commit** (conventional prefix — AGENTS.md → "Git").
4. **Merge into `master`**:
   `git fetch origin master && git checkout master && git merge --ff-only origin/master`,
   then `node tools/merge-master.mjs <branch>` — it merges `--no-ff` and
   settles version-only conflicts hunk by hunk. Combine any conflict it leaves
   by hand; if it says both sides bumped, run the `bump-version … --past X`
   line it prints. Commit as `merge: <feature summary> (vX.Y.Z)`.
   **Never resolve a file with `git checkout --ours/--theirs`** — it takes one
   side's whole file and has dropped other sessions' work again and again
   (AGENTS.md → "Merging master").
5. **Re-run all three checks on the merged result**:

   ```
   node tools/run-tests.mjs      # every headless suite (a few minutes; golf3d's are the slow ones)
   node tools/check-site.mjs     # robots/sitemap/meta/JSON-LD/link/version invariants
   node tools/check-merges.mjs   # did the merge drop either side's work?
   ```

   All dependency-free — Node and the Chromium already on the box. CI runs the
   same three, so a red one is a red build. README → "Checks" says what they
   cover.
6. **Push** `master`, and the session branch too. If the push is rejected
   because `master` moved again, go back to step 4.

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
| [golf3d/RATINGS.md](golf3d/RATINGS.md) | Every score the owner has given, the meta analysis, and the polish queue (worst-rated holes first). |
| `*/CLAUDE.md`, `*/README.md` | The same for each other project. Read the one for the folder you are in. |

Put a fact in exactly one place and point at it rather than restating it — that
rule governs these docs too. When you learn something the next session will
need (a trap, a recipe, an owner preference), write it into the doc that owns
it in the same commit.
