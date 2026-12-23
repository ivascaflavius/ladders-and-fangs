// modals.js
// Dialogs that sit over the whole app: settings, quick rules, stats, event
// log, disconnect, game over and the generic confirm. Choices made during a
// turn are NOT here — they live in the footer panel (ui.js) so the board
// stays visible while you decide.

import BoardData from './board-data.js';
import Settings from './settings.js';
import { Icon } from './icons.js';
import { showScreen } from './screens.js';
import { pawnSvg } from './art.js';
import { renderRecap } from './recap.js';
import { APP_VERSION } from './version.js';
import { T, LANGUAGES } from './text.js';

const el = (id) => document.getElementById(id);

function escapeHtml(text) {
  const div = document.createElement('div');
  div.textContent = text;
  return div.innerHTML;
}

export function hideOverlay(id) {
  el(id).classList.add('hidden');
}

// The End Match button is always available once the overlay shows — the
// player shouldn't be stuck waiting out a grace period with no way out.
export function showDisconnectOverlay(message, onAbandon) {
  const overlay = el('disconnect-overlay');
  el('disconnect-message').textContent = message;
  const btn = el('btn-abandon-disconnected');
  btn.onclick = onAbandon;
  overlay.classList.remove('hidden');
}

export function hideDisconnectOverlay() {
  hideOverlay('disconnect-overlay');
}

// Shown when the OPPONENT pauses a P2P match — blocks the board/roll (via
// this overlay sitting on top) but a quit path stays available, matching
// the disconnect overlay's "you're not trapped" philosophy.
export function showOpponentPausedOverlay(onQuit) {
  const overlay = el('opponent-paused-overlay');
  el('btn-opponent-paused-quit').onclick = onQuit;
  overlay.classList.remove('hidden');
}

