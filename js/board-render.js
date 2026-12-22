// board-render.js
// The board itself: tiles, ladders and snakes, pawns, traps, the markers that
// show where each die would take you, and the move-trace animation. Every
// layer shares one 0-100 coordinate space (see art.js's squareCenter).

import BoardData from './board-data.js';
import { Icon } from './icons.js';
import { CARD_META } from './card-meta.js';
import { playSound, haptic, sleep } from './audio.js';
import { landingSquare } from './game.js';
import { drawLadder, drawSnake, snakeSpine, snakeStyle, squareCenter, pawnSvg } from './art.js';

const el = (id) => document.getElementById(id);

let innerEl = null;
let connectionsEl = null;
let drawnScale = 0;
let choicesEl = null;
let tokensLayerEl = null;
let bubbleEl = null;
let bubbleTimer = null;
const tokenEls = {};
const squareEls = {};

const tokenKey = (player, idx) => `${player}${idx}`;

export function initBoard() {
  const board = el('board');
  board.innerHTML = '<div class="board-inner"></div>';
  innerEl = board.firstChild;
  document.documentElement.dataset.board = BoardData.getTheme(BoardData.getBoardId());

  let numbers = '';
  for (let sq = 1; sq <= BoardData.LAST_SQUARE; sq++) {
    const { row, col } = BoardData.squareToRowCol(sq);
    const div = document.createElement('div');
    div.className = 'square';
    div.dataset.square = String(sq);
    div.style.gridRow = String(BoardData.BOARD_SIZE - row);
    div.style.gridColumn = String(col + 1);
    if ((row + col) % 2 === 1) div.classList.add('alt');
    if (BoardData.isCardSquare(sq)) div.classList.add('card-square');
    if (sq === BoardData.LAST_SQUARE) div.classList.add('finish');
    innerEl.appendChild(div);
    squareEls[sq] = div;

    // Numbers live above the snakes and ladders so they're never covered.
    const turn = sq % 10 === 0 && sq !== BoardData.LAST_SQUARE ? '<b>↑</b>' : '';
    const icon = sq === BoardData.LAST_SQUARE ? Icon.trophy : BoardData.isCardSquare(sq) ? Icon.card : '';
    numbers += `<div class="square-label" style="left:${col * 10}%;top:${(9 - row) * 10}%"><span>${sq}${turn}</span>${icon ? `<em>${icon}</em>` : ''}</div>`;
  }

  innerEl.insertAdjacentHTML('beforeend', `
    <svg class="connections-layer" viewBox="0 0 100 100" aria-hidden="true"></svg>
    <div class="labels-layer" aria-hidden="true">${numbers}</div>
    <div class="start-tray" aria-hidden="true"><span>Start</span></div>
    <div class="choices-layer"></div>
    <div class="tokens-layer"></div>
    <div class="square-bubble" role="status"></div>`);
  connectionsEl = innerEl.querySelector('.connections-layer');
  drawnScale = 0;
  drawConnections();
  choicesEl = innerEl.querySelector('.choices-layer');
  tokensLayerEl = innerEl.querySelector('.tokens-layer');
  bubbleEl = innerEl.querySelector('.square-bubble');

  ['host', 'guest'].forEach((player) => [0, 1].forEach((idx) => {
    const t = document.createElement('div');
    t.className = `token ${player}`;
    t.innerHTML = `<div class="token-body">${pawnSvg(player, idx)}</div>`;
    tokensLayerEl.appendChild(t);
    tokenEls[tokenKey(player, idx)] = t;
    placeToken(player, idx, 0);
  }));

  innerEl.addEventListener('pointerover', (e) => {
    if (e.pointerType === 'mouse') showBubble(e.target.closest('.square'));
  });
  innerEl.addEventListener('pointerleave', () => bubbleEl.classList.remove('show'));
  innerEl.addEventListener('click', (e) => showBubble(e.target.closest('.square'), true));
}

// Snakes and ladders are drawn in board units, so on a big screen they'd grow
// as fat as the squares. Past phone size they slim down (the pawns and markers
// do the same in style.css), which leaves more of the board showing.
function pieceScale() {
  const size = innerEl.clientWidth;
  return size ? Math.max(0.76, Math.min(1, 0.58 + 200 / size)) : 1;
}

function drawConnections() {
  const scale = pieceScale();
  if (Math.abs(scale - drawnScale) < 0.02) return;
  drawnScale = scale;
  const at = (sq) => squareCenter(sq);
  const ladders = BoardData.LADDERS.map((l) => `<g>${drawLadder(at(l.from), at(l.to), 1.7 * scale)}</g>`).join('');
  const snakes = BoardData.SNAKES
    .map((s, i) => `<g>${drawSnake(at(s.from), at(s.to), snakeStyle(s, i, BoardData.SNAKES), { delay: (i * 0.9) % 5, scale })}</g>`)
    .join('');
  connectionsEl.style.setProperty('--slim', scale.toFixed(2));
  connectionsEl.innerHTML = ladders + snakes;
}

