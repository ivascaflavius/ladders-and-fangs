// daily.js
// One shared puzzle a day: everybody gets the same generated board, the same
// dice on the same turn, and the same computer opponent. The first finished
// attempt is the one that counts.

import { buildRecap } from './recap.js';

const STORAGE_KEY = 'laddersAndFangs.daily.v1';
const GAME_URL = 'https://ivascaflavius.github.io/ladders-and-fangs/';
export const DAILY_DIFFICULTY = 'normal';

// The player's own calendar day, as 2026-01-31.
export function todayKey(now = new Date()) {
  const two = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;
}

export const dailyBoardId = (date) => `random-d${date.replace(/-/g, '')}`;

export function prettyDate(date) {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(undefined, { day: 'numeric', month: 'short' });
}

export function getDailyResult(date) {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    return saved && saved.date === date ? saved : null;
  } catch (err) {
    return null;
  }
}

// Ten squares telling the story of the match: blue while you led, orange
// while you trailed.
function strip(leads) {
  return Array.from({ length: 10 }, (_, i) => {
    const lead = leads[Math.round(((i + 1) / 10) * (leads.length - 1))];
    return lead > 0 ? '\u{1F7E6}' : lead < 0 ? '\u{1F7E7}' : '\u2B1C';
  }).join('');
}

export function dailyResultOf(state, player, date) {
  const recap = buildRecap(state, player);
  return {
    date,
    won: state.winner === player,
    turns: state.stats.turns + 1,
    captures: state.log.filter((e) => e.kind === 'capture' && e.text.startsWith(`${state.players[player].name} captured`)).length,
    strip: recap ? strip(recap.leads) : '',
  };
}

// Keeps the first result of the day and returns whichever one counts.
export function recordDailyResult(result) {
  const existing = getDailyResult(result.date);
  if (existing) return existing;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(result));
  } catch (err) {
    /* ignore: it just won't be remembered */
  }
  return result;
}

export function shareText(result) {
  return `Ladders & Fangs daily, ${prettyDate(result.date)}\n${result.won ? 'Won' : 'Lost'} in ${result.turns} turns, ${result.captures} capture${result.captures === 1 ? '' : 's'}\n${result.strip}\n${GAME_URL}`;
}
