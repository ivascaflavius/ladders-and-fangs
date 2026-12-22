// ai.js
// Decision-making for "Play vs Computer". Positions are scored in "turns
// left": for each square, the average number of single-die turns a lone token
// needs to finish, worked out once per board. That one number already knows
// that a square just below a long ladder is good and one below a snake isn't.
//
//   Easy    moves furthest forward, ignores danger, and often just guesses
//   Normal  weighs progress, captures and the risk of being captured
//   Hard    also plays out the opponent's best reply to every option,
//           including what they can do with the die it would hand them
//
// The computer sees what a player sees: your traps are a warning zone to it,
// never an exact square.

import BoardData from './board-data.js';
import * as Game from './game.js';
import { random } from './rng.js';

const { CARD_TYPES, otherPlayer } = Game;
const pickRandom = (list) => list[Math.floor(random() * list.length)];

// ---------------------------------------------------------------- position value
const turnsLeftCache = {};

function turnsLeftTable() {
  const id = BoardData.getBoardId();
  if (turnsLeftCache[id]) return turnsLeftCache[id];
  const turns = new Array(BoardData.LAST_SQUARE + 1).fill(30);
  turns[BoardData.LAST_SQUARE] = 0;
  for (let pass = 0; pass < 400; pass++) {
    for (let sq = BoardData.LAST_SQUARE - 1; sq >= 0; sq--) {
      let sum = 0;
      for (let die = 1; die <= 6; die++) sum += turns[jump(Game.landingSquare(sq, die))];
      turns[sq] = 1 + sum / 6;
    }
  }
  turnsLeftCache[id] = turns;
  return turns;
}

function jump(square) {
  const j = BoardData.getLadder(square) || BoardData.getSnake(square);
  return j ? j.to : square;
}

// Bare position: { me: [a, b], opp: [c, d] }. Kept separate from real game
// state so looking ahead is cheap and can't touch hidden information.
function play(pos, tokenIndex, die, shielded) {
  const landing = Game.landingSquare(pos.me[tokenIndex], die);
  const to = shielded && BoardData.getSnake(landing) ? landing : jump(landing);
  const me = pos.me.slice();
  me[tokenIndex] = to;
  const opp = pos.opp.map((sq) => (sq === to && sq !== 0 && !BoardData.isSafeSquare(sq) ? 0 : sq));
  return { me, opp };
}

function legal(pos, dice) {
  const moves = [];
  dice.forEach((die, dieIndex) => {
    if (dice.indexOf(die) !== dieIndex) return;
    [0, 1].forEach((tokenIndex) => {
      if (Game.isTokenLocked(pos.me[tokenIndex])) return;
      const dest = Game.landingSquare(pos.me[tokenIndex], die);
      if (dest === pos.me[1 - tokenIndex] && !Game.isTokenLocked(dest)) return;
      moves.push({ tokenIndex, dieIndex, die });
    });
  });
  return moves;
}

function race(pos) {
  const t = turnsLeftTable();
  const left = (tokens) => t[tokens[0]] + t[tokens[1]];
  if (left(pos.me) === 0) return 1000;
  if (left(pos.opp) === 0) return -1000;
  return left(pos.opp) - left(pos.me);
}

// Expected cost of the opponent capturing one of my tokens next turn.
function exposure(pos, passedDie) {
  const t = turnsLeftTable();
  return pos.me.reduce((sum, sq) => sum + Game.captureRisk(pos.opp, sq, passedDie) * (t[0] - t[sq]), 0);
}

function staticScore(pos, passedDie) {
  return race(pos) - exposure(pos, passedDie);
}

const flip = (pos) => ({ me: pos.opp, opp: pos.me });

// Average over the opponent's fresh roll of the best they can do to me.
function scoreAfterReply(pos, passedDie) {
  if (Math.abs(race(pos)) >= 1000) return race(pos);
  const theirs = flip(pos);
  let total = 0;
  let weight = 0;
  for (let a = 1; a <= 6; a++) {
    for (let b = passedDie || a; b <= (passedDie || 6); b++) {
      const dice = [b, a];
      const w = passedDie || a === b ? 1 : 2;
      let best = Infinity;
      legal(theirs, dice).forEach((m) => {
        const after = play(theirs, m.tokenIndex, m.die, false);
        const left = dice[1 - m.dieIndex];
        // After their reply it's my turn: their exposure is my opportunity.
        best = Math.min(best, -race(after) + exposure(after, left));
      });
      total += w * (best === Infinity ? race(pos) : best);
      weight += w;
    }
  }
  return total / weight;
}

function positionOf(state, player) {
  return { me: state.players[player].tokens, opp: state.players[otherPlayer(player)].tokens };
}

