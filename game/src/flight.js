// The flight rules and state, with no drawing and no browser in it: throttle and speed,
// pitch and climb, bank and turn, fuel, the rings, the strip, stalls and crashes.
// step() advances one fixed step and returns what happened as bit flags, so the caller can
// react without the rules knowing about screens or sound. Nothing here allocates after
// createFlight returns.
import {
  COURSE,
  KT_TO_MS,
  LAST_LIGHT_SECONDS,
  M_TO_FT,
  PLANE,
  RINGS,
  SCORE,
  WIND,
} from './config.js';
import { isGoldenHour, runway, terrainHeightAt } from './course.js';

export const EVENT_RING = 1;
export const EVENT_LANDED = 2;
export const EVENT_CRASHED = 4;
export const EVENT_STALL = 8;
export const EVENT_FUEL_EMPTY = 16;

export const CRASH_TERRAIN = 'terrain';
export const CRASH_SEA = 'sea';
export const CRASH_STALL = 'stall';
export const CRASH_RUNWAY = 'runway';

/**
 * Wind, in knots of crosswind, growing in steps as the sortie goes on: the pilot
 * corrects for it or drifts off the rings. Deterministic in the seed.
 */
export function windKtAt(elapsedSeconds, random) {
  const step = Math.min(WIND.maxStep, 1 + Math.floor(elapsedSeconds / WIND.secondsPerStep));
  return (WIND.baseKt + (step - 1) * WIND.gustKt) * (random() * 2 - 1);
}

