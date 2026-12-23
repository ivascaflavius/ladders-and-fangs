// settings.js
// Single source of truth for user-facing settings (name, sound, haptics),
// backed by localStorage. Other modules should only read/write settings
// through this module rather than touching localStorage directly.

import BoardData from './board-data.js';
import { T, LANGUAGES, deviceLanguage } from './text.js';

const STORAGE_KEY = 'laddersAndFangs.settings.v1';

const DEFAULTS = {
  playerName: '',
  language: '', // empty follows the device
  soundOn: true,
  hapticsOn: true,
  themeDark: true,
  volume: 80,
  musicVolume: 40,
  aiDifficulty: 'normal', // 'easy' | 'normal' | 'hard'
  boardId: BoardData.DEFAULT_BOARD_ID,
  tutorialDone: false,
  quickMatch: false,
  soloTimer: false, // online matches always run the turn timer
  rivalName: '',
};

function randomSuffix() {
  return Math.floor(1000 + Math.random() * 9000);
}

function load() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULTS };
    const parsed = JSON.parse(raw);
    return { ...DEFAULTS, ...parsed };
  } catch (err) {
    return { ...DEFAULTS };
  }
}

let state = load();
const listeners = new Set();

function persist() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (err) {
    // localStorage unavailable (private mode, quota, etc.) — settings just
    // won't persist across reloads; game still functions this session.
  }
  listeners.forEach((fn) => fn(state));
}

function getPlayerName() {
  if (state.playerName && state.playerName.trim().length > 0) {
    return state.playerName.trim();
  }
  // Generate the fallback name once and persist it, so it stays stable
  // across repeated calls (e.g. re-sent on every reconnect) and reloads.
  const fallback = `${T.player}${randomSuffix()}`;
  state.playerName = fallback;
  persist();
  return fallback;
}

function setPlayerName(name) {
  state.playerName = (name || '').trim();
  persist();
}

function getLanguage() {
  return Object.hasOwn(LANGUAGES, state.language) ? state.language : deviceLanguage();
}

function setLanguage(id) {
  if (!Object.hasOwn(LANGUAGES, id)) return;
  state.language = id;
  persist();
}

function isSoundOn() {
  return !!state.soundOn;
}

function setSoundOn(on) {
  state.soundOn = !!on;
  persist();
}

function isHapticsOn() {
  return !!state.hapticsOn;
}

function setHapticsOn(on) {
  state.hapticsOn = !!on;
  persist();
}

function isDarkTheme() {
  return state.themeDark !== false;
}

function setDarkTheme(on) {
  state.themeDark = !!on;
  persist();
}

function getVolume() {
  const v = Number(state.volume);
  return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 80;
}

function setVolume(v) {
  const n = Number(v);
  state.volume = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 80;
  persist();
}

function getMusicVolume() {
  const v = Number(state.musicVolume);
  return Number.isFinite(v) ? Math.max(0, Math.min(100, v)) : 40;
}

function setMusicVolume(v) {
  const n = Number(v);
  state.musicVolume = Number.isFinite(n) ? Math.max(0, Math.min(100, n)) : 40;
  persist();
}

function getAiDifficulty() {
  return state.aiDifficulty || 'normal';
}

function setAiDifficulty(level) {
  if (!['easy', 'normal', 'hard'].includes(level)) return;
  state.aiDifficulty = level;
  persist();
}

// This is only the player's own preferred board for matches THEY start
// (vs-computer, or hosting) — a joined multiplayer match always uses
// whatever board the host picked, regardless of this setting.
function getBoardId() {
  return state.boardId === BoardData.RANDOM_BOARD_ID || BoardData.isValidBoardId(state.boardId) ? state.boardId : BoardData.DEFAULT_BOARD_ID;
}

function setBoardId(id) {
  if (id !== BoardData.RANDOM_BOARD_ID && !BoardData.isValidBoardId(id)) return;
  state.boardId = id;
  persist();
}

function isQuickMatch() {
  return !!state.quickMatch;
}

function setQuickMatch(on) {
  state.quickMatch = !!on;
  persist();
}

function isSoloTimerOn() {
  return !!state.soloTimer;
}

function setSoloTimerOn(on) {
  state.soloTimer = !!on;
  persist();
}

// The second player's name in pass-and-play.
function getRivalName() {
  return (state.rivalName || '').trim();
}

function setRivalName(name) {
  state.rivalName = (name || '').trim();
  persist();
}

function isTutorialDone() {
  return !!state.tutorialDone;
}

function setTutorialDone() {
  state.tutorialDone = true;
  persist();
}

function onChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

function vibrate(pattern) {
  if (!isHapticsOn()) return;
  if (typeof navigator === 'undefined' || typeof navigator.vibrate !== 'function') return;
  try {
    navigator.vibrate(pattern);
  } catch (err) {
    // no-op: vibration not supported/allowed
  }
}

const Settings = {
  getPlayerName,
  setPlayerName,
  getLanguage,
  setLanguage,
  isSoundOn,
  setSoundOn,
  isHapticsOn,
  setHapticsOn,
  isDarkTheme,
  setDarkTheme,
  getVolume,
  setVolume,
  getMusicVolume,
  setMusicVolume,
  getAiDifficulty,
  setAiDifficulty,
  getBoardId,
  setBoardId,
  isQuickMatch,
  setQuickMatch,
  isSoloTimerOn,
  setSoloTimerOn,
  getRivalName,
  setRivalName,
  isTutorialDone,
  setTutorialDone,
  onChange,
  vibrate,
};

export default Settings;