// How often each level overlooks the better move. Tuned by simulation so each
// step up wins roughly two games in three to three in four.
const EASY_GUESS = 0.1;
const NORMAL_SLIP = 0.2;

const CARD_VALUE = 2;
const ZONE_COST = 0.8; // roughly 1-in-6 of a 12-square knockback

function squareBonus(state, player, square) {
  let bonus = 0;
  if (BoardData.isCardSquare(square) && state.players[player].cards.length < Game.MAX_CARDS) bonus += CARD_VALUE;
  if (Game.trapZonesAgainst(state, player).some(([a, b]) => square >= a && square <= b) && !BoardData.isSafeSquare(square)) bonus -= ZONE_COST;
  return bonus;
}

function scoreMove(state, player, move, difficulty) {
  const pos = positionOf(state, player);
  const shielded = state.players[player].cards.includes(CARD_TYPES.SHIELD);
  const after = play(pos, move.tokenIndex, move.die, shielded);
  const left = state.dice.length > 1 ? state.dice[1 - move.dieIndex] : null;
  const bonus = squareBonus(state, player, after.me[move.tokenIndex]);
  if (state.doubleActive && left) {
    // First half of a Double Move: judge it by the best follow-up.
    const followUps = legal(after, [left]).map((m) => staticScore(play(after, m.tokenIndex, m.die, shielded), null));
    return bonus + (followUps.length ? Math.max(...followUps) : staticScore(after, null));
  }
  return bonus + (difficulty === 'hard' ? scoreAfterReply(after, left) : staticScore(after, left));
}

// Returns { type: 'double' | 'reroll' }, { type: 'flip', dieIndex } or { type: 'move', tokenIndex, dieIndex }.
// legalMoves() is never empty in CHOOSE_TOKEN (the engine ends the turn
// instead), so this always has an answer.
export function chooseMove(state, player, difficulty = 'normal') {
  const moves = Game.legalMoves(state, player).map((m) => ({ ...m, die: state.dice[m.dieIndex] }));
  const asMove = (m) => ({ type: 'move', tokenIndex: m.tokenIndex, dieIndex: m.dieIndex });

  const forward = (m) => {
    const from = state.players[player].tokens[m.tokenIndex];
    return jump(Game.landingSquare(from, m.die)) - from;
  };

  if (difficulty === 'easy') {
    if (Game.canPlayDoubleMove(state, player) && random() < 0.5) return { type: 'double' };
    if (Game.canPlayReroll(state, player) && random() < 0.3) return { type: 'reroll' };
    if (Game.canPlayFlip(state, player, 0) && state.dice[0] < 4 && random() < 0.5) return { type: 'flip', dieIndex: 0 };
    if (random() < EASY_GUESS) return asMove(pickRandom(moves));
    return asMove(moves.reduce((best, m) => (forward(m) > forward(best) ? m : best)));
  }

  if (difficulty === 'normal' && random() < NORMAL_SLIP) {
    // An ordinary lapse: grab the most distance and miss the danger.
    return asMove(moves.reduce((best, m) => (forward(m) > forward(best) ? m : best)));
  }

  const bestOf = (s) => moves
    .map((m) => ({ m, score: scoreMove(s, player, m, difficulty) }))
    .reduce((best, x) => (x.score > best.score ? x : best));
  const best = bestOf(state);
  if (Game.canPlayDoubleMove(state, player)) {
    const doubled = moves.map((m) => scoreMove({ ...state, doubleActive: true }, player, m, 'normal'));
    const single = difficulty === 'hard' ? bestScore(state, player, moves) : best.score;
    if (Math.max(...doubled) > single + CARD_VALUE * 0.75) return { type: 'double' };
  }
  return diceCard(state, player, moves) || asMove(best.m);
}

// A flip or reroll has to beat the dice on the table by more than the card is
// worth keeping. Flipping is certain, so it's compared exactly; a reroll is
// compared with the average of all 36 rolls.
const DICE_CARD_MARGIN = 1.5;

function diceCard(state, player, moves) {
  const flips = [0, 1].filter((i) => Game.canPlayFlip(state, player, i));
  const canReroll = Game.canPlayReroll(state, player);
  if (!flips.length && !canReroll) return null;
  const scoreOf = (s) => {
    const options = Game.legalMoves(s, player).map((m) => ({ ...m, die: s.dice[m.dieIndex] }));
    return options.length ? bestScore(s, player, options) : race(positionOf(s, player));
  };
  const target = bestScore(state, player, moves) + DICE_CARD_MARGIN;
  let best = null;
  const consider = (score, play) => { if (score > (best ? best.score : target)) best = { score, play }; };
  flips.forEach((dieIndex) => consider(scoreOf(Game.withFlippedDie(state, dieIndex)), { type: 'flip', dieIndex }));
  if (canReroll) {
    let sum = 0;
    for (let a = 1; a <= 6; a++) for (let b = 1; b <= 6; b++) sum += scoreOf({ ...state, dice: [a, b] });
    consider(sum / 36, { type: 'reroll' });
  }
  return best && best.play;
}

