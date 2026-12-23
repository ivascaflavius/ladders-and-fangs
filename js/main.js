// main.js
// App bootstrap: landing page host/join flow, network wiring, and the
// turn-by-turn glue between game.js (rules) and ui.js (rendering/input).

import Settings from './settings.js';
import {
  joinNetworkRoom,
  generateRoomCode,
  normalizeRoomCode,
  waitForPeer,
  JOIN_TIMEOUT_MS,
  DISCONNECT_GRACE_MS,
} from './network.js';
import * as Game from './game.js';
import * as UI from './ui.js';
import { Icon } from './icons.js';
import * as AI from './ai.js';
import BoardData from './board-data.js';
import Stats from './stats.js';
import { createTutorial, TUTORIAL_BOARD } from './tutorial.js';
import { withSeed } from './rng.js';
import { saveSolo, loadSolo, clearSolo } from './solo-save.js';
import {
  todayKey, dailyBoardId, prettyDate, getDailyResult, dailyResultOf, recordDailyResult, shareText, DAILY_DIFFICULTY,
} from './daily.js';
import { bindKeyboard } from './keyboard.js';
import { T, setLanguage, getLanguage, fillStaticText, logText } from './text.js';
import { PROTOCOL } from './version.js';
import { checkForUpdate, lookForUpdate, applyUpdate, onUpdateReady } from './updates.js';

const SESSION_KEY = 'laddersAndFangs.session.v1';

// ---------------------------------------------------------------- tab title flash
// When it's your turn to roll and the tab is backgrounded, flash the title
// so an async/tabbed-out opponent notices without needing a desktop
// notification permission.
const ORIGINAL_TITLE = document.title;
let titleFlashInterval = null;
let titleFlashOn = false;

function startTitleFlash() {
  if (titleFlashInterval) return;
  titleFlashInterval = setInterval(() => {
    titleFlashOn = !titleFlashOn;
    document.title = titleFlashOn ? `\u{1F3B2} ${T.game.tabTitle} — ${ORIGINAL_TITLE}` : ORIGINAL_TITLE;
  }, 1200);
}

function stopTitleFlash() {
  if (titleFlashInterval) {
    clearInterval(titleFlashInterval);
    titleFlashInterval = null;
  }
  document.title = ORIGINAL_TITLE;
}

function updateTabTitleFlash() {
  const myTurnToAct = document.hidden && gameState && isMyTurn() && gameState.phase === Game.Phase.ROLLING;
  if (myTurnToAct) startTitleFlash();
  else stopTitleFlash();
}

// Deliberately visibilitychange only, not window 'blur' — blur also fires
// for in-tab focus changes (opening a <select>, devtools, clicking another
// window's title bar) that don't mean the player actually left the game, and
// auto-pausing on those was reported as too trigger-happy. visibilitychange
// only fires when the tab itself is actually hidden/backgrounded.
document.addEventListener('visibilitychange', () => {
  UI.setMusicPlaying(!document.hidden && !isPaused);
  if (!document.hidden) {
    stopTitleFlash();
    lookForUpdate();
  }
  else {
    updateTabTitleFlash();
    autoPauseIfInGame();
  }
});

function autoPauseIfInGame() {
  if (!gameState || gameState.phase === Game.Phase.GAME_OVER || isPaused) return;
  pauseGame();
}

let networkRoom = null;
let gameState = null;
let myPlayer = null; // 'host' | 'guest'
let oppPlayer = null;
let disconnectTimer = null;
let disconnectDeadline = null;
// Single-player mode: no networkRoom at all — the "opponent" (always
// 'guest') is played by js/ai.js instead of a remote peer. myPlayer is
// always 'host' in this mode so every existing isMyTurn()-gated input
// handler (roll button, token taps, card hand) already works unmodified.
let vsComputer = false;
let computerActionTimer = null;
// Two people sharing this screen. myPlayer follows whoever's turn it is, so
// everything gated on isMyTurn() works for both of them.
let passAndPlay = false;
// The day being played ("2026-01-31") in a daily challenge, otherwise null.
let dailyDate = null;
const isOnline = () => !vsComputer && !passAndPlay;
// What the player is in the middle of before rolling: null, 'trap' (picking a
// square) or 'swap' (picking two pawns). Purely local until it's confirmed.
let cardMode = null;
// The guided first match (see tutorial.js), or null in a normal one.
let tutorial = null;
// True from the moment we notice the opponent has dropped until they say
// HELLO again — lets us tell "first handshake of the match" apart from
// "they actually came back", so the reconnect toast only fires for the
// latter.
let opponentWasDisconnected = false;
// True while we're the one re-establishing a dropped connection (via
// attemptAutoRejoin) — used the same way, for our own "Reconnected!" toast.
let isRejoining = false;
// Guards against re-recording the same finished match's stats every time
// renderGame() re-runs while still sitting on the game-over screen.
let matchStatsRecorded = false;
// True while WE'VE paused (via the pause menu) — freezes our own timers and
// the AI. Distinct from remoteOpponentPaused: in a P2P match the opponent
// pausing shows US a blocking overlay instead, since only they can resume it.
let isPaused = false;
let remoteOpponentPaused = false;

// ---------------------------------------------------------------- session persistence
// matched: false only for a host who's saved *before* anyone has actually
// joined (see hostGame()) — attemptAutoRejoin() branches on this so a host
// whose tab died/reloaded while still waiting on the very first opponent
// resumes that same wait, instead of being routed through the "reconnect to
// an already-live match within 25s or give up" flow further down, which was
// silently wiping the room (and the still-valid, already-shared code) just
// because nobody happened to join in that particular 25-second window.
function saveSession(roomCode, role, matched = true) {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify({ roomCode, role, matched }));
  } catch (err) {
    /* ignore */
  }
}

function loadSession() {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (err) {
    return null;
  }
}

function clearSession() {
  try {
    localStorage.removeItem(SESSION_KEY);
  } catch (err) {
    /* ignore */
  }
}

// ---------------------------------------------------------------- resuming a local match
const saveSlot = () => (dailyDate ? 'daily' : 'match');

function saveProgress() {
  if (isOnline() || tutorial || !gameState) return;
  if (gameState.phase === Game.Phase.GAME_OVER) clearSolo(saveSlot());
  else saveSolo(saveSlot(), { state: gameState, type: passAndPlay ? 'local' : 'computer', difficulty: matchDifficulty, dailyDate });
}

