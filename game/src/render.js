// Drawing only: the flight state and the current screen in, pixels out. A 1280x720
// logical field scaled to the window. The world is drawn in a chase view: the sky and sea
// meet at a horizon that pitches and rolls with the plane, the island is ground slices
// projected toward the pilot, and the rings, the strip and the instruments are drawn over
// it. Text that holds a number is rebuilt only when the number changes, so a frame
// allocates nothing after boot.
import { COURSE, FIELD, LAST_LIGHT_SECONDS, MERAPI, PALETTE, RINGS } from './config.js';
import { courseRings, runway, sunHeight, terrainHeightAt, terrainHeightFt } from './course.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';
export const SCREEN_LANDED = 'landed';

/** Perspective focal length, in pixels: screen offset = world offset * F / distance. */
const F = 950;
/** Vertical focal length, px per foot at one metre: F / feet-per-metre. */
const FV = 290;
/** How far ahead the ground is drawn, in metres. */
const DRAW_AHEAD_M = 3400;
/** Lateral half-width of the drawn ground, in metres. */
const GROUND_HALF_M = 1700;

function clamp(v, lo, hi) {
  return Math.min(hi, Math.max(lo, v));
}

/** Mix two hex colours by t (0 = a, 1 = b). */
function mixHex(a, b, t) {
  const pa = parseInt(a.slice(1), 16);
  const pb = parseInt(b.slice(1), 16);
  const r = Math.round(((pa >> 16) & 255) + (((pb >> 16) & 255) - ((pa >> 16) & 255)) * t);
  const g = Math.round(((pa >> 8) & 255) + (((pb >> 8) & 255) - ((pa >> 8) & 255)) * t);
  const bl = Math.round((pa & 255) + ((pb & 255) - (pa & 255)) * t);
  return `rgb(${r},${g},${bl})`;
}

function cachedLabel(prefix) {
  let value = null;
  let text = '';
  return function label(next) {
    if (next !== value) {
      value = next;
      text = prefix + next;
    }
    return text;
  };
}

