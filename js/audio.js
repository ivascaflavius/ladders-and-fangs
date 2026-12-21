// audio.js
// All sound, synthesised with WebAudio (no files to download), plus haptics.
// Two buses — effects and music — feed one limiter, so stacked sounds never
// clip. No DOM/game-state dependencies beyond Settings.

import Settings from './settings.js';

export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Bus levels at 100%, balanced by measuring rendered output: music sits well
// under the effects, and the limiter only touches the loudest moments.
const SFX_LEVEL = 2.2;
const MUSIC_LEVEL = 1.1;

let ctx = null;
let sfxBus = null;
let musicBus = null;
let room = null; // short reverb send
let noiseBuffer = null;

function ensureAudio() {
  if (!ctx) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return null;
    ctx = new Ctx();
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -14;
    limiter.connect(ctx.destination);
    sfxBus = ctx.createGain();
    musicBus = ctx.createGain();
    musicBus.gain.value = 0;
    sfxBus.connect(limiter);
    musicBus.connect(limiter);

    noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;

    const tail = ctx.createBuffer(2, ctx.sampleRate * 0.9, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const t = tail.getChannelData(ch);
      for (let i = 0; i < t.length; i++) t[i] = (Math.random() * 2 - 1) * (1 - i / t.length) ** 3;
    }
    room = ctx.createConvolver();
    room.buffer = tail;
    const wet = ctx.createGain();
    wet.gain.value = 0.22;
    room.connect(wet).connect(limiter);
    sfxBus.gain.value = (Settings.getVolume() / 100) * SFX_LEVEL;
    applyVolumes();
  }
  // Browsers keep the context suspended until a user gesture; every call
  // here starts from one sooner or later, so this is what unlocks it.
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  return ctx;
}

function applyVolumes() {
  if (!ctx) return;
  sfxBus.gain.setTargetAtTime(Settings.isSoundOn() ? (Settings.getVolume() / 100) * SFX_LEVEL : 0, ctx.currentTime, 0.02);
  const music = Settings.isSoundOn() && musicWanted ? (Settings.getMusicVolume() / 100) * MUSIC_LEVEL : 0;
  musicBus.gain.setTargetAtTime(music, ctx.currentTime, 0.25);
}

// ---------------------------------------------------------------- voices
function env(at, peak, attack, decay) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, at);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), at + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, at + attack + decay);
  return g;
}

function tone({ freq, to, at = 0, type = 'sine', gain = 0.2, attack = 0.005, decay = 0.2, bus = sfxBus, wet = false }) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (to) osc.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
  const g = env(t, gain, attack, decay);
  osc.connect(g).connect(bus);
  if (wet) g.connect(room);
  osc.start(t);
  osc.stop(t + attack + decay + 0.05);
}

function noise({ at = 0, freq = 1000, to, q = 1, type = 'bandpass', gain = 0.2, attack = 0.003, decay = 0.1, bus = sfxBus }) {
  const t = ctx.currentTime + at;
  const src = ctx.createBufferSource();
  src.buffer = noiseBuffer;
  src.loop = true;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.Q.value = q;
  filter.frequency.setValueAtTime(freq, t);
  if (to) filter.frequency.exponentialRampToValueAtTime(to, t + attack + decay);
  src.connect(filter).connect(env(t, gain, attack, decay)).connect(bus);
  src.start(t, Math.random() * 0.5);
  src.stop(t + attack + decay + 0.05);
}

// Struck wood: a fast-dying fundamental, its inharmonic overtone, and a tick.
function wood(freq, gain = 0.3, at = 0, bus = sfxBus) {
  tone({ freq, at, gain, attack: 0.002, decay: 0.12, bus });
  tone({ freq: freq * 2.76, at, gain: gain * 0.35, attack: 0.001, decay: 0.05, bus });
  noise({ at, freq: 2600, q: 1.5, gain: gain * 0.35, decay: 0.02, bus });
}

function pluck(freq, gain = 0.2, at = 0, bus = sfxBus) {
  tone({ freq, at, type: 'triangle', gain, attack: 0.004, decay: 0.45, bus, wet: true });
  tone({ freq: freq * 4, at, gain: gain * 0.18, attack: 0.002, decay: 0.12, bus });
}

