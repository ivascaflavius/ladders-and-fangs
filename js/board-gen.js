// board-gen.js
// Builds a board from an id like "random-k3x9q2". The same id always gives the
// same board, so only the id has to travel to the other player.
//
// Generated boards keep the promises the hand-made ones do (8 ladders, 8
// snakes, 8 card squares, no square doing two jobs), and are only accepted if
// a lone pawn needs about as long to finish as it does on those.

import { seededRandom } from './rng.js';

const LAST = 100;
const COUNT = 8;
const MIN_TURNS = 38;
const MAX_TURNS = 50; // the hand-made boards run from 39 to 49
const MAX_CROSSINGS = 7;
const THEMES = ['classic', 'crossfire', 'switchback'];

const rowOf = (sq) => Math.floor((sq - 1) / 10);
const point = (sq) => {
  const row = rowOf(sq);
  const i = (sq - 1) % 10;
  return [row % 2 ? 9 - i : i, row];
};

// Average turns for one pawn to get home, one die at a time.
export function averageTurns(ladders, snakes) {
  const jump = new Map([...ladders, ...snakes].map((j) => [j.from, j.to]));
  const turns = new Array(LAST + 1).fill(30);
  turns[LAST] = 0;
  for (let pass = 0; pass < 120; pass++) {
    for (let sq = LAST - 1; sq >= 0; sq--) {
      let sum = 0;
      for (let die = 1; die <= 6; die++) {
        const to = sq + die > LAST ? 2 * LAST - sq - die : sq + die;
        sum += turns[jump.has(to) ? jump.get(to) : to];
      }
      turns[sq] = 1 + sum / 6;
    }
  }
  return turns[0];
}

function crossings(jumps) {
  const side = (a, b, c) => Math.sign((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]));
  let n = 0;
  for (let i = 0; i < jumps.length; i++) {
    const [a, b] = [point(jumps[i].from), point(jumps[i].to)];
    for (let j = i + 1; j < jumps.length; j++) {
      const [c, d] = [point(jumps[j].from), point(jumps[j].to)];
      if (side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b)) n++;
    }
  }
  return n;
}

function attempt(rand) {
  const between = (lo, hi) => lo + Math.floor(rand() * (hi - lo + 1));
  const used = new Set([LAST]);
  const place = (pick) => {
    for (let i = 0; i < 60; i++) {
      const squares = pick();
      if (squares.every((sq) => sq >= 1 && sq < LAST && !used.has(sq)) && new Set(squares.map(rowOf)).size === squares.length) {
        squares.forEach((sq) => used.add(sq));
        return squares;
      }
    }
    return null;
  };

  // One of each is a monster; the rest are moderate and spread up the board.
  const bigLadder = between(0, 3);
  const bigSnake = between(4, 7);
  const ladders = [];
  const snakes = [];
  const cards = [];
  for (let i = 0; i < COUNT; i++) {
    const ladder = place(() => {
      const from = between(i * 10 + 1, i * 10 + 12);
      return [from, from + (i === bigLadder ? between(34, 55) : between(10, 24))];
    });
    const snake = place(() => {
      const from = between(i * 11 + 13, i * 11 + 22);
      return [from, from - (i === bigSnake ? between(38, 60) : between(10, 24))];
    });
    if (!ladder || !snake) return null;
    ladders.push({ from: ladder[0], to: ladder[1] });
    snakes.push({ from: snake[0], to: snake[1] });
  }
  for (let i = 0; i < COUNT; i++) {
    const card = place(() => [between(i * 12 + 3, i * 12 + 14)]);
    if (!card) return null;
    cards.push(card[0]);
  }
  return { ladders, snakes, cardSquares: cards };
}

export function generateBoard(id) {
  const rand = seededRandom(id);
  const theme = THEMES[Math.floor(rand() * THEMES.length)];
  let closest = null;
  for (let tries = 0; tries < 600; tries++) {
    const board = attempt(rand);
    if (!board) continue;
    const turns = averageTurns(board.ladders, board.snakes);
    const off = Math.max(MIN_TURNS - turns, turns - MAX_TURNS, 0)
      + Math.max(0, crossings([...board.ladders, ...board.snakes]) - MAX_CROSSINGS);
    if (!closest || off < closest.off) closest = { off, board };
    if (off === 0) break;
  }
  return { id, name: 'Random', tagline: 'New every match', theme, ...closest.board };
}