function resumeSolo(slot) {
  const save = loadSolo(slot);
  if (!save) {
    clearSolo(slot);
    showMenu();
    return;
  }
  beginLocalMatch(save.state, { type: save.type, difficulty: save.difficulty, date: save.dailyDate });
}

// In the daily challenge every random outcome is fixed by the day, the turn
// and what is being drawn, so everyone gets the same luck.
function seeded(kind, fn) {
  return withSeed(dailyDate ? `${dailyDate}:${gameState.stats.turns}:${kind}` : null, fn);
}

// ---------------------------------------------------------------- network send helpers
function send(payload) {
  if (networkRoom) networkRoom.send(payload);
}

// Tears down whatever room connection is currently held, if any. Must be
// called before starting a new host/join/rejoin attempt — otherwise a
// previous room's WebRTC/tracker connections are left dangling (e.g. after
// an auto-rejoin attempt times out), which can prevent a subsequent join
// from ever connecting.
function resetNetwork() {
  if (networkRoom) {
    try {
      networkRoom.leave();
    } catch (err) {
      /* ignore teardown errors */
    }
  }
  networkRoom = null;
}

// Every state change is queued and replayed in order: dice tumble, pawns walk,
// then the screen settles. Events can arrive faster than they animate, so each
// one animates its own snapshot, and controls only come back once the queue
// has caught up with the live state.
let animationChain = Promise.resolve();
let animatedRollId = 0;
let animatedTraceId = 0;
let animatedTraceLen = 0;
let announcedLogLen = 0;
// Bumped whenever a match starts or ends, so animations queued for the
// previous one quietly drop out.
let matchEpoch = 0;

function processStateChange() {
  const snapshot = gameState;
  const epoch = matchEpoch;
  const stale = () => epoch !== matchEpoch;
  stopTurnTimer();
  UI.clearChoices();
  UI.showPanel({ prompt: '' });
  UI.setRollButton(false, T.game.roll);
  animationChain = animationChain
    .then(async () => {
      if (stale()) return;
      if (snapshot.rollId !== animatedRollId) {
        animatedRollId = snapshot.rollId;
        if (snapshot.dice) await UI.animateRoll(snapshot);
        if (stale()) return;
      }
      if (snapshot.moveTraceId !== animatedTraceId) {
        animatedTraceId = snapshot.moveTraceId;
        animatedTraceLen = 0;
      }
      const steps = snapshot.moveTrace.slice(animatedTraceLen);
      animatedTraceLen = snapshot.moveTrace.length;
      if (steps.length > 0) await UI.animateTrace(steps);
    })
    // eslint-disable-next-line no-console
    .catch((err) => console.error('Animation error', err))
    .then(() => {
      if (stale()) return;
      announce(snapshot);
      UI.renderTokens(snapshot);
      if (snapshot !== gameState) return; // more to play before handing over
      renderGame();
      maybeRunComputerTurn();
    });
  return animationChain;
}

function applyAndBroadcast(event) {
  const next = Game.reduce(gameState, event);
  if (next === gameState) {
    renderGame(); // not legal (any more): just give the controls back
    return;
  }
  gameState = next;
  send(event);
  saveProgress();
  processStateChange();
}

// Toasts and sounds for things the board animation doesn't already show.
const TOASTS = {
  capture: Icon.fang, trap: Icon.trap, trapSet: Icon.trap, swap: Icon.swap,
  double: Icon.fastForward, reroll: Icon.reroll, flip: Icon.flip, shield: Icon.shield, forfeit: Icon.hourglass, auto: Icon.hourglass,
};
const LOG_SOUNDS = { trapSet: 'card', swap: 'card', double: 'card', reroll: 'card', flip: 'card', forfeit: 'cardEmpty' };

function announce(state) {
  const fresh = state.log.slice(announcedLogLen);
  announcedLogLen = state.log.length;
  fresh.forEach((entry) => { if (LOG_SOUNDS[entry.kind]) UI.playSound(LOG_SOUNDS[entry.kind]); });
  const notable = fresh.filter((entry) => TOASTS[entry.kind]).pop();
  if (notable) UI.flashEventToast(logText(notable), TOASTS[notable.kind]);
}

// ---------------------------------------------------------------- computer opponent (single-player)
let matchDifficulty = 'normal';

// Takes one decision, then processStateChange() calls back here once it has
// played out — so a turn advances one visible step at a time.
function maybeRunComputerTurn() {
  if (isPaused || !vsComputer || !gameState || gameState.turn !== oppPlayer) return;
  if (tutorial && tutorial.needsAck(gameState)) return;
  const { phase } = gameState;
  if (phase === Game.Phase.GAME_OVER) return;
  clearTimeout(computerActionTimer);
  const epoch = matchEpoch;
  computerActionTimer = setTimeout(() => {
    if (epoch === matchEpoch && !isPaused) applyAndBroadcast(seeded(`computer:${phase}:${gameState.log.length}`, () => computerDecision(phase)));
  }, 550 + Math.random() * 400);
}

function computerDecision(phase) {
  const s = gameState;
  const level = matchDifficulty;
  if (phase === Game.Phase.SHIELD_DECISION) {
    return Game.prepareShieldDecisionEvent(s, oppPlayer, AI.shouldUseShield(s, oppPlayer, level));
  }
  if (phase === Game.Phase.CARD_CHOICE) {
    return Game.prepareCardChoiceEvent(s, oppPlayer, AI.chooseCardOption(s, oppPlayer, level));
  }
  if (phase === Game.Phase.CHOOSE_TOKEN) {
    const move = (tutorial && tutorial.computerMove(s)) || AI.chooseMove(s, oppPlayer, level);
    if (move.type === 'double') return Game.prepareDoubleMoveEvent(s, oppPlayer);
    if (move.type === 'reroll') return rerollEvent(oppPlayer);
    if (move.type === 'flip') return Game.prepareFlipEvent(s, oppPlayer, move.dieIndex);
    return moveEvent(s, oppPlayer, move);
  }
  const trapSquare = AI.chooseTrapSquare(s, oppPlayer, level);
  if (trapSquare !== null) return Game.prepareTrapEvent(s, oppPlayer, trapSquare);
  const swap = AI.chooseSwap(s, oppPlayer, level);
  if (swap) return Game.prepareSwapEvent(s, oppPlayer, swap.myIdx, swap.oppIdx);
  return rollEvent(oppPlayer);
}

function rollEvent(player) {
  const event = seeded('roll', () => Game.prepareRollEvent(gameState, player));
  return tutorial ? tutorial.roll(event, gameState) : event;
}

function rerollEvent(player) {
  return seeded('reroll', () => Game.prepareRerollEvent(gameState, player));
}

