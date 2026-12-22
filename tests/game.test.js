// tests/game.test.js
// Unit + fuzz tests for the pure game.js reducer. No DOM, no network — just
// reduce(state, event) exercised directly, run with `node --test`.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import * as Game from '../js/game.js';
import * as AI from '../js/ai.js';
import BoardData from '../js/board-data.js';
import { withSeed } from '../js/rng.js';
import { createTutorial, scriptMatchesBoard } from '../js/tutorial.js';

const { Phase, CARD_TYPES } = Game;
const OPTIONS = [CARD_TYPES.SHIELD, CARD_TYPES.TRAP, CARD_TYPES.SWAP];

function freshState(overrides = {}) {
  const state = Game.createInitialState('Host', 'Guest', 'classic');
  if (overrides.host) state.players.host.tokens = overrides.host;
  if (overrides.guest) state.players.guest.tokens = overrides.guest;
  if (overrides.cards) state.players.host.cards = overrides.cards;
  return state;
}
const roll = (state, a, b = 1) => Game.reduce(state, { type: 'ROLL', player: state.turn, values: [a, b] });
const move = (state, tokenIndex, dieIndex) => Game.reduce(state, { type: 'MOVE', player: state.turn, tokenIndex, dieIndex, cardOptions: OPTIONS });

describe('dice: use one, pass one', () => {
  test('the opening roll puts two dice on the table', () => {
    const state = roll(freshState(), 2, 5);
    assert.deepEqual(state.dice, [2, 5]);
    assert.equal(state.phase, Phase.CHOOSE_TOKEN);
    assert.equal(Game.legalMoves(state, 'host').length, 4);
  });

  test('the unused die goes to the opponent, who rolls one fresh die', () => {
    let state = move(roll(freshState(), 2, 5), 0, 0);
    assert.equal(state.players.host.tokens[0], 2);
    assert.equal(state.turn, 'guest');
    assert.equal(state.passedDie, 5);
    state = roll(state, 3, 6);
    assert.deepEqual(state.dice, [5, 3]);
    assert.equal(state.rolledFrom, 5);
    assert.equal(state.passedDie, null);
  });

  test('equal dice collapse into one option per token', () => {
    assert.equal(Game.legalMoves(roll(freshState(), 2, 2), 'host').length, 2);
  });

  test('events out of turn, out of phase or illegal are ignored', () => {
    const rolling = freshState();
    assert.equal(Game.reduce(rolling, { type: 'ROLL', player: 'guest', values: [1, 1] }), rolling);
    assert.equal(move(rolling, 0, 0), rolling);
    const choosing = roll(freshState({ host: [10, 14] }), 4, 2);
    assert.equal(move(choosing, 0, 0), choosing); // 10 + 4 is their own other pawn
  });
});

describe('finishing', () => {
  test('overshooting 100 bounces back', () => {
    assert.equal(Game.landingSquare(97, 5), 98);
    assert.equal(Game.landingSquare(97, 3), 100);
    const state = move(roll(freshState({ host: [94, 2] }), 6, 1), 0, 0);
    assert.equal(state.players.host.tokens[0], 100);
  });

  test('a finished pawn is locked, and the second one can join it', () => {
    let state = roll(freshState({ host: [100, 97] }), 3, 1);
    assert.equal(Game.isLegalTokenMove(state, 'host', 0, 1), false);
    state = move(state, 1, 0);
    assert.equal(state.winner, 'host');
    assert.equal(state.phase, Phase.GAME_OVER);
  });
});

describe('landing effects', () => {
  test('ladder bottom climbs to the top', () => {
    const state = move(roll(freshState(), 1, 2), 0, 0);
    assert.equal(state.players.host.tokens[0], 38);
    assert.ok(state.log.some((e) => e.text.includes('climbed a ladder 1 → 38')));
  });

  test('capturing sends the rival pawn home, except on a safe square', () => {
    let state = move(roll(freshState({ guest: [5, 0] }), 5, 2), 0, 0);
    assert.deepEqual(state.players.guest.tokens, [0, 0]);
    state = freshState({ host: [52, 0], guest: [54, 0], cards: [CARD_TYPES.SHIELD] });
    state = move(roll(state, 2, 1), 0, 0); // 54 is a snake's head
    state = Game.reduce(state, Game.prepareShieldDecisionEvent(state, 'host', true));
    assert.deepEqual(state.players.host.tokens, [54, 0]);
    assert.deepEqual(state.players.guest.tokens, [54, 0]);
  });

  test('declining a Shield keeps the card and counts as a bite', () => {
    let state = move(roll(freshState({ host: [52, 0], cards: [CARD_TYPES.SHIELD] }), 2, 1), 0, 0);
    assert.equal(state.phase, Phase.SHIELD_DECISION);
    state = Game.reduce(state, Game.prepareShieldDecisionEvent(state, 'host', false));
    assert.equal(state.players.host.tokens[0], 34);
    assert.deepEqual(state.players.host.cards, [CARD_TYPES.SHIELD]);
    assert.ok(state.log.some((e) => e.text.includes('bitten and slid 54 → 34')));
  });
});

