// tutorial.js
// The guided first match: a real game on the Jungle board where the first
// seven turns are scripted, then the player is let loose against Easy.
// Turn numbers below are state.stats.turns (0 = the player's opening turn).

import BoardData from './board-data.js';

const ROLLS = { 0: [4, 3], 1: [5, 1], 2: [5, 1], 3: [2, 1], 4: [1, 1], 5: [6, 1], 6: [2, 1] };
// Computer's scripted replies: which token uses which die (0 = passed die).
const COMPUTER = { 1: [0, 1], 3: [0, 1], 5: [0, 1] };
// The move the player is steered to; anything else is greyed out.
const PLAYER = { 0: { die: 4, tokenIndex: 0 }, 2: { die: 5, tokenIndex: 1 }, 4: { die: 1, tokenIndex: 1 } };

const COACH = {
  '0-rolling': 'Get both pawns to 100 before the computer does. Roll the dice to start.',
  '0-choose-token': 'You use <b>one</b> die, on either pawn. The 4 lands on a ladder up to 14 — tap that option, or its marker on the board.',
  '1-rolling': 'The die you didn’t use goes to your opponent. You just handed over a <b>3</b>, so they only roll one new die.',
  '2-rolling': 'Now you’ve been handed a 3. Roll your other die.',
  '2-choose-token': 'Your second pawn can land exactly on the computer’s pawn. That <b>captures</b> it and sends it back to the start!',
  '3-rolling': 'Captured! They can do that to you too, except where a ladder starts or on a snake’s head. Those squares are safe.',
  '4-rolling': 'Roll again.',
  '4-choose-token': 'Square 6 is a <b>card square</b>. Move your second pawn there.',
  '4-card-choice': 'Pick a card to keep. You can hold two.',
  '5-rolling': 'Cards wait at the bottom of the screen and light up when you can play them.',
  '6-rolling': 'Last lesson. Roll, then decide for yourself.',
  '6-choose-token': 'Your call! 17 is a <b>fang</b>, 9 is a ladder to 31, and 8 captures. <b>Risk</b> is the chance you’re captured next turn, counting the die you leave behind.',
  '7-rolling': 'That’s the whole game. Overshoot 100 and you bounce back, so plan your landing. You’re on your own now — good luck!',
};

export const TUTORIAL_BOARD = 'classic';

export function createTutorial() {
  let acknowledged = -1;
  const turnOf = (state) => state.stats.turns;
  return {
    coachText: (state) => COACH[`${turnOf(state)}-${state.phase}`] || null,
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
