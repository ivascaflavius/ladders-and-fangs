// text.js
// All wording, in the player's language. T is filled in place, so everything
// that reads T.something at the time it draws follows a change of language.

import en from './text/en.js';
import ro from './text/ro.js';

export const TEXTS = { en, ro };
export const LANGUAGES = { en: 'English', ro: 'Română' };

export const T = { ...en };
let language = 'en';
export const getLanguage = () => language;

export function setLanguage(id) {
  language = Object.hasOwn(TEXTS, id) ? id : 'en';
  Object.assign(T, TEXTS[language]);
}

// The first language this device is set to that the game speaks.
export function deviceLanguage(wanted = globalThis.navigator?.languages || []) {
  return wanted.map((tag) => String(tag).slice(0, 2).toLowerCase()).find((id) => Object.hasOwn(TEXTS, id)) || 'en';
}

// The log travels between the two players and into saved matches, so each entry
// carries what happened as well as the English line. Entries from an older copy
// of the game only have the line.
export function logText(entry) {
  if (!entry.id || !Object.hasOwn(T.log, entry.id) || !Array.isArray(entry.args)) return entry.text;
  return T.log[entry.id](...entry.args);
}

const at = (path) => path.split('.').reduce((node, key) => node[key], T);

// Fills index.html: data-t holds the wording (which may contain markup),
// data-t-label the spoken name, data-t-placeholder an input's hint.
export function fillStaticText(root = document) {
  root.documentElement.lang = language;
  root.querySelectorAll('[data-t]').forEach((n) => { n.innerHTML = at(n.dataset.t); });
  root.querySelectorAll('[data-t-label]').forEach((n) => {
    n.setAttribute('aria-label', at(n.dataset.tLabel));
    if (n.classList.contains('icon-btn')) n.title = at(n.dataset.tLabel);
  });
  root.querySelectorAll('[data-t-placeholder]').forEach((n) => { n.placeholder = at(n.dataset.tPlaceholder); });
}