function moveEvent(state, player, move, auto = false) {
  // Both halves of a Double Move can reach a card square: draw separately.
  return seeded(`cards:${state.dice.length}`, () => Game.prepareMoveEvent(state, player, move.tokenIndex, move.dieIndex, auto));
}

// ---------------------------------------------------------------- incoming events
function handleIncoming(data) {
  if (!data || !data.type) return;

  if (data.type === 'HELLO') {
    // Copies from before the number existed are all 3.
    const theirs = Number(data.protocol) || 3;
    if (theirs !== PROTOCOL) {
      // A stranger's copy must not end a match that's going fine.
      if (!gameState || opponentWasDisconnected || isRejoining) showVersionMismatch(theirs, !data.reply);
      return;
    }
    if (gameState) {
      // I already have state (I'm the one who stayed connected) — this peer
      // is joining fresh or reconnecting. Tell them who I am and hand them
      // the authoritative state.
      gameState = Game.reduce(gameState, { type: 'SET_NAME', player: oppPlayer, name: data.name });
      // Answer a hello once. Answering an answer would have both sides
      // resyncing each other forever after a reconnect.
      if (!data.reply) {
        send({ type: 'SYNC_STATE', state: gameState });
        send(hello(true));
      }
      // A reloading tab can say "paused" on its way out; it's back now.
      remoteOpponentPaused = false;
      UI.hideOpponentPausedOverlay();
      processStateChange();
      UI.hideDisconnectOverlay();
      clearDisconnectTimer();
      if (opponentWasDisconnected) {
        opponentWasDisconnected = false;
        UI.flashEventToast(T.online.theyReconnected(data.name), Icon.link);
      }
    } else if (myPlayer === 'host') {
      // Host creates the authoritative initial state once the guest says hi.
      // The host's own board choice wins regardless of the guest's — it
      // rides along inside gameState.boardId in the SYNC_STATE sent below,
      // so the guest's client renders the same board rather than its own.
      gameState = Game.createInitialState(Settings.getPlayerName(), data.name, BoardData.resolveBoardId(Settings.getBoardId()), { quick: Settings.isQuickMatch() });
      send(hello(true));
      send({ type: 'SYNC_STATE', state: gameState });
      if (networkRoom) saveSession(networkRoom.roomCode, 'host', true);
      enterGameScreen();
    }
    return;
  }

  if (data.type === 'SYNC_STATE') {
    UI.hideDisconnectOverlay();
    clearDisconnectTimer();
    // After a short drop both sides still hold the match and both offer
    // their copy: keep whichever has seen more of it.
    const sameMatch = gameState && gameState.startedAt === data.state.startedAt;
    if (!sameMatch || data.state.log.length > gameState.log.length) {
      gameState = data.state;
      enterGameScreen();
    }
    if (isRejoining) {
      isRejoining = false;
      UI.flashEventToast(T.online.reconnected, Icon.link);
    }
    return;
  }

  // Rematch is deliberately outside game.js's deterministic reducer, same as
  // HELLO/SYNC_STATE — only the host is authoritative for creating a fresh
  // match, so a guest's click just forwards a request the host acts on.
  if (data.type === 'REMATCH_REQUEST') {
    if (myPlayer === 'host' && gameState) startRematch();
    return;
  }

  // Also outside the reducer, same reasoning as REMATCH_REQUEST — pause is a
  // local UI/timer concern, not part of the synced game state, but the
  // opponent still needs to know so their client can block interaction too.
  if (data.type === 'PAUSE') {
    remoteOpponentPaused = true;
    stopTurnTimer();
    // Quits straight away rather than routing through quitGame()'s confirm
    // dialog — clicking Quit on an overlay that's already asking "do you
    // want to leave?" shouldn't stack a second confirmation on top of it.
    UI.showOpponentPausedOverlay(abandonMatch);
    return;
  }
  if (data.type === 'RESUME') {
    remoteOpponentPaused = false;
    UI.hideOpponentPausedOverlay();
    renderGame();
    return;
  }

  if (data.type === 'EMOTE') {
    if (gameState && T.emotes[data.id]) {
      UI.showEmote('opp', T.emotes[data.id]);
      UI.playSound('click');
    }
    return;
  }

  if (!gameState) return; // ignore game events until we have authoritative state
  gameState = Game.reduce(gameState, data);
  processStateChange();
}

// ---------------------------------------------------------------- connection lifecycle
const hello = (reply = false) => ({ type: 'HELLO', name: Settings.getPlayerName(), protocol: PROTOCOL, reply });

function wireNetworkEvents() {
  const room = networkRoom;
  room.onEvent((data) => { if (room === networkRoom) handleIncoming(data); });

  networkRoom.onPeerJoin(() => {
    send(hello());
  });

  networkRoom.onPeerLeave(() => {
    if (!gameState || gameState.phase === Game.Phase.GAME_OVER) return;
    startDisconnectCountdown();
  });
}

// The two copies of the game don't understand each other. Says so on both
// devices, and who has to update.
function showVersionMismatch(theirs, answer) {
  const room = networkRoom;
  if (answer) send(hello(true));
  networkRoom = null; // stop listening, but give the answer time to leave
  setTimeout(() => { try { room.leave(); } catch (err) { /* already gone */ } }, 2000);
  leaveMatch();
  const mine = PROTOCOL < theirs;
  el('version-hint').textContent = mine ? T.online.versionMine : T.online.versionTheirs;
  el('btn-version-update').classList.toggle('hidden', !mine);
  UI.showScreen('screen-version');
}

function startDisconnectCountdown() {
  opponentWasDisconnected = true;
  // If they quit from their pause menu, the connection drops for real right
  // after — swap our "they paused" overlay for the disconnect one rather
  // than stacking both on top of each other.
  remoteOpponentPaused = false;
  UI.hideOpponentPausedOverlay();
  disconnectDeadline = Date.now() + DISCONNECT_GRACE_MS;
  UI.showDisconnectOverlay(T.online.disconnected, abandonMatch);
  tickDisconnectTimer();
}

function tickDisconnectTimer() {
  clearDisconnectTimer();
  disconnectTimer = setInterval(() => {
    const remaining = Math.max(0, Math.ceil((disconnectDeadline - Date.now()) / 1000));
    if (remaining <= 0) {
      UI.showDisconnectOverlay(T.online.gone, abandonMatch);
      clearDisconnectTimer();
    } else {
      UI.showDisconnectOverlay(T.online.disconnectedFor(remaining), abandonMatch);
    }
  }, 1000);
}

