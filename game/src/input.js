// Keyboard and mouse input. Held keys give a stick position; one-shot presses (start,
// restart, pause, mute) are queued as bit flags and taken once by the loop, so a press
// between two frames is never lost and never counted twice. The mouse steers too: drag
// sideways to bank, up and down to pitch, click to confirm.
import { STEP } from './config.js';

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_RESTART = 4;
export const ACTION_MUTE = 8;

const PITCH_UP = new Set(['ArrowUp', 'KeyI']);
const PITCH_DOWN = new Set(['ArrowDown', 'KeyK']);
const BANK_LEFT = new Set(['ArrowLeft', 'KeyA', 'KeyJ']);
const BANK_RIGHT = new Set(['ArrowRight', 'KeyD', 'KeyL']);
const THROTTLE_UP = new Set(['KeyW']);
const THROTTLE_DOWN = new Set(['KeyS']);
const CONFIRM = new Set(['Space', 'Enter']);
const PAUSE = new Set(['KeyP', 'Escape']);
const RESTART = new Set(['KeyR']);
const MUTE = new Set(['KeyM']);

export function createInput(target) {
  let pitchUp = false;
  let pitchDown = false;
  let bankLeft = false;
  let bankRight = false;
  let throttleUp = false;
  let throttleDown = false;
  let actions = 0;
  // Mouse steering: the drag offset from where the pointer went down, -1..1.
  let dragging = false;
  let dragX = 0;
  let dragY = 0;
  let anchorX = 0;
  let anchorY = 0;

  window.addEventListener('keydown', (event) => {
    if (PITCH_UP.has(event.code)) pitchUp = true;
    else if (PITCH_DOWN.has(event.code)) pitchDown = true;
    else if (BANK_LEFT.has(event.code)) bankLeft = true;
    else if (BANK_RIGHT.has(event.code)) bankRight = true;
    else if (THROTTLE_UP.has(event.code)) throttleUp = true;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = true;
    else if (CONFIRM.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else if (RESTART.has(event.code)) {
      if (!event.repeat) actions |= ACTION_RESTART;
    } else if (MUTE.has(event.code)) {
      if (!event.repeat) actions |= ACTION_MUTE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (PITCH_UP.has(event.code)) pitchUp = false;
    else if (PITCH_DOWN.has(event.code)) pitchDown = false;
    else if (BANK_LEFT.has(event.code)) bankLeft = false;
    else if (BANK_RIGHT.has(event.code)) bankRight = false;
    else if (THROTTLE_UP.has(event.code)) throttleUp = false;
    else if (THROTTLE_DOWN.has(event.code)) throttleDown = false;
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    pitchUp = pitchDown = bankLeft = bankRight = throttleUp = throttleDown = false;
    dragging = false;
    dragX = dragY = 0;
  });
  target.addEventListener('pointerdown', (event) => {
    dragging = true;
    anchorX = event.clientX;
    anchorY = event.clientY;
    dragX = dragY = 0;
    actions |= ACTION_CONFIRM;
  });
  window.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const rect = target.getBoundingClientRect();
    dragX = Math.max(-1, Math.min(1, (event.clientX - anchorX) / (rect.width / 3)));
    dragY = Math.max(-1, Math.min(1, (event.clientY - anchorY) / (rect.height / 3)));
  });
  window.addEventListener('pointerup', () => {
    dragging = false;
    dragX = dragY = 0;
  });

  return {
    /** The stick this frame: pitch +1 pulls up, roll +1 banks right, throttle +1 opens up. */
    stick() {
      const pitch = (pitchUp ? 1 : 0) - (pitchDown ? 1 : 0) - dragY;
      const roll = (bankRight ? 1 : 0) - (bankLeft ? 1 : 0) + dragX;
      const throttle = (throttleUp ? 1 : 0) - (throttleDown ? 1 : 0);
      return {
        pitch: Math.max(-1, Math.min(1, pitch)),
        roll: Math.max(-1, Math.min(1, roll)),
        throttle: Math.max(-1, Math.min(1, throttle)),
      };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}

// Keep STEP imported for the fixed-step contract the loop shares with the rules.
export const INPUT_STEP = STEP;
