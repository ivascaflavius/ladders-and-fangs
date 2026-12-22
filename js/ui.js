// ui.js
// Barrel module: re-exports the board (board-render.js), dice (dice.js),
// modals (modals.js), sound/haptics (audio.js) and screen switching
// (screens.js) under one namespace, plus renders the HUD (players, choice
// panel, card hand, event log, toasts), match setup and menu stats. No game rules live here —
// this layer only reads state and forwards user intent (via callbacks) to
// whoever wires it up (main.js).

import BoardData from './board-data.js';
import Settings from './settings.js';
import Stats from './stats.js';
import { Icon } from './icons.js';
import { CARD_META } from './card-meta.js';
import { CARD_TYPES } from './game.js';
import { pawnSvg, boardPreview, randomPreview, menuHero } from './art.js';
import { renderScene } from './scene.js';
import { highlightChoice } from './board-render.js';
import { highlightDie } from './dice.js';
import { playSound, sleep } from './audio.js';

export * from './screens.js';
export * from './audio.js';
export * from './board-render.js';
export * from './modals.js';
export * from './dice.js';

const el = (id) => document.getElementById(id);

// Replaces every static `data-icon="name"` placeholder in index.html with its
// matching SVG at boot — keeps every hand-authored icon defined in one place
// (icons.js) instead of duplicated as inline markup across the HTML.
export function initStaticIcons() {
  document.querySelectorAll('[data-icon]').forEach((node) => {
    const icon = Icon[node.dataset.icon];
    if (icon) node.innerHTML = icon;
  });
}

// Stamps data-theme on <html> so style.css's [data-theme="light"] overrides
// (or lack thereof, for dark) take effect. Dark is the implicit default from
// :root's own variable values, but the attribute is set explicitly either
// way for clarity.
export function applyTheme() {
  document.documentElement.setAttribute('data-theme', Settings.isDarkTheme() ? 'dark' : 'light');
  applyScenery(document.documentElement.dataset.board || Settings.getBoardId());
}

// Tints the whole app (backdrop, tiles, ladder material) for a board.
export function applyScenery(boardId) {
  const theme = BoardData.getTheme(boardId);
  document.documentElement.dataset.board = theme;
  renderScene(theme, Settings.isDarkTheme());
}

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

// bindSettingsInputs lives in modals.js but needs applyTheme (defined here)
// without creating a circular import — wrap it so main.js's call site
// (`UI.bindSettingsInputs()`) stays unchanged.
import { bindSettingsInputs as bindSettingsInputsBase } from './modals.js';
export function bindSettingsInputs() {
  bindSettingsInputsBase(applyTheme);
}

// ---------------------------------------------------------------- players
// `shared` is pass-and-play: nobody is "you", so names do all the work.
export function renderHeader(state, myPlayer, oppPlayer, shared = false) {
  const turnEl = el('turn-indicator');
  if (state.phase === 'game-over') turnEl.textContent = 'Game over';
  else if (shared) turnEl.textContent = `${state.players[state.turn].name}’s turn`;
  else if (state.turn === myPlayer) turnEl.textContent = 'Your turn';
  else turnEl.innerHTML = `${escapeHtml(state.players[state.turn].name)}'s turn<span class="inline-dots">...</span>`;

  // Colours follow the host/guest role, so a player is the same colour on
  // both screens. Both hands are open: knowing a Swap is coming is part of it.
  [['chip-me', myPlayer, shared ? '' : ' (you)'], ['chip-opp', oppPlayer, '']].forEach(([id, player, suffix]) => {
    const { name, tokens, cards } = state.players[player];
    const chip = el(id);
    chip.className = `player-chip ${player}${state.turn === player ? ' active-turn' : ''}`;
    chip.innerHTML = `<span class="chip-name">${escapeHtml(name)}${suffix}</span>
      <span class="chip-tokens">${(state.quick ? tokens.slice(0, 1) : tokens).map((sq, i) => `<span>${pawnSvg(player, i)}${sq === BoardData.LAST_SQUARE ? Icon.lock : sq || '–'}</span>`).join('')}</span>
      <span class="chip-cards">${cards.map((c) => `<span title="${CARD_META[c].label}">${CARD_META[c].icon}</span>`).join('')}</span>`;
  });
  el('stat-turn').textContent = `Turn ${state.stats.turns + 1}`;
}

