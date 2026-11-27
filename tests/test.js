// Tests for Senja Run. Run: node --test tests/
// Pure game logic (course, flight rules, autopilot, staging) runs in Node with no DOM;
// the entry program (main.ts) is tested end to end once screenshots exist.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, rmSync, statSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { COURSE, RINGS, SCORE } from '../game/src/config.js';
import { courseFeatures, courseRings, runway, sunHeight, terrainHeightAt, terrainHeightFt } from '../game/src/course.js';
import { createFlight, CRASH_RUNWAY, CRASH_SEA, CRASH_TERRAIN, EVENT_CRASHED, EVENT_LANDED, EVENT_RING } from '../game/src/flight.js';
import { autopilotStick, flyCourse } from '../game/src/autopilot.js';
import { createRandom } from '../game/src/random.js';
import { stageShot } from '../game/src/shots.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const STEP = 1 / 60;

function flightWith(seed = 7) {
  return createFlight(createRandom(seed));
}

test('course: rings are in course order and the strip sits past the last ring', () => {
  const rings = courseRings();
  assert.equal(rings.length, 4);
  for (let i = 1; i < rings.length; i += 1) assert.ok(rings[i].s > rings[i - 1].s);
  assert.ok(runway().startM > rings[3].s);
  assert.equal(runway().elevationFt, 120);
  assert.deepEqual(rings.map((r) => r.id), ['tanjung', 'sawah', 'merapi', 'mercusuar']);
});

test('course: Merapi peaks at 4200 ft off the centreline and the strip is 120 ft', () => {
  assert.equal(terrainHeightAt(5600, 350), 4200);
  assert.ok(terrainHeightFt(5600) < 2000, `centreline at the cone ${terrainHeightFt(5600)}`);
  assert.equal(terrainHeightFt(8600), 120);
  assert.equal(terrainHeightFt(9000), 120);
  assert.equal(terrainHeightFt(1000), 0);
  // The cone falls away sideways from its own centreline.
  assert.ok(terrainHeightAt(5600, 1250) < terrainHeightAt(5600, 350));
  assert.equal(terrainHeightAt(5600, 350), 4200);
});

test('course: the sun sets exactly with the last-light clock', () => {
  assert.equal(sunHeight(170), 1);
  assert.equal(sunHeight(0), 0);
  assert.ok(sunHeight(85) > 0.4 && sunHeight(85) < 0.6);
});

test('course: features place boats, a village, a lighthouse and terraces', () => {
  const f = courseFeatures(createRandom(7));
  assert.equal(f.boats.length, 11);
  assert.equal(f.village.houses, 14);
  assert.equal(f.lighthouse.s, 7850);
  assert.equal(f.terraces.steps, 7);
  assert.equal(f.volcano.name, 'Gunung Merapi');
});

test('flight: a fresh flight starts over the sea, on speed, with full fuel', () => {
  const f = flightWith();
  assert.equal(f.state.s, 0);
  assert.equal(f.state.altFt, 800);
  assert.equal(f.state.speedKt, 92);
  assert.equal(f.state.fuel, 100);
  assert.equal(f.state.timeLeft, 170);
  assert.equal(f.state.nextRing, 0);
});

test('flight: full throttle speeds the plane up, idle slows it down', () => {
  const fast = flightWith();
  for (let i = 0; i < 600; i += 1) fast.step(STEP, { pitch: 0, roll: 0, throttle: 1 });
  const slow = flightWith();
  for (let i = 0; i < 600; i += 1) slow.step(STEP, { pitch: 0, roll: 0, throttle: -1 });
  assert.ok(fast.state.speedKt > 92, `fast ${fast.state.speedKt}`);
  assert.ok(slow.state.speedKt < 92, `slow ${slow.state.speedKt}`);
  assert.ok(fast.state.speedKt > slow.state.speedKt + 40);
});

test('flight: pulling up climbs, pushing down descends', () => {
  const up = flightWith();
  for (let i = 0; i < 300; i += 1) up.step(STEP, { pitch: 1, roll: 0, throttle: 0.4 });
  const down = flightWith();
  for (let i = 0; i < 300; i += 1) down.step(STEP, { pitch: -1, roll: 0, throttle: 0.4 });
  assert.ok(up.state.altFt > 800, `up ${up.state.altFt}`);
  assert.ok(down.state.altFt < 800, `down ${down.state.altFt}`);
});

