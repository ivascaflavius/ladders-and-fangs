// card-meta.js
// Shared card icon/label/description lookup.

import { CARD_TYPES, TRAP_KNOCKBACK } from './game.js';
import { Icon } from './icons.js';

export const CARD_META = {
  [CARD_TYPES.SHIELD]: { icon: Icon.shield, label: 'Shield', desc: 'Survive one snake bite' },
  [CARD_TYPES.SWAP]: { icon: Icon.swap, label: 'Swap', desc: 'Instead of rolling, trade places with a rival pawn' },
  [CARD_TYPES.DOUBLE_MOVE]: { icon: Icon.fastForward, label: 'Double', desc: 'Use both dice this turn, and pass none on' },
  [CARD_TYPES.REROLL]: { icon: Icon.reroll, label: 'Reroll', desc: 'After rolling, throw both dice again' },
  [CARD_TYPES.FLIP]: { icon: Icon.flip, label: 'Flip', desc: 'After rolling, turn one die to its opposite face' },
  [CARD_TYPES.TRAP]: { icon: Icon.trap, label: 'Trap', desc: `Hide it before you roll. Knocks a rival back ${TRAP_KNOCKBACK}` },
};
