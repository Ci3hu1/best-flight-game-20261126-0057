// Boot and the one loop: input is read every frame, the flight advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between five screens: title, play, paused, landed and game over.
// The engine hum, the ring chime and the touchdown thud are synthesised; M mutes.
//
// ?seed=N fixes the course dressing. ?shot=cover|title|approach|landed (with &seed=N)
// stages that scene instead of running the loop, paints it twice and sets
// window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { courseFeatures } from './course.js';
import { createFlight, EVENT_CRASHED, EVENT_FUEL_EMPTY, EVENT_LANDED, EVENT_RING, EVENT_STALL } from './flight.js';
import { createInput, ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_RESTART } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_LANDED, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createShotFlight, stageShot, titleVistaState } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const features = courseFeatures(random);
const flight = createFlight(createRandom(seed ^ 0x5f3759df));
const renderer = createRenderer(canvas, features);
const audio = createAudio();
/** One shared vista object for the title backdrop; assigned, never mutated. */
const TITLE_VISTA = titleVistaState();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const shotFlight = createShotFlight(seed);
  const scene = stageShot(name, shotFlight, seed);
  let painted = 0;
  function paint() {
    renderer.draw(shotFlight.state, scene.screen, scene.best, { timeSec: 12.5, flash: null });
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let flash = null;
  let stallBeepAt = 0;

  // Screen readers (and anyone watching the page's text) hear the screen changes.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    flight.reset();
    accumulator = 0;
    flash = null;
    screen = SCREEN_PLAY;
    audio.start();
    announce('Flying. Four rings, then the strip on Pulau Senja before last light.');
  }

  function endGame(landed) {
    screen = landed ? SCREEN_LANDED : SCREEN_OVER;
    if (flight.state.score > best) {
      best = flight.state.score;
      saveBest(best);
    }
    announce(landed
      ? `Landed on Pulau Senja. Score ${flight.state.score}. Best ${best}.`
      : `Down. Score ${flight.state.score}. Best ${best}.`);
  }

  function handleActions(now) {
    const actions = input.takeActions();
    if (actions & ACTION_MUTE) {
      const muted = audio.toggleMute();
      announce(muted ? 'Sound off.' : 'Sound on.');
    }
    if (actions & ACTION_CONFIRM) {
      audio.start();
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER || screen === SCREEN_LANDED) startGame();
    }
    if (actions & ACTION_RESTART && screen !== SCREEN_TITLE) startGame();
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        announce('Flying.');
      }
    }
    return now;
  }

  function step(now) {
    const events = flight.step(STEP, input.stick());
    if (events & EVENT_RING) {
      audio.ring();
      flash = { text: `RING ${flight.state.lastRingName.toUpperCase()} — +500 · +10s LAST LIGHT`, until: now / 1000 + 2, color: '#37f2c8' };
      announce(`Ring ${flight.state.lastRingName}. ${flight.state.ringsPassed} of 4.`);
    }
    if (events & EVENT_FUEL_EMPTY) {
      flash = { text: 'FUEL EMPTY — GLIDING', until: now / 1000 + 2.5, color: '#ff5a4e' };
      announce('Fuel empty. Gliding.');
    }
    if (events & EVENT_STALL) {
      if (now - stallBeepAt > 700) {
        audio.stallBeep();
        stallBeepAt = now;
      }
    }
    if (events & EVENT_LANDED) {
      audio.land();
      endGame(true);
    } else if (events & EVENT_CRASHED) {
      audio.crash();
      endGame(false);
    }
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions(now);
    if (screen === SCREEN_TITLE) {
      // The title screen's backdrop: the attract-mode vista over the island
      // (terraces, Merapi, low sun), not the empty sea start.
      Object.assign(flight.state, TITLE_VISTA);
    } else if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        step(now);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    audio.update(flight.state);
    renderer.draw(flight.state, screen, best, { timeSec: now / 1000, flash });
  }

  // Leaving the tab pauses a running game rather than letting the light run out unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Senja Run. Press Space or click to fly.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
