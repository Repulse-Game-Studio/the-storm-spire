# Storm Spire HUD

What the shipped HUD looks like and the rules behind it. The code is the source of truth. Shape sizes and colours
live in `platforms/dcl/src/hud/shapes.ts`, timings in `T.HUD` (`shared/src/spire/tuning.ts`), strings in
`shared/src/spire/onboarding.ts`. If this file disagrees with them, the code wins and this file needs fixing.

## Rules

- No text in the 3D level. Everything the player reads is screen-space React-ECS UI. Damage numbers are gone too.
- Text never sits on top of a picture. It sits on a flat slab or on nothing, with a hard shadow.
- Flat shapes only: slanted slabs, a cut-corner card, a tape strip, a bolt, a round badge. No painted icons, no
  ornate borders. Ability and talent glyphs are simple white silhouettes from one atlas.
- One thing talks at a time under the boss: a cast, else a warning, else a status line, else the current objective.
- Nothing flashes faster than 2 Hz (`wave()` in `hud/theme.ts`). One soft white flash per phase change, no more.
- Desktop first. The layout is a fixed 1920 x 1080 virtual canvas (`setUiRenderer(..., { virtualWidth: 1920,
  virtualHeight: 1080 })`), so every number below is in those pixels.

## Look

| Token | Hex | Used for |
|---|---|---|
| violet | `#170a38` | slab and card fill |
| rim | `#9378ff` | slab and card border, 3 px |
| ink | `#07050f` | hard shadow, text on yellow |
| yel | `#ffe14d` | level block, phase chip, selected card, buttons, accents |
| cyan | `#73f2ff` | boss state chips, cooldown key rim |
| magenta | `#ff33d9` | boss cast name, low HP, death title |
| green | `#5cf07a` | player HP fill, heal pops |
| gone / goneRim | `#120a26` / `#4a3d80` | a boss phase segment that's been emptied |
| spent / slotOff | `#5b5f6b` / `#3b3166` | a passed phase bolt, an empty slot |

- Every slanted shape leans like `skewX(-14deg)` (`SLANT`). The hard shadow is 5 px right and down, near-black.
- Fonts: Anton for the poster type (lobby title, LEVEL UP), Archivo Black Italic for everything else. Both OFL,
  listed in `assets/CREDITS.md`. Text widths come from measured metrics (`hud/metrics.generated.json`).
- React-ECS has no skew, rotate, clip, text outline or text shadow. Slants are baked into PNGs and cut with a
  horizontal nine-slice. The shadow is a second label offset by a few px. The phase name's outline is four extra
  copies, so use it only there.

## Screen map

**Top centre: boss block.** The boss name (34 px) on the left, the phase chip (yellow) and any state chips (cyan,
e.g. WEAK SPOT, STAGGERED) on the right. Under them the boss bar: one inked brush-stroke bar with a lightning
bolt sitting on it at each phase threshold. A passed phase greys its bolt. The part just lost shows red: it holds
for `HUD.trail.hold`, then slides down to the fill. Hits while it shows don't restart it, so steady wisp fire
reads as a red strip trailing the fill.

**Top right: clock.** m:ss on a violet slab (44 px). In the last 30 s it pulses yellow and white.

**Under the boss: cast slot.** A magenta slab with the attack name, then a violet slab with what to do (the key in
yellow), and a thin drain line under both. The slabs slide in from the sides (`castSlide`, `castDelay`,
`castSlideDist`) and slide in again whenever the content changes. Warnings reuse the same slot, tinted with the
warning's colour.

**Bottom left: player block.** The yellow level block with an ink rim, the big HP number, the HP bar and the XP
line. The HP fill is green. Under `T.HUD.lowHp` (30 %) the HP bar turns magenta and pulses, and the edges get a faint red vignette.

**Bottom right: kit.** The wisp's round badge ("Wisp 4.4/s") with a ring that grows and fades after each shot
(`wispRing`). Then one violet square per ability (Grounding Ward, Gale Dash, Beacon Lance: all three from the start), with a
coloured state stripe, and its key cap underneath. On cooldown the key cap becomes a violet slab with a cyan rim
showing the seconds.

**Over the avatar.** Short skill pops (DODGED, PARRY…) for `POP_SECONDS`, and the Beacon Lance charge meter: a
hand-inked lance that fills with light while you hold the key.

## Moments

**Phase change.** A lightning seam draws across the screen left to right (`seamWipe`). As it lands there's one soft
white flash (`flashAt`, `flashSeconds`, `flashPeak`). Then the phase name pops in (`namePopAt`, `namePop`) in white
with the outline and a 6 px shadow, with an optional yellow kicker above and a yellow subtitle slab below. There's
no dark band behind it. The banner fades over its last `bannerFade` seconds. Overload and the win use the same
treatment.

**Level up.** "LEVEL UP" in Anton at 76 px, yellow, centred, then three cut-corner cards that rise in one after
another (`cardRise`, `cardStagger`). Each card has a glyph, a yellow name, a white description and rank pips. The
selected card turns yellow with ink text and sits `cardLift` px higher. The fight is paused until you choose (no timeout). Tap E moves
the highlight and hold E (`PICK_HOLD_SECONDS`) takes the card. With the mouse freed, a click highlights a card and a
second click takes it.

**Lobby.** Left side: a small yellow caption, the tall Anton title (170 px, two lines), and a yellow tape strip with
V-notched ends. The boss block and the player block stay hidden until the fight starts, then fade in.

**End screen.** Two columns. Left: the title (yellow on a win, magenta on a death), the result line, then the style
score row by row (count × points, penalties in red) and the total. Right: the rank's own lettering (D to SSS, from
`assets/ui-src/ranks`), its name, the rank ladder and the session's best. The yellow and violet buttons (E: Retry,
F: Back to start) sit underneath. The rows and ranks are `shared/src/spire/score.ts`.

## Art pipeline

- `npm run hud` (`tools/make-hud.mjs`) draws every shape from the numbers in `hud/shapes.ts` into `assets/ui/*.png`
  with headless Chrome, plus the glyph atlas and the font metrics. The HUD reads the same numbers to place text, so
  the art and the layout can't drift. Change a shape there, then rerun `npm run hud`.
- `npm run sync:dcl` lists `assets/ui` and `assets/fonts` in `hud/art.generated.json`. Until a file is in the
  scene, the HUD draws a plain colour in its place instead of a missing texture.
- `npm run hud:preview` serves a review page at http://127.0.0.1:5180 that runs the real `ui.tsx` and `hud/*` in the
  browser (through a small React-ECS-to-DOM shim in `tools/hud-preview/shim/`) over screenshot plates, one entry per
  HUD state, with pinned comments saved to `tools/hud-preview/comments.json`.
- `world.json` `debug.hud: true` adds a debug button and panel at top 16, left 360, clear of the client's minimap.

## Where it came from

The design was settled as HTML mockups before any code: a moodboard of real game HUDs, three "Loud" concepts, three
mixes and a side-by-side pick sheet. The approved mock is `final.html`, which lives outside this repo in the
design workspace (`docs/hud-moodboard/`). Picks that shaped it:

- Colours: the storm violet, with more contrast than the first try.
- Boss bar: one connected bar with lightning bolts at the phase thresholds.
- Skills: plain violet squares with a state stripe, no painted icons.
- Phase change: just the lightning sweep, no black band.
- Level-up: centred cards, with yellow names and white descriptions so the text stays readable.
- Lobby: big poster title on the left with the tape.