// Subtle colored glow around the game screen's edges echoing whose turn it
// is (host/guest color, same mapping as the player chips) — readable at a
// glance without having to read the turn-indicator text, useful when the
// board itself is zoomed in on mobile. `player` is null to clear it (e.g.
// game over).
export function setTurnGlow(player) {
  const layout = el('game-layout');
  if (!layout) return;
  layout.classList.toggle('turn-glow-host', player === 'host');
  layout.classList.toggle('turn-glow-guest', player === 'guest');
}

export function renderGameTimer(startedAt, endedAt) {
  const elapsedMs = (endedAt || Date.now()) - startedAt;
  const totalSeconds = Math.max(0, Math.floor(elapsedMs / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  el('stat-time').textContent = `${mins}:${String(secs).padStart(2, '0')}`;
}

// ---------------------------------------------------------------- choice panel
// Every decision in a turn shows up here, under (or beside) the board, never
// on top of it. options: [{ html, cls, disabled, choice, onPick, onHover }]
export function showPanel({ prompt, coach = false, options = [], cancel = null }) {
  const promptEl = el('panel-prompt');
  promptEl.innerHTML = prompt;
  promptEl.classList.toggle('coach', coach);
  const row = el('panel-options');
  row.innerHTML = '';
  row.classList.toggle('many', options.length > 2);
  row.classList.toggle('cards', options.some((opt) => opt.cls === 'option-card'));
  options.forEach((opt) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `option ${opt.cls || ''}`;
    btn.innerHTML = opt.html;
    btn.disabled = !!opt.disabled;
    if (opt.choice !== undefined) btn.dataset.choice = String(opt.choice);
    btn.addEventListener('click', opt.onPick);
    const hover = opt.onHover || (() => {});
    ['pointerenter', 'focus'].forEach((type) => btn.addEventListener(type, () => hover(true)));
    ['pointerleave', 'blur'].forEach((type) => btn.addEventListener(type, () => hover(false)));
    row.appendChild(btn);
  });
  const cancelBtn = el('btn-panel-cancel');
  cancelBtn.classList.toggle('hidden', !cancel);
  cancelBtn.onclick = cancel;
}

const die = (n) => `<span class="die-glyph">${Icon.diceFace(n)}</span>`;
const place = (sq) => (sq === 0 ? 'Start' : sq);
const tag = (cls, html) => `<span class="tag ${cls}">${html}</span>`;

function moveTags(p) {
  const tags = [];
  if (p.finishes) tags.push(tag('good', 'Home!'));
  if (p.captures) tags.push(tag('good', 'Captures'));
  if (p.type === 'ladder') tags.push(tag('good', 'Ladder'));
  if (p.card) tags.push(tag('card', 'Card'));
  if (p.type === 'snake') tags.push(p.shielded ? tag('card', 'Fang · Shield ready') : tag('bad', 'Fang'));
  if (p.bounced) tags.push(tag('', 'Bounces'));
  if (p.inTrapZone) tags.push(tag('bad', 'Trap zone'));
  if (p.risk > 0) tags.push(tag(p.risk >= 0.5 ? 'bad' : 'warn', `Risk ${Math.round(p.risk * 100)}%`));
  if (p.leaves) tags.push(tag('leaves', `Leaves ${die(p.leaves)}`));
  return tags.join('');
}

export function moveOption(p, player, index, onPick) {
  return {
    html: `<span class="option-main">${die(p.die)}${pawnSvg(player, p.tokenIndex)}<span>${place(p.from)} → <b>${place(p.to)}</b></span></span><span class="tags">${moveTags(p)}</span>`,
    choice: index,
    disabled: p.disabled,
    onPick,
    onHover: (on) => { highlightChoice(on ? index : null); highlightDie(on ? p.dieIndex : null); },
  };
}

export function cardOption(cardType, onPick) {
  const meta = CARD_META[cardType];
  return { cls: 'option-card', html: `<span class="option-main">${meta.icon}<b>${meta.label}</b></span><span class="option-desc">${meta.desc}</span>`, onPick };
}

export function swapOption(myPlayer, oppPlayer, myIdx, oppIdx, myPos, oppPos, onPick, onHover) {
  return {
    html: `<span class="option-main">${pawnSvg(myPlayer, myIdx)}<span>${place(myPos)}</span>${Icon.swap}${pawnSvg(oppPlayer, oppIdx)}<span>${place(oppPos)}</span></span>`,
    onPick,
    onHover,
  };
}

export function flipOption(from, to, onPick) {
  return { html: `<span class="option-main">${die(from)}<span>→</span>${die(to)}<span>Turn the ${from} into a <b>${to}</b></span></span>`, onPick };
}

// The random pick when time runs out: a highlight cycles and slows to a stop.
export async function animatePanelRoulette(chosenIndex) {
  const buttons = Array.from(document.querySelectorAll('#panel-options .option:not(:disabled)'));
  if (buttons.length === 0) return;
  for (let i = 0; i <= 10; i++) {
    const at = i === 10 ? chosenIndex % buttons.length : i % buttons.length;
    buttons.forEach((b, j) => b.classList.toggle('hot', j === at));
    playSound('click');
    // eslint-disable-next-line no-await-in-loop
    await sleep(70 + i * 14);
  }
  await sleep(300);
}

export function setRollButton(enabled, label) {
  const btn = el('btn-roll');
  btn.disabled = !enabled;
  btn.textContent = label;
}

// ---------------------------------------------------------------- reactions
export function renderEmoteMenu(emotes, onPick) {
  const menu = el('emote-menu');
  menu.innerHTML = '';
  emotes.forEach((text, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.textContent = text;
    btn.addEventListener('click', () => onPick(i));
    menu.appendChild(btn);
  });
}

export function toggleEmoteMenu(open) {
  const menu = el('emote-menu');
  menu.classList.toggle('hidden', !open);
  el('btn-emote').setAttribute('aria-expanded', String(open));
  if (!open) return;
  const at = el('btn-emote').getBoundingClientRect();
  menu.style.top = `${at.bottom + 8}px`;
  menu.style.left = `${Math.max(8, Math.min(at.left, window.innerWidth - menu.offsetWidth - 8))}px`;
}

// A speech bubble under the sender's name.
const emoteTimers = {};
export function showEmote(side, text) {
  const bubble = el(`emote-${side}`);
  const at = el(`chip-${side}`).getBoundingClientRect();
  bubble.textContent = text;
  bubble.style.left = `${at.left + 12}px`;
  bubble.style.top = `${at.bottom + 6}px`;
  bubble.classList.add('show');
  clearTimeout(emoteTimers[side]);
  emoteTimers[side] = setTimeout(() => bubble.classList.remove('show'), 2600);
}

// One countdown for the whole turn: a bar above the panel. null hides it.
export function setTurnTimer(remainingSec, totalSec) {
  const bar = el('turn-timer');
  bar.classList.toggle('hidden', remainingSec === null);
  if (remainingSec === null) return;
  bar.classList.toggle('urgent', remainingSec <= 10);
  bar.firstElementChild.style.transform = `scaleX(${Math.max(0, remainingSec / totalSec)})`;
  bar.lastElementChild.textContent = remainingSec <= 10 ? `${remainingSec}s` : '';
}

// ---------------------------------------------------------------- cards
// Two fixed slots, always visible, so the footer never reflows. `playable`
// says which card types can be used at this moment.
export function renderCardHand(state, myPlayer, playable, onPlayCard) {
  const cards = state.players[myPlayer].cards;
  el('card-hand').querySelectorAll('.card-slot').forEach((slot, i) => {
    const type = cards[i];
    const meta = CARD_META[type];
    slot.className = `card-slot${type ? ' filled' : ''}${type && playable.includes(type) ? ' playable' : ''}`;
    slot.innerHTML = type ? `${meta.icon}<small>${meta.label}</small>` : '';
    slot.disabled = !type;
    slot.title = type ? `${meta.label}: ${meta.desc}` : 'Empty card slot';
    slot.onclick = type ? () => onPlayCard(type) : null;
  });
}

export const CARD_HINTS = {
  [CARD_TYPES.SHIELD]: 'Shield: you’ll be asked when a snake bites',
  [CARD_TYPES.SWAP]: 'Swap: play it at the start of your turn, instead of rolling',
  [CARD_TYPES.DOUBLE_MOVE]: 'Double: roll first, then play it to use both dice',
  [CARD_TYPES.REROLL]: 'Reroll: roll first, then play it to throw both dice again',
  [CARD_TYPES.FLIP]: 'Flip: roll first, then play it to turn a die over',
  [CARD_TYPES.TRAP]: 'Trap: play it at the start of your turn, then roll as usual',
};

// ---------------------------------------------------------------- match setup
const DIFFICULTIES = [
  ['easy', 'Easy', 'Rushes ahead, misses danger'],
  ['normal', 'Normal', 'Plays sensibly, slips up'],
  ['hard', 'Hard', 'Thinks a turn ahead'],
];

const LENGTHS = [
  [false, 'Full match', 'Two pawns each'],
  [true, 'Quick match', 'One pawn each, half the time'],
];

const SETUP_TITLES = { host: 'Host a game', computer: 'Play vs Computer', local: 'Two players, one device' };

export function renderSetup(mode) {
  el('setup-title').textContent = SETUP_TITLES[mode];
  el('btn-setup-start').textContent = mode === 'host' ? 'Create room' : 'Start match';
  el('setup-difficulty').classList.toggle('hidden', mode !== 'computer');
  el('setup-rival').classList.toggle('hidden', mode !== 'local');
  el('setup-rival-name').value = Settings.getRivalName();
  const refresh = () => renderSetup(mode);

  const boards = el('setup-boards');
  boards.innerHTML = '';
  const random = { id: BoardData.RANDOM_BOARD_ID, name: 'Random', tagline: 'New every match' };
  [...BoardData.getBoardList(), random].forEach((board) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'board-option';
    btn.dataset.board = BoardData.getTheme(board.id); // scopes the theme's tile and ladder colours
    btn.setAttribute('aria-pressed', String(Settings.getBoardId() === board.id));
    btn.innerHTML = `${board === random ? randomPreview() : boardPreview(board)}<b>${board.name}</b><small>${board.tagline}</small>`;
    btn.onclick = () => { Settings.setBoardId(board.id); applyScenery(board.id); refresh(); };
    boards.appendChild(btn);
  });

  const segments = (id, choices, current, onPick) => {
    const row = el(id);
    row.innerHTML = '';
    choices.forEach(([value, label, desc]) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.setAttribute('aria-pressed', String(current === value));
      btn.innerHTML = `<b>${label}</b><small>${desc}</small>`;
      btn.onclick = () => { onPick(value); refresh(); };
      row.appendChild(btn);
    });
  };
  segments('setup-length', LENGTHS, Settings.isQuickMatch(), Settings.setQuickMatch);
  segments('setup-levels', DIFFICULTIES, Settings.getAiDifficulty(), Settings.setAiDifficulty);
}

