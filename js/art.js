// art.js
// Hand-drawn SVG building blocks shared by the board, the menu and the board
// picker: snakes, ladders, pawns and mini board previews. Everything returns
// markup strings in a 0-100 coordinate space; no DOM, no game state.

import BoardData from './board-data.js';

const f = (n) => Math.round(n * 100) / 100;
const pts = (list) => list.map((p) => `${f(p.x)},${f(p.y)}`).join(' ');

// Centre of a square in board percent. Square 0 is the start tray, below the
// board, where each pawn has its own spot.
const START_SPOTS = { host0: 5, host1: 14, guest0: 86, guest1: 95 };
export function squareCenter(square, player = 'host', tokenIndex = 0) {
  if (square === 0) return { x: START_SPOTS[`${player}${tokenIndex}`], y: 107.6 };
  const { row, col } = BoardData.squareToRowCol(square);
  const n = BoardData.BOARD_SIZE;
  return { x: ((col + 0.5) / n) * 100, y: ((n - row - 0.5) / n) * 100 };
}

// ---------------------------------------------------------------- snakes
// Blue and orange are the players, so no snake uses either.
const SNAKE_STYLES = [
  { body: '#d9405c', mark: '#7a1730', belly: '#ffb3bf', pattern: 'diamonds' },
  { body: '#8f5be0', mark: '#e2c8ff', belly: '#d9c2ff', pattern: 'bands' },
  { body: '#4fae52', mark: '#1c5a32', belly: '#cdf0b8', pattern: 'spots' },
  { body: '#e056a8', mark: '#7c1d5e', belly: '#ffc4e6', pattern: 'stripe' },
  { body: '#c9c23a', mark: '#5b5a12', belly: '#fbf7b4', pattern: 'bands' },
  { body: '#1fa79a', mark: '#0b4c4a', belly: '#b5f2e6', pattern: 'diamonds' },
  { body: '#a8443a', mark: '#f2d9a0', belly: '#f4c9b5', pattern: 'bands' },
  { body: '#7d8a99', mark: '#2c3440', belly: '#dfe7ef', pattern: 'spots' },
];
const BOSS_STYLE = { body: '#b3122f', mark: '#ffcf5a', belly: '#ff9d9d', pattern: 'diamonds', boss: true };

// "No idea what you'll get", for the board picker.
export function randomPreview() {
  let tiles = '';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) if ((r + c) % 2) tiles += `<rect x="${c * 10}" y="${r * 10}" width="10" height="10"/>`;
  }
  return `<svg class="board-preview" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" class="bp-a"/><g class="bp-b">${tiles}</g><text x="50" y="72" text-anchor="middle" class="bp-mark">?</text></svg>`;
}

export function snakeStyle(snake, index, all) {
  const length = (s) => s.from - s.to;
  const longest = all.reduce((a, b) => (length(b) > length(a) ? b : a));
  return snake === longest ? BOSS_STYLE : SNAKE_STYLES[index % SNAKE_STYLES.length];
}

// The spine, head to tail. Also what a bitten token slides along.
export function snakeSpine(a, b, samples = 56) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const waves = Math.max(2, Math.round(len / 13));
  const amp = Math.min(3, 1.5 + len * 0.03);
  const spine = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const sway = Math.sin(t * Math.PI * waves) * amp * Math.min(1, t * 6) * (1 - t * 0.35);
    spine.push({ x: a.x + dx * t + nx * sway, y: a.y + dy * t + ny * sway });
  }
  return spine;
}

