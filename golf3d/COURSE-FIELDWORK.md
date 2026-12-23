# Real-course fieldwork for GPT-6.2 Sol

Use this as a separate, read-only research task while another session builds the course. Hand off **one hole at a time**. Keep one session responsible for the shared ground, version, commits and release.

## Prompt to paste into a new session

> Survey **[club and hole number]** for Loft Links. Start in C:\ai\neskil.github.io. Read golf3d/PLAN.md §0b, golf3d/REAL-COURSES.md and this file. Check which holes are already in golf3d/js/courses.js and the scorecard in golf3d/README.md. Leave Git, the game files and any running builds alone. Work from the local club folder specified by the owner. Never copy, upload, embed or commit photos, GPS tracks, maps or screenshots. Do not send them to an external image analysis service.
>
> Use the workflow below. Return a short Markdown survey in chat, with a table of points and a tee-view description. Save a text-only copy in C:\ai\course-notes\[club]-[hole].md if this workspace is available. Use a unique filename if one exists. State which measurements are approximate, what you could not verify and any conflicts. Stop after the survey. The main session will build and test it.

## How to survey a hole

1. Find the hole on the owner's Golf Pad screen. Identify the tee colour, first aiming point, bends, landing zone, green and path to the next tee. The app can rotate the map. Separate the player's recorded ball track from the design line. Check par, length, index and the club's description. Label a guess as a guess.
2. Open [Min Karta](https://minkarta.lantmateriet.se/). Search **northing first**, e.g. `6877100 472105` for Sveg or `6572400 684449` for Tyresö. Zoom until the entire course is visible and clear the search marker. Use **Flygbild** and follow the route forward from the previous green. Confirm the clubhouse, bends and next tee. Treat the three saved Sveg overview maps as orientation aids.
3. **Zoom the live map again** until the bar reads 50 m or less. For each feature, right-click the centre and wait for **Höjd** to finish loading. Record SWEREF 99 TM N, E and metres above sea level. Recheck the displayed coordinate after each click. Record the back and forward tee separately, green centre and rims, trap centres and extents, crests, low points, doglegs, paths and the next tee. Along long fairways sample heights and left/right edges at 40–60 m intervals and every bend. Measure widths across the shot line. Include a clear landmark on each side of the tee.
4. Without moving the map, switch to **Terrängskuggning**. Trace the banks, shelves and gullies under the trees, sampling either side of breaks in slope. Use **Karta** to check buildings and contours. Avoid reporting sub-metre elevation precision. Aerial imagery may predate a new mat, net or tree removal.
5. Compare local photos in place. Use GPS to locate the viewpoint, then check which way the camera faced using buildings, shadows, paths or the next hole. Note tree species, trunk clearance, undergrowth, tee surface and the skyline **in the player's direction**. Prefer the owner's observations about play and recent changes. Distinguish net length along the ground from height. Do not infer pole material from the aerial.
6. Check the geometry. For each point subtract the tee's E and N. Let (e,n) be the unit vector from tee to the first aiming point in east/north order. Along = e·ΔE + n·ΔN, left = e·ΔN − n·ΔE, rise = H − Htee. Positive left is the player's left. Verify that a straight hole's tee-to-centre distance roughly matches the card. For a dogleg sum the segments. Explain differences before adjusting anything. Give both **raw** readings and **relative** metres so the builder can place all holes on one frame.

## Example of a usable return

Sveg 2, yellow, par 3, 115 m. Read from zoomed Flygbild and Terrängskuggning. Heights are rounded and feature centres are visual picks. Coordinates are in metres.

| Feature | N | E | Height | Along | Left | Rise |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Back edge of bank | 6877033 | 471745 | 367 | −6 | 0 | 0 |
| Yellow mat | 6877038 | 471749 | 367 | 0 | 0 | 0 |
| Red mat | 6877049 | 471761 | 368 | 16 | −2 | 1 |
| Pine gap | 6877082 | 471780 | 369 | 54 | 3 | 2 |
| Short trap | 6877109 | 471806 | 369 | 91 | 0 | 2 |
| Green centre | 6877123 | 471817 | 370 | 109 | 0 | 3 |
| Back left trap | 6877133 | 471815 | ~370 | 115 | 8 | ~3 |
| Back right trap | 6877126 | 471826 | 370 | 117 | −5 | 3 |
| Third tee | 6877150 | 471797 | 369 | 117 | 32 | 2 |

The picked line runs northeast, about 39° clockwise from grid north. The 20 m aerial shows why the guide's 115 m differs from the 109 m line to the centre. The back edge of the tee bank is another 6 m behind the mat. A slightly raised mat faces a narrow opening, with trees separating the right edge from the fifth green. The owner describes a 5–10 m run of protective net on log poles on the private-property side to the left. Net height is an estimate. (Later corrected: the mats stand in line at almost the same height, see LASER-COURSES.md. Never take a mat's side offset or rise from rounded readings.) The green and next tee sit on the same high shelf. The steep drop comes **after** turning onto three.

## What the builder checks

Use the shared estate frame in REAL-COURSES.md. Keep mapped metre offsets in the notes even when enlarged greens require more space in game. Review the tee, approach, plan and hero views, including the reverse view from the previous green. Compare the first landing, total roll, bunker sides, visible skyline and next tee against the survey. Check the whole estate after changing one shared feature. Use the verification commands in REAL-COURSES.md and the release steps in the root CLAUDE.md.