export function renderMenuHero() {
  el('menu-hero').innerHTML = menuHero();
}

// ---------------------------------------------------------------- log
let lastLogLen = 0;
// Written to both the log dialog and the live log beside the board on big
// screens (style.css decides whether that one shows).
const logEls = () => [el('event-log'), el('live-log')];

// The log is append-only within a match (game.js never rewrites earlier
// entries), so only the new entries since the last render need DOM nodes —
// clearing and rebuilding the *entire* history on every single new line
// would make a long match's log panel do O(n) work per entry, i.e. O(n^2)
// DOM churn over the course of the game, for no benefit since nothing
// earlier ever changes.
export function renderLog(state) {
  if (state.log.length === lastLogLen) return;
  const hostName = state.players.host.name;
  const guestName = state.players.guest.name;
  for (let i = lastLogLen; i < state.log.length; i++) {
    const entry = state.log[i];
    const div = document.createElement('div');
    const isTurn = entry.text.startsWith('Turn ');
    let className = isTurn ? 'log-entry log-entry-turn' : 'log-entry';
    // Turn headers ("Turn 4 — Flavius") name the player whose turn is
    // starting; color them by host/guest role (same mapping as the player
    // chips) so the log is scannable without reading every name.
    if (isTurn) {
      if (entry.text.endsWith(`— ${hostName}`)) className += ' log-entry-turn-host';
      else if (entry.text.endsWith(`— ${guestName}`)) className += ' log-entry-turn-guest';
    }
    div.className = className;
    // A move that lands a token on the finish square (100) is worth calling
    // out with a lock glyph, since that token is now locked in for good.
    if (/→ 100\b/.test(entry.text)) {
      div.classList.add('log-entry-lock');
      div.innerHTML = `<span class="inline-icon">${Icon.lock}</span><span>${escapeHtml(entry.text)}</span>`;
    } else {
      div.textContent = entry.text;
    }
    logEls().forEach((logEl, n) => logEl.appendChild(n ? div.cloneNode(true) : div));
  }
  lastLogLen = state.log.length;
  logEls().forEach((logEl) => { logEl.scrollTop = logEl.scrollHeight; });
}