export function hideOpponentPausedOverlay() {
  hideOverlay('opponent-paused-overlay');
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.round(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function formatTokenSquare(square) {
  return square === BoardData.LAST_SQUARE
    ? `<span class="inline-icon">${Icon.lock}</span>100`
    : String(square);
}

function renderGameOverTokenRow(label, rowClass, player, tokens, quick) {
  const values = tokens
    .slice(0, quick ? 1 : 2)
    .map((sq, idx) => `${pawnSvg(player, idx)}<span class="game-over-token-pos">${formatTokenSquare(sq)}</span>`)
    .join('');
  return `
    <div class="game-over-token-row ${rowClass}">
      <span class="game-over-token-label">${escapeHtml(label)}</span>
      <span class="game-over-token-values">${values}</span>
    </div>
  `;
}

// `state` and `viewer` are for the recap chart, drawn from the viewer's side.
export function showGameOver(didWin, myName, winnerName, stats, state, viewer) {
  renderRecap(el('game-over-recap'), state, viewer);
  const [mine, theirs] = stats.shared ? [state.players[viewer].name, state.players[viewer === 'host' ? 'guest' : 'host'].name].map(escapeHtml) : [T.over.you, T.over.opponent];
  el('game-over-title').innerHTML = didWin
    ? `${T.over.youWin} <span class="inline-icon">${Icon.trophy}</span>`
    : escapeHtml(T.over.wins(winnerName));

  const tokensEl = el('game-over-tokens');
  if (stats && stats.winnerTokens && stats.loserTokens) {
    tokensEl.innerHTML =
      renderGameOverTokenRow(T.over.winner(winnerName), 'winner', stats.winnerPlayer, stats.winnerTokens, state.quick) +
      renderGameOverTokenRow(stats.loserName, 'loser', stats.loserPlayer, stats.loserTokens, state.quick);
  } else {
    tokensEl.innerHTML = '';
  }

  const statsEl = el('game-over-stats');
  if (stats) {
    const extraRows = [];
    if (stats.longestSlide > 0) {
      extraRows.push(`<div class="game-over-stat-row"><span><span class="game-over-stat-icon">${Icon.snake}</span>${T.over.slide}</span><strong>${stats.longestSlide}</strong></div>`);
    }
    if (stats.longestClimb > 0) {
      extraRows.push(`<div class="game-over-stat-row"><span><span class="game-over-stat-icon">${Icon.ladder}</span>${T.over.climb}</span><strong>${stats.longestClimb}</strong></div>`);
    }
    if (stats.trapsSprungTotal > 0) {
      extraRows.push(`<div class="game-over-stat-row"><span><span class="game-over-stat-icon">${Icon.trap}</span>${T.over.traps}</span><strong>${stats.trapsSprungTotal}</strong></div>`);
    }
    statsEl.innerHTML = `
      <div class="game-over-stat-row"><span><span class="game-over-stat-icon">${Icon.stopwatch}</span>${T.over.time}</span><strong>${formatDuration(stats.durationMs)}</strong></div>
      <div class="game-over-stat-row"><span><span class="game-over-stat-icon">${Icon.refresh}</span>${T.over.turns}</span><strong>${stats.turns}</strong></div>
      <div class="game-over-stat-row"><span><span class="game-over-stat-icon">${Icon.card}</span>${T.over.cardsUsed(mine)}</span><strong>${stats.myCardsPlayed}</strong></div>
      <div class="game-over-stat-row"><span><span class="game-over-stat-icon">${Icon.card}</span>${T.over.cardsUsed(theirs)}</span><strong>${stats.oppCardsPlayed}</strong></div>
      ${extraRows.join('')}
    `;
  } else {
    statsEl.innerHTML = '';
  }

  showScreen('screen-game-over');
}

// A modest confetti burst on a win — plain absolutely-positioned divs
// falling with a CSS keyframe, no canvas/library needed. Self-cleans after
// the animation finishes so repeated rematches don't pile up stale nodes.
const CONFETTI_COLORS = ['var(--host-color)', 'var(--guest-color)', 'var(--accent)', '#fff3d6'];

export function spawnConfetti(count = 46) {
  const layer = el('confetti-layer');
  if (!layer) return;
  layer.innerHTML = '';
  for (let i = 0; i < count; i++) {
    const piece = document.createElement('span');
    piece.className = 'confetti-piece';
    piece.style.left = `${Math.random() * 100}%`;
    piece.style.background = CONFETTI_COLORS[i % CONFETTI_COLORS.length];
    piece.style.animationDelay = `${Math.random() * 0.5}s`;
    piece.style.animationDuration = `${1.8 + Math.random() * 1.2}s`;
    piece.style.setProperty('--drift', `${(Math.random() - 0.5) * 120}px`);
    piece.style.setProperty('--spin', `${(Math.random() - 0.5) * 720}deg`);
    layer.appendChild(piece);
  }
  setTimeout(() => { layer.innerHTML = ''; }, 3200);
}

// ---------------------------------------------------------------- pass the device
// Covers the board so the next player's hidden traps aren't shown to the
// person who just played.
export function showHandover(name, onReady) {
  el('handover-title').textContent = T.handover.title(name);
  el('btn-handover').onclick = () => { hideOverlay('handover-overlay'); onReady(); };
  el('handover-overlay').classList.remove('hidden');
}

export function hideHandover() {
  hideOverlay('handover-overlay');
}

// ---------------------------------------------------------------- generic confirm dialog
// Uses a custom overlay instead of window.confirm(), which some embedded/
// sandboxed browser contexts silently block.
export function showConfirm(message, onConfirm) {
  el('confirm-message').textContent = message;
  const overlay = el('confirm-modal');
  const yes = el('btn-confirm-yes');
  const no = el('btn-confirm-no');
  const cleanup = () => {
    yes.onclick = null;
    no.onclick = null;
    overlay.classList.add('hidden');
  };
  yes.onclick = () => { cleanup(); onConfirm(); };
  no.onclick = () => cleanup();
  overlay.classList.remove('hidden');
}

// ---------------------------------------------------------------- stats
export function openStatsModal() {
  el('stats-modal').classList.remove('hidden');
}

export function closeStatsModal() {
  hideOverlay('stats-modal');
}

// ---------------------------------------------------------------- how to play
export function openHowToPlay() {
  el('howtoplay-modal').classList.remove('hidden');
}

export function closeHowToPlay() {
  hideOverlay('howtoplay-modal');
}

// ---------------------------------------------------------------- about
export function openAboutModal() {
  el('about-version').textContent = T.about.version(APP_VERSION);
  el('about-modal').classList.remove('hidden');
}

export function closeAboutModal() {
  hideOverlay('about-modal');
}

// ---------------------------------------------------------------- event log modal
export function openLogModal() {
  el('log-modal').classList.remove('hidden');
  const logEl = el('event-log');
  logEl.scrollTop = logEl.scrollHeight;
}

export function closeLogModal() {
  hideOverlay('log-modal');
}

export function openSettingsModal() {
  el('settings-name').value = Settings.getPlayerName();
  el('settings-language').value = Settings.getLanguage();
  el('settings-sound').checked = Settings.isSoundOn();
  el('settings-volume').value = String(Settings.getVolume());
  el('settings-music').value = String(Settings.getMusicVolume());
  el('settings-timer').checked = Settings.isSoloTimerOn();
  el('settings-haptics').checked = Settings.isHapticsOn();
  el('settings-theme-dark').checked = Settings.isDarkTheme();
  el('settings-modal').classList.remove('hidden');
}

export function closeSettingsModal() {
  hideOverlay('settings-modal');
}

export function bindSettingsInputs(applyTheme) {
  el('settings-language').innerHTML = Object.entries(LANGUAGES).map(([id, name]) => `<option value="${id}">${name}</option>`).join('');
  el('settings-language').addEventListener('change', (e) => Settings.setLanguage(e.target.value));
  el('settings-name').addEventListener('change', (e) => Settings.setPlayerName(e.target.value));
  el('settings-sound').addEventListener('change', (e) => Settings.setSoundOn(e.target.checked));
  el('settings-volume').addEventListener('input', (e) => Settings.setVolume(e.target.value));
  el('settings-music').addEventListener('input', (e) => Settings.setMusicVolume(e.target.value));
  el('settings-haptics').addEventListener('change', (e) => Settings.setHapticsOn(e.target.checked));
  el('settings-timer').addEventListener('change', (e) => Settings.setSoloTimerOn(e.target.checked));
  el('settings-theme-dark').addEventListener('change', (e) => {
    Settings.setDarkTheme(e.target.checked);
    if (applyTheme) applyTheme();
  });
}