describe('cards', () => {
  test('a card square offers two cards, or three when well behind', () => {
    let state = move(roll(freshState(), 6, 1), 0, 0);
    assert.equal(state.phase, Phase.CARD_CHOICE);
    assert.equal(state.pending.cardChoice.options.length, 2);
    state = Game.reduce(state, Game.prepareCardChoiceEvent(state, 'host', 1));
    assert.deepEqual(state.players.host.cards, [OPTIONS[1]]);
    assert.equal(state.turn, 'guest');
    assert.equal(state.passedDie, 1);

    state = move(roll(freshState({ guest: [50, 50] }), 6, 1), 0, 0);
    assert.equal(state.pending.cardChoice.options.length, 3);
  });

  test('a full hand draws nothing', () => {
    const state = move(roll(freshState({ cards: [CARD_TYPES.TRAP, CARD_TYPES.TRAP] }), 6, 1), 0, 0);
    assert.equal(state.turn, 'guest');
    assert.equal(state.players.host.cards.length, 2);
  });

  test('Double Move uses both dice and passes none on', () => {
    let state = roll(freshState({ cards: [CARD_TYPES.DOUBLE_MOVE] }), 2, 5);
    state = Game.reduce(state, Game.prepareDoubleMoveEvent(state, 'host'));
    state = move(state, 0, 1);
    assert.equal(state.turn, 'host');
    assert.deepEqual(state.dice, [2]);
    state = move(state, 1, 0);
    assert.deepEqual(state.players.host.tokens, [5, 2]);
    assert.equal(state.turn, 'guest');
    assert.equal(state.passedDie, null);
  });

  test('Double Move can never be spent without a move to make', () => {
    const state = freshState({ cards: [CARD_TYPES.DOUBLE_MOVE] });
    assert.equal(Game.canPlayDoubleMove(state, 'host'), false); // not rolled yet
    assert.equal(Game.reduce(state, Game.prepareDoubleMoveEvent(state, 'host')), state);
  });

  test('Swap trades places, ends the turn and leaves the passed die', () => {
    let state = freshState({ host: [10, 0], guest: [60, 0], cards: [CARD_TYPES.SWAP] });
    state.passedDie = 4;
    state = Game.reduce(state, Game.prepareSwapEvent(state, 'host', 0, 0));
    assert.equal(state.players.host.tokens[0], 60);
    assert.equal(state.players.guest.tokens[0], 10);
    assert.equal(state.turn, 'guest');
    assert.equal(state.passedDie, 4);
  });
});

describe('dice cards', () => {
  test('Reroll replaces both dice, even a passed one, and keeps the turn', () => {
    let state = freshState({ cards: [CARD_TYPES.REROLL] });
    assert.equal(Game.canPlayReroll(state, 'host'), false); // not rolled yet
    state.passedDie = 4;
    state = roll(state, 2);
    state = Game.reduce(state, { type: 'PLAY_REROLL', player: 'host', values: [6, 3] });
    assert.deepEqual(state.dice, [6, 3]);
    assert.equal(state.turn, 'host');
    assert.deepEqual(state.players.host.cards, []);
    assert.equal(state.log.filter((e) => e.kind === 'turn').length, 1);
  });

  test('Flip turns one die to its opposite face', () => {
    let state = roll(freshState({ cards: [CARD_TYPES.FLIP] }), 2, 6);
    state = Game.reduce(state, Game.prepareFlipEvent(state, 'host', 1));
    assert.deepEqual(state.dice, [2, 1]);
    assert.deepEqual(state.players.host.cards, []);
    assert.equal(Game.reduce(state, Game.prepareFlipEvent(state, 'host', 0)), state); // card is gone
  });

  test('neither works once Double Move is running', () => {
    let state = roll(freshState({ cards: [CARD_TYPES.FLIP, CARD_TYPES.DOUBLE_MOVE] }), 2, 6);
    state = Game.reduce(state, Game.prepareDoubleMoveEvent(state, 'host'));
    assert.equal(Game.canPlayFlip(state, 'host', 0), false);
  });
});