function clearDisconnectTimer() {
  if (disconnectTimer) {
    clearInterval(disconnectTimer);
    disconnectTimer = null;
  }
}

// Hardened so a broken/duplicated WebRTC teardown can never leave the player
// stuck on the disconnect screen with a dead button.
function abandonMatch() {
  clearDisconnectTimer();
  UI.hideDisconnectOverlay();
  leaveMatch();
}

// Drops everything belonging to the current match and returns to the menu.
function leaveMatch() {
  matchEpoch++;
  clearTimeout(computerActionTimer);
  stopGameTimer();
  stopTurnTimer();
  stopTitleFlash();
  setCardMode(null);
  tutorial = null;
  opponentWasDisconnected = false;
  isRejoining = false;
  isPaused = false;
  remoteOpponentPaused = false;
  UI.hideOpponentPausedOverlay();
  resetNetwork();
  UI.hideHandover();
  UI.toggleEmoteMenu(false);
  gameState = null;
  vsComputer = false;
  passAndPlay = false;
  dailyDate = null;
  clearSession();
  showMenu();
}

// ---------------------------------------------------------------- local matches
// Everything that needs no opponent on another device: against the computer,
// pass-and-play, the daily challenge, the guided match, or resuming one.
function beginLocalMatch(state, { type = 'computer', difficulty = 'normal', date = null, guided = false } = {}) {
  resetNetwork();
  clearSession(); // no room to rejoin
  clearTimeout(computerActionTimer);
  UI.hideHandover();
  myPlayer = 'host';
  oppPlayer = 'guest';
  passAndPlay = type === 'local';
  vsComputer = !passAndPlay;
  matchDifficulty = difficulty;
  dailyDate = date;
  tutorial = guided ? createTutorial() : null;
  gameState = state;
  saveProgress();
  enterGameScreen();
}

function newLocalState(rivalName) {
  return Game.createInitialState(
    Settings.getPlayerName(),
    rivalName,
    BoardData.resolveBoardId(Settings.getBoardId()),
    { quick: Settings.isQuickMatch() },
  );
}

function startComputerGame() {
  beginLocalMatch(newLocalState(T.computer), { difficulty: Settings.getAiDifficulty() });
}

function startPassAndPlay() {
  let rival = Settings.getRivalName() || T.player2;
  if (rival === Settings.getPlayerName()) rival += ' 2'; // names are how the turns are told apart
  beginLocalMatch(newLocalState(rival), { type: 'local' });
}

function startDaily() {
  const date = todayKey();
  const save = loadSolo('daily');
  if (save && save.dailyDate === date) {
    resumeSolo('daily');
    return;
  }
  const state = Game.createInitialState(Settings.getPlayerName(), T.computer, dailyBoardId(date));
  beginLocalMatch(state, { difficulty: DAILY_DIFFICULTY, date });
}

// Starts a fresh match reusing the same connection/room (P2P) or just resets
// local state. Only the host is authoritative for P2P — see the
// REMATCH_REQUEST handling in handleIncoming for the guest-initiated path.
function startRematch() {
  if (passAndPlay) {
    startPassAndPlay();
    return;
  }
  if (dailyDate) {
    startDaily();
    return;
  }
  if (vsComputer) {
    startComputerGame();
    return;
  }
  if (!gameState) return;
  if (myPlayer !== 'host') {
    send({ type: 'REMATCH_REQUEST' });
    UI.flashEventToast(T.online.rematchAsked, Icon.refresh);
    return;
  }
  const hostName = gameState.players.host.name;
  const guestName = gameState.players.guest.name;
  // Rematch repeats the same board and length, not whatever the host's
  // Settings currently say. A random board is drawn afresh.
  const { quick } = gameState;
  const boardId = BoardData.resolveBoardId(BoardData.getStatsId(gameState.boardId));
  gameState = Game.createInitialState(hostName, guestName, boardId, { quick });
  send({ type: 'SYNC_STATE', state: gameState });
  if (networkRoom) saveSession(networkRoom.roomCode, 'host');
  enterGameScreen();
}

// ---------------------------------------------------------------- host / join flows
async function hostGame() {
  resetNetwork();
  const code = generateRoomCode();
  el('room-code-display').textContent = code;
  UI.showScreen('screen-host-waiting');

  networkRoom = await joinNetworkRoom(code);
  myPlayer = 'host';
  oppPlayer = 'guest';
  wireNetworkEvents();
  saveSession(code, 'host', false);
  // Waiting for opponent's HELLO; handleIncoming() creates the game state.
}

async function joinGame(rawCode) {
  const code = normalizeRoomCode(rawCode);
  if (code.length < 4) return;
  resetNetwork();
  el('join-connecting-code').textContent = code;
  UI.showScreen('screen-join-connecting');

  try {
    networkRoom = await joinNetworkRoom(code);
    myPlayer = 'guest';
    oppPlayer = 'host';
    await waitForPeer(networkRoom, JOIN_TIMEOUT_MS);
    wireNetworkEvents();
    saveSession(code, 'guest');
    send(hello());
    // Now waiting for host's SYNC_STATE.
  } catch (err) {
    resetNetwork();
    UI.showScreen('screen-join-timeout');
  }
}

async function attemptAutoRejoin() {
  const session = loadSession();
  if (!session) return;
  resetNetwork();
  myPlayer = session.role;
  oppPlayer = myPlayer === 'host' ? 'guest' : 'host';

  // Host whose tab died/reloaded (e.g. Android discarding a backgrounded tab
  // after switching apps or locking the phone) before anyone had actually
  // joined: there's no live match to "reconnect" to, just the same wait to
  // resume. Re-enter it exactly like a fresh hostGame() (same code, same
  // screen, no expiry) rather than the timed reconnect flow below, which
  // would otherwise give up and wipe the still-good room after 25s
  // for no better reason than nobody happened to join in that window.
  if (myPlayer === 'host' && session.matched === false) {
    el('room-code-display').textContent = session.roomCode;
    UI.showScreen('screen-host-waiting');
    try {
      networkRoom = await joinNetworkRoom(session.roomCode);
      wireNetworkEvents();
    } catch (err) {
      resetNetwork();
      clearSession();
      showMenu();
    }
    return;
  }

  isRejoining = true;
  el('join-connecting-code').textContent = session.roomCode;
  UI.showScreen('screen-join-connecting');

  try {
    networkRoom = await joinNetworkRoom(session.roomCode);
    await waitForPeer(networkRoom, JOIN_TIMEOUT_MS);
    wireNetworkEvents();
    send(hello());
    UI.showDisconnectOverlay(T.online.reconnecting, abandonMatch);
  } catch (err) {
    // Auto-rejoin failing (e.g. the old opponent is long gone) must not
    // leave a dangling room connection — otherwise the next manual
    // host/join attempt can silently fail to connect.
    isRejoining = false;
    resetNetwork();
    clearSession();
    showMenu();
  }
}