export function drawSnake(a, b, style, { delay = 0, scale = 1 } = {}) {
  const spine = snakeSpine(a, b);
  const last = spine.length - 1;
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const girth = Math.min(1.75, 1.15 + len * 0.009) * (style.boss ? 1.4 : 1) * scale;
  const widthAt = (t) => girth * (t < 0.1 ? 0.72 + t * 2.8 : 1) * (1 - t ** 2.4 * 0.9);
  const normalAt = (i) => {
    const p = spine[Math.max(0, i - 1)];
    const q = spine[Math.min(last, i + 1)];
    const l = Math.hypot(q.x - p.x, q.y - p.y) || 1;
    return { x: -(q.y - p.y) / l, y: (q.x - p.x) / l };
  };
  const edge = (i, k) => {
    const n = normalAt(i);
    const w = widthAt(i / last) * k;
    return { x: spine[i].x + n.x * w, y: spine[i].y + n.y * w };
  };
  const all = spine.map((_, i) => i);
  const outline = [...all.map((i) => edge(i, 1)), ...all.slice().reverse().map((i) => edge(i, -1))];

  let marks = '';
  const mark = (inner) => { marks += inner; };
  if (style.pattern === 'stripe') {
    mark(`<polyline points="${pts(spine.slice(3, last - 3))}" fill="none" stroke="${style.mark}" stroke-width="${f(girth * 0.5)}" stroke-linecap="round" stroke-linejoin="round"/>`);
  } else {
    for (let i = 5; i < last - 4; i += style.pattern === 'spots' ? 3 : 4) {
      if (style.pattern === 'bands') {
        mark(`<polygon points="${pts([edge(i, 0.98), edge(i + 1, 0.98), edge(i + 1, -0.98), edge(i, -0.98)])}" fill="${style.mark}"/>`);
      } else if (style.pattern === 'spots') {
        const p = edge(i, i % 2 ? 0.35 : -0.35);
        mark(`<circle cx="${f(p.x)}" cy="${f(p.y)}" r="${f(widthAt(i / last) * 0.36)}" fill="${style.mark}"/>`);
      } else {
        mark(`<polygon points="${pts([spine[i - 1], edge(i, 0.72), spine[i + 1], edge(i, -0.72)])}" fill="${style.mark}"/>`);
      }
    }
  }
  const shine = all.slice(2, Math.round(last * 0.8)).map((i) => edge(i, 0.55));

  // Head, drawn pointing along +x and then rotated into place.
  const angle = (Math.atan2(a.y - spine[3].y, a.x - spine[3].x) * 180) / Math.PI;
  const k = girth * (style.boss ? 0.92 : 1.05);
  const horns = style.boss
    ? `<path d="M-1.2 -1.1L-2.7 -2.6L-0.1 -1.5z M-1.2 1.1L-2.7 2.6L-0.1 1.5z" fill="${style.mark}" stroke="#4a0a16" stroke-width="0.14"/>`
      + `<path d="M-1.5 -0.85L-0.2 -0.55L-0.9 -0.28L0.1 0L-0.9 0.28L-0.2 0.55L-1.5 0.85z" fill="${style.mark}"/>`
    : '';
  const head = `<g transform="translate(${f(a.x)} ${f(a.y)}) rotate(${f(angle)}) scale(${f(k)})">
    <path class="snake-tongue" style="animation-delay:${delay}s" d="M1.7 0H3M3 0L3.6 -0.42M3 0L3.6 0.42" fill="none" stroke="#ff5b73" stroke-width="0.26" stroke-linecap="round"/>
    <path d="M-1.7 0C-1.6 -1.35 -0.4 -1.65 0.6 -1.3C1.6 -0.95 2 -0.5 2 0C2 0.5 1.6 0.95 0.6 1.3C-0.4 1.65 -1.6 1.35 -1.7 0z" fill="${style.body}" stroke="rgba(0,0,0,.55)" stroke-width="0.22"/>
    ${horns}
    <g class="snake-eyes" style="animation-delay:${delay}s"><circle cx="0.45" cy="-0.82" r="0.5" fill="#fff8d6"/><circle cx="0.45" cy="0.82" r="0.5" fill="#fff8d6"/>
    <ellipse cx="0.55" cy="-0.82" rx="0.3" ry="0.16" fill="#1b0d12"/><ellipse cx="0.55" cy="0.82" rx="0.3" ry="0.16" fill="#1b0d12"/></g>
    <circle cx="1.6" cy="-0.28" r="0.1" fill="#1b0d12"/><circle cx="1.6" cy="0.28" r="0.1" fill="#1b0d12"/></g>`;

  return `<polygon points="${pts(outline)}" fill="rgba(0,0,0,.35)" transform="translate(.45 .7)"/>
    <polygon points="${pts(outline)}" fill="${style.body}" stroke="rgba(0,0,0,.55)" stroke-width=".32" stroke-linejoin="round"/>${marks}
    <polyline points="${pts(shine)}" fill="none" stroke="${style.belly}" stroke-width="${f(girth * 0.22)}" stroke-linecap="round" stroke-linejoin="round" opacity=".6"/>${head}`;
}