export function watchBoardSize() {
  new ResizeObserver(() => { if (innerEl && innerEl.clientWidth) drawConnections(); }).observe(el('board'));
}

// ---------------------------------------------------------------- square info
function describeSquare(sq) {
  const ladder = BoardData.getLadder(sq);
  if (ladder) return `${Icon.ladder} Climb to <b>${ladder.to}</b> · safe spot`;
  const snake = BoardData.getSnake(sq);
  if (snake) return `${Icon.snake} Slides to <b>${snake.to}</b> · safe spot`;
  if (BoardData.isCardSquare(sq)) return `${Icon.card} Pick a card`;
  if (sq === BoardData.LAST_SQUARE) return `${Icon.trophy} Home. Overshoot and you bounce back`;
  if (squareEls[sq].classList.contains('trap-zone')) return `${Icon.trap} One of these squares hides a trap`;
  return '';
}

function showBubble(square, brief) {
  const sq = square ? Number(square.dataset.square) : 0;
  const html = sq && !square.classList.contains('trap-target') ? describeSquare(sq) : '';
  bubbleEl.classList.toggle('show', !!html);
  if (!html) return;
  const { x, y } = squareCenter(sq);
  bubbleEl.innerHTML = html;
  bubbleEl.style.left = `${Math.min(78, Math.max(22, x))}%`;
  bubbleEl.style.top = `${y < 14 ? y + 6 : y - 6}%`;
  bubbleEl.classList.toggle('below', y < 14);
  clearTimeout(bubbleTimer);
  if (brief) bubbleTimer = setTimeout(() => bubbleEl.classList.remove('show'), 1800);
}

// ---------------------------------------------------------------- pawns
function setTokenPercent(tokenEl, x, y) {
  tokenEl.style.left = `${x}%`;
  tokenEl.style.top = `${y}%`;
  tokenEl.style.zIndex = String(Math.round(y) + 1); // nearer rows overlap farther ones
}

function placeToken(player, idx, square, shift = 0) {
  const { x, y } = squareCenter(square, player, idx);
  setTokenPercent(tokenEls[tokenKey(player, idx)], x + shift, y);
}

export function renderTokens(state) {
  const bySquare = {};
  ['host', 'guest'].forEach((player) => state.players[player].tokens.forEach((sq, idx) => {
    if (state.quick && idx === 1) return tokenEls[tokenKey(player, idx)].classList.add('hidden');
    return (bySquare[sq] = bySquare[sq] || []).push({ player, idx });
  }));
  Object.entries(bySquare).forEach(([sq, list]) => list.forEach(({ player, idx }, i) => {
    const spread = Number(sq) === 0 || list.length === 1 ? 0 : (i - (list.length - 1) / 2) * 3.4;
    placeToken(player, idx, Number(sq), spread);
    tokenEls[tokenKey(player, idx)].classList.toggle('home', Number(sq) === BoardData.LAST_SQUARE);
    tokenEls[tokenKey(player, idx)].classList.remove('hidden');
  }));
}

function playOnToken(tokenEl, cls, ms) {
  tokenEl.classList.remove(cls);
  void tokenEl.offsetWidth; // restart animation
  tokenEl.classList.add(cls);
  setTimeout(() => tokenEl.classList.remove(cls), ms);
}

// Lifts specific pawns (used while picking a swap).
export function highlightTokens(list) {
  Object.values(tokenEls).forEach((t) => t.classList.remove('picked'));
  (list || []).forEach(([player, idx]) => tokenEls[tokenKey(player, idx)].classList.add('picked'));
}