// ---------------------------------------------------------------- game screen
let gameTimerInterval = null;
function startGameTimer() {
  stopGameTimer();
  gameTimerInterval = setInterval(() => {
    if (gameState && gameState.phase !== Game.Phase.GAME_OVER) {
      UI.renderGameTimer(gameState.startedAt, gameState.endedAt);
    }
  }, 1000);
}
function stopGameTimer() {
  clearInterval(gameTimerInterval);
  gameTimerInterval = null;
}

// One countdown per decision, run only by the player making it. Running out
// before rolling loses the turn; running out on a choice makes it for you.
const DECISION_SECONDS = 40;
let turnTimerInterval = null;
let turnTimerKey = null;

function updateTurnTimer() {
  const mine = isMyTurn() && gameState.phase !== Game.Phase.GAME_OVER;
  const wanted = isOnline() || Settings.isSoloTimerOn();
  if (!mine || !wanted || isPaused || remoteOpponentPaused || tutorial) {
    stopTurnTimer();
    return;
  }
  const key = [gameState.stats.turns, gameState.phase, gameState.log.length].join('-');
  if (key === turnTimerKey) return;
  stopTurnTimer();
  turnTimerKey = key;
  const deadline = Date.now() + DECISION_SECONDS * 1000;
  const tick = () => {
    const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    UI.setTurnTimer(remaining, DECISION_SECONDS);
    if (remaining === 0) {
      stopTurnTimer();
      resolveTimeout();
    }
  };
  turnTimerInterval = setInterval(tick, 250);
  tick();
}

function stopTurnTimer() {
  clearInterval(turnTimerInterval);
  turnTimerInterval = null;
  turnTimerKey = null;
  UI.setTurnTimer(null);
}

async function resolveTimeout() {
  const state = gameState;
  const { phase } = state;
  setCardMode(null);
  if (phase === Game.Phase.ROLLING) {
    applyAndBroadcast(Game.prepareForfeitEvent(state, myPlayer));
    return;
  }
  // Only ever picks a real move, so time running out can't burn a card.
  renderPanel(state);
  let index = 0;
  let event;
  if (phase === Game.Phase.CHOOSE_TOKEN) {
    const moves = Game.legalMoves(state, myPlayer);
    index = Math.floor(Math.random() * moves.length);
    const move = choicePreviews(state)[index];
    event = moveEvent(state, myPlayer, move, true);
  } else if (phase === Game.Phase.CARD_CHOICE) {
    index = Math.floor(Math.random() * state.pending.cardChoice.options.length);
    event = Game.prepareCardChoiceEvent(state, myPlayer, index, true);
  } else {
    event = Game.prepareShieldDecisionEvent(state, myPlayer, true, true);
  }
  await UI.animatePanelRoulette(index);
  if (gameState === state && !isPaused) applyAndBroadcast(event);
}

// Rebuilds the board only when the match's board actually changed.
let renderedBoardId = null;
function applyActiveBoard(boardId) {
  if (boardId !== renderedBoardId) {
    BoardData.setBoard(boardId);
    UI.initBoard();
    renderedBoardId = BoardData.getBoardId();
  }
  UI.applyScenery(renderedBoardId);
  UI.setMusicMood(BoardData.getTheme(renderedBoardId));
}

function enterGameScreen() {
  matchEpoch++;
  animationChain = Promise.resolve();
  applyActiveBoard(gameState.boardId);
  // Joining or reconnecting picks up from the current state rather than
  // replaying everything that already happened.
  announcedLogLen = gameState.log.length;
  animatedRollId = gameState.rollId;
  animatedTraceId = gameState.moveTraceId;
  animatedTraceLen = gameState.moveTrace.length;
  matchStatsRecorded = false;
  isPaused = false;
  remoteOpponentPaused = false;
  UI.hideOpponentPausedOverlay();
  setCardMode(null);
  UI.toggleEmoteMenu(false);
  el('btn-emote').classList.toggle('hidden', !isOnline());
  el('game-layout').classList.toggle('guided', !!tutorial);
  UI.resetLogTracking();
  UI.showScreen('screen-game');
  startGameTimer();
  renderGame();
  maybeRunComputerTurn();
}

function isMyTurn() {
  return !!gameState && gameState.turn === myPlayer;
}

// Pass-and-play: hands the controls to whoever's turn it is. If they have a
// trap hidden on the board, the screen is covered until they say they're ready.
function seatReady(state) {
  if (!passAndPlay || state.turn === myPlayer) return true;
  const sitDown = () => {
    myPlayer = state.turn;
    oppPlayer = Game.otherPlayer(myPlayer);
  };
  if (!Object.values(state.traps).some((t) => t.owner === state.turn)) {
    sitDown();
    return true;
  }
  UI.renderTraps(state, null);
  UI.showHandover(state.players[state.turn].name, () => {
    if (state !== gameState) return;
    sitDown();
    renderGame();
  });
  return false;
}

function renderGame() {
  if (!gameState) return;
  const state = gameState;
  if (tutorial && tutorial.isOver(state)) {
    tutorial = null;
    el('game-layout').classList.remove('guided');
  }
  if (state.phase === Game.Phase.GAME_OVER) {
    finishMatch(state);
    return;
  }
  if (!seatReady(state)) return;
  if (passAndPlay) UI.renderHeader(state, 'host', 'guest', true);
  else UI.renderHeader(state, myPlayer, oppPlayer);
  UI.renderGameTimer(state.startedAt, state.endedAt);
  UI.renderLog(state);
  UI.renderTokens(state);
  UI.renderTraps(state, myPlayer);
  UI.renderDice(state);
  UI.setTurnGlow(state.turn);
  UI.setMusicTension(tensionLevel(state));

  const rolling = isMyTurn() && state.phase === Game.Phase.ROLLING;
  UI.renderCardHand(state, myPlayer, playableCards(state), onPlayCard);
  UI.setRollButton(rolling && !cardMode, state.passedDie ? T.game.rollOne : T.game.roll);
  renderPanel(state);
  updateTurnTimer();
  updateTabTitleFlash();
}