// ---------------------------------------------------------------- ladders
// Material colours come from the board theme (--rail / --rung in style.css).
export function drawLadder(a, b, spread = 1.7) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = (-dy / len) * spread;
  const ny = (dx / len) * spread;
  // Reach slightly past both square centres so the ends read as resting.
  const e = 1.6 / len;
  const s = { x: a.x - dx * e, y: a.y - dy * e };
  const t = { x: b.x + dx * e, y: b.y + dy * e };
  const line = (x1, y1, x2, y2, cls) => `<line class="${cls}" x1="${f(x1)}" y1="${f(y1)}" x2="${f(x2)}" y2="${f(y2)}"/>`;
  const parts = [];
  const count = Math.max(3, Math.round(len / 4.2));
  for (let i = 0; i < count; i++) {
    const u = (i + 0.5) / count;
    const cx = a.x + dx * u;
    const cy = a.y + dy * u;
    parts.push([cx + nx, cy + ny, cx - nx, cy - ny, 'rung']);
  }
  parts.push([s.x + nx, s.y + ny, t.x + nx, t.y + ny, 'rail'], [s.x - nx, s.y - ny, t.x - nx, t.y - ny, 'rail']);
  const layer = (suffix) => parts.map((p) => line(p[0], p[1], p[2], p[3], `ladder-${p[4]}${suffix}`)).join('');
  return `<g transform="translate(.4 .6)" opacity=".5">${layer('-edge')}</g>${layer('-edge')}${layer('')}${layer('-shine')}`;
}

// ---------------------------------------------------------------- pawns
// Two silhouettes per player — a round-headed pawn and a pointed hood — so
// tokens can be told apart by shape as well as by colour.
export function pawnSvg(player, tokenIndex) {
  const body = tokenIndex === 0
    ? '<path d="M14 25h12c1 8 4 13 8 17v4H6v-4c4-4 7-9 8-17z" class="p-main"/><path d="M26 25c1 8 4 13 8 17v4H24c2-7 2-14 0-21z" class="p-dark"/><ellipse cx="20" cy="25" rx="8.5" ry="3" class="p-light"/><circle cx="20" cy="14" r="10.5" class="p-main"/><path d="M27 6.300a10.500 10.500 0 01-9 18 12 12 0 009-18z" class="p-dark"/><circle cx="16" cy="10" r="3" class="p-shine"/>'
    : '<path d="M20 1L32 27l3 15v4H5v-4l3-15z" class="p-main"/><path d="M20 1L32 27l3 15v4H25l-1-18z" class="p-dark"/><path d="M13 21c0-5 3.300-8 7-8s7 3 7 8-3.300 7-7 7-7-2-7-7z" class="p-face"/><circle cx="17.300" cy="20.500" r="1.500" fill="#fff"/><circle cx="22.700" cy="20.500" r="1.500" fill="#fff"/><path d="M17 8l-6 15" class="p-line"/>';
  return `<svg class="pawn ${player}" viewBox="0 0 40 50" aria-hidden="true">${body}<rect x="4" y="42" width="32" height="6" rx="3" class="p-base"/></svg>`;
}

// ---------------------------------------------------------------- previews
function connectors(board, scale) {
  const at = (sq) => squareCenter(sq);
  return board.ladders.map((l) => drawLadder(at(l.from), at(l.to), 1.7 * scale)).join('')
    + board.snakes.map((s, i) => drawSnake(at(s.from), at(s.to), snakeStyle(s, i, board.snakes), { scale })).join('');
}

export function boardPreview(board) {
  let tiles = '';
  for (let r = 0; r < 10; r++) {
    for (let c = 0; c < 10; c++) if ((r + c) % 2) tiles += `<rect x="${c * 10}" y="${r * 10}" width="10" height="10"/>`;
  }
  return `<svg class="board-preview" viewBox="0 0 100 100" aria-hidden="true"><rect width="100" height="100" class="bp-a"/><g class="bp-b">${tiles}</g>${connectors(board, 1.25)}</svg>`;
}

export function menuHero() {
  const place = (sq) => ({ x: sq[0], y: sq[1] });
  return `<svg class="menu-hero-art" viewBox="0 0 100 30" aria-hidden="true">
    ${drawLadder(place([16, 28]), place([31, 3]), 2.3)}${drawLadder(place([84, 28]), place([69, 3]), 2.3)}
    ${drawSnake(place([75, 8]), place([19, 21]), BOSS_STYLE, { scale: 1.35 })}</svg>`;
}
