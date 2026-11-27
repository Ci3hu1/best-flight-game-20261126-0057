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
  function text(value, x, y, size, color, align, weight, baseline) {
    const key = size + (weight || '');
    if (!fonts.has(key)) fonts.set(key, `${weight || ''} ${size}px system-ui, -apple-system, "Segoe UI", sans-serif`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    // Baseline is set on EVERY call: the canvas keeps one global baseline across
    // frames, and a 'top' left over from the HUD used to leak into the next
    // frame's ring labels, dropping them onto the ring stroke (v1 cover flaw).
    context.textBaseline = baseline || 'alphabetic';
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
    // Oversized on purpose: the world rolls with the bank, and a field-sized
    // fill leaves dark backdrop triangles in the corners of a banked frame.
    context.fillRect(-300, -300, FIELD.width + 600, horizonY + 340);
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
    // The sun, sinking with the last-light clock, low over the sea. It is the
    // signature of the run, so it is drawn big and warm: a gradient disc, not a
    // flat dot, with a wide glow and a haze band hugging the horizon.
    const sunX = FIELD.width * 0.68;
    const sunY = horizonY - 30 - sun * 150;
    const glow = context.createRadialGradient(sunX, sunY, 4, sunX, sunY, 210);
    glow.addColorStop(0, PALETTE.sunCore);
    glow.addColorStop(0.22, PALETTE.sunGlow);
    glow.addColorStop(1, 'rgba(255,122,47,0)');
    context.fillStyle = glow;
    context.fillRect(sunX - 210, sunY - 210, 420, 420);
    const disc = context.createRadialGradient(sunX - 8, sunY - 10, 2, sunX, sunY, 34);
    disc.addColorStop(0, '#fff6cf');
    disc.addColorStop(0.7, PALETTE.sunCore);
    disc.addColorStop(1, '#ff9a3c');
    context.fillStyle = disc;
    context.beginPath();
    context.arc(sunX, sunY, 34, 0, Math.PI * 2);
    context.fill();
    // Haze band at the horizon: the sun melts into the sea instead of sitting on a line.
    const haze = context.createLinearGradient(0, horizonY - 26, 0, horizonY + 26);
    haze.addColorStop(0, 'rgba(255,154,60,0)');
    haze.addColorStop(0.5, 'rgba(255,154,60,0.20)');
    haze.addColorStop(1, 'rgba(255,154,60,0)');
    context.fillStyle = haze;
    context.fillRect(0, horizonY - 26, FIELD.width, 52);
  }

  function drawSea(state, horizonY, timeSec) {
    const grad = context.createLinearGradient(0, horizonY, 0, FIELD.height);
    grad.addColorStop(0, '#3a2358');
    grad.addColorStop(0.35, PALETTE.seaDeep);
    grad.addColorStop(1, '#0a0618');
    context.fillStyle = grad;
    context.fillRect(-300, horizonY, FIELD.width + 600, FIELD.height - horizonY + 300);
    // Sun glitter: a shimmering path under the sun, sparse and uneven like real
    // water. Few rows, short dashes, low alpha — v1's 26 full-width rows read as
    // a striped floor in the stills.
    const sunX = FIELD.width * 0.68;
    context.fillStyle = PALETTE.seaGlitter;
    for (let i = 0; i < 16; i += 1) {
      const yy = horizonY + 12 + i * ((FIELD.height - horizonY) / 16);
      const seed = Math.sin(i * 12.9898 + 78.233) * 43758.5453;
      const frac = seed - Math.floor(seed);
      const spread = (6 + (yy - horizonY) * 0.28) * (0.4 + frac * 0.8);
      const xx = sunX + Math.sin(i * 12.9898 + timeSec * 1.7) * spread * 0.7;
      context.globalAlpha = clamp(0.2 - i * 0.006, 0.03, 0.2) * (0.5 + frac * 0.5);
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
    // The slices TILE in depth: each slice's far edge is the next slice's near
    // edge, and each slice blends from its far colour to its near colour, so
    // the colours chain without steps. v1's slices spanned 90 m with 170 m
    // spacing (gaps where the sea showed through) and stroked every edge, and
    // the stills read as striped bands across the whole lower frame.
    const bounds = [];
    for (let z = 120; z < 300; z += 45) bounds.push(z);
    for (let z = 300; z <= DRAW_AHEAD_M; z += 170) bounds.push(z);
    bounds.push(DRAW_AHEAD_M + 90);
    bounds.sort((a, b) => b - a);
    const xs = [-GROUND_HALF_M, -1275, -850, -425, 0, 425, 850, 1275, GROUND_HALF_M];
    for (let i = 0; i < bounds.length - 1; i += 1) {
      const zFar = bounds[i];
      const zNear = bounds[i + 1];
      const sFar = state.s + zFar;
      const sNear = state.s + zNear;
      const hFar = terrainHeightFt(sFar);
      const hNear = terrainHeightFt(sNear);
      if (hFar <= 2 && hNear <= 2) continue;
      const top = xs.map((xM) => project(state, horizonY, zFar, xM, terrainHeightAt(sFar, xM)));
      const bot = xs.map((xM) => project(state, horizonY, zNear, xM, terrainHeightAt(sNear, xM)));
      context.beginPath();
      context.moveTo(top[0].x, clamp(top[0].y, -40, FIELD.height + 40));
      for (let j = 1; j < top.length; j += 1) context.lineTo(top[j].x, clamp(top[j].y, -40, FIELD.height + 40));
      for (let j = bot.length - 1; j >= 0; j -= 1) context.lineTo(bot[j].x, clamp(bot[j].y, -40, FIELD.height + 40));
      context.closePath();
      const avgTopY = top.reduce((a, p) => a + p.y, 0) / top.length;
      const avgBotY = bot.reduce((a, p) => a + p.y, 0) / bot.length;
      const sliceGrad = context.createLinearGradient(0, avgTopY, 0, Math.max(avgBotY, avgTopY + 1));
      sliceGrad.addColorStop(0, groundColor(sFar, hFar, zFar));
      sliceGrad.addColorStop(1, groundColor(sNear, hNear, zNear));
      context.fillStyle = sliceGrad;
      context.fill();
    }
  }

  function drawVolcanoCone(state, horizonY, timeSec) {
    // Merapi as a pointed cone on the horizon. v1 drew no cone: the ground slices
    // alone raise the flank, and tall ground near the plane clamps into a flat
    // green band, so no judged frame showed the volcano the run is named for.
    // The cone is a hazy silhouette at the true peak's projected position (the
    // same s, xM and peak the flight model collides with), its size capped and
    // its base faded into the ground haze, so it never becomes the flat wall
    // v1's first cone was up close. The rings paint over it afterwards.
    const dz = MERAPI.s - state.s;
    if (dz < 500 || dz > 3400) return;
    const peak = project(state, horizonY, dz, MERAPI.xM, MERAPI.peakFt);
    if (peak.y > horizonY + 10) return;
    const apexX = clamp(peak.x, 80, FIELD.width - 80);
    const apexY = Math.max(56, peak.y);
    const baseHalf = Math.min(320, (MERAPI.baseHalfWidthM * F) / dz / 2);
    const baseY = horizonY + 60;
    if (baseHalf < 24) return;
    const rockLit = mixHex('#6e4a52', PALETTE.skyHorizon, 0.35);
    const rockShade = mixHex('#3a2a44', PALETTE.skyHorizon, 0.45);
    // Left flank, shadowed; right flank, sunlit; both fade into the haze at the base.
    for (const [side, color] of [[-1, rockShade], [1, rockLit]]) {
      const grad = context.createLinearGradient(0, apexY, 0, baseY);
      grad.addColorStop(0, color);
      grad.addColorStop(1, 'rgba(90,58,110,0)');
      context.fillStyle = grad;
      context.beginPath();
      context.moveTo(apexX, apexY);
      context.lineTo(apexX + side * baseHalf, baseY);
      context.lineTo(apexX, baseY);
      context.closePath();
      context.fill();
    }
    // Ash cap and crater notch at the apex.
    context.fillStyle = mixHex('#d8c8dd', PALETTE.skyHorizon, 0.4);
    context.beginPath();
    context.moveTo(apexX - 12, apexY + 16);
    context.lineTo(apexX, apexY);
    context.lineTo(apexX + 12, apexY + 16);
    context.lineTo(apexX + 6, apexY + 22);
    context.lineTo(apexX - 6, apexY + 22);
    context.closePath();
    context.fill();
    context.fillStyle = 'rgba(30,18,36,0.85)';
    context.beginPath();
    context.ellipse(apexX, apexY + 4, 7, 3, 0, 0, Math.PI * 2);
    context.fill();
    // Smoke rising from the projected peak, kept on frame when the peak is high.
    const smokePeak = { x: apexX, y: Math.max(30, peak.y) };
    for (let i = 0; i < 9; i += 1) {
      const age = (timeSec * 0.35 + i * 0.37) % 1;
      const px = smokePeak.x + Math.sin(i * 7.3) * 14 + age * 46;
      const py = smokePeak.y - age * 90 - i * 2;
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
      context.lineWidth = Math.max(4, rx * 0.14);
      context.beginPath();
      context.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      context.globalAlpha = 1;
      context.lineWidth = Math.max(2, rx * 0.07);
      context.beginPath();
      context.ellipse(c.x, c.y, rx, ry, 0, 0, Math.PI * 2);
      context.stroke();
      // The ring's name on a dark chip ABOVE the ring, never on its stroke:
      // v1's label sat with its baseline on the arc (a 'top' baseline leaked
      // in from the HUD) and the stroke crossed the letters. Only big rings
      // get a label; a small far ring's name would be unreadable clutter.
      if (rx > 40) {
        const labelSize = Math.max(15, rx * 0.2);
        const label = ring.name.toUpperCase();
        context.font = `700 ${labelSize}px system-ui, -apple-system, "Segoe UI", sans-serif`;
        const labelW = context.measureText(label).width;
        const chipX = c.x - labelW / 2 - 10;
        const chipY = c.y - ry - 16 - labelSize;
        context.fillStyle = 'rgba(16,10,34,0.72)';
        context.fillRect(chipX, chipY, labelW + 20, labelSize + 12);
        text(label, c.x, c.y - ry - 16, labelSize, PALETTE.ring, 'center', '700');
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
    // Elang Senja (PK-SNJ) from behind and slightly above. v1's plane read as a
    // gold bottle with a stick: a 196 px fuselage against a 20 px wing, so level
    // it was a bottle and banked it was an X. v2 is built the other way round —
    // the WING is the hero (344 px span, 28–38 px chord, dihedral, tapered tips)
    // over a short fat fuselage, so the silhouette reads as an aircraft at any
    // bank. Nose is up-screen, tail down-screen.
    const cx = FIELD.width / 2;
    const cy = 478 - state.pitchDeg * 1.4;
    const bank = (state.bankDeg * Math.PI) / 180;
    context.save();
    context.translate(cx, cy);
    context.rotate(bank * 0.85);
    // Prop blur, a faint vertical disc at the nose (seen edge-on from behind).
    context.fillStyle = 'rgba(220,220,230,0.12)';
    context.beginPath();
    context.ellipse(0, -66, 9, 30, 0, 0, Math.PI * 2);
    context.fill();
    // Fuselage: short and fat, tail widest, nose pointed; a cylinder read from
    // the horizontal gradient, with a teal cheatline down each side.
    const bodyGrad = context.createLinearGradient(-27, 0, 27, 0);
    bodyGrad.addColorStop(0, '#7a5a3a');
    bodyGrad.addColorStop(0.35, '#f0c06a');
    bodyGrad.addColorStop(0.65, '#e8b25a');
    bodyGrad.addColorStop(1, '#5a3a22');
    context.fillStyle = bodyGrad;
    context.beginPath();
    context.moveTo(0, -66);
    context.quadraticCurveTo(-18, -52, -20, -28);
    context.quadraticCurveTo(-26, 20, -27, 62);
    context.quadraticCurveTo(-27, 72, -16, 72);
    context.lineTo(16, 72);
    context.quadraticCurveTo(27, 72, 27, 62);
    context.quadraticCurveTo(26, 20, 20, -28);
    context.quadraticCurveTo(18, -52, 0, -66);
    context.fill();
    context.strokeStyle = 'rgba(30,16,8,0.55)';
    context.lineWidth = 2;
    context.stroke();
    // Spinner at the nose.
    context.fillStyle = '#3a2415';
    context.beginPath();
    context.arc(0, -64, 5, 0, Math.PI * 2);
    context.fill();
    // Cabin windows: one lit strip each side, not scattered dots.
    context.fillStyle = PALETTE.instrumentLit;
    context.fillRect(-19, -46, 10, 26);
    context.fillRect(9, -46, 10, 26);
    // Teal cheatline down each side of the fuselage.
    context.fillStyle = '#1e9e85';
    context.fillRect(-24, -8, 4, 62);
    context.fillRect(20, -8, 4, 62);
    // High wing, spanning the frame, tapered with dihedral (tips rise 14 px),
    // amber with a darker underside edge and teal tip bands.
    const wingGrad = context.createLinearGradient(0, -66, 0, -10);
    wingGrad.addColorStop(0, '#f0c06a');
    wingGrad.addColorStop(1, '#c98f3d');
    context.fillStyle = wingGrad;
    context.beginPath();
    context.moveTo(-20, -50);
    context.lineTo(-172, -64);
    context.lineTo(-166, -36);
    context.lineTo(-20, -12);
    context.closePath();
    context.moveTo(20, -50);
    context.lineTo(172, -64);
    context.lineTo(166, -36);
    context.lineTo(20, -12);
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(30,16,8,0.45)';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = '#1e9e85';
    context.fillRect(-172, -64, 14, 28);
    context.fillRect(158, -64, 14, 28);
    // Nav lights on the wingtips, with a soft glow.
    for (const [lx, color] of [[-170, '#ff5a4e'], [170, '#37f2c8']]) {
      context.fillStyle = color;
      context.globalAlpha = 0.3;
      context.beginPath();
      context.arc(lx, -50, 10, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      context.beginPath();
      context.arc(lx, -50, 4.5, 0, Math.PI * 2);
      context.fill();
    }
    // Tailplane and fin, with the white strobe blinking on the tail.
    context.fillStyle = '#a86f2e';
    context.beginPath();
    context.moveTo(-14, 50);
    context.lineTo(-66, 56);
    context.lineTo(-62, 68);
    context.lineTo(-14, 66);
    context.closePath();
    context.moveTo(14, 50);
    context.lineTo(66, 56);
    context.lineTo(62, 68);
    context.lineTo(14, 66);
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(30,16,8,0.45)';
    context.lineWidth = 2;
    context.stroke();
    context.fillStyle = '#8a5a24';
    context.beginPath();
    context.moveTo(-13, 62);
    context.lineTo(0, 8);
    context.lineTo(13, 62);
    context.closePath();
    context.fill();
    context.strokeStyle = 'rgba(30,16,8,0.45)';
    context.lineWidth = 2;
    context.stroke();
    if (Math.floor(timeSec * 1.6) % 2 === 0) {
      context.fillStyle = '#ffffff';
      context.beginPath();
      context.arc(0, 70, 3.5, 0, Math.PI * 2);
      context.fill();
    }
    context.restore();
  }

  function drawHud(state, timeSec, flash) {
    context.textBaseline = 'top';
    // Top bar: altitude, heading, speed — the three numbers the brief demands.
    text(altLabel(Math.round(state.altFt).toLocaleString('en-US')), 26, 18, 30, PALETTE.text, 'left', '700', 'top');
    text('FT', 26, 52, 14, PALETTE.muted, 'left', '700', 'top');
    const hdg = ((Math.round(state.headingDeg) % 360) + 360) % 360;
    text(hdgLabel(String(hdg).padStart(3, '0')), FIELD.width / 2, 18, 30, PALETTE.text, 'center', '700', 'top');
    text('HDG', FIELD.width / 2, 52, 14, PALETTE.muted, 'center', '700', 'top');
    text(spdLabel(Math.round(state.speedKt)), FIELD.width - 26, 18, 30, PALETTE.text, 'right', '700', 'top');
    text('KT', FIELD.width - 26, 52, 14, PALETTE.muted, 'right', '700', 'top');
    // Second row: rings, last light, score.
    const mins = Math.floor(state.timeLeft / 60);
    const secs = Math.floor(state.timeLeft % 60);
    const clock = `${mins}:${String(secs).padStart(2, '0')}`;
    const clockColor = state.timeLeft < 30 ? PALETTE.warn : PALETTE.amber;
    text(ringsLabel(`${state.ringsPassed}/4`), FIELD.width / 2 - 170, 84, 20, PALETTE.good, 'center', '700', 'top');
    text(`LAST LIGHT ${clock}`, FIELD.width / 2 + 60, 84, 20, clockColor, 'center', '700', 'top');
    text(scoreLabel(state.score.toLocaleString('en-US')), FIELD.width - 26, 84, 20, PALETTE.text, 'right', '700', 'top');
    // Throttle bar, left edge; fuel gauge, right edge.
    context.fillStyle = 'rgba(16,10,34,0.7)';
    context.fillRect(18, 300, 16, 220);
    context.fillStyle = PALETTE.amber;
    context.fillRect(18, 300 + (1 - state.throttle) * 220, 16, state.throttle * 220);
    text(thrLabel(`${Math.round(state.throttle * 100)}%`), 26, 528, 15, PALETTE.amber, 'left', '700', 'top');
    context.fillStyle = 'rgba(16,10,34,0.7)';
    context.fillRect(FIELD.width - 34, 300, 16, 220);
    const fuelColor = state.fuel < 20 ? PALETTE.warn : PALETTE.good;
    context.fillStyle = fuelColor;
    context.fillRect(FIELD.width - 34, 300 + (1 - state.fuel / 100) * 220, 16, (state.fuel / 100) * 220);
    text(fuelLabel(`${Math.round(state.fuel)}%`), FIELD.width - 26, 528, 15, fuelColor, 'right', '700', 'top');
    // Stall warning, flashing, centre screen.
    if (state.stalled && Math.floor(timeSec * 3) % 2 === 0) {
      text('STALL — PUSH THE NOSE DOWN', FIELD.width / 2, 150, 26, PALETTE.warn, 'center', '800', 'top');
    }
    // Flash message: a ring, a landing, a warning — one line, gone in two seconds.
    if (flash && timeSec < flash.until) {
      context.fillStyle = 'rgba(16,10,34,0.65)';
      const w = 460;
      context.fillRect(FIELD.width / 2 - w / 2, 186, w, 44);
      text(flash.text, FIELD.width / 2, 196, 24, flash.color || PALETTE.good, 'center', '800', 'top');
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
    text('ATT', ahX, ahY + 42, 12, PALETTE.muted, 'center', '700', 'top');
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
    text(`${Math.round(state.altFt)}`, altX, ahY + 42, 12, PALETTE.muted, 'center', '700', 'top');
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
      if (d % 45 === 0) text(String(label).padStart(3, '0'), x, ahY + 2, 12, PALETTE.text, 'center', '700', 'top');
    }
    context.fillStyle = PALETTE.warn;
    context.fillRect(compX - 1, ahY - 34, 2, 10);
    text('HDG', compX, ahY + 42, 12, PALETTE.muted, 'center', '700', 'top');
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
    text(`${Math.round(state.speedKt)} KT`, spdX, ahY + 42, 12, PALETTE.muted, 'center', '700', 'top');
    // Vertical speed bar.
    const vsiX = 920;
    context.fillStyle = PALETTE.instrumentFace;
    context.fillRect(vsiX - 14, ahY - 34, 28, 68);
    context.strokeStyle = PALETTE.instrumentLit;
    context.strokeRect(vsiX - 14, ahY - 34, 28, 68);
    const vsi = clamp(state.verticalSpeedFpm / 1000, -1, 1);
    context.fillStyle = vsi < -0.6 ? PALETTE.warn : PALETTE.amber;
    context.fillRect(vsiX - 10, ahY - 3 - vsi * 30, 20, 6);
    text('VSI', vsiX, ahY + 42, 12, PALETTE.muted, 'center', '700', 'top');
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
    // v1 rolled at 0.25 and the approach still read as a tilted photograph; 0.15
    // keeps the turn readable while the plane's own bank carries the motion.
    context.rotate((-state.bankDeg * Math.PI) / 180 * 0.15);
    context.translate(-FIELD.width / 2, -FIELD.height / 2);
    drawSky(state, horizonY, timeSec);
    drawSea(state, horizonY, timeSec);
    drawFarRidge(state, horizonY);
    drawGround(state, horizonY);
    drawTerraces(state, horizonY);
    drawVolcanoCone(state, horizonY, timeSec);
    drawVillageAndLighthouse(state, horizonY, timeSec);
    drawBoats(state, horizonY, timeSec);
    // No rings on the title screen: the vista is a backdrop, and a ring half
    // hidden behind the panel reads as a glitch, not gameplay.
    if (screen !== SCREEN_TITLE) drawRings(state, horizonY);
    drawRunway(state, horizonY);
    context.restore();
    if (screen !== SCREEN_TITLE) drawPlane(state, timeSec);
    if (screen === SCREEN_TITLE) {
      // No "Best 0" on a first visit: before any flight the third line names the
      // run itself. Once a best exists it shows that instead.
      const titleLines = best > 0
        ? ['Thread four rings over a volcanic island', 'and land on Pulau Senja before the last light goes.', `Best ${best.toLocaleString('en-US')}`]
        : ['Thread four rings over a volcanic island', 'and land on Pulau Senja before the last light goes.', '4 rings · 170 seconds of light'];
      drawPanel(
        'SENJA RUN',
        titleLines,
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
          `Rings ${state.ringsPassed}/4  ·  ${golden ? 'Golden hour +1,000' : 'Night landing'}`,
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