// ---------------------------------------------------------------- move choices
// One tappable marker per legal move, sitting where the die would land you,
// with the route drawn behind it and a dashed line on to the ladder/snake end.
export function showChoices(previews, player, onPick) {
  clearChoices();
  // Two pawns that would land on the same square share it, one above the other.
  const sharing = (p) => previews.some((q) => q !== p && q.landing === p.landing);
  let trails = '';
  previews.forEach((p, i) => {
    const route = [squareCenter(p.from, player, p.tokenIndex)];
    for (let s = 1; s <= p.die; s++) route.push(squareCenter(landingSquare(p.from, s)));
    const line = (list, cls) => `<polyline class="${cls}" points="${list.map((q) => `${q.x},${q.y}`).join(' ')}"/>`;
    trails += `<g class="trail ${player}" data-choice="${i}">${line(route, 'trail-edge')}${line(route, 'trail-walk')}${p.to !== p.landing ? line([squareCenter(p.landing), squareCenter(p.to)], 'trail-jump') : ''}</g>`;

    const c = squareCenter(p.landing);
    const good = p.type === 'ladder' || p.captures || p.finishes || p.card;
    const bad = (p.type === 'snake' && !p.shielded) || p.risk >= 0.5;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `choice-marker ${player} idx-${p.tokenIndex} ${bad ? 'bad' : good ? 'good' : ''}${sharing(p) ? ` shared-${p.tokenIndex}` : ''}`;
    btn.dataset.choice = String(i);
    btn.style.left = `${c.x}%`;
    // On the bottom row a pair moves up a little, clear of the pawns at Start.
    btn.style.top = `${sharing(p) && c.y > 90 ? c.y - 3 : c.y}%`;
    btn.setAttribute('aria-label', `Move token ${p.tokenIndex + 1} with the ${p.die} to ${p.to}`);
    btn.innerHTML = Icon.diceFace(p.die);
    btn.disabled = !!p.disabled;
    btn.addEventListener('click', (e) => { e.stopPropagation(); onPick(i); });
    btn.addEventListener('pointerenter', () => highlightChoice(i));
    btn.addEventListener('pointerleave', () => highlightChoice(null));
    choicesEl.appendChild(btn);

    if (p.to !== p.landing) {
      const end = squareCenter(p.to);
      choicesEl.insertAdjacentHTML('beforeend', `<div class="choice-ghost" data-choice="${i}" style="left:${end.x}%;top:${end.y}%">${pawnSvg(player, p.tokenIndex)}</div>`);
    }
  });
  choicesEl.insertAdjacentHTML('afterbegin', `<svg viewBox="0 0 100 100" aria-hidden="true">${trails}</svg>`);
}

export function highlightChoice(index) {
  choicesEl.classList.toggle('focused', index !== null);
  choicesEl.querySelectorAll('[data-choice]').forEach((n) => n.classList.toggle('hot', n.dataset.choice === String(index)));
  document.querySelectorAll('.option[data-choice]').forEach((n) => n.classList.toggle('hot', n.dataset.choice === String(index)));
}

export function clearChoices() {
  if (choicesEl) {
    choicesEl.innerHTML = '';
    choicesEl.classList.remove('focused');
  }
}

// ---------------------------------------------------------------- traps
export function enterTrapPlacementMode(isEligible, onPick) {
  bubbleEl.classList.remove('show');
  for (let sq = 1; sq <= BoardData.LAST_SQUARE; sq++) {
    if (!isEligible(sq)) continue;
    squareEls[sq].classList.add('trap-target');
    squareEls[sq].onclick = () => onPick(sq);
    squareEls[sq].tabIndex = 0;
    squareEls[sq].setAttribute('role', 'button');
    squareEls[sq].setAttribute('aria-label', `Square ${sq}`);
    squareEls[sq].onkeydown = (e) => { if (e.key === 'Enter') onPick(sq); };
  }
}

export function exitTrapPlacementMode() {
  Object.values(squareEls).forEach((node) => {
    node.classList.remove('trap-target');
    node.onclick = null;
    node.onkeydown = null;
    ['tabindex', 'role', 'aria-label'].forEach((name) => node.removeAttribute(name));
  });
}

// Your own traps show exactly; the opponent's only as a striped warning zone.
// With no player (nobody should be looking) every trap is just a zone.
export function renderTraps(state, myPlayer) {
  tokensLayerEl.querySelectorAll('.trap-marker').forEach((n) => n.remove());
  const zones = [];
  Object.entries(state.traps || {}).forEach(([sq, trap]) => {
    if (trap.owner === myPlayer) {
      const { x, y } = squareCenter(Number(sq));
      tokensLayerEl.insertAdjacentHTML('beforeend', `<div class="trap-marker" style="left:${x}%;top:${y}%">${Icon.trap}</div>`);
    } else zones.push(trap.zone);
  });
  for (let sq = 1; sq <= BoardData.LAST_SQUARE; sq++) {
    squareEls[sq].classList.toggle('trap-zone', zones.some(([a, b]) => sq >= a && sq <= b));
  }
}

// ---------------------------------------------------------------- impacts
function burst(square, colors, { count = 12, reach = 30, cls = 'particle', life = 750 } = {}) {
  const { x, y } = squareCenter(square);
  const node = document.createElement('div');
  node.className = 'particle-burst';
  node.style.left = `${x}%`;
  node.style.top = `${y}%`;
  for (let i = 0; i < count; i++) {
    const p = document.createElement('span');
    p.className = cls;
    const rad = ((i + Math.random() * 0.8) / count) * Math.PI * 2;
    const dist = reach * (0.6 + Math.random() * 0.7);
    p.style.setProperty('--dx', `${Math.cos(rad) * dist}px`);
    p.style.setProperty('--dy', `${Math.sin(rad) * dist}px`);
    p.style.setProperty('--spin', `${(Math.random() - 0.5) * 540}deg`);
    p.style.setProperty('--particle-color', colors[i % colors.length]);
    node.appendChild(p);
  }
  tokensLayerEl.appendChild(node);
  setTimeout(() => node.remove(), life);
}