test('flight: banking turns the nose and moves the plane sideways', () => {
  const f = flightWith();
  for (let i = 0; i < 600; i += 1) f.step(STEP, { pitch: 0, roll: 1, throttle: 0.3 });
  assert.ok(f.state.headingDeg > 5, `heading ${f.state.headingDeg}`);
  assert.ok(f.state.xM > 50, `x ${f.state.xM}`);
});

test('flight: below flying speed the wing stalls and the nose drops', () => {
  const f = flightWith();
  f.state.speedKt = 50;
  f.state.throttle = 0;
  const before = f.state.altFt;
  for (let i = 0; i < 120; i += 1) f.step(STEP, { pitch: 1, roll: 0, throttle: -1 });
  assert.ok(f.state.stalled);
  assert.ok(f.state.altFt < before);
  assert.ok(f.state.pitchDeg <= -5);
});

test('flight: fuel burns with the throttle and empty fuel glides', () => {
  const f = flightWith();
  f.state.fuel = 2;
  for (let i = 0; i < 1200; i += 1) f.step(STEP, { pitch: 0, roll: 0, throttle: 1 });
  assert.equal(f.state.fuel, 0);
  assert.ok(f.state.speedKt < 92);
});

test('flight: flying through a ring scores it and buys last light', () => {
  const f = flightWith();
  // Teleport onto the first ring's line, on altitude and centreline.
  f.state.s = RINGS[0].s - 30;
  f.state.altFt = RINGS[0].altFt;
  f.state.xM = RINGS[0].xM;
  f.state.timeLeft = 100;
  let events = 0;
  for (let i = 0; i < 120 && !(events & EVENT_RING); i += 1) {
    events = f.step(STEP, { pitch: 0, roll: 0, throttle: 0 });
  }
  assert.ok(events & EVENT_RING, 'ring event fired');
  assert.equal(f.state.ringsPassed, 1);
  assert.equal(f.state.score, SCORE.ring);
  assert.ok(f.state.timeLeft > 100 && f.state.timeLeft <= 110, `timeLeft ${f.state.timeLeft}`);
  assert.equal(f.state.lastRingName, 'Tanjung');
});

test('flight: missing a ring skips it without points', () => {
  const f = flightWith();
  f.state.s = RINGS[0].s - 30;
  f.state.altFt = RINGS[0].altFt + 400;
  f.state.xM = RINGS[0].xM;
  for (let i = 0; i < 120; i += 1) f.step(STEP, { pitch: 0, roll: 0, throttle: 0 });
  assert.equal(f.state.ringsPassed, 0);
  assert.equal(f.state.nextRing, 1);
  assert.equal(f.state.score, 0);
});

test('flight: terrain is a crash and the sea is a crash', () => {
  const mountain = flightWith();
  mountain.state.s = 5600;
  mountain.state.altFt = 2400;
  mountain.state.pitchDeg = -14;
  let events = 0;
  for (let i = 0; i < 600 && !(events & EVENT_CRASHED); i += 1) {
    events = mountain.step(STEP, { pitch: -1, roll: 0, throttle: 0 });
  }
  assert.ok(events & EVENT_CRASHED);
  assert.equal(mountain.state.crashed, CRASH_TERRAIN);
  const sea = flightWith();
  sea.state.altFt = 30;
  sea.state.pitchDeg = -14;
  events = 0;
  for (let i = 0; i < 300 && !(events & EVENT_CRASHED); i += 1) {
    events = sea.step(STEP, { pitch: -1, roll: 0, throttle: 0 });
  }
  assert.ok(events & EVENT_CRASHED);
  assert.equal(sea.state.crashed, CRASH_SEA);
});