const SCALE = [0, 2, 4, 7, 9]; // major pentatonic: any run up it sounds right
const note = (step, root = 330) => root * 2 ** ((SCALE[((step % 5) + 5) % 5] + 12 * Math.floor(step / 5)) / 12);

const SOUNDS = {
  // `n` = how many squares into the walk, so a longer move climbs higher.
  step: (n = 0) => wood(note(n, 294), 0.32),
  move: () => wood(262, 0.22),
  roll: () => { [0, 0.07, 0.12].forEach((at, i) => { noise({ at, freq: 1500 - i * 250, q: 0.8, gain: 0.5 - i * 0.13, decay: 0.06 }); tone({ at, freq: 170 - i * 20, to: 80, gain: 0.3 - i * 0.08, decay: 0.09 }); }); },
  ladder: () => { for (let i = 0; i < 7; i++) { wood(note(i, 330), 0.16, i * 0.07); pluck(note(i, 330), 0.15, i * 0.07); } pluck(note(10, 330), 0.2, 0.54); },
  snake: () => {
    noise({ freq: 6500, to: 4200, q: 0.9, gain: 0.34, attack: 0.05, decay: 0.55 });
    tone({ freq: 720, to: 130, type: 'triangle', gain: 0.22, attack: 0.06, decay: 0.62 });
    tone({ freq: 735, to: 122, type: 'sawtooth', gain: 0.05, attack: 0.06, decay: 0.62 });
    tone({ at: 0.6, freq: 110, to: 50, gain: 0.35, decay: 0.2 });
  },
  capture: () => {
    noise({ freq: 900, to: 200, q: 0.6, gain: 0.5, decay: 0.16 });
    tone({ freq: 190, to: 45, gain: 0.5, decay: 0.32 });
    [880, 660, 440].forEach((freq, i) => tone({ freq, to: freq * 0.8, at: 0.1 + i * 0.08, type: 'triangle', gain: 0.12, decay: 0.12 }));
  },
  trap: () => {
    noise({ freq: 3800, q: 5, gain: 0.5, decay: 0.05 });
    [1250, 1710, 2330].forEach((freq) => tone({ freq, type: 'square', gain: 0.05, decay: 0.28, wet: true }));
    tone({ at: 0.05, freq: 160, to: 38, gain: 0.5, decay: 0.45 });
  },
  card: () => { noise({ freq: 1200, to: 5200, q: 0.8, gain: 0.2, attack: 0.04, decay: 0.12 }); pluck(note(5), 0.17, 0.1); pluck(note(7), 0.17, 0.18); },
  cardEmpty: () => { wood(196, 0.25); wood(165, 0.25, 0.12); },
  shieldSave: () => [523, 784, 1047, 1568].forEach((freq, i) => tone({ freq, at: i * 0.05, gain: 0.14, attack: 0.01, decay: 0.7, wet: true })),
  finish: () => [0, 2, 4, 5, 7].forEach((s, i) => pluck(note(s, 440), 0.22, i * 0.08)),
  win: () => {
    [[0, 0], [0.16, 0], [0.32, 0], [0.48, 4], [0.8, 2], [0.96, 4]].forEach(([at, s]) => { tone({ freq: note(s, 392), at, type: 'sawtooth', gain: 0.09, attack: 0.02, decay: 0.24, wet: true }); pluck(note(s, 392), 0.2, at); });
    [0, 2, 3, 5].forEach((s) => tone({ freq: note(s, 392), at: 1.15, type: 'triangle', gain: 0.13, attack: 0.03, decay: 1.4, wet: true }));
  },
  lose: () => [392, 349, 311, 262].forEach((freq, i) => tone({ freq, to: freq * 0.97, at: i * 0.2, type: 'triangle', gain: 0.17, attack: 0.02, decay: 0.36, wet: true })),
  click: () => wood(520, 0.12),
};

export function playSound(name, arg) {
  if (!Settings.isSoundOn() || !SOUNDS[name] || !ensureAudio()) return;
  SOUNDS[name](arg);
}

// Dice rattling in the hand, repeated while they tumble.
export function playDieTick() {
  if (!Settings.isSoundOn() || !ensureAudio()) return;
  noise({ freq: 1300 + Math.random() * 1500, q: 2.5, gain: 0.2, decay: 0.025 });
  tone({ freq: 260 + Math.random() * 220, gain: 0.1, attack: 0.001, decay: 0.03 });
}