export function createFlight(random) {
  const strip = runway();
  const state = {
    /** Metres along the course. */
    s: 0,
    /** Metres left/right of the centreline. */
    xM: 0,
    /** Feet above sea level. */
    altFt: 800,
    /** Knots. */
    speedKt: 92,
    /** Degrees: positive climbs. */
    pitchDeg: 0,
    /** Degrees: positive banks right. */
    bankDeg: 0,
    /** Degrees off the course direction: positive drifts right. */
    headingDeg: 0,
    throttle: 0.62,
    fuel: PLANE.fuelStart,
    /** Seconds of last light left. */
    timeLeft: LAST_LIGHT_SECONDS,
    score: 0,
    ringsPassed: 0,
    nextRing: 0,
    elapsed: 0,
    /** Feet per minute, for the VSI and the landing check. */
    verticalSpeedFpm: 0,
    stalled: false,
    landed: false,
    crashed: null,
    /** The last ring's name, for the flash message. */
    lastRingName: '',
    windKt: 0,
  };
  let windTimer = 0;

  function reset() {
    state.s = 0;
    state.xM = 0;
    state.altFt = 800;
    state.speedKt = 92;
    state.pitchDeg = 0;
    state.bankDeg = 0;
    state.headingDeg = 0;
    state.throttle = 0.62;
    state.fuel = PLANE.fuelStart;
    state.timeLeft = LAST_LIGHT_SECONDS;
    state.score = 0;
    state.ringsPassed = 0;
    state.nextRing = 0;
    state.elapsed = 0;
    state.verticalSpeedFpm = 0;
    state.stalled = false;
    state.landed = false;
    state.crashed = null;
    state.lastRingName = '';
    state.windKt = 0;
    windTimer = 0;
  }

  /**
   * One fixed step. `stick` is { pitch: -1..1, roll: -1..1, throttle: -1..1 } where
   * pitch +1 pulls up, roll +1 banks right, throttle +1 opens up. Returns event flags.
   */
  function step(dt, stick) {
    if (state.landed || state.crashed) return 0;
    let events = 0;
    state.elapsed += dt;
    state.timeLeft = Math.max(0, state.timeLeft - dt);

    // The wind re-rolls every few seconds; it pushes the nose sideways.
    windTimer -= dt;
    if (windTimer <= 0) {
      state.windKt = windKtAt(state.elapsed, random);
      windTimer = 3 + random() * 3;
    }

    // Throttle: the engine answers slowly, and burns fuel doing it.
    state.throttle = Math.min(1, Math.max(0, state.throttle + stick.throttle * dt * 1.4));
    const hasFuel = state.fuel > 0;
    if (hasFuel) {
      state.fuel = Math.max(0, state.fuel - PLANE.fuelBurnFull * (0.25 + 0.75 * state.throttle) * dt);
      if (state.fuel === 0) events |= EVENT_FUEL_EMPTY;
    }
    const power = hasFuel ? state.throttle : 0;
    const targetKt = power * PLANE.maxKt;
    state.speedKt += (targetKt - state.speedKt) * PLANE.throttleResponse * dt;
    // Drag grows with the square of speed; level flight settles below full power.
    state.speedKt -= state.speedKt * state.speedKt * 0.00012 * dt;

    // Stick: pitch and bank ease toward their targets, never snap.
    const pitchTarget = stick.pitch * PLANE.pitchMax;
    state.pitchDeg += (pitchTarget - state.pitchDeg) * Math.min(1, 3.2 * dt);
    const bankTarget = stick.roll * PLANE.bankMax;
    state.bankDeg += (bankTarget - state.bankDeg) * Math.min(1, 3.0 * dt);

    // Stall: below flying speed the wing gives up, the nose drops and the ground rushes.
    state.stalled = state.speedKt < PLANE.stallKt;
    if (state.stalled) {
      state.pitchDeg = Math.min(state.pitchDeg, -6);
      events |= EVENT_STALL;
    }

    // Turn: bank turns the nose, the nose moves the plane sideways, wind pushes it too.
    const turnRate = (9.81 * Math.tan((state.bankDeg * Math.PI) / 180)) / (state.speedKt * KT_TO_MS);
    state.headingDeg += (turnRate * 180) / Math.PI * dt;
    state.headingDeg = Math.max(-45, Math.min(45, state.headingDeg));
    const forwardMs = state.speedKt * KT_TO_MS;
    state.s += forwardMs * Math.cos((state.headingDeg * Math.PI) / 180) * dt;
    state.xM += forwardMs * Math.sin((state.headingDeg * Math.PI) / 180) * dt;
    state.xM += state.windKt * KT_TO_MS * 0.35 * dt;
    state.xM = Math.max(-COURSE.corridorHalfWidthM, Math.min(COURSE.corridorHalfWidthM, state.xM));

    // Climb: the wing trades speed for height; a steep pull at low speed bleeds both.
    const climbMs = forwardMs * Math.sin((state.pitchDeg * Math.PI) / 180);
    const liftFactor = Math.min(1, Math.max(0.25, state.speedKt / 90));
    state.verticalSpeedFpm = climbMs * liftFactor * M_TO_FT * 60;
    state.altFt += state.verticalSpeedFpm * dt / 60;
    if (state.stalled) state.altFt -= 260 * dt;

    // Rings: crossing the ring's line inside its circle scores, with more last light.
    if (state.nextRing < RINGS.length) {
      const ring = RINGS[state.nextRing];
      const prevS = state.s - forwardMs * dt;
      if (prevS < ring.s && state.s >= ring.s) {
        const altOk = Math.abs(state.altFt - ring.altFt) < 120;
        const latOk = Math.abs(state.xM - ring.xM) < ring.radiusM + 25;
        if (altOk && latOk) {
          state.ringsPassed += 1;
          state.nextRing += 1;
          state.score += SCORE.ring;
          state.timeLeft = Math.min(LAST_LIGHT_SECONDS, state.timeLeft + SCORE.ringTimeBonus);
          state.lastRingName = ring.name;
          events |= EVENT_RING;
        } else {
          // Missed: the ring stays behind, the run goes on without its points.
          state.nextRing += 1;
        }
      }
    }

    // The strip: a landing needs the centreline, the right height, a gentle sink and a
    // speed the short strip forgives. Anything else at strip height is a crash.
    if (state.s >= strip.startM && state.s <= strip.endM + 400) {
      const onStrip = state.s >= strip.startM && state.s <= strip.endM;
      if (onStrip && state.altFt <= strip.elevationFt + 20 && state.altFt >= strip.elevationFt - 6) {
        const centred = Math.abs(state.xM) < strip.halfWidthM + 8;
        const gentle = state.verticalSpeedFpm > -800;
        const speedOk = state.speedKt >= PLANE.landMinKt && state.speedKt <= PLANE.landMaxKt;
        if (centred && gentle && speedOk) {
          state.landed = true;
          state.altFt = strip.elevationFt;
          state.score += SCORE.landing;
          state.score += Math.round(state.fuel * SCORE.fuelPerPercent);
          state.score += Math.round(state.timeLeft * SCORE.timePerSecond);
          if (isGoldenHour(state.timeLeft)) state.score += SCORE.goldenHour;
          events |= EVENT_LANDED;
          return events;
        }
        if (state.altFt <= strip.elevationFt) {
          state.crashed = CRASH_RUNWAY;
          events |= EVENT_CRASHED;
          return events;
        }
      }
    }

    // The ground and the sea: below the terrain under the plane is a crash, whatever it was.
    const groundHereFt = terrainHeightAt(state.s, state.xM);
    if (state.altFt <= groundHereFt) {
      state.altFt = groundHereFt;
      state.crashed = groundHereFt <= 1 ? CRASH_SEA : CRASH_TERRAIN;
      events |= EVENT_CRASHED;
      return events;
    }
    // Past the strip with nowhere to land: the sea takes the plane.
    if (state.s > strip.endM + 400) {
      state.crashed = CRASH_SEA;
      events |= EVENT_CRASHED;
      return events;
    }
    return events;
  }

  reset();
  return { state, reset, step };
}