export function createRenderer(canvas, features) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };
  const rings = courseRings();
  const strip = runway();
  const altLabel = cachedLabel('ALT ');
  const spdLabel = cachedLabel('SPD ');
  const hdgLabel = cachedLabel('HDG ');
  const ringsLabel = cachedLabel('RINGS ');
  const scoreLabel = cachedLabel('SCORE ');
  const fuelLabel = cachedLabel('FUEL ');
  const thrLabel = cachedLabel('THR ');

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = size + (weight || '');
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  /** Project a world point (distance ahead z, lateral xM, height yFt) to screen pixels. */
  function project(state, horizonY, z, xM, yFt) {
    const zz = Math.max(40, z);
    return {
      x: FIELD.width / 2 + (xM - state.xM) * F / zz,
      y: horizonY + (state.altFt - yFt) * FV / zz,
    };
  }

  function groundColor(s, hFt, z) {
    let base;
    if (hFt < 40 && s < 2600) base = PALETTE.sand;
    else if (hFt < 900) base = '#2c4a26';
    else if (hFt < 1800) base = '#24361f';
    else if (hFt < 3600) base = PALETTE.terrainRock;
    else base = '#cbb8d8';
    // Distance haze pulls far ground toward the horizon colour, hard: the far coast
    // melts into the dusk instead of striping the sea.
    return mixHex(base, PALETTE.skyHorizon, clamp(z / DRAW_AHEAD_M, 0, 1) * 0.78);
  }

  function drawSky(state, horizonY, timeSec) {
    const sun = sunHeight(state.timeLeft);
    const grad = context.createLinearGradient(0, 0, 0, horizonY + 40);
    grad.addColorStop(0, PALETTE.skyTop);
    grad.addColorStop(0.55, PALETTE.skyMid);
    grad.addColorStop(1, PALETTE.skyHorizon);
    context.fillStyle = grad;
    context.fillRect(0, 0, FIELD.width, horizonY + 40);
    // Stars come out as the sun goes down.
    const starAlpha = clamp(1 - sun * 1.6, 0, 0.85);
    if (starAlpha > 0.03) {
      context.fillStyle = `rgba(245,240,255,${starAlpha})`;
      for (let i = 0; i < 70; i += 1) {
        const sx = (i * 173.3 + 40) % FIELD.width;
        const sy = ((i * 97.7 + 20) % Math.max(60, horizonY - 60));
        const tw = 0.5 + 0.5 * Math.sin(timeSec * 2 + i);
        context.globalAlpha = starAlpha * tw;
        context.fillRect(sx, sy, 2, 2);
      }
      context.globalAlpha = 1;
    }
    // The sun, sinking with the last-light clock, low over the sea.
    const sunX = FIELD.width * 0.68;
    const sunY = horizonY - 26 - sun * 150;
    const glow = context.createRadialGradient(sunX, sunY, 4, sunX, sunY, 150);
    glow.addColorStop(0, PALETTE.sunCore);
    glow.addColorStop(0.25, PALETTE.sunGlow);
    glow.addColorStop(1, 'rgba(255,122,47,0)');
    context.fillStyle = glow;
    context.fillRect(sunX - 150, sunY - 150, 300, 300);
    context.fillStyle = PALETTE.sunCore;
    context.beginPath();
    context.arc(sunX, sunY, 26, 0, Math.PI * 2);
    context.fill();
  }

  function drawSea(state, horizonY, timeSec) {
    const grad = context.createLinearGradient(0, horizonY, 0, FIELD.height);
    grad.addColorStop(0, '#3a2358');
    grad.addColorStop(0.35, PALETTE.seaDeep);
    grad.addColorStop(1, '#0a0618');
    context.fillStyle = grad;
    context.fillRect(0, horizonY, FIELD.width, FIELD.height - horizonY);
    // Sun glitter: a shimmering path under the sun, sparse and uneven like real water.
    const sunX = FIELD.width * 0.68;
    context.fillStyle = PALETTE.seaGlitter;
    for (let i = 0; i < 26; i += 1) {
      const yy = horizonY + 10 + i * ((FIELD.height - horizonY) / 26);
      const seed = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const spread = (10 + (yy - horizonY) * 0.4) * (0.4 + frac * 0.8);
      const xx = sunX + Math.sin(i * 12.9898 + timeSec * 1.7) * spread * 0.7;
      context.globalAlpha = clamp(0.28 - i * 0.008, 0.04, 0.28) * (0.5 + frac * 0.5);
      context.fillRect(xx - spread / 2, yy, spread, 2);
    }
    context.globalAlpha = 1;
  }

  function drawFarRidge(state, horizonY) {
    // The island's hazy silhouette on the horizon, for depth behind the near ground.
    const farS = state.s + DRAW_AHEAD_M;
    context.beginPath();
    context.moveTo(0, horizonY + 2);
    for (let xM = -GROUND_HALF_M; xM <= GROUND_HALF_M; xM += 200) {
      const h = terrainHeightAt(farS, xM);
      const p = project(state, horizonY, DRAW_AHEAD_M, xM, h);
      context.lineTo(p.x, Math.min(horizonY + 2, p.y));
    }
    context.lineTo(FIELD.width, horizonY + 2);
    context.closePath();
    context.fillStyle = mixHex(PALETTE.terrainFar, PALETTE.skyHorizon, 0.45);
    context.fill();
  }

  function drawGround(state, horizonY) {
    // Ground in slices, far to near, so nearer ground paints over farther.
    const zs = [];
    for (let z = 300; z <= DRAW_AHEAD_M; z += 170) zs.push(z);
    for (let z = 120; z < 300; z += 45) zs.push(z);
    zs.sort((a, b) => b - a);
    const xs = [-GROUND_HALF_M, -850, 0, 850, GROUND_HALF_M];
    for (const z of zs) {
      const sFar = state.s + z + 90;
      const sNear = state.s + z;
      const hFar = terrainHeightFt(sFar);
      const hNear = terrainHeightFt(sNear);
      if (hFar <= 2 && hNear <= 2) continue;
      const top = xs.map((xM) => project(state, horizonY, z + 90, xM, terrainHeightAt(sFar, xM)));
      const bot = xs.map((xM) => project(state, horizonY, z, xM, terrainHeightAt(sNear, xM)));
      context.beginPath();
      context.moveTo(top[0].x, clamp(top[0].y, -40, FIELD.height + 40));
      for (let i = 1; i < top.length; i += 1) context.lineTo(top[i].x, clamp(top[i].y, -40, FIELD.height + 40));
      for (let i = bot.length - 1; i >= 0; i -= 1) context.lineTo(bot[i].x, clamp(bot[i].y, -40, FIELD.height + 40));
      context.closePath();
      context.fillStyle = groundColor(sFar, hFar, z);
      context.fill();
      // A lighter line along the slice's far edge, near ground only: far slices melt
      // into the haze instead of striping the horizon.
      if (z <= 1800) {
        context.strokeStyle = mixHex(groundColor(sFar, hFar, z), PALETTE.skyHorizon, 0.3);
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(top[0].x, clamp(top[0].y, -40, FIELD.height + 40));
        for (let i = 1; i < top.length; i += 1) context.lineTo(top[i].x, clamp(top[i].y, -40, FIELD.height + 40));
        context.stroke();
      }
    }
  }

  function drawVolcanoSmoke(state, horizonY, timeSec) {
    // No drawn cone: the ground slices already raise Merapi's flank. Only its smoke
    // shows, rising from the projected peak when the peak is anywhere near the frame.
    const dz = MERAPI.s - state.s;
    if (dz < 100 || dz > DRAW_AHEAD_M) return;
    const peak = project(state, horizonY, dz, MERAPI.xM, MERAPI.peakFt);
    if (peak.y < -120 || peak.y > FIELD.height + 40) return;
    for (let i = 0; i < 9; i += 1) {
      const age = (timeSec * 0.35 + i * 0.37) % 1;
      const px = peak.x + Math.sin(i * 7.3) * 14 + age * 46;
      const py = peak.y - age * 90 - i * 2;
      const pr = 8 + age * 26;
      context.fillStyle = `rgba(214,196,214,${0.5 * (1 - age)})`;
      context.beginPath();
      context.arc(px, py, pr, 0, Math.PI * 2);
      context.fill();
    }
  }

  function drawTerraces(state, horizonY) {
    // Rice terraces: stepped contour lines on the hillside the second ring crosses.
    const dz = 4000 - state.s;
    if (dz < 150 || dz > 2600) return;
    const h = terrainHeightFt(4000);
    for (let step = 0; step < 7; step += 1) {
      const yFt = h - 40 - step * 90;
      const left = project(state, horizonY, dz, -700, yFt);
      const right = project(state, horizonY, dz, 700, yFt);
      context.strokeStyle = PALETTE.terrace;
      context.lineWidth = Math.max(1, 2 - step * 0.2);
      context.globalAlpha = 0.6;
      context.beginPath();
      context.moveTo(left.x, left.y);
      context.quadraticCurveTo(FIELD.width / 2, left.y - 8, right.x, right.y);
      context.stroke();
    }
    context.globalAlpha = 1;
  }

  function drawVillageAndLighthouse(state, horizonY, timeSec) {
    // Fishing village: warm-lit houses on the shore the fourth ring crosses.
    const dzV = 7450 - state.s;
    if (dzV > 300 && dzV < 2600) {
      const h = terrainHeightFt(7450);
      for (let i = 0; i < 14; i += 1) {
        const xM = -420 + ((i * 197) % 840);
        const p = project(state, horizonY, dzV, xM, h + 12);
        const w = Math.max(2, (26 * F) / dzV / 8);
        context.fillStyle = '#1c1426';
        context.fillRect(p.x - w / 2, p.y - w * 0.8, w, w * 0.8);
        context.fillStyle = PALETTE.villageLight;
        context.fillRect(p.x - 1, p.y - w * 0.55, 2.5, 2.5);
      }
    }
    // The lighthouse on the point, its beam sweeping the dusk.
    const dzL = 7850 - state.s;
    if (dzL > 200 && dzL < 2800) {
      const base = project(state, horizonY, dzL, -180, terrainHeightFt(7850));
      const top = project(state, horizonY, dzL, -180, terrainHeightFt(7850) + 130);
      const w = Math.max(2, (14 * F) / dzL);
      context.fillStyle = '#e8ddcf';
      context.fillRect(top.x - w / 2, top.y, w, base.y - top.y);
      context.fillStyle = '#c33';
      context.fillRect(top.x - w / 2, top.y + (base.y - top.y) * 0.4, w, (base.y - top.y) * 0.2);
      context.fillStyle = PALETTE.villageLight;
      context.beginPath();
      context.arc(top.x, top.y, Math.max(2, w * 0.7), 0, Math.PI * 2);
      context.fill();
      // Rotating beam.
      const ang = timeSec * 0.9;
      const beamLen = 320;
      context.save();
      context.translate(top.x, top.y);
      context.rotate(ang);
      const beam = context.createLinearGradient(0, 0, beamLen, 0);
      beam.addColorStop(0, 'rgba(255,202,106,0.5)');
      beam.addColorStop(1, 'rgba(255,202,106,0)');
      context.fillStyle = beam;
      context.beginPath();
      context.moveTo(0, 0);
      context.lineTo(beamLen, -16);
      context.lineTo(beamLen, 16);
      context.closePath();
      context.fill();
      context.restore();
    }
  }

  function drawBoats(state, horizonY, timeSec) {
    for (const boat of features.boats) {
      const dz = boat.s - state.s;
      if (dz < 60 || dz > 2800) continue;
      const p = project(state, horizonY, dz, boat.xM, 4);
      const w = Math.max(3, (16 * F) / dz * boat.scale);
      context.fillStyle = '#120d20';
      context.beginPath();
      context.moveTo(p.x - w / 2, p.y);
      context.lineTo(p.x + w / 2, p.y);
      context.lineTo(p.x + w * 0.32, p.y + w * 0.32);
      context.lineTo(p.x - w * 0.32, p.y + w * 0.32);
      context.closePath();
      context.fill();
      // Wake and a lamp: the boats are heading home as the light goes.
      context.strokeStyle = 'rgba(245,240,255,0.35)';
      context.lineWidth = 1;
      context.beginPath();
      context.moveTo(p.x - w / 2, p.y + w * 0.32);
      context.lineTo(p.x - w, p.y + w * 0.6);
      context.stroke();
      context.fillStyle = PALETTE.villageLight;
      context.fillRect(p.x - 1, p.y - w * 0.45, 2, 2);
    }
  }

  function drawRings(state, horizonY) {
    // Far to near, so the nearest ring paints over the rest.
    const ahead = rings.filter((r) => r.s - state.s > 30 && r.s - state.s < 2600);
    ahead.sort((a, b) => b.s - a.s);
    for (const ring of ahead) {
      const dz = ring.s - state.s;
      const c = project(state, horizonY, dz, ring.xM, ring.altFt);
      const rx = (ring.radiusM * F) / dz;
      const ry = rx * 0.82;
      if (rx < 4) continue;
      const passed = rings.indexOf(ring) < state.nextRing;
      context.save();
      context.strokeStyle = passed ? 'rgba(120,120,130,0.5)' : PALETTE.ring;
      context.lineWidth = Math.max(2, rx * 0.09);
      context.globalAlpha = 0.28;
      context.lineWidth = Math.max(4, rx * 0.2);
      context.beginPath();
      context.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
      context.lineWidth = Math.max(2, rx * 0.07);
      context.beginPath();
      context.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      // The ring's name, lit, so the pilot knows which one it is.
      if (rx > 26) {
        text(ring.name.toUpperCase(), c.x, c.y - ry - 10, Math.max(13, rx * 0.22), PALETTE.ring, 'center', '700');
      }
      context.restore();
    }
  }

  function drawRunway(state, horizonY) {
    const zNear = Math.max(70, strip.startM - state.s);
    const zFar = strip.endM - state.s;
    if (zFar < 60 || zNear > 2600) return;
    const nearL = project(state, horizonY, zNear, -strip.halfWidthM, strip.elevationFt);
    const nearR = project(state, horizonY, zNear, strip.halfWidthM, strip.elevationFt);
    const farL = project(state, horizonY, zFar, -strip.halfWidthM, strip.elevationFt);
    const farR = project(state, horizonY, zFar, strip.halfWidthM, strip.elevationFt);
    context.beginPath();
    context.moveTo(nearL.x, nearL.y);
    context.lineTo(farL.x, farL.y);
    context.lineTo(farR.x, farR.y);
    context.lineTo(nearR.x, nearR.y);
    context.closePath();
    context.fillStyle = PALETTE.runway;
    context.fill();
    // Centreline dashes, laid along the strip.
    context.strokeStyle = '#e8e2d2';
    context.lineWidth = 2;
    for (let d = 0; d < strip.endM - strip.startM; d += 160) {
      const a = project(state, horizonY, Math.max(70, strip.startM + d - state.s), 0, strip.elevationFt);
      const b = project(state, horizonY, Math.max(70, strip.startM + d + 70 - state.s), 0, strip.elevationFt);
      context.beginPath();
      context.moveTo(a.x, a.y);
      context.lineTo(b.x, b.y);
      context.stroke();
    }
    // Edge lights, amber, every 150 m: the strip reads at dusk and after dark.
    for (let d = 0; d <= strip.endM - strip.startM; d += 150) {
      for (const side of [-1, 1]) {
        const p = project(state, horizonY, Math.max(70, strip.startM + d - state.s), side * strip.halfWidthM, strip.elevationFt);
        context.fillStyle = PALETTE.runwayLight;
        context.beginPath();
        context.arc(p.x, p.y, 2.5, 0, Math.PI * 2);
        context.fill();
      }
    }
    // Threshold bars at the near end.
    context.fillStyle = '#f5efe2';
    for (let i = -2; i <= 2; i += 1) {
      const p = project(state, horizonY, zNear, i * 6, strip.elevationFt);
      context.fillRect(p.x - 4, p.y - 1.5, 8, 3);
    }
  }

  function drawPlane(state, timeSec) {
    const cx = FIELD.width / 2;
    const cy = 478 - state.pitchDeg * 1.4;
    const bank = (state.bankDeg * Math.PI) / 180;
    context.save();
    context.translate(cx, cy);
    context.rotate(bank * 0.85);
    // Prop blur, ahead of the nose.
    context.fillStyle = 'rgba(220,220,230,0.10)';
    context.beginPath();
    context.ellipse(0, -118, 22, 40, 0, 0, Math.PI * 2);
    context.fill();
    // Fuselage, seen from behind and above: lit cabin windows down its sides.
    const bodyGrad = context.createLinearGradient(-26, 0, 26, 0);
    bodyGrad.addColorStop(0, '#7a5a3a');
    bodyGrad.addColorStop(0.5, '#e8b25a');
    bodyGrad.addColorStop(1, '#5a3a22');
    context.fillStyle = bodyGrad;
    context.beginPath();
    context.moveTo(-24, 62);
    context.quadraticCurveTo(-30, -40, -16, -108);
    context.quadraticCurveTo(0, -122, 16, -108);
    context.quadraticCurveTo(30, -40, 24, 62);
    context.quadraticCurveTo(0, 74, -24, 62);
    context.fill();
    context.strokeStyle = 'rgba(30,16,8,0.55)';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = PALETTE.instrumentLit;
    for (let i = 0; i < 3; i += 1) {
      const wy = -72 + i * 26;
      context.fillRect(-19, wy, 9, 12);
      context.fillRect(10, wy, 9, 12);
    }
    // High wing, spanning the frame, with nav lights on the tips.
    context.fillStyle = '#c98f3d';
    context.beginPath();
    context.moveTo(-138, -58);
    context.quadraticCurveTo(0, -76, 138, -58);
    context.lineTo(132, -38);
    context.quadraticCurveTo(0, -52, -132, -38);
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(30,16,8,0.45)';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = '#ff5a4e';
    context.beginPath();
    context.arc(-136, -48, 4, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = '#37f2c8';
    context.beginPath();
    context.arc(136, -48, 4, 0, Math.PI * 2);
    context.fill();
    // Tailplane and fin, with the white strobe blinking on the tail.
    context.fillStyle = '#a86f2e';
    context.fillRect(-58, 44, 116, 14);
    context.beginPath();
    context.moveTo(-14, 58);
    context.lineTo(0, 8);
    context.lineTo(14, 58);
    context.closePath();
    context.fillStyle = '#8a5a24';
    context.fill();
    if (Math.floor(timeSec * 1.6) % 2 === 0) {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(0, 66, 3.5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function drawHud(state, timeSec, flash) {
    context.textBaseline = 'top';
    // Top bar: altitude, heading, speed — the three numbers the brief demands.
    text(altLabel(Math.round(state.altFt).toLocaleString('en-US')), 26, 18, 30, PALETTE.text, 'left', '700');
    text('FT', 26, 52, 14, PALETTE.muted, 'left', '700');
    const hdg = ((Math.round(state.headingDeg) % 360) + 360) % 360;
    text(hdgLabel(String(hdg).padStart(3, '0')), FIELD.width / 2, 18, 30, PALETTE.text, 'center', '700');
    text('HDG', FIELD.width / 2, 52, 14, PALETTE.muted, 'center', '700');
    text(spdLabel(Math.round(state.speedKt)), FIELD.width - 26, 18, 30, PALETTE.text, 'right', '700');
    text('KT', FIELD.width - 26, 52, 14, PALETTE.muted, 'right', '700');
    // Second row: rings, last light, score.
    const mins = Math.floor(state.timeLeft / 60);
    const secs = Math.floor(state.timeLeft % 60);
    const clock = `${mins}:${String(secs).padStart(2, '0')}`;
    const clockColor = state.timeLeft < 30 ? PALETTE.warn : PALETTE.amber;
    text(ringsLabel(`${state.ringsPassed}/4`), FIELD.width / 2 - 170, 84, 20, PALETTE.good, 'center', '700');
    text(`LAST LIGHT ${clock}`, FIELD.width / 2 + 60, 84, 20, clockColor, 'center', '700');
    text(scoreLabel(state.score.toLocaleString('en-US')), FIELD.width - 26, 84, 20, PALETTE.text, 'right', '700');
    // Throttle bar, left edge; fuel gauge, right edge.
    context.fillStyle = 'rgba(16,10,34,0.7)';
    context.fillRect(18, 300, 16, 220);
    context.fillStyle = PALETTE.amber;
    context.fillRect(18, 300 + (1 - state.throttle) * 220, 16, state.throttle * 220);
    text(thrLabel(`${Math.round(state.throttle * 100)}%`), 26, 528, 15, PALETTE.amber, 'left', '700');
    context.fillStyle = 'rgba(16,10,34,0.7)';
    context.fillRect(FIELD.width - 34, 300, 16, 220);
    const fuelColor = state.fuel < 20 ? PALETTE.warn : PALETTE.good;
    context.fillStyle = fuelColor;
    context.fillRect(FIELD.width - 34, 300 + (1 - state.fuel / 100) * 220, 16, (state.fuel / 100) * 220);
    text(fuelLabel(`${Math.round(state.fuel)}%`), FIELD.width - 26, 528, 15, fuelColor, 'right', '700');
    // Stall warning, flashing, centre screen.
    if (state.stalled && Math.floor(timeSec * 3) % 2 === 0) {
      text('STALL — PUSH THE NOSE DOWN', FIELD.width / 2, 150, 26, PALETTE.warn, 'center', '800');
    }
    // Flash message: a ring, a landing, a warning — one line, gone in two seconds.
    if (flash && timeSec < flash.until) {
      context.fillStyle = 'rgba(16,10,34,0.65)';
      const w = 460;
      context.fillRect(FIELD.width / 2 - w / 2, 186, w, 44);
      text(flash.text, FIELD.width / 2, 196, 24, flash.color || PALETTE.good, 'center', '800');
    }
  }

  function drawInstrumentPanel(state) {
    const y = 664;
    const panelY = 606;
    context.fillStyle = 'rgba(12,8,26,0.82)';
    context.fillRect(300, panelY, 680, 106);
    context.strokeStyle = PALETTE.amberDim;
    context.lineWidth = 1;
    context.strokeRect(300, panelY, 680, 106);
    // Artificial horizon.
    const ahX = 360;
    const ahY = y - 6;
    context.save();
    context.beginPath();
    context.arc(ahX, ahY, 34, 0, Math.PI * 2);
    context.clip();
    context.translate(ahX, ahY);
    context.rotate((-state.bankDeg * Math.PI) / 180);
    context.translate(0, state.pitchDeg * 1.1);
    context.fillStyle = '#2a4a7a';
    context.fillRect(-40, -40, 80, 40);
    context.fillStyle = '#5a3a22';
    context.fillRect(-40, 0, 80, 40);
    context.fillStyle = '#f5efe2';
    context.fillRect(-40, -1, 80, 2);
    context.restore();
    context.strokeStyle = PALETTE.instrumentLit;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(ahX, ahY, 34, 0, Math.PI * 2);
    context.stroke();
    context.fillStyle = PALETTE.amber;
    context.fillRect(ahX - 16, ahY - 2, 12, 3);
    context.fillRect(ahX + 4, ahY - 2, 12, 3);
    text('ATT', ahX, ahY + 42, 12, PALETTE.muted, 'center', '700');
    // Altimeter dial.
    const altX = 480;
    context.fillStyle = PALETTE.instrumentFace;
    context.beginPath();
    context.arc(altX, ahY, 34, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.instrumentLit;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(altX, ahY, 34, 0, Math.PI * 2);
    context.stroke();
    const altAng = ((state.altFt % 5000) / 5000) * Math.PI * 2 - Math.PI / 2;
    context.strokeStyle = '#ff5a4e';
    context.lineWidth = 2.5;
    context.beginPath();
    context.moveTo(altX, ahY);
    context.lineTo(altX + Math.cos(altAng) * 28, ahY + Math.sin(altAng) * 28);
    context.stroke();
    text(`${Math.round(state.altFt)}`, altX, ahY + 42, 12, PALETTE.muted, 'center', '700');
    // Compass tape.
    const compX = 640;
    context.fillStyle = PALETTE.instrumentFace;
    context.fillRect(compX - 80, ahY - 34, 160, 68);
    context.strokeStyle = PALETTE.instrumentLit;
    context.strokeRect(compX - 80, ahY - 34, 160, 68);
    const hdg = ((state.headingDeg % 360) + 360) % 360;
    for (let d = -60; d <= 60; d += 15) {
      const h = Math.round((hdg + d) / 15) * 15;
      const off = (h - hdg) * 1.1;
      const x = compX + off;
      if (x < compX - 76 || x > compX + 76) continue;
      const label = ((h % 360) + 360) % 360;
      context.fillStyle = d === 0 ? PALETTE.amber : PALETTE.muted;
      context.fillRect(x - 1, ahY - 20, 2, d % 45 === 0 ? 14 : 8);
      if (d % 45 === 0) text(String(label).padStart(3, '0'), x, ahY + 2, 12, PALETTE.text, 'center', '700');
    }
    context.fillStyle = PALETTE.warn;
    context.fillRect(compX - 1, ahY - 34, 2, 10);
    text('HDG', compX, ahY + 42, 12, PALETTE.muted, 'center', '700');
    // Airspeed dial.
    const spdX = 800;
    context.fillStyle = PALETTE.instrumentFace;
    context.beginPath();
    context.arc(spdX, ahY, 34, 0, Math.PI * 2);
    context.fill();
    context.strokeStyle = PALETTE.instrumentLit;
    context.lineWidth = 2;
    context.beginPath();
    context.arc(spdX, ahY, 34, 0, Math.PI * 2);
    context.stroke();
    const spdAng = (clamp(state.speedKt, 0, 180) / 180) * Math.PI * 2 - Math.PI / 2;
    context.strokeStyle = PALETTE.good;
    context.lineWidth = 2.5;
    context.beginPath();
    context.moveTo(spdX, ahY);
    context.lineTo(spdX + Math.cos(spdAng) * 28, ahY + Math.sin(spdAng) * 28);
    context.stroke();
    text(`${Math.round(state.speedKt)} KT`, spdX, ahY + 42, 12, PALETTE.muted, 'center', '700');
    // Vertical speed bar.
    const vsiX = 920;
    context.fillStyle = PALETTE.instrumentFace;
    context.fillRect(vsiX - 14, ahY - 34, 28, 68);
    context.strokeStyle = PALETTE.instrumentLit;
    context.strokeRect(vsiX - 14, ahY - 34, 28, 68);
    const vsi = clamp(state.verticalSpeedFpm / 1000, -1, 1);
    context.fillStyle = vsi < -0.6 ? PALETTE.warn : PALETTE.amber;
    context.fillRect(vsiX - 10, ahY - 3 - vsi * 30, 20, 6);
    text('VSI', vsiX, ahY + 42, 12, PALETTE.muted, 'center', '700');
  }

  function drawPanel(title, lines, prompt) {
    const width = 760;
    const height = 150 + lines.length * 34;
    const x = (FIELD.width - width) / 2;
    const y = (FIELD.height - height) / 2 - 20;
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, width, height);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x, y, width, height);
    context.textBaseline = 'alphabetic';
    text(title, FIELD.width / 2, y + 62, 44, PALETTE.text, 'center', '800');
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 112 + i * 34, 20, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + height - 30, 22, PALETTE.amber, 'center', '700');
  }

  function crashLine(crashed) {
    if (crashed === 'terrain') return 'Into the mountainside — Merapi keeps its ridge.';
    if (crashed === 'sea') return 'Ditched in the sea — the boats are coming for you.';
    if (crashed === 'stall') return 'Stalled out of the sky — keep the speed up.';
    return 'Too hard on the short strip — the runway forgives nothing.';
  }

  /** Paint one frame: the world, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best, extras) {
    const timeSec = extras?.timeSec ?? 0;
    const flash = extras?.flash ?? null;
    const horizonY = 380 - state.pitchDeg * 4;
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    // The world rolls with the bank, gently: the horizon tilts but never fights the pilot.
    context.save();
    context.translate(FIELD.width / 2, FIELD.height / 2);
    context.rotate((-state.bankDeg * Math.PI) / 180 * 0.25);
    context.translate(-FIELD.width / 2, -FIELD.height / 2);
    drawSky(state, horizonY, timeSec);
    drawSea(state, horizonY, timeSec);
    drawFarRidge(state, horizonY);
    drawGround(state, horizonY);
    drawTerraces(state, horizonY);
    drawVolcanoSmoke(state, horizonY, timeSec);
    drawVillageAndLighthouse(state, horizonY, timeSec);
    drawBoats(state, horizonY, timeSec);
    drawRings(state, horizonY);
    drawRunway(state, horizonY);
    context.restore();
    if (screen !== SCREEN_TITLE) drawPlane(state, timeSec);
    if (screen === SCREEN_TITLE) {
      drawPanel(
        'SENJA RUN',
        ['Thread four rings over a volcanic island', 'and land on Pulau Senja before the last light goes.', `Best ${best.toLocaleString('en-US')}`],
        'Press Space or click to fly  ·  ↑ ↓ pitch  ·  ← → bank  ·  W S throttle',
      );
      return;
    }
    drawHud(state, timeSec, flash);
    drawInstrumentPanel(state);
    if (screen === SCREEN_PAUSED) {
      drawPanel('Paused', ['The island will wait. The sun will not.'], 'Press P to keep flying');
    } else if (screen === SCREEN_LANDED) {
      const golden = state.timeLeft > 0;
      drawPanel(
        'LANDED — Pulau Senja',
        [
          `Rings ${state.ringsPassed}/4  ·  ${SCORE_TEXT(state)}`,
          `Fuel left ${Math.round(state.fuel)}%  ·  Last light ${Math.max(0, Math.round(state.timeLeft))}s`,
          golden ? 'Golden hour — you landed while the sun was still up.' : 'Night landing — the strip lights brought you home.',
          `Score ${state.score.toLocaleString('en-US')}  ·  Best ${Math.max(best, state.score).toLocaleString('en-US')}`,
        ],
        'Press R to fly the run again',
      );
    } else if (screen === SCREEN_OVER) {
      drawPanel(
        'DOWN',
        [
          crashLine(state.crashed),
          `Rings ${state.ringsPassed}/4  ·  Score ${state.score.toLocaleString('en-US')}  ·  Best ${best.toLocaleString('en-US')}`,
        ],
        'Press R to fly the run again',
      );
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}

function SCORE_TEXT(state) {
  return `Score ${state.score.toLocaleString('en-US')}`;
}
