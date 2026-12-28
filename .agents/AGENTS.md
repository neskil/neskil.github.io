# Agent Instructions — neskil.github.io

Niklas Billgren's portfolio: a static, no-build-step site. Each folder under
the root is a self-contained page served directly by GitHub Pages.

## Doc map — who owns what

Put a fact in exactly one place; point at it rather than restating it.

| Doc | Owns |
| --- | --- |
| **[CLAUDE.md](../CLAUDE.md)** | A root pointer to this file, plus how the owner works (phone only: a change is done when it is merged to `master` and pushed), the default project (`golf3d/`), and the ship loop: bump, merge, check, push. Claude Code loads a root `CLAUDE.md` automatically but does not look in `.agents/`, so without it these rules are only found by someone going to look. |
| **AGENTS.md** (this file) | Workspace-wide rules: structure, stack, styling, git conventions — what applies to every page. |
| **[README.md](../README.md)** | Site layout table, link-preview (OG image) recipe, local dev server, and the `tools/` checks (what they enforce and why). |
| **[PLAN.md](../PLAN.md)** | Repo-wide cleanup & efficiency backlog (shared `/vendor/`, remaining media optimization, `index.html` split, `run-tests.mjs` scheduling, remaining stale branches). |
| `cargo-lander/CLAUDE.md`, `supply-chain/CLAUDE.md`, `3d-engine-poc/CLAUDE.md`, `golf3d/CLAUDE.md`, `viz-poc/CLAUDE.md`, `laser-forest/CLAUDE.md`, `cargo-packer/CLAUDE.md` | Per-project standing instructions, versioning/cache-busting, and headless verification recipes. Read the relevant one before touching that folder — do not re-derive its test commands here, they drift. |
| `bil/README.md` | The Swedish car calculator: US→Sweden parameter map, the formulas, which figures are sourced and which are estimates, and what is left to do. |
| `orbit/README.md` | Pocket Orbit: units, the physics and the autopilot, how the star thresholds were set, and where the Earth texture comes from. |
| `car/PLAN.md`, `golf3d/PLAN.md`, `cargo-packer/PLAN.md`, `paper-plane/PLAN.md` | Open TODOs for the car cost calculator, Rift Golf, Cargo Packer 3D and Paper Plane Glider, ordered by impact. |
| **[golf3d/REFACTOR.md](../golf3d/REFACTOR.md)** | Rift Golf refactoring queue, measurements and session handoff. Update it with each completed step. |

## Project & page structure

Folder-based routing — each major page or app is fully isolated with its own
`index.html`.

- **`/index.html`**: root landing page, cards linking to completed projects,
  grouped into shelves (`<section class="shelf">`: games, labs,
  useful tools, about). A new card goes inside the shelf it belongs to; the
  shelf's count fills itself in.
- **Content pages**: `/cv/` (résumé), `/games/` (game library), `/math/` and
  `/converter/` (unit reference/conversion utilities).