describe('quick match', () => {
  test('one pawn each, and getting it home wins', () => {
    let state = Game.createInitialState('Host', 'Guest', 'classic', { quick: true });
    state.players.host.tokens[0] = 97;
    state = roll(state, 3, 1);
    assert.equal(Game.legalMoves(state, 'host').length, 2);
    state = move(state, 0, 0);
    assert.equal(state.winner, 'host');
  });
});

describe('seeded dice', () => {
  test('the same key repeats, and chance comes back afterwards', () => {
    const throwDice = () => withSeed('day-1', () => Array.from({ length: 20 }, Game.rollDie));
    assert.deepEqual(throwDice(), throwDice());
    assert.notDeepEqual(throwDice(), withSeed('day-2', () => Array.from({ length: 20 }, Game.rollDie)));
    assert.notDeepEqual(Array.from({ length: 20 }, Game.rollDie), Array.from({ length: 20 }, Game.rollDie));
  });
});

describe('traps', () => {
  test('only ordinary empty squares are eligible', () => {
    const state = freshState({ host: [50, 0] });
    [0, 1, 50, 100, ...BoardData.CARD_SQUARES, ...BoardData.LADDERS.map((l) => l.from), ...BoardData.SNAKES.map((s) => s.from)]
      .forEach((sq) => assert.equal(Game.isTrapPlaceable(state, sq), false, `square ${sq}`));
    assert.equal(Game.isTrapPlaceable(state, 49), true);
  });

  test('placing one is free, and the zone always contains it', () => {
    for (let sq = 1; sq < 100; sq++) {
      for (let i = 0; i < 12; i++) {
        const before = freshState({ cards: [CARD_TYPES.TRAP] });
        if (!Game.isTrapPlaceable(before, sq)) continue;
        const state = Game.reduce(before, Game.prepareTrapEvent(before, 'host', sq));
        const [from, to] = state.traps[sq].zone;
        assert.ok(from >= 1 && to <= 99 && from <= sq && sq <= to, `${sq} in ${from}-${to}`);
        assert.equal(to - from + 1, Game.TRAP_ZONE_SIZE);
        assert.equal(state.turn, 'host');
        assert.equal(state.phase, Phase.ROLLING);
      }
    }
  });

  test('knocks a rival back a fixed distance, once, and never its owner', () => {
    const trap = (owner) => ({ 25: { owner, zone: [22, 27] } });
    let state = freshState({ host: [19, 0] });
    state.traps = trap('guest');
    state = move(roll(state, 6, 1), 0, 0);
    assert.equal(state.players.host.tokens[0], 25 - Game.TRAP_KNOCKBACK);
    assert.deepEqual(state.traps, {});

    state = freshState({ host: [19, 0] });
    state.traps = trap('host');
    state = move(roll(state, 6, 1), 0, 0);
    assert.equal(state.players.host.tokens[0], 25);
  });
});

describe('previews', () => {
  test('risk counts the die being handed over', () => {
    const state = roll(freshState({ host: [40, 0], guest: [39, 0] }), 3, 4);
    assert.equal(Game.previewMove(state, 'host', 0, 0).risk, 1); // 43, leaving the 4 that hits it
    assert.equal(Game.previewMove(state, 'host', 0, 1).risk, 1 / 6); // 44, leaving a harmless 3
  });

  test('what a preview promises is what the engine does', () => {
    for (let i = 0; i < 3000; i++) {
      const sq = () => { const n = Math.floor(Math.random() * 100); return BoardData.getSnake(n) || BoardData.getLadder(n) ? 0 : n; };
      const state = roll(freshState({ host: [sq(), 0], guest: [sq(), 0] }), Game.rollDie(), Game.rollDie());
      Game.legalMoves(state, 'host').forEach(({ tokenIndex, dieIndex }) => {
        const p = Game.previewMove(state, 'host', tokenIndex, dieIndex);
        const after = move(state, tokenIndex, dieIndex);
        assert.equal(after.players.host.tokens[tokenIndex], p.to);
        assert.equal(after.moveTrace.some((t) => t.kind === 'capture'), p.captures);
      });
    }
  });
});