test('flight: a hot, fast arrival on the strip is a crash, not a landing', () => {
  const f = flightWith();
  f.state.s = 8550;
  f.state.xM = 0;
  f.state.altFt = 200;
  f.state.speedKt = 130;
  f.state.verticalSpeedFpm = -200;
  let events = 0;
  for (let i = 0; i < 600 && !(events & (EVENT_LANDED | EVENT_CRASHED)); i += 1) {
    // Steep and fast onto the strip: the sink rate alone refuses the landing.
    events = f.step(STEP, { pitch: -1, roll: 0, throttle: 1 });
  }
  assert.ok(events & EVENT_CRASHED, 'too fast to land');
  assert.equal(f.state.crashed, CRASH_RUNWAY);
});

test('autopilot: the full course is flyable — it rings and lands with a score', () => {
  const f = flightWith();
  const events = flyCourse(f, 600, STEP);
  assert.ok(f.state.landed, `landed=${f.state.landed} crashed=${f.state.crashed} s=${Math.round(f.state.s)} alt=${Math.round(f.state.altFt)} rings=${f.state.ringsPassed}`);
  assert.ok(f.state.ringsPassed >= 3, `rings ${f.state.ringsPassed}`);
  assert.ok(f.state.score > SCORE.landing, `score ${f.state.score}`);
  assert.ok(events & EVENT_LANDED);
});

test('shots: the cover scene is deterministic for a fixed seed', () => {
  const a = flightWith();
  const b = flightWith();
  stageShot('cover', a, 7);
  stageShot('cover', b, 7);
  assert.equal(a.state.s, b.state.s);
  assert.equal(a.state.altFt, b.state.altFt);
  assert.equal(a.state.ringsPassed, b.state.ringsPassed);
  assert.ok(a.state.s > 3000, `cover s=${Math.round(a.state.s)}`);
});

test('shots: the title scene stages the island vista, not the sea start', () => {
  const titled = flightWith();
  const scene = stageShot('title', titled, 7);
  assert.equal(scene.screen, 'title');
  assert.ok(titled.state.s > 2000, `vista s=${Math.round(titled.state.s)}`);
  assert.ok(titled.state.altFt > 1000, `vista alt=${Math.round(titled.state.altFt)}`);
  assert.ok(titled.state.timeLeft > 0 && titled.state.timeLeft < 170, `vista light=${titled.state.timeLeft}`);
});

test('shots: the landed scene ends on the strip, the title scene on the title screen', () => {
  const landed = flightWith();
  const scene = stageShot('landed', landed, 7);
  assert.equal(scene.screen, 'landed');
  assert.ok(landed.state.landed);
  const titled = flightWith();
  assert.equal(stageShot('title', titled, 7).screen, 'title');
});

test('main.ts: the entry program copies game + screenshots and writes a dossier', () => {
  const shots = readdirSync(join(ROOT, 'screenshots')).filter((n) => /\.(jpg|png)$/i.test(n));
  assert.ok(shots.length >= 3, `need 3+ screenshots, have ${shots.length}`);
  const out = join(ROOT, '.test-out');
  rmSync(out, { recursive: true, force: true });
  const run = spawnSync('node', ['main.ts'], {
    cwd: ROOT,
    env: { ...process.env, MAKEFUN_OUTPUT_DIR: out },
    encoding: 'utf8',
  });
  assert.equal(run.status, 0, run.stderr);
  assert.ok(existsSync(join(out, 'game', 'index.html')));
  assert.ok(existsSync(join(out, 'screenshots', shots[0])));
  const dossierText = readFileSync(join(out, 'dossier.json'), 'utf8');
  assert.ok(dossierText.length > 1000, `dossier ${dossierText.length} bytes`);
  const dossier = JSON.parse(dossierText);
  assert.equal(dossier.schema, 'makefun/dossier/v1');
  const gameFiles = readdirSync(join(out, 'game'));
  assert.ok(gameFiles.includes('index.html'));
  rmSync(out, { recursive: true, force: true });
});

test('repo: no network references in the game files', () => {
  const files = [];
  (function walk(dir) {
    for (const name of readdirSync(dir)) {
      const p = join(dir, name);
      if (statSync(p).isDirectory()) walk(p);
      else files.push(p);
    }
  })(join(ROOT, 'game'));
  for (const file of files) {
    const text = readFileSync(file, 'utf8');
    assert.ok(!/https?:\/\//.test(text), `${file} holds a network URL`);
    assert.ok(!/src="http/.test(text), `${file} loads over the network`);
  }
});