// 1 when somebody has a pawn home or in the last stretch, 2 when their very
// next roll could win it.
function tensionLevel(state) {
  return Math.max(...['host', 'guest'].map((p) => {
    const [low, high] = state.players[p].tokens.slice().sort((a, b) => a - b);
    if (high === BoardData.LAST_SQUARE && low >= 88) return 2;
    if (state.quick) return low >= 75 ? 1 : 0; // the second pawn starts at home
    return high >= 90 ? 1 : 0;
  }));
}

function playableCards(state) {
  if (!isMyTurn()) return [];
  if (state.phase === Game.Phase.ROLLING) return [Game.CARD_TYPES.TRAP, Game.CARD_TYPES.SWAP];
  if (state.phase !== Game.Phase.CHOOSE_TOKEN) return [];
  const { DOUBLE_MOVE, REROLL, FLIP } = Game.CARD_TYPES;
  return [
    Game.canPlayDoubleMove(state, myPlayer) && DOUBLE_MOVE,
    Game.canPlayReroll(state, myPlayer) && REROLL,
    [0, 1].some((i) => Game.canPlayFlip(state, myPlayer, i)) && FLIP,
  ].filter(Boolean);
}

// ---------------------------------------------------------------- the choice panel
function choicePreviews(state) {
  return Game.legalMoves(state, myPlayer)
    .map((m) => Game.previewMove(state, myPlayer, m.tokenIndex, m.dieIndex))
    .sort((a, b) => a.tokenIndex - b.tokenIndex || a.dieIndex - b.dieIndex);
}

function renderPanel(state) {
  UI.clearChoices();
  UI.highlightTokens([]);
  const coach = tutorial ? tutorial.coachText(state) : null;
  const say = (text) => ({ prompt: coach || text, coach: !!coach });
  // Handlers act on the state they were drawn for; a stale tap does nothing.
  const act = (makeEvent) => () => { if (state === gameState) applyAndBroadcast(makeEvent()); };
  const glyph = (n) => `<span class="die-glyph">${Icon.diceFace(n)}</span>`;

  if (!isMyTurn()) {
    const options = tutorial && tutorial.needsAck(state)
      ? [{ html: `<b>${T.gotIt}</b>`, cls: 'option-next', onPick: () => { tutorial.acknowledge(state); renderPanel(state); maybeRunComputerTurn(); } }]
      : [];
    UI.showPanel({ ...say(T.prompt.watch), options });
    return;
  }

  if (state.phase === Game.Phase.ROLLING) {
    if (cardMode === 'trap') {
      UI.showPanel({ prompt: `${T.prompt.trapSquare} ${passAndPlay ? T.prompt.trapSecret : T.prompt.trapStrip}`, cancel: cancelCardMode });
    } else if (cardMode === 'swap') {
      UI.showPanel({ prompt: T.prompt.swap, options: swapOptions(state, act), cancel: cancelCardMode });
    } else {
      UI.showPanel(say(state.passedDie ? T.prompt.handed(glyph(state.passedDie)) : T.prompt.rollTwo));
    }
    return;
  }

  if (state.phase === Game.Phase.CHOOSE_TOKEN && cardMode === 'flip') {
    const options = [0, 1]
      .filter((i) => Game.canPlayFlip(state, myPlayer, i) && state.dice.indexOf(state.dice[i]) === i)
      .map((i) => UI.flipOption(state.dice[i], Game.flippedDie(state.dice[i]), () => { cardMode = null; act(() => Game.prepareFlipEvent(state, myPlayer, i))(); }));
    UI.showPanel({ prompt: T.prompt.flip, options, cancel: cancelCardMode });
    return;
  }

  if (state.phase === Game.Phase.CHOOSE_TOKEN) {
    const previews = choicePreviews(state)
      .map((p) => ({ ...p, disabled: !!tutorial && !tutorial.isAllowed(state, p) }));
    const pick = (i) => act(() => {
      UI.playSound('move');
      return moveEvent(state, myPlayer, previews[i]);
    })();
    const opponent = state.players[oppPlayer].name;
    const name = document.createElement('i');
    name.textContent = opponent;
    const hint = !state.doubleActive ? T.prompt.useOne(name.innerHTML)
      : state.dice.length > 1 ? T.prompt.bothYours : T.prompt.useOther;
    const options = previews.map((p, i) => UI.moveOption(p, myPlayer, i, () => pick(i)));
    if (Game.canPlayDoubleMove(state, myPlayer)) {
      options.push({ cls: 'option-double', html: `<span class="option-main">${Icon.fastForward}<b>${T.prompt.playDouble}</b></span>`, onPick: act(() => Game.prepareDoubleMoveEvent(state, myPlayer)) });
    }
    UI.showPanel({ ...say(hint), options });
    UI.showChoices(previews, myPlayer, pick);
    return;
  }

  if (state.phase === Game.Phase.SHIELD_DECISION) {
    const { tokenIndex, tailSquare } = state.pending.shieldChoice;
    const head = state.players[myPlayer].tokens[tokenIndex];
    UI.showPanel({
      ...say(T.prompt.fang(head, tailSquare)),
      options: [
        { html: `<span class="option-main">${Icon.shield}<b>${T.prompt.useShield}</b></span><span class="option-desc">${T.prompt.stayOn(head)}</span>`, onPick: act(() => Game.prepareShieldDecisionEvent(state, myPlayer, true)) },
        { html: `<span class="option-main">${Icon.fang}<b>${T.prompt.takeBite}</b></span><span class="option-desc">${T.prompt.slideTo(tailSquare)}</span>`, onPick: act(() => Game.prepareShieldDecisionEvent(state, myPlayer, false)) },
      ],
    });
    return;
  }

  if (state.phase === Game.Phase.CARD_CHOICE) {
    const { options } = state.pending.cardChoice;
    UI.showPanel({
      ...say(options.length > 2 ? T.prompt.pickThree : T.prompt.pickCard),
      options: options.map((type, i) => UI.cardOption(type, act(() => Game.prepareCardChoiceEvent(state, myPlayer, i)))),
    });
  }
}

function swapOptions(state, act) {
  const mine = state.players[myPlayer].tokens;
  const theirs = state.players[oppPlayer].tokens;
  const options = [];
  mine.forEach((myPos, i) => theirs.forEach((oppPos, j) => {
    if (myPos === oppPos || !Game.isTokenSwappable(myPos) || !Game.isTokenSwappable(oppPos)) return;
    options.push(UI.swapOption(
      myPlayer, oppPlayer, i, j, myPos, oppPos,
      () => { cardMode = null; act(() => Game.prepareSwapEvent(state, myPlayer, i, j))(); },
      (on) => UI.highlightTokens(on ? [[myPlayer, i], [oppPlayer, j]] : []),
    ));
  }));
  return options;
}