- **Isolated applications**: `/cargo-lander/`, `/supply-chain/`,
  `/3d-engine-poc/` (Yard Master 3D), `/golf/` and `/golf3d/` (Pocket Links and
  Rift Golf, formerly Loft Links), `/viz-poc/` (3D Observatory), `/laser-forest/` (Laser Forest), `/car/`, `/elevator/` (Tiny Elevator
  Tycoon), `/hamstra/` (Hamstra), `/through-earth/` (Hole Through the Earth), `/paper-plane/` (Paper Plane Glider), `/sand/` (Sand Clock),
  `/terrarium/` (Pocket Weather Terrarium), `/fika/` (Fika Generator),
  `/name-song/` (Sound of Your Name), `/bil/` (Leasa · Hyra · Köpa, the
  Swedish car calculator), `/orbit/` (Pocket Orbit), `/gait/` (Darwin's Walkers),
  and `/usa-quiz/` (USA Quiz Night) each own their HTML, logic, assets, and
  styling (`/bakfylla/` is a redirect stub to `/hamstra/`; `/black-hole/` and `/erosion/` are thin redirect stubs into
  `/viz-poc/`) — see the doc map above before working in any of them. For both
  `/golf/` and `/golf3d/`, compatibility with `level-editor.html` is **not
  required**: keeping editor-built holes playable is nice-to-have when easy,
  but never let editor parity or round-tripping slow down or restrict new map
  designs or game mechanics. The DOM-free logic modules (`js/sim.js`,
  `js/flight.js`, `js/weather.js`, `js/deck.js`, `js/compose.js`, `js/model.js`,
  `orbit/`'s `js/sim.js` with `js/pilot.js`, `usa-quiz/`'s `js/game.js`, and
  `viz-poc/`'s `js/data/geodesic.js` and `js/data/erosion.js`, and `laser-forest/`'s
  `js/copc.js`, `js/laser.js`, `js/byvallen.js` and `js/places.js`) are imported or
  loaded directly by their `tests.html`; README.md's layout table says which is
  which.
- **Release flow**: build new projects in their own isolated directory. Do
  NOT add a card for one to the root `index.html` until it's completed,
  tested, and approved. While a project is under active development, an
  "Under Construction" flip card (`#card-wip`, class `.flip-card`) can go in
  `<main class="grid">` on `index.html` to preview it — its CSS
  (`#card-wip`, `.flip-card`, `.wip-body`) stays defined in `style.css`
  even when unused, so a WIP card can be dropped back in without rebuilding
  the styles.

## Stack & styling

- **Vanilla only**: client-side HTML/CSS/JS (ES6+). No build tooling,
  bundlers, or frameworks (no React, no Tailwind).
- Define styles with CSS variables (`:root`) in each page's `<style>` block
  or local `.css` file.
- **Theme**: dark slate backgrounds (`#0f172a`), translucent glassmorphism
  cards (`backdrop-filter: blur`), vibrant accents. Fonts: Google Fonts
  `Outfit` (headings), `Inter` (body).
  - **Exception — `/car/`**: deliberately opts out, on the owner's
    instruction, for flat surfaces, hairline borders and a clay accent. Do
    not "restore" glassmorphism there — see the palette comment at the top
    of `car/style.css` and `car/PLAN.md`.
  - **`/bil/`** keeps the glass but is Swedish-themed on the owner's
    request: night-blue ground, flag blue and yellow, Falu red for closed
    routes, road-sign section headers (Barlow Semi Condensed) and number
    plates for answers. Chart colours are the validated categorical order
    noted in `bil/style.css`; keep them out of the theming.
  - **`/wow/`** is Warcraft-themed on the owner's request: night
    sky, gilded Cinzel type, party frames and quest log. Keep it in the
    game's look rather than the site's slate glass.
  - **`/golf3d/`** (Rift Golf) is a clubhouse at dusk on the owner's
    request: peat and moss grounds, chalk ink, brass as the one accent,
    opaque matte plates with small radii, Barlow Semi Condensed. No blur, no
    glow, no gloss: do not bring the glass back. The one exception, on the
    owner's request, is the picker's World Tour and Endless doors (a lit black
    hole, a shining card, a warp tunnel) — leave those lit. The ☰ menu's Pro Shop plate keeps a faint passing glint
    on a matte plate (the owner's "a little shiny", then "more subtle"). Scores are the one light surface: a paper scorecard with pencilled numbers (`.paper`, golf3d/README.md → "The paper card"); keep it to scores. The palette is the `:root`
    block in `golf3d/style.css`.
  - **`/orbit/`** is a 1957 space-programme control room on the owner's
    request: matte enamel-green riveted plates, cream bakelite keys with
    indicator lamps, amber readouts, typewritten paper orders (Oswald,
    Special Elite, Share Tech Mono). Nothing glossy or translucent: do not
    bring the glass back. The palette is the `:root` block in its
    `index.html`.
  - **`/supply-chain/`** (Supply Chain Tycoon) uses a neon dispatch-console
    skin on the owner's request: opaque midnight-slate architectural windows
    with luminous cyan top-accent header bars (amber for contracts,
    emerald/coral for end-of-run), sharp 4px corners, sunken telemetry
    readouts, structured ledgers, unified geometric vector SVG/Path2D icons
    (`supply-chain/js/icons.js`), and zero emojis (`Chakra Petch` +
    `Barlow Semi Condensed`). No frosted glass blur: do not bring the
    blurred glassmorphism back. The palette is the `:root` block in
    `supply-chain/style.css`.
  - **`/through-earth/`** is a pale ash floor with flat chalk-coloured panels and
    one magma-orange accent (Familjen Grotesk); everything dark or glowing is
    inside the hole. No glass and no blur. The palette is the `:root` block in
    its `style.css`.
  - **`/hamstra/`** is a flat Swedish supermarket flyer: yellow paper, black
    ink, red for shouting and for what is owed (Titan One, Barlow, Caveat
    Brush for the slips). Light only, no glass and no blur. The palette is the
    `:root` block in its `style.css`.
- **Analytics**: every page a visitor can land on must include the Google
  Analytics tag (`G-9GP823TGLB`) in its `<head>` — not just the ones in the
  sitemap. `tools/check-site.mjs` enforces this; the only exception is
  `supply-chain-legacy/`, a frozen snapshot kept as it shipped.
- **Mobile**: every page needs `<meta name="viewport" content="width=device-width,
  initial-scale=1.0">`. Also enforced — a page without it is unusable on a phone.
- **Structured data**: every page in the sitemap carries a JSON-LD block whose
  `url`, `description` and `image` repeat the page's own canonical, description
  and `og:image`. Edit one and edit the other; see README.md → "What crawlers
  see".

## Git & version control

- **Conventional commits**: descriptive prefixes (`feat:`, `fix:`, `perf:`,
  `chore:`, `docs:`).
- Never commit `.claude/` — verify it stays excluded via `.gitignore`.
- **Merging master — never drop the other side's work.** See the section below.
- Once a feature branch is fully merged into `master` and pushed to origin,
  ask before deleting the branch (local + remote) or removing a git worktree
  for it — don't do it unprompted.

## Merging master

The owner runs several Claude sessions at once, so `master` moves under every
one of them, and almost every merge conflicts on the same lines: the version
strings (`G3.VERSION`, every `?v=`). That is where work gets lost. At least
nine merges in golf3d's history dropped another session's changes — whole
comment blocks, menu cases, CSS. One took the long tee's camera numbers and
every long hole drew black (v1.334.1); the same one quietly undid the owner's
"9 iron flies higher than the 5" for three releases before anyone noticed
(restored v1.336.1), because nothing on screen broke. Every time it was the
same move:

> The conflict looks like nothing but version numbers, so the file is resolved
> with `git checkout --ours <file>` (or `--theirs`, or
> `git checkout <branch> -- <file>`). That takes **the whole file** from one
> side. Everything else the other side changed in that file is gone, the merge
> commits cleanly, and the suites may well stay green.

So `node tools/ship.mjs` (root [CLAUDE.md](../CLAUDE.md#the-ship-loop)) does the
merge, the bump and the checks. When you do it in steps:

1. **Merge with the helper**, not by hand:
   `node tools/merge-master.mjs` (or `node tools/merge-master.mjs <branch>`
   when merging a feature branch into `master`). It settles each conflict block
   whose two sides differ *only* in version numbers, taking the higher, and
   keeps both sides' new `<script>` tags in a page's list. It leaves every
   other conflict marked in the file. It never commits.
2. **Never resolve a file with `checkout --ours/--theirs`, `checkout <ref> --`,
   `git restore --source`, or by copying one side's file over.** Open the
   conflict blocks and combine them. If a file has many, settle them one block
   at a time.
3. **Bump past both versions** — the helper prints the
   `node tools/bump-version.mjs <project> --past X.Y.Z` line to run, which
   writes every place the version lives (`tools/versions.mjs`).
4. **Check before you push**: `node tools/check-merges.mjs` checks the merge at
   HEAD (or a range: `origin/master..HEAD`). It looks at every line either side
   added since the merge base and reports any that are missing from the result
   where the other side never touched them. CI runs it on every push, so a drop
   is a red build — but the owner sees the site before they see CI, so check
   first.
5. **Then run the suites on the merged result** (below), and push.

If `check-merges` reports a drop, do not push. Take the lost lines from the
side it names (`git show <sha>:<file>`), put them back, and check again.

## Testing & verification

- **Keep local verification focused.** Use the smallest check that exercises
  the change. For documentation, review the diff and run `git diff --check`.
  For UI work, exercise the changed flow at the relevant screen size. Skip
  unrelated suites. Reuse passing results unless the affected code changed.
- **Budget about two minutes total for routine local testing.** Set a timeout
  within the remaining budget. If a check stalls, stop it, report what remains
  unverified and use a narrower check if useful. Avoid repeated retries.
  Investigate actual failures before shipping.
- **Leave full suites to GitHub Actions.** Only run long tests locally when
  explicitly requested or needed to diagnose a specific failure. Explain why
  before starting. Do not wait for or repeatedly poll CI by default.
  Follow the [ship loop](../CLAUDE.md#the-ship-loop) for fast merge checks.
- Plain pages (`/cv/`, `/games/`, `/math/`, `/converter/`, `/car/`) need no
  local server — open and exercise them directly over `file://`.
- `cargo-lander/`, `supply-chain/`, `3d-engine-poc/`, and `golf3d/` each have
  a real headless test suite and their own verification recipe — see that
  project's `CLAUDE.md` (do not hand-roll a substitute command here, it will
  go stale the moment their suite changes). `run-tests.mjs` runs them all in
  one go; the per-project recipes are still the ones to reach for when
  debugging a single failure.
- **A new project's test harness needs no wiring.** Name it `*tests.html`,
  give it a `<div id="summary">` that ends up saying "N passed" / "N failed",
  and the runner finds it. It also needs the `noindex` + `robots.txt`
  `Disallow` pair — `check-site.mjs` will fail until it has both.
- Regenerating an OG link-preview screenshot: see README.md → "Link
  previews" for the exact `chromium --headless` invocation and its gotchas
  (crop height, pinning entry animations, suppressing first-run modals).
