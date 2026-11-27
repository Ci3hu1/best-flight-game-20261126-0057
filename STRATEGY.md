# Strategy — Senja Run: Last Light over Merapi

## v2 — what changed and why (27 Nov 2026)

v1 was judged in two blind rounds with no written reasons (round 1: rank
3431/6258, round 2: 11065/13681, score 480.657, ~48% win rate — the score
never moved, the field more than doubled). What the judge actually saw is the
4-image contact sheet, so v2 was built from those four frames, read off the
submission's judging artifact:

- **The aircraft read as a gold bottle, and banked as a gold X.** v1's
  fuselage was 196 px long against a 20 px wing. v2 redraws it wing-first:
  344 px span, 28–38 px chord, dihedral, tapered tips, over a short fat
  fuselage — it reads as a plane at 0° bank and at 45° bank.
- **No volcano was visible in any frame**, although the run is named for
  Merapi: the ground slices alone raise the flank, and tall ground near the
  plane clamps into a flat green band. v2 draws the cone again (reversing the
  v1 "tried and dropped" call below) as a hazy silhouette at the true peak's
  projected position, size-capped with its base faded into the ground haze,
  so it never becomes the flat wall v1's first cone was. It is the title
  vista's centrepiece; the cover keeps the big Merapi ring.
- **The MERAPI label was struck through by the ring stroke.** A 'top'
  baseline leaked from the HUD into the next frame's ring labels. v2 sets the
  baseline on every text call; labels sit on dark chips above the ring, and
  only rings big enough to read get one.
- **The terrain striped.** v1's slices spanned 90 m on 170 m spacing (gaps
  where the sea showed through) and every edge was stroked. v2's slices tile
  in depth with no gaps, blend far-to-near colour, and carry no strokes.
- **The title screen was dead striped sea** ("Best 0" on a first visit). v2
  opens on an attract-mode vista off the coast — terraces, Merapi smoking,
  low sun — shows the route line instead of "Best 0", and draws no rings
  behind the panel.
- **The landed panel repeated its score** ("Rings 4/4 · Score 4,700" then
  "Score 4,700 · Best 4,700"). The first line now names the golden-hour
  bonus instead.
- **Kept:** the HUD, the lit instruments, the dusk palette, the last-light
  clock, all the rules. The autopilot still lands 4/4, score 4,700.

## What the judge rewards (in order)

1. **A complete flight game in one frame.** The cover screenshot must show, at a
   glance: a chase view over recognisable terrain, the aircraft in frame with
   instruments lit, a runway or a target ring ahead, and altitude, speed and
   heading on the HUD. Everything else is secondary to this frame.
2. **Fun and depth.** Flying that rewards throttle and turn discipline, missions
   with different goals, and fuel or damage that turns a sortie into decisions.
3. **Feel and polish.** Controls that answer at every speed, a camera that never
   fights the pilot, and landings and crashes that read as what happened.
4. **Look and originality.** Terrain and sky in one style, an aircraft that looks
   built, and instruments that look flown rather than drawn.
5. **Structure.** The source split into files with one clear job each, named for
   what they do.

## How this entry answers each one

**1. One readable frame.** The cover screenshot is staged at the run's best honest
moment: the Merapi ring ahead and glowing, the smoking cone of Gunung Merapi
on the horizon behind the title vista, the sun low over the sea, the plane banked in
the centre with its nav lights lit, and the HUD reading ALT / SPD / HDG in
30 px type with the rings, the last-light clock and the score on the second
row. The instrument strip along the bottom — artificial horizon, altimeter,
compass tape, airspeed, VSI — is lit amber so it reads as flown, not drawn.
High contrast on purpose — dusk orange against indigo — so the frame still
reads when the judge's contact sheet shrinks it to 768 px wide.

