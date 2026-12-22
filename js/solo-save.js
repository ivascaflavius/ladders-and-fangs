// solo-save.js
// Keeps an unfinished local match (against the computer, pass-and-play or the
// daily) so a refresh or a closed tab doesn't lose it. The daily has a slot of
// its own, so starting another match never throws it away.

const KEYS = { match: 'laddersAndFangs.solo.v1', daily: 'laddersAndFangs.soloDaily.v1' };

export function saveSolo(slot, save) {
  try {
    localStorage.setItem(KEYS[slot], JSON.stringify({ ...save, savedAt: Date.now() }));
  } catch (err) {
    /* ignore: the match just can't be resumed */
  }
}

export function loadSolo(slot) {
  try {
    const save = JSON.parse(localStorage.getItem(KEYS[slot]));
    const s = save && save.state;
    if (!s || s.winner || !s.players || !Array.isArray(s.log) || !Array.isArray(s.history)) return null;
    // Time away doesn't count towards the match clock.
    s.startedAt += Date.now() - save.savedAt;
    return save;
  } catch (err) {
    return null;
  }
}

export function clearSolo(slot) {
  try {
    localStorage.removeItem(KEYS[slot]);
  } catch (err) {
    /* ignore */
  }
}