// ---------------------------------------------------------------- input
function onRollClick() {
  if (cardMode || !isMyTurn() || gameState.phase !== Game.Phase.ROLLING) return;
  applyAndBroadcast(rollEvent(myPlayer));
}

function onPlayCard(cardType) {
  if (!playableCards(gameState).includes(cardType)) {
    UI.flashEventToast(T.cards[cardType].hint);
    return;
  }
  UI.playSound('click');
  if (cardType === Game.CARD_TYPES.DOUBLE_MOVE) applyAndBroadcast(Game.prepareDoubleMoveEvent(gameState, myPlayer));
  else if (cardType === Game.CARD_TYPES.REROLL) applyAndBroadcast(rerollEvent(myPlayer));
  else setCardMode(cardType); // trap, swap and flip need one more choice
}

function setCardMode(mode) {
  cardMode = mode;
  UI.exitTrapPlacementMode();
  if (!mode) return;
  if (mode === 'trap') {
    const state = gameState;
    UI.enterTrapPlacementMode(
      (square) => Game.isTrapPlaceable(state, square),
      (square) => {
        if (state !== gameState) return;
        setCardMode(null);
        applyAndBroadcast(seeded(`trap:${state.log.length}`, () => Game.prepareTrapEvent(state, myPlayer, square)));
      },
    );
  }
  renderGame();
}

function cancelCardMode() {
  setCardMode(null);
  renderGame();
}

// ---------------------------------------------------------------- reactions (online only)
// Sent by number, so nobody can put their own words on the other screen.
const EMOTE_GAP_MS = 1500;
let lastEmoteAt = 0;

function sendEmote(id) {
  UI.toggleEmoteMenu(false);
  if (!isOnline() || Date.now() - lastEmoteAt < EMOTE_GAP_MS) return;
  lastEmoteAt = Date.now();
  send({ type: 'EMOTE', id });
  UI.showEmote('me', T.emotes[id]);
}

// ---------------------------------------------------------------- end of match
function finishMatch(state) {
  stopTitleFlash();
  stopTurnTimer();
  if (matchStatsRecorded) return; // already showing the result
  matchStatsRecorded = true;
  UI.setMusicTension(0);
  UI.renderLog(state);
  const didWin = !passAndPlay && state.winner === myPlayer;
  const viewer = passAndPlay ? 'host' : myPlayer;
  const rival = Game.otherPlayer(viewer);
  const celebrate = didWin || passAndPlay;
  UI.playSound(celebrate ? 'win' : 'lose');
  UI.haptic(celebrate ? 'win' : 'move');
  const loserPlayer = Game.otherPlayer(state.winner);
  UI.showGameOver(didWin, state.players[myPlayer].name, state.players[state.winner].name, {
    durationMs: (state.endedAt || Date.now()) - state.startedAt,
    turns: state.stats.turns + 1, // the winning move ends the match mid-turn
    myCardsPlayed: state.stats.cardsPlayed[viewer],
    oppCardsPlayed: state.stats.cardsPlayed[rival],
    winnerPlayer: state.winner,
    loserPlayer,
    loserName: state.players[loserPlayer].name,
    winnerTokens: state.players[state.winner].tokens,
    loserTokens: state.players[loserPlayer].tokens,
    shared: passAndPlay,
    ...Stats.matchHighlights(state.log),
  }, state, viewer);
  el('btn-rematch').classList.toggle('hidden', !!dailyDate);
  el('btn-share-daily').classList.toggle('hidden', !dailyDate);
  el('share-label').textContent = T.over.share;
  if (dailyDate) {
    const mine = dailyResultOf(state, myPlayer, dailyDate);
    if (recordDailyResult(mine).strip !== mine.strip) el('share-label').textContent = T.over.shareFirst;
  }
  clearSession();
  if (celebrate) UI.spawnConfetti();
  if (!passAndPlay) Stats.recordMatchResult(state, state.players[myPlayer].name, didWin, vsComputer);
}

async function shareDaily() {
  const result = dailyDate && getDailyResult(dailyDate);
  if (!result) return;
  const text = shareText(result);
  // Phones get the share sheet; everywhere else it goes on the clipboard.
  if (navigator.share && window.matchMedia('(pointer: coarse)').matches) {
    try {
      await navigator.share({ text });
    } catch (err) {
      /* closed without sharing */
    }
    return;
  }
  try {
    await navigator.clipboard.writeText(text);
    el('share-label').textContent = T.over.copied;
  } catch (err) {
    el('share-label').textContent = T.over.copyFailed;
  }
}

// A real pause: freezes the clock and the computer. In a P2P match the
// opponent is told, so their side waits too.
function pauseGame() {
  isPaused = true;
  stopTurnTimer();
  stopTitleFlash();
  clearTimeout(computerActionTimer);
  UI.setMusicPlaying(false);
  UI.toggleEmoteMenu(false);
  if (isOnline()) send({ type: 'PAUSE' });
  UI.showScreen('screen-pause');
}

function resumeGame() {
  isPaused = false;
  if (isOnline()) send({ type: 'RESUME' });
  UI.setMusicPlaying(true);
  UI.showScreen('screen-game');
  // Anything still animating will hand the controls back itself.
  animationChain.then(() => {
    if (isPaused || !gameState) return;
    renderGame();
    maybeRunComputerTurn();
  });
}

// ---------------------------------------------------------------- menu
function el(id) {
  return document.getElementById(id);
}

let setupMode = 'computer';

function showMenu() {
  lookForUpdate();
  renderMenuMatches();
  UI.applyScenery(Settings.getBoardId());
  UI.setMusicMood(BoardData.getTheme(Settings.getBoardId()));
  UI.setMusicTension(0);
  UI.setMusicPlaying(!document.hidden);
  renderMenuStats();
  // First visit: point at the guided match. Afterwards it steps back.
  const isNew = !Settings.isTutorialDone() && Stats.getStats().gamesPlayed === 0;
  el('btn-learn').classList.toggle('is-new', isNew);
  UI.showScreen('screen-menu');
}