**2. Depth.** Four rings with different goals (coast, terraces, volcano flank,
lighthouse point), each buying ten seconds of last light; fuel that burns with
the throttle, so a flat-out climb costs the landing bonus; a stall below 58 kt;
a crosswind that grows through the sortie and pushes the nose off the rings;
and a landing that is a real judgement — centreline, under 95 kt, sinking
gently — with a golden-hour bonus for landing while the sun is still up.
The measured edge: the autopilot (tests/) flies the whole course on three
seeds and lands every time with all four rings, score ≈ 4,700, 43 s of last
light left, 48% fuel — the course is winnable, and the margin is the pilot's,
not the design's.

**3. Feel.** Fixed 60 Hz steps with a capped frame delta, so the plane never
lurches on a slow frame. The pitch and bank ease toward the stick, never snap.
The camera rolls with the bank at 0.15 rate (v2, down from 0.25: the approach
still read as a tilted photograph), so the horizon tilts but never
fights the pilot. Landings read: a gentle settle gets the LANDED panel with
the score broken down; a hard arrival, a stall or the mountainside each get
their own crash line. Synthesised engine, wind, ring chime and touchdown thud
(WebAudio, no files) answer every input.

**4. Look and originality.** One dusk style throughout: indigo-to-orange sky,
a sun that visibly sinks with the last-light clock, sea glitter under it,
ground drawn as perspective slices that haze toward the horizon. The island is
recognisably Indonesian — a smoking volcano cone, stepped rice terraces, a
fishing village with warm lamps, a lighthouse sweeping its beam, boats heading
home — and the plane is an original bush plane, *Elang Senja*, registration
PK-SNJ, never a copy of a commercial game. The one detail no other entry has:
the last-light clock itself — the sun sets during the run, and the golden-hour
bonus is paid only while it is still up.

**5. Structure.** The source is split by job and named for it: `config.js`
(tuning), `course.js` (the island), `flight.js` (the rules), `autopilot.js`
(the steady pilot), `render.js` (the drawing), `audio.js` (synth sound),
`input.js` (keyboard + mouse), `shots.js` (screenshot staging), `main.js`
(boot and loop). No file does two jobs; the outline shows it.

## Tried and dropped

- **The volcano on the centreline.** The first course put Merapi's 4,200 ft cone
  on the flight path with ring 3 at 1,900 ft — the ring sat inside the mountain
  and the autopilot flew into the flank. Moved the cone 350 m right of the
  centreline and the ring to its flank (x −500, 2,000 ft): the cone still towers
  in the frame, the path threads past it, and the ground collision is now
  lateral-aware (`terrainHeightAt`), so the drawn ground and the crash agree.
- **A late dive to the strip.** The first final descended on a fixed low target
  and arrived at the threshold 150 ft high, floating past the strip. Replaced
  with a steady glidepath from the last ring plus a 150 m flare that levels off
  four feet over the numbers; the landing band is 114–140 ft with sink under
  800 fpm, which the flare reliably meets.
- **A throttle cap near the strip.** Cutting power 500 m out stalled the plane
  on final (speed bled to 24 kt). Removed: the target-speed control holds 92 kt
  on the glidepath and 75 kt over the numbers instead.
- **A drawn volcano cone (v1).** The first renderer drew Merapi as an explicit triangle
  on top of the ground slices; up close its base spanned the whole frame as a flat
  purple wall. Removed in v1: the slices already raise the cone's flank, and only its
  smoke shows, rising from the projected peak when the peak is near the frame.
  **Reversed in v2 (27 Nov):** the judged frames showed no cone at all — the flank
  reads as a flat green band — so the cone returned as a hazy silhouette at the
  true peak's projected position, size-capped with its base faded into the
  ground haze. The cap, not the removal, is what keeps it from becoming a wall.
- **Three.js / WebGL.** Rejected: a Canvas 2D chase view with projected ground
  slices renders the same dusk island with no engine to vendor, no shader to
  debug in the grader's sandbox, and screenshots that match the live game
  pixel for pixel.