function flashSquare(square) {
  if (squareEls[square]) playOnToken(squareEls[square], 'flash', 650);
}

function shakeBoard() {
  playOnToken(el('board'), 'shake', 450);
}

// ---------------------------------------------------------------- move trace animation
// Plays the deterministic walk/ladder/snake/capture/card steps from game.js so
// both players watch the same journey. Stepped with timeouts, not
// requestAnimationFrame, which browsers can stall in a background tab — and
// network sync waits behind this.
export async function animateTrace(trace) {
  for (const entry of trace) {
    const token = tokenEls[tokenKey(entry.player, entry.tokenIndex)];
    // eslint-disable-next-line no-await-in-loop
    if (token && ANIMATE[entry.kind]) await ANIMATE[entry.kind](entry, token);
  }
}

async function followCurve(token, points, duration) {
  token.classList.add('sliding');
  const wait = duration / points.length;
  for (const p of points) {
    setTokenPercent(token, p.x, p.y);
    // eslint-disable-next-line no-await-in-loop
    await sleep(wait);
  }
  token.classList.remove('sliding');
}

const ANIMATE = {
  async walk(entry, token) {
    let n = 0;
    for (const sq of entry.path) {
      placeToken(entry.player, entry.tokenIndex, sq);
      playOnToken(token, 'hop', 170);
      playSound('step', n++);
      haptic('step');
      // eslint-disable-next-line no-await-in-loop
      await sleep(175);
    }
    const end = entry.path[entry.path.length - 1];
    flashSquare(end);
    if (end === BoardData.LAST_SQUARE) celebrateHome();
  },

  async ladder(entry, token) {
    playSound('ladder');
    haptic('move');
    const a = squareCenter(entry.from);
    const b = squareCenter(entry.to);
    const points = Array.from({ length: 18 }, (_, i) => ({ x: a.x + ((b.x - a.x) * (i + 1)) / 18, y: a.y + ((b.y - a.y) * (i + 1)) / 18 }));
    await followCurve(token, points, 620);
    flashSquare(entry.to);
    burst(entry.to, ['var(--gold)', '#fff3d6']);
    if (entry.to === BoardData.LAST_SQUARE) celebrateHome();
  },

  async snake(entry, token) {
    playSound('snake');
    haptic('capture');
    playOnToken(token, 'bitten', 300);
    await sleep(180);
    await followCurve(token, snakeSpine(squareCenter(entry.from), squareCenter(entry.to), 24), 700);
    flashSquare(entry.to);
    burst(entry.to, ['var(--danger)', '#8ee06a']);
  },

  async trap(entry, token) {
    playSound('trap');
    haptic('capture');
    shakeBoard();
    burst(entry.from, ['var(--danger)', '#ffd27a'], { count: 16, reach: 40 });
    await sleep(220);
    placeToken(entry.player, entry.tokenIndex, entry.to);
    await sleep(480);
    flashSquare(entry.to);
  },

  async shieldSave(entry, token) {
    playSound('shieldSave');
    haptic('card');
    playOnToken(token, 'shield-glow', 750);
    await sleep(700);
  },

  async capture(entry) {
    const captured = tokenEls[tokenKey(entry.capturedPlayer, entry.capturedIndex)];
    playSound('capture');
    haptic('capture');
    shakeBoard();
    burst(entry.at, [`var(--${entry.capturedPlayer}-color)`, '#fff'], { count: 16, reach: 40 });
    captured.classList.add('captured');
    placeToken(entry.capturedPlayer, entry.capturedIndex, 0);
    await sleep(620);
    captured.classList.remove('captured');
  },

  async card(entry) {
    playSound('card');
    haptic('card');
    const { x, y } = squareCenter(entry.at);
    const node = document.createElement('div');
    node.className = 'card-pop';
    node.style.left = `${x}%`;
    node.style.top = `${y}%`;
    node.innerHTML = CARD_META[entry.cardType].icon;
    tokensLayerEl.appendChild(node);
    setTimeout(() => node.remove(), 1000);
    await sleep(500);
  },

  async cardEmpty(entry) {
    flashSquare(entry.at);
    playSound('cardEmpty');
    await sleep(280);
  },
};

function celebrateHome() {
  playSound('finish');
  burst(BoardData.LAST_SQUARE, ['var(--host-color)', 'var(--guest-color)', 'var(--gold)', '#fff3d6'], { count: 22, reach: 46, cls: 'confetti-spark', life: 950 });
}