// The two buttons whose wording depends on what's been played.
function renderMenuMatches() {
  const save = loadSolo('match');
  el('btn-continue').classList.toggle('hidden', !save);
  el('btn-vs-computer').classList.toggle('btn-primary', !save);
  el('btn-vs-computer').classList.toggle('btn-secondary', !!save);
  if (save) el('continue-detail').textContent = T.menu.resumeDetail(save.state.players.guest.name, save.state.stats.turns + 1);

  const date = todayKey();
  const result = getDailyResult(date);
  const unfinished = loadSolo('daily');
  const detail = unfinished && unfinished.dailyDate === date ? T.menu.dailyProgress(prettyDate(date))
    : result ? T.menu.dailyResult(result.won, result.turns) : T.menu.dailyNew(prettyDate(date));
  el('daily-detail').textContent = detail;
}

function openSetup(mode) {
  setupMode = mode;
  UI.renderSetup(mode);
  UI.showScreen('screen-setup');
}

function startTutorial() {
  Settings.setTutorialDone();
  const state = Game.createInitialState(Settings.getPlayerName(), T.computer, TUTORIAL_BOARD);
  beginLocalMatch(state, { difficulty: 'easy', guided: true });
}

function renderIdentityChip() {
  const name = Settings.getPlayerName();
  el('menu-identity-name').textContent = name;
  el('menu-identity-avatar').textContent = name.charAt(0).toUpperCase();
}

function renderMenuStats() {
  UI.renderMenuStats(Stats.getStats());
}

function onClick(id, handler) {
  el(id).addEventListener('click', handler);
}

function bindMenu() {
  onClick('btn-vs-computer', () => openSetup('computer'));
  onClick('btn-continue', () => resumeSolo('match'));
  onClick('btn-local', () => openSetup('local'));
  onClick('btn-daily', startDaily);
  el('setup-rival-name').addEventListener('input', (e) => Settings.setRivalName(e.target.value));
  onClick('btn-host', () => openSetup('host'));
  onClick('btn-join', () => UI.showScreen('screen-join-enter'));
  onClick('btn-learn', startTutorial);
  onClick('btn-setup-start', () => ({ host: hostGame, local: startPassAndPlay, computer: startComputerGame })[setupMode]());
  onClick('btn-setup-back', showMenu);
  onClick('btn-stats', () => { renderMenuStats(); UI.openStatsModal(); });
  onClick('btn-stats-close', UI.closeStatsModal);
  onClick('btn-menu-identity', UI.openSettingsModal);
  onClick('btn-howtoplay-close', UI.closeHowToPlay);
  onClick('btn-about', UI.openAboutModal);
  onClick('btn-about-close', UI.closeAboutModal);

  const cancelConnection = () => {
    resetNetwork();
    clearSession();
    showMenu();
  };
  onClick('btn-cancel-host', cancelConnection);
  onClick('btn-cancel-connecting', cancelConnection);

  const codeInput = el('join-code-input');
  codeInput.addEventListener('input', () => {
    codeInput.value = normalizeRoomCode(codeInput.value).slice(0, 5);
  });
  onClick('btn-join-submit', () => joinGame(codeInput.value));
  onClick('btn-cancel-join', showMenu);
  onClick('btn-join-retry', () => UI.showScreen('screen-join-enter'));
  onClick('btn-join-timeout-back', showMenu);
}

function bindGameScreen() {
  onClick('btn-roll', onRollClick);
  onClick('btn-pause', pauseGame);
  onClick('btn-resume', resumeGame);
  onClick('btn-pause-rules', UI.openHowToPlay);
  onClick('btn-pause-log', UI.openLogModal);
  onClick('btn-pause-settings', UI.openSettingsModal);
  onClick('btn-abandon', () => UI.showConfirm(
    tutorial ? T.pause.leaveAsk : !isOnline() ? T.pause.leaveLocal : T.pause.leaveOnline,
    abandonMatch,
  ));
  onClick('btn-share-daily', shareDaily);
  onClick('btn-emote', () => UI.toggleEmoteMenu(el('emote-menu').classList.contains('hidden')));
  document.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('#emote-menu, #btn-emote')) UI.toggleEmoteMenu(false);
  });
  onClick('btn-log-close', UI.closeLogModal);
  onClick('btn-game-over-log', UI.openLogModal);
  onClick('btn-rematch', startRematch);
  onClick('btn-back-to-menu', leaveMatch);
}

function bindSettingsModal() {
  UI.bindSettingsInputs();
  onClick('btn-settings-close', UI.closeSettingsModal);
  Settings.onChange(renderIdentityChip);
  Settings.onChange(() => { if (Settings.getLanguage() !== getLanguage()) applyLanguage(); });
}

// ---------------------------------------------------------------- install + offline
function bindInstall() {
  let prompt = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    prompt = e;
    el('btn-install').classList.remove('hidden');
  });
  onClick('btn-install', () => {
    if (prompt) prompt.prompt();
    prompt = null;
    el('btn-install').classList.add('hidden');
  });
  // eslint-disable-next-line no-console
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch((err) => console.warn('Offline mode unavailable', err));
}

// ---------------------------------------------------------------- updates
// The offer is only shown on the menu (see style.css), never during a match.
function bindUpdates() {
  onUpdateReady(() => el('update-bar').classList.remove('hidden'));
  const update = (e) => {
    e.currentTarget.disabled = true;
    e.currentTarget.textContent = T.update.busy;
    applyUpdate();
  };
  onClick('btn-update', update);
  onClick('btn-version-update', update);
  onClick('btn-version-back', showMenu);
  checkForUpdate();
}

// ---------------------------------------------------------------- language
// Everything not redrawn here is redrawn when its screen next opens.
function applyLanguage() {
  setLanguage(Settings.getLanguage());
  fillStaticText();
  UI.renderEmoteMenu(T.emotes, sendEmote);
  renderMenuMatches();
  UI.resetLogTracking();
  if (gameState) UI.renderLog(gameState);
}

// ---------------------------------------------------------------- boot
function boot() {
  applyLanguage();
  UI.applyTheme();
  UI.initStaticIcons();
  UI.renderMenuHero();
  UI.initDice();
  UI.initBoard();
  renderedBoardId = BoardData.getBoardId();
  bindMenu();
  bindGameScreen();
  bindSettingsModal();
  bindKeyboard();
  bindInstall();
  bindUpdates();
  UI.watchBoardSize();
  renderIdentityChip();
  // Audio may only start from a user gesture, so the first tap switches it on.
  document.addEventListener('pointerdown', UI.unlockAudio, { once: true });
  document.addEventListener('click', (e) => {
    if (e.target.closest('.btn, .board-option, .segmented button')) UI.playSound('click');
  });

  showMenu();
  if (loadSession()) attemptAutoRejoin();
}

document.addEventListener('DOMContentLoaded', boot);
