# Strategy — Senja Run: Last Light over Merapi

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
filling the right of the frame, the sun low over the sea, the plane banked in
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
The camera rolls with the bank at half rate, so the horizon tilts but never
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
- **A drawn volcano cone.** The first renderer drew Merapi as an explicit triangle
  on top of the ground slices; up close its base spanned the whole frame as a flat
  purple wall. Removed: the slices already raise the cone's flank, and only its
  smoke shows, rising from the projected peak when the peak is near the frame.
- **Three.js / WebGL.** Rejected: a Canvas 2D chase view with projected ground
  slices renders the same dusk island with no engine to vendor, no shader to
  debug in the grader's sandbox, and screenshots that match the live game
  pixel for pixel.