// Same yardstick as the Double Move estimate, so the two can be compared.
function bestScore(state, player, moves) {
  return Math.max(...moves.map((m) => scoreMove(state, player, m, 'normal')));
}

// ---------------------------------------------------------------- cards
// Trap is free to play, so the only question is where. Aims for the square
// the opponent is most likely to stop on, weighted by what it would cost them.
export function chooseTrapSquare(state, player, difficulty = 'normal') {
  if (!state.players[player].cards.includes(CARD_TYPES.TRAP)) return null;
  const targets = state.players[otherPlayer(player)].tokens.filter((sq) => !Game.isTokenLocked(sq));
  const eligible = [];
  for (let sq = 1; sq < BoardData.LAST_SQUARE; sq++) if (Game.isTrapPlaceable(state, sq)) eligible.push(sq);
  if (eligible.length === 0) return null;
  if (difficulty === 'easy') {
    const near = eligible.filter((sq) => targets.some((t) => sq > t && sq <= t + 12));
    return pickRandom(near.length ? near : eligible);
  }
  const t = turnsLeftTable();
  const value = (sq) => {
    let reach = 0;
    targets.forEach((from) => {
      for (let a = 1; a <= 6; a++) {
        const mid = jump(Game.landingSquare(from, a));
        if (mid === sq) reach += 1;
        else for (let b = 1; b <= 6; b++) if (jump(Game.landingSquare(mid, b)) === sq) reach += 1 / 6;
      }
    });
    return reach * Math.max(0, t[Math.max(0, sq - Game.TRAP_KNOCKBACK)] - t[sq]);
  };
  const best = eligible.reduce((b, sq) => (value(sq) > value(b) ? sq : b));
  if (value(best) > 0) return best;
  return null; // nothing within reach yet — keep the card
}

// Swap costs the whole turn, so it has to buy clearly more than a turn does.
export function chooseSwap(state, player, difficulty = 'normal') {
  if (!state.players[player].cards.includes(CARD_TYPES.SWAP)) return null;
  const pos = positionOf(state, player);
  const now = race(pos);
  let best = null;
  [0, 1].forEach((myIdx) => [0, 1].forEach((oppIdx) => {
    if (!Game.isTokenSwappable(pos.me[myIdx]) || !Game.isTokenSwappable(pos.opp[oppIdx])) return;
    const me = pos.me.slice();
    const opp = pos.opp.slice();
    [me[myIdx], opp[oppIdx]] = [opp[oppIdx], me[myIdx]];
    const after = { me, opp };
    const gain = (difficulty === 'easy' ? race(after) : staticScore(after, state.passedDie)) - now;
    if (!best || gain > best.gain) best = { myIdx, oppIdx, gain };
  }));
  return best && best.gain > (difficulty === 'easy' ? 12 : 6) ? best : null;
}

export function shouldUseShield(state, player, difficulty = 'normal') {
  if (difficulty === 'easy' || !state.pending || !state.pending.shieldChoice) return true;
  const { tokenIndex, tailSquare } = state.pending.shieldChoice;
  const t = turnsLeftTable();
  return t[tailSquare] - t[state.players[player].tokens[tokenIndex]] > 1;
}

export function chooseCardOption(state, player, difficulty = 'normal') {
  const { options } = state.pending.cardChoice;
  if (difficulty === 'easy') return Math.floor(random() * options.length);
  const pos = positionOf(state, player);
  const lead = Math.max(...pos.opp.filter((sq) => !Game.isTokenLocked(sq)), 0)
    - Math.min(...pos.me.filter((sq) => !Game.isTokenLocked(sq)), 100);
  const worth = {
    [CARD_TYPES.SWAP]: lead > 20 ? 5 : 1.5,
    [CARD_TYPES.DOUBLE_MOVE]: 3,
    [CARD_TYPES.TRAP]: 2.5,
    [CARD_TYPES.SHIELD]: 2,
    [CARD_TYPES.REROLL]: 2.2,
    [CARD_TYPES.FLIP]: 2.4,
  };
  const held = state.players[player].cards;
  const score = (type) => worth[type] - (held.includes(type) ? 1.2 : 0);
  return options.reduce((best, type, i) => (score(type) > score(options[best]) ? i : best), 0);
}
