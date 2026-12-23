// card-meta.js
// Shared card icon/label/description lookup. The wording is read when asked
// for, so it follows the chosen language.

import { CARD_TYPES } from './game.js';
import { Icon } from './icons.js';
import { T } from './text.js';

const ICONS = {
  [CARD_TYPES.SHIELD]: Icon.shield,
  [CARD_TYPES.SWAP]: Icon.swap,
  [CARD_TYPES.DOUBLE_MOVE]: Icon.fastForward,
  [CARD_TYPES.REROLL]: Icon.reroll,
  [CARD_TYPES.FLIP]: Icon.flip,
  [CARD_TYPES.TRAP]: Icon.trap,
};

export const cardMeta = (type) => ({ icon: ICONS[type], ...T.cards[type] });
