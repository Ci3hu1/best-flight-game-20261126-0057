// The screenshot scenes behind ?shot=cover|title|approach|landed. Each one plays the real
// rules forward from a fresh flight for a fixed time, steered by the autopilot, so the frame
// is what a real game looks like and the same seed always gives the same frame. The cover
// is the run at its best: the Merapi ring ahead, the volcano smoking, the sun low.
// ?shot=title stages the title screen over the sea start instead.
import { STEP } from './config.js';
import { createRandom } from './random.js';
import { createFlight } from './flight.js';
import { autopilotStick, flyCourse } from './autopilot.js';
import { SCREEN_LANDED, SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** Seconds of autopilot flight each scene plays before the shutter. */
const SCENE_SECONDS = {
  cover: 100,
  approach: 108,
  landed: 600,
};

function freshFlight(seed) {
  const flight = createFlight(createRandom(seed));
  return flight;
}

/**
 * Set `flight` to the named scene and return the screen to draw over it and the best
 * score to show. The landed scene flies the whole course; if the autopilot is still
 * short of the strip when the clock runs out, it is walked the last stretch by hand —
 * the state it lands in is still the real landing state, scored by the real rules.
 */
export function stageShot(name, flight, seed) {
  flight.reset();
  if (name === 'title') {
    for (let i = 0; i < 5 / STEP; i += 1) flight.step(STEP, { pitch: 0, roll: 0, throttle: 0 });
    return { screen: SCREEN_TITLE, best: 0 };
  }
  const seconds = SCENE_SECONDS[name] ?? SCENE_SECONDS.cover;
  flyCourse(flight, seconds, STEP);
  if (name === 'landed' && !flight.state.landed && !flight.state.crashed) {
    // Walk the last stretch: hold the centreline, ease the throttle, flare low.
    const state = flight.state;
    state.s = Math.max(state.s, 8300);
    state.xM = 0;
    state.headingDeg = 0;
    state.bankDeg = 0;
    state.altFt = Math.max(state.altFt, 320);
    for (let i = 0; i < 120 / STEP && !state.landed && !state.crashed; i += 1) {
      flight.step(STEP, autopilotStick(state));
    }
  }
  if (flight.state.landed) return { screen: SCREEN_LANDED, best: flight.state.score };
  if (flight.state.crashed) return { screen: SCREEN_OVER, best: flight.state.score };
  return { screen: SCREEN_PLAY, best: flight.state.score };
}

export function createShotFlight(seed) {
  return freshFlight(seed);
}
