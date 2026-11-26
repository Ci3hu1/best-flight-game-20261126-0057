// The island of the run: one fixed course, from the sea start to the strip on Pulau Senja.
// Everything the renderer draws and the flight model collides with comes from here, so a
// screenshot and a crash agree about where the ground is. Altitudes are feet, distances metres.
import { COURSE, LAST_LIGHT_SECONDS, MERAPI, RINGS } from './config.js';

/** Smoothstep between two heights: no cliff edges in the terrain profile. */
function smooth(a, b, t) {
  const x = Math.min(1, Math.max(0, t));
  const s = x * x * (3 - 2 * x);
  return a + (b - a) * s;
}

/** The island's shoulder profile, feet, without Merapi's cone. */
function profileFt(s) {
  const t = (s - COURSE.coastAt) / (COURSE.runwayStart - COURSE.coastAt);
  if (t < 0.18) return smooth(0, 420, t / 0.18);
  if (t < 0.42) return 420 + smooth(0, 380, (t - 0.18) / 0.24);
  if (t < 0.62) return 800 + smooth(0, 900, (t - 0.42) / 0.2);
  if (t < 0.78) return 1700 - smooth(0, 1150, (t - 0.62) / 0.16);
  return 550 - smooth(0, 430, (t - 0.78) / 0.22);
}

/** Merapi's cone height, feet, at distance `s` — 0 where the cone does not reach. */
function coneFt(s) {
  const cone = Math.max(0, 1 - Math.abs(s - MERAPI.s) / MERAPI.baseHalfWidthM);
  if (cone === 0) return 0;
  return cone * cone * MERAPI.peakFt + (1 - cone * cone) * 900;
}

/**
 * Terrain height in feet at distance `s` metres along the course, on the centreline.
 * Sea is 0; the island rises after the coast, climbs past the terraces, falls to the
 * fishing village, then levels to the strip's plateau. Merapi's cone stands 350 m right
 * of the centreline, so the centreline never meets it — see terrainHeightAt.
 */
export function terrainHeightFt(s) {
  if (s < COURSE.coastAt) return 0;
  if (s >= COURSE.runwayStart) return COURSE.runwayElevationFt;
  return profileFt(s);
}

/**
 * Terrain height in feet at distance `s` metres along the course, `xM` metres off the
 * centreline. The volcano's cone is tallest at its own centreline (xM = 350) and falls
 * away sideways; everything else is a centreline profile.
 */
export function terrainHeightAt(s, xM) {
  if (s < COURSE.coastAt || s >= COURSE.runwayStart) return terrainHeightFt(s);
  const base = profileFt(s);
  const cone = coneFt(s);
  if (cone <= base) return base;
  const falloff = Math.max(0, 1 - Math.abs(xM - MERAPI.xM) / MERAPI.baseHalfWidthM);
  return base + (cone - base) * falloff;
}

/** The rings in course order, with the course facts the rules need. */
export function courseRings() {
  return RINGS.map((r) => ({ ...r }));
}

/** The strip: where it starts and ends, its elevation, its name. */
export function runway() {
  return {
    startM: COURSE.runwayStart,
    endM: COURSE.runwayEnd,
    elevationFt: COURSE.runwayElevationFt,
    halfWidthM: COURSE.runwayHalfWidthM,
    name: 'Pulau Senja',
  };
}

/**
 * Sun height above the horizon, 0..1, from the last-light clock: full at the start,
 * touching the sea as the clock runs out. The renderer and the golden-hour bonus read this.
 */
export function sunHeight(timeLeftSeconds) {
  return Math.min(1, Math.max(0, timeLeftSeconds / LAST_LIGHT_SECONDS));
}

/** Is the sun still up? Landing while it is pays the golden-hour bonus. */
export function isGoldenHour(timeLeftSeconds) {
  return timeLeftSeconds > 0;
}

/**
 * The set dressing, placed once per course from the seed: fishing boats off the coast,
 * the village lights, the lighthouse, the terrace steps. Positions are course metres;
 * the renderer projects them, the rules never collide with them.
 */
export function courseFeatures(random) {
  const boats = [];
  for (let i = 0; i < 9; i += 1) {
    boats.push({
      s: 400 + random() * 5600,
      xM: (random() - 0.5) * 1100,
      // A few boats sit in the bay past the village, homeward bound.
      scale: 0.7 + random() * 0.7,
    });
  }
  boats.push({ s: 7900, xM: -260, scale: 1.1 });
  boats.push({ s: 8150, xM: 300, scale: 0.9 });
  return {
    boats,
    village: { s: 7450, houses: 14 },
    lighthouse: { s: 7850, xM: -180 },
    terraces: { sFrom: 3400, sTo: 4600, steps: 7 },
    volcano: MERAPI,
  };
}