// ---------------------------------------------------------------- music
// A quiet generative loop: fixed bass, improvised melody on top, one mood per
// board. `tension` (0-2) adds a heartbeat and picks the tempo up as somebody
// closes in on 100.
const MOODS = {
  classic: { bpm: 88, root: 220, scale: [0, 3, 5, 7, 10], bass: [0, 0, -4, -2], drum: 0.5 },
  crossfire: { bpm: 74, root: 196, scale: [0, 1, 4, 5, 7], bass: [0, 1, 0, -2], drum: 0.35 },
  switchback: { bpm: 96, root: 165, scale: [0, 2, 3, 7, 8], bass: [0, 0, -4, -5], drum: 0.8 },
};
let mood = MOODS.classic;
let musicWanted = false;
let musicTimer = null;
let nextBeat = 0;
let beat = 0;
let melody = 4;
let tension = 0;

function scheduleBeat(at) {
  const semis = (n) => mood.root * 2 ** (n / 12);
  const step = beat % 8; // eighth notes in the bar
  const bar = Math.floor(beat / 8) % 4;
  if (step === 0) {
    tone({ freq: semis(mood.bass[bar] - 12), at, type: 'triangle', gain: 0.26, attack: 0.03, decay: 1.5, bus: musicBus });
    [0, 7].forEach((n) => tone({ freq: semis(mood.bass[bar] + n), at, gain: 0.05, attack: 0.5, decay: 2, bus: musicBus }));
  }
  if (step === 3 || step === 6) tone({ freq: semis(mood.bass[bar] - 12), at, type: 'triangle', gain: 0.13, attack: 0.01, decay: 0.3, bus: musicBus });
  if (Math.random() < (step % 2 ? 0.22 : 0.45)) {
    melody = Math.max(0, Math.min(9, melody + Math.round((Math.random() - 0.5) * 4)));
    pluck(semis(mood.scale[melody % 5] + 12 * Math.floor(melody / 5)), 0.12, at, musicBus);
  }
  if (step % 2) noise({ at, freq: 7000, q: 0.7, gain: 0.022 * mood.drum * 2, decay: 0.03, bus: musicBus });
  if (step === 4) wood(semis(0), 0.09 * mood.drum, at, musicBus);
  if (tension > 0 && step % 4 === 0) {
    tone({ freq: 62, to: 40, at, gain: 0.34 * tension, decay: 0.16, bus: musicBus });
    tone({ freq: 56, to: 38, at: at + 0.17, gain: 0.24 * tension, decay: 0.14, bus: musicBus });
  }
  if (tension > 1 && step % 2 === 0) tone({ freq: semis(step % 4 ? 1 : 0), at, type: 'sawtooth', gain: 0.022, attack: 0.01, decay: 0.14, bus: musicBus });
  beat++;
}

function pumpMusic() {
  if (!ctx || ctx.state !== 'running') return;
  if (nextBeat < ctx.currentTime) nextBeat = ctx.currentTime + 0.05;
  while (nextBeat < ctx.currentTime + 0.5) {
    scheduleBeat(nextBeat - ctx.currentTime);
    nextBeat += 30 / (mood.bpm * (1 + tension * 0.07));
  }
}

export function setMusicMood(boardId) {
  mood = MOODS[boardId] || MOODS.classic;
}

export function setMusicTension(level) {
  tension = level;
}

// Safe to call before any user gesture: the music simply begins once the
// browser lets the audio context run.
export function setMusicPlaying(on) {
  musicWanted = on;
  const audible = on && Settings.isSoundOn() && Settings.getMusicVolume() > 0;
  if (audible && ctx && !musicTimer) musicTimer = setInterval(pumpMusic, 120);
  if (!audible && musicTimer) {
    clearInterval(musicTimer);
    musicTimer = null;
  }
  applyVolumes();
}

export function unlockAudio() {
  if (Settings.isSoundOn()) ensureAudio();
  setMusicPlaying(musicWanted);
}

Settings.onChange(() => setMusicPlaying(musicWanted));

// ---------------------------------------------------------------- haptics
const HAPTIC_PATTERNS = {
  roll: 15,
  move: 10,
  step: 6,
  capture: [30, 40, 30],
  card: [15, 30, 15],
  win: [20, 40, 20, 40, 60],
};

export function haptic(name) {
  Settings.vibrate(HAPTIC_PATTERNS[name] || 15);
}
