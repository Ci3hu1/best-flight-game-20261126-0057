// A steady autopilot: it flies the course the way a careful pilot would — toward the next
// ring's centre, then down the centreline to the strip, flaring for the last hundred metres.
// The screenshot scenes use it, and the tests use it to prove the course can be flown and
// landed. It reads only the flight state and the course, so it runs in Node with no DOM.
import { COURSE, PLANE, RINGS } from './config.js';
import { runway } from './course.js';

/** Clamp a value into a range. */
function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/**
 * The stick for this step: { pitch, roll, throttle }, each -1..1.
 * Pitch +1 pulls up, roll +1 banks right, throttle +1 opens up.
 */
export function autopilotStick(state) {
  const strip = runway();
  const stick = { pitch: 0, roll: 0, throttle: 0 };

  // The target: the next ring's centre, or the strip's threshold once the rings are done.
  let targetAltFt;
  let targetXM;
  let targetKt = 105;
  if (state.nextRing < RINGS.length) {
    const ring = RINGS[state.nextRing];
    targetAltFt = ring.altFt;
    targetXM = ring.xM;
    // Climb early to a cruise height when the next ring sits well above: the
    // volcano's flank is no place to be still climbing through.
    const distToRing = ring.s - state.s;
    if (distToRing > 900 && ring.altFt - state.altFt > 250) targetAltFt = ring.altFt + 250;
  } else {
    targetAltFt = strip.elevationFt + 60;
    targetXM = 0;
    targetKt = 72;
  }
  const distToTarget = Math.max(1, (state.nextRing < RINGS.length
    ? RINGS[state.nextRing].s
    : strip.startM) - state.s);

  // On final, trade height for the strip: aim at the threshold and flare low.
  if (state.nextRing >= RINGS.length) {
    const distToStrip = strip.startM - state.s;
    if (state.s >= strip.startM) {
      // Over the numbers: settle onto the strip, four feet over the ground.
      targetAltFt = strip.elevationFt + 4;
      targetKt = 75;
    } else if (distToStrip < 150) {
      // Flare: level off four feet over the numbers and let her settle.
      targetAltFt = strip.elevationFt + 4;
      targetKt = 80;
    } else {
      // A steady glidepath from the last ring to the threshold, not a late dive.
      // Flown fast: at 92 kt the wing has the descent authority the slope needs.
      targetAltFt = strip.elevationFt + Math.max(8, (distToStrip / 1100) * 780);
      targetKt = 92;
    }
  }
  // Early in the run, climb out of the sea start toward the first ring.
  if (state.s < 800) {
    targetAltFt = 1000;
    targetKt = 100;
  }

  // Pitch chases the target altitude; the pull weakens as the gap closes. The flight
  // model eases the pitch toward its target, so the stick asks for the angle outright.
  // The gain is steep on purpose: a shallow pull never catches a glidepath.
  const altErr = targetAltFt - state.altFt;
  const wantPitch = clamp(altErr / 80, -1, 0.9);
  stick.pitch = clamp(wantPitch, -1, 1);

  // Roll chases the target lateral line: bank toward it, level as it lines up.
  const latErr = targetXM - state.xM;
  const wantHeading = clamp(latErr / 160, -0.85, 0.85) * 34;
  const headingErr = wantHeading - state.headingDeg;
  const wantBank = clamp(headingErr / 10, -1, 1);
  stick.roll = clamp(wantBank, -1, 1);

  // Throttle holds the target speed: open up when slow, ease off when fast or high.
  const speedErr = targetKt - state.speedKt;
  stick.throttle = clamp(speedErr / 26, -1, 1);
  if (altErr > 350) stick.throttle = Math.max(stick.throttle, 0.55);
  return stick;
}

/**
 * Fly `seconds` of the course from the flight's current state, one fixed step at a
 * time, and return the event flags of the last step. The flight's own state is the
 * record: callers read state.landed / state.crashed / state.score from it.
 */
export function flyCourse(flight, seconds, dt) {
  let events = 0;
  const steps = Math.floor(seconds / dt);
  for (let i = 0; i < steps; i += 1) {
    events = flight.step(dt, autopilotStick(flight.state));
    if (flight.state.landed || flight.state.crashed) break;
  }
  return events;
}