// ---------------------------------------------------------------- whole matches
function computerStep(state, level) {
  const p = state.turn;
  if (state.phase === Phase.SHIELD_DECISION) return Game.prepareShieldDecisionEvent(state, p, AI.shouldUseShield(state, p, level));
  if (state.phase === Phase.CARD_CHOICE) return Game.prepareCardChoiceEvent(state, p, AI.chooseCardOption(state, p, level));
  if (state.phase === Phase.CHOOSE_TOKEN) {
    const m = AI.chooseMove(state, p, level);
    if (m.type === 'reroll') return Game.prepareRerollEvent(state, p);
    if (m.type === 'flip') return Game.prepareFlipEvent(state, p, m.dieIndex);
    return m.type === 'double' ? Game.prepareDoubleMoveEvent(state, p) : Game.prepareMoveEvent(state, p, m.tokenIndex, m.dieIndex);
  }
  const trap = AI.chooseTrapSquare(state, p, level);
  if (trap !== null) return Game.prepareTrapEvent(state, p, trap);
  const swap = AI.chooseSwap(state, p, level);
  return swap ? Game.prepareSwapEvent(state, p, swap.myIdx, swap.oppIdx) : Game.prepareRollEvent(state, p);
}

const strip = (s) => ({ ...s, startedAt: 0, endedAt: 0, log: s.log.map((e) => e.text) });

describe('whole matches', () => {
  test('every AI level always finishes, and two peers never diverge', () => {
    [...BoardData.getBoardList().map((b) => b.id), 'random-test1', 'random-test2'].forEach((id) => {
      BoardData.setBoard(id);
      ['easy', 'normal', 'hard'].forEach((level) => {
        for (let game = 0; game < 12; game++) {
          let a = Game.createInitialState('Host', 'Guest', id, { quick: game % 3 === 0 });
          let b = JSON.parse(JSON.stringify(a));
          let steps = 0;
          while (!a.winner) {
            assert.ok(steps++ < 6000, `${id}/${level} never finished`);
            const event = JSON.parse(JSON.stringify(computerStep(a, level)));
            const next = Game.reduce(a, event);
            assert.notEqual(next, a, `AI made an illegal move: ${JSON.stringify(event)}`);
            a = next;
            b = Game.reduce(b, event);
            if (steps % 10 === 0) assert.deepEqual(strip(a), strip(b));
          }
          assert.deepEqual(strip(a), strip(b));
          assert.equal(a.history.length, a.log.filter((e) => e.kind === 'turn').length);
        }
      });
    });
    BoardData.setBoard('classic');
  });

  test('the old freeze (pawns on 96 and 99 with Double Move) has an answer', () => {
    let state = freshState({ host: [96, 99], cards: [CARD_TYPES.DOUBLE_MOVE] });
    state = roll(state, 3, 3);
    if (state.turn === 'host') assert.notEqual(Game.reduce(state, computerStep(state, 'normal')), state);
  });
});

describe('guided first match', () => {
  test('the script is legal on its board from start to finish', () => {
    BoardData.setBoard('classic');
    assert.ok(scriptMatchesBoard());
    const tutorial = createTutorial();
    let state = Game.createInitialState('You', 'Computer', 'classic');
    while (state.stats.turns < 7) {
      const { turn, phase } = state;
      let event;
      if (phase === Phase.ROLLING) event = tutorial.roll(Game.prepareRollEvent(state, turn), state);
      else if (phase === Phase.CARD_CHOICE) event = Game.prepareCardChoiceEvent(state, turn, 0);
      else if (turn === 'guest') event = Game.prepareMoveEvent(state, turn, tutorial.computerMove(state).tokenIndex, tutorial.computerMove(state).dieIndex);
      else {
        const allowed = Game.legalMoves(state, turn).filter((m) => tutorial.isAllowed(state, Game.previewMove(state, turn, m.tokenIndex, m.dieIndex)));
        assert.equal(allowed.length, state.stats.turns === 6 ? 4 : 1);
        event = Game.prepareMoveEvent(state, turn, allowed[0].tokenIndex, allowed[0].dieIndex);
      }
      const next = Game.reduce(state, event);
      assert.notEqual(next, state, `script broke on turn ${state.stats.turns}`);
      state = next;
    }
  });
});

describe('createInitialState boardId', () => {
  test('defaults to the active board, or takes an explicit one', () => {
    assert.equal(Game.createInitialState('A', 'B').boardId, BoardData.getBoardId());
    assert.equal(Game.createInitialState('A', 'B', 'switchback').boardId, 'switchback');
  });
});