export function resetLogTracking() {
  lastLogLen = 0;
  logEls().forEach((logEl) => { logEl.innerHTML = ''; });
}

// ---------------------------------------------------------------- transient center-screen toast
let toastTimer = null;
export function flashEventToast(text, iconHtml) {
  const toast = el('event-toast');
  toast.innerHTML = (iconHtml ? `${iconHtml} ` : '') + escapeHtml(text);
  toast.classList.remove('show');
  void toast.offsetWidth; // restart animation
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 1400);
}

// ---------------------------------------------------------------- menu stats
// Renders into the Stats modal's body (see modals.js's openStatsModal) —
// moved off the main menu itself since a stats block permanently on the
// menu pushed the menu buttons below the fold on short/toolbar-heavy
// mobile viewports.
export function renderMenuStats(stats) {
  const panel = el('stats-modal-body');
  if (!panel) return;
  if (!stats || stats.gamesPlayed === 0) {
    panel.innerHTML = `<div class="menu-stat-row"><span>No games played yet — go win one!</span></div>`;
    return;
  }
  const winRate = Math.round((stats.wins / stats.gamesPlayed) * 100);
  const rows = [
    [Icon.trophy, `${stats.gamesPlayed} games played — ${winRate}% win rate`],
  ];
  if (stats.vsComputerGamesPlayed > 0) {
    const aiWinRate = Math.round((stats.vsComputerWins / stats.vsComputerGamesPlayed) * 100);
    rows.push([Icon.computer, `${aiWinRate}% win rate vs AI`]);
  }
  if (stats.longestSnakeSlide > 0) rows.push([Icon.snake, `Longest slide: ${stats.longestSnakeSlide} squares`]);
  if (stats.longestLadderClimb > 0) rows.push([Icon.ladder, `Longest climb: ${stats.longestLadderClimb} squares`]);
  if (stats.trapsSprungByMe > 0) rows.push([Icon.trap, `${stats.trapsSprungByMe} of your traps sprung`]);
  if (stats.currentStreak >= 2) rows.push([Icon.fastForward, `Current win streak: ${stats.currentStreak}`]);
  if (stats.bestStreak >= 2) rows.push([Icon.trophy, `Best win streak: ${stats.bestStreak}`]);

  const rowsHtml = rows
    .map(([icon, text]) => `<div class="menu-stat-row"><span class="menu-stat-icon">${icon}</span><span>${escapeHtml(text)}</span></div>`)
    .join('');

  const unlocked = Stats.getUnlockedAchievements(stats);
  const unlockedIds = new Set(unlocked.map((a) => a.id));
  const achievementsHtml = `
    <div class="menu-stat-section-label">Achievements (${unlocked.length}/${Stats.ACHIEVEMENTS.length})</div>
    <div class="achievement-grid">
      ${Stats.ACHIEVEMENTS.map((a) => {
        const isUnlocked = unlockedIds.has(a.id);
        return `<div class="achievement-badge${isUnlocked ? ' unlocked' : ''}">
          <span class="achievement-badge-icon">${Icon[a.icon]}</span>
          <span class="achievement-badge-label">${escapeHtml(a.label)}</span>
          <span class="achievement-badge-desc">${escapeHtml(a.desc)}</span>
        </div>`;
      }).join('')}
    </div>`;

  // Per-board breakdown — every board shows up (in the same order as the
  // board picker in Settings), even ones never played, so the list reads as
  // a complete roster rather than leaving the viewer wondering if a board
  // they haven't tried yet is even tracked.
  const byBoard = stats.byBoard || {};
  const boardRowsHtml = [...BoardData.getBoardList(), { id: BoardData.RANDOM_BOARD_ID, name: 'Random' }]
    .map(({ id, name }) => {
      const boardStats = byBoard[id];
      const text = boardStats && boardStats.gamesPlayed > 0
        ? (() => {
          const { gamesPlayed, wins } = boardStats;
          const winRatePct = Math.round((wins / gamesPlayed) * 100);
          return `${name}: ${gamesPlayed} game${gamesPlayed === 1 ? '' : 's'} — ${winRatePct}% win rate`;
        })()
        : `${name}: Not yet played`;
      return `<div class="menu-stat-row"><span class="menu-stat-icon">${Icon.ladder}</span><span>${escapeHtml(text)}</span></div>`;
    })
    .join('');

  panel.innerHTML = `${rowsHtml}<div class="menu-stat-section-label">By board</div>${boardRowsHtml}` + achievementsHtml;
}
