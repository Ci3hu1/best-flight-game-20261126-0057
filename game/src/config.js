// Senja Run — Last Light over Merapi. Every tuning number and colour in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size. Distances along the course are metres,
// altitudes are feet, speeds are knots — the units a pilot reads.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

/** 1 knot in metres per second. */
export const KT_TO_MS = 0.514444;
/** 1 metre in feet. */
export const M_TO_FT = 3.28084;

/** The whole course, sea start to island strip, in metres along the track. */
export const COURSE = {
  length: 9000,
  /** Sea until the coast; the island rises after this. */
  coastAt: 1500,
  /** Where the strip starts and ends; its elevation is the landing target. */
  runwayStart: 8600,
  runwayEnd: 9000,
  runwayElevationFt: 120,
  runwayHalfWidthM: 18,
  /** Corridor half-width: stray further and the rings are out of reach. */
  corridorHalfWidthM: 420,
};

/** The last-light window: the sun sets when this runs out. */
export const LAST_LIGHT_SECONDS = 170;

/** The four glowing rings of the run, in course order. */
export const RINGS = [
  { id: 'tanjung', name: 'Tanjung', s: 2200, altFt: 1100, xM: -60, radiusM: 55 },
  { id: 'sawah', name: 'Sawah', s: 4200, altFt: 950, xM: 80, radiusM: 55 },
  { id: 'merapi', name: 'Merapi', s: 5800, altFt: 2000, xM: -500, radiusM: 60 },
  { id: 'mercusuar', name: 'Mercusuar', s: 7400, altFt: 900, xM: 40, radiusM: 55 },
];

/** The volcano that names the run: a smoking cone the third ring threads beside. It stands
 * 350 m right of the centreline, so the flight path threads its flank, never its peak. */
export const MERAPI = { s: 5600, xM: 350, peakFt: 4200, baseHalfWidthM: 900, name: 'Gunung Merapi' };

export const PLANE = {
  /** Knots. Below this the wing stops flying and the nose drops. */
  stallKt: 58,
  /** Knots at full throttle, level flight. */
  maxKt: 165,
  /** Knots: the strip is only forgiving inside this band. */
  landMinKt: 55,
  landMaxKt: 95,
  /** How fast the engine answers the throttle, per second. */
  throttleResponse: 0.45,
  /** Pitch authority, degrees per second at full stick. */
  pitchRate: 22,
  /** Bank authority, degrees per second at full stick. */
  rollRate: 55,
  /** Pitch limits, degrees. */
  pitchMin: -14,
  pitchMax: 16,
  /** Bank limit, degrees. */
  bankMax: 60,
  /** Fuel: percent per second at full throttle; idle burns a quarter of that. */
  fuelBurnFull: 0.42,
  /** Starting fuel, percent. */
  fuelStart: 100,
};

export const SCORE = {
  ring: 500,
  /** Seconds added to the last-light clock per ring. */
  ringTimeBonus: 10,
  landing: 1000,
  /** Bonus per percent of fuel left on landing. */
  fuelPerPercent: 10,
  /** Bonus per second of last light left on landing. */
  timePerSecond: 5,
  /** Landing while the sun is still up. */
  goldenHour: 1000,
};

/** Seconds of play per difficulty step; the wind grows with it. */
export const WIND = { baseKt: 6, gustKt: 4, secondsPerStep: 45, maxStep: 3 };

export const PALETTE = {
  backdrop: '#0d0a24',
  skyTop: '#1b1440',
  skyMid: '#6e2f63',
  skyHorizon: '#ff9a3c',
  sunCore: '#ffd97a',
  sunGlow: '#ff7a2f',
  seaDeep: '#140b33',
  seaGlitter: '#ffb347',
  terrainFar: '#5a3a6e',
  terrainMid: '#3c2a4e',
  terrainNear: '#24361f',
  terrainRock: '#4a3444',
  terrace: '#7fae5a',
  sand: '#d9b380',
  villageLight: '#ffca6a',
  ring: '#37f2c8',
  ringGlow: '#19b795',
  runway: '#2e2a33',
  runwayLight: '#ffb347',
  panel: 'rgba(16, 10, 34, 0.88)',
  panelEdge: '#ff9a3c',
  text: '#f5efe2',
  muted: '#b9a8c9',
  amber: '#ffb347',
  amberDim: '#8a6a3a',
  warn: '#ff5a4e',
  good: '#37f2c8',
  instrumentFace: '#171029',
  instrumentLit: '#ffd97a',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'senja-run.best';
