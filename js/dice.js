// dice.js
// The two 3D dice in the footer tray. Slot 0 is where a die passed over by
// the opponent waits; fresh dice tumble in.

import { T } from './text.js';
import { playDieTick, playSound, haptic, sleep } from './audio.js';

const el = (id) => document.getElementById(id);

const PIPS = {
  1: [[50, 50]],
  2: [[27, 27], [73, 73]],
  3: [[27, 27], [50, 50], [73, 73]],
  4: [[27, 27], [73, 27], [27, 73], [73, 73]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]],
  6: [[27, 25], [27, 50], [27, 75], [73, 25], [73, 50], [73, 75]],
};
const FACE = { 1: 'front', 6: 'back', 2: 'right', 5: 'left', 3: 'top', 4: 'bottom' };
// Cube rotation that brings each value to the front.
const TURN = { 1: [0, 0], 2: [0, -90], 3: [-90, 0], 4: [90, 0], 5: [0, 90], 6: [0, 180] };

const slots = [];

export function initDice() {
  const tray = el('dice-tray');
  tray.innerHTML = '';
  slots.length = 0;
  for (let i = 0; i < 2; i++) {
    const slot = document.createElement('div');
    slot.className = 'die-slot empty';
    const faces = Object.keys(FACE).map((v) => `<div class="die3d-face die3d-${FACE[v]}">${PIPS[v].map(([x, y]) => `<i style="left:${x}%;top:${y}%"></i>`).join('')}</div>`).join('');
    slot.innerHTML = `<div class="die3d">${faces}</div><small></small>`;
    tray.appendChild(slot);
    slots.push({ root: slot, cube: slot.firstChild, caption: slot.lastChild, x: 0, y: 0 });
  }
}

function settle(slot, value) {
  [slot.x, slot.y] = TURN[value];
  slot.cube.style.transition = 'none';
  slot.cube.style.transform = `rotateX(${slot.x}deg) rotateY(${slot.y}deg)`;
}

function tumble(slot, value, ms) {
  const forward = (from, to) => (((to - from) % 360) + 360) % 360;
  slot.x += 720 + forward(slot.x, TURN[value][0]);
  slot.y += 720 + forward(slot.y, TURN[value][1]);
  void slot.cube.offsetWidth; // make sure there is a frame to animate from
  slot.cube.style.transition = `transform ${ms}ms cubic-bezier(0.2, 0.8, 0.3, 1)`;
  slot.cube.style.transform = `rotateX(${slot.x}deg) rotateY(${slot.y}deg)`;
}

// Static view of whatever dice are on the table.
export function renderDice(state) {
  const values = state.dice || [state.passedDie, null];
  slots.forEach((slot, i) => {
    const value = values[i];
    const waiting = !state.dice && !!value;
    slot.root.className = `die-slot ${value ? '' : 'empty'} ${waiting ? 'waiting' : ''}`;
    slot.caption.textContent = waiting ? T.game.passed : '';
    slot.root.setAttribute('aria-label', value ? T.game.dieShowing(value) : T.game.noDie);
    if (value) settle(slot, value);
  });
}

// Both players see every roll, whoever made it.
export async function animateRoll(state) {
  const player = state.turn;
  const fresh = state.rolledFrom ? [1] : [0, 1];
  slots.forEach((slot, i) => {
    slot.root.className = `die-slot ${player} ${fresh.includes(i) ? 'rolling' : ''}`;
    slot.caption.textContent = '';
    if (!fresh.includes(i)) settle(slot, state.dice[i]);
    else tumble(slot, state.dice[i], 700 + i * 90);
  });
  haptic('roll');
  for (let t = 0; t < 8; t++) {
    playDieTick();
    // eslint-disable-next-line no-await-in-loop
    await sleep(55 + t * 6);
  }
  await sleep(120);
  playSound('roll');
  await sleep(140);
  slots.forEach((slot) => slot.root.classList.remove('rolling'));
}

export function highlightDie(index) {
  slots.forEach((slot, i) => slot.root.classList.toggle('hot', i === index));
}
