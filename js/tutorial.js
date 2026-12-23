// tutorial.js
// The guided first match: a real game on the Jungle board where the first
// seven turns are scripted, then the player is let loose against Easy.
// Turn numbers below are state.stats.turns (0 = the player's opening turn).

import BoardData from './board-data.js';
import { T } from './text.js';

const ROLLS = { 0: [4, 3], 1: [5, 1], 2: [5, 1], 3: [2, 1], 4: [1, 1], 5: [6, 1], 6: [2, 1] };
// Computer's scripted replies: which token uses which die (0 = passed die).
const COMPUTER = { 1: [0, 1], 3: [0, 1], 5: [0, 1] };
// The move the player is steered to; anything else is greyed out.
const PLAYER = { 0: { die: 4, tokenIndex: 0 }, 2: { die: 5, tokenIndex: 1 }, 4: { die: 1, tokenIndex: 1 } };

export const TUTORIAL_BOARD = 'classic';

export function createTutorial() {
  let acknowledged = -1;
  const turnOf = (state) => state.stats.turns;
  return {
    coachText: (state) => T.coach[`${turnOf(state)}-${state.phase}`] || null,
    // The computer waits for "Got it" so there's time to read.
    needsAck: (state) => state.turn === 'guest' && state.phase === 'rolling' && acknowledged < turnOf(state),
    acknowledge: (state) => { acknowledged = turnOf(state); },
    isOver: (state) => turnOf(state) > 7,
    roll: (event, state) => (ROLLS[turnOf(state)] ? { ...event, values: ROLLS[turnOf(state)] } : event),
    computerMove: (state) => {
      const move = COMPUTER[turnOf(state)];
      return move ? { type: 'move', tokenIndex: move[0], dieIndex: move[1] } : null;
    },
    isAllowed: (state, preview) => {
      const want = PLAYER[turnOf(state)];
      return !want || (preview.die === want.die && preview.tokenIndex === want.tokenIndex);
    },
  };
}

// Used by the tests: the script only makes sense if the board agrees with it.
export function scriptMatchesBoard() {
  return BoardData.getLadder(4)?.to === 14 && BoardData.isCardSquare(6) && !!BoardData.getSnake(17) && BoardData.getLadder(9)?.to === 31;
}
