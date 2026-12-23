// updates.js
// Notices that a newer copy of the game has been published while this one is
// open, and moves to it.

import { APP_VERSION, BUILD } from './version.js';

const CHECK_EVERY_MS = 10 * 60 * 1000;
let lastCheck = 0;
let ready = false;
let tell = () => {};

export function onUpdateReady(fn) {
  tell = fn;
}

// Compares the published version.js with the one this page is running.
export function isNewer(source) {
  const read = (name) => source.match(new RegExp(`${name} = '([^']*)'`))?.[1];
  const live = [read('APP_VERSION'), read('BUILD')];
  return live.every(Boolean) && live.join() !== [APP_VERSION, BUILD].join();
}

export async function checkForUpdate() {
  if (ready) return;
  lastCheck = Date.now();
  try {
    // 'no-store' also makes sw.js stand aside, so this is never a saved copy.
    const response = await fetch('js/version.js', { cache: 'no-store' });
    if (!response.ok || !isNewer(await response.text())) return;
    ready = true;
    tell();
  } catch (err) {
    /* offline: ask again later */
  }
}

export function lookForUpdate() {
  if (Date.now() - lastCheck >= CHECK_EVERY_MS) checkForUpdate();
}

// Fetches the new files into the offline copy first (sw.js stores whatever
// passes through it), so a slow connection can't mix old files with new ones.
export async function applyUpdate() {
  try {
    const names = (await caches.keys()).filter((name) => name.startsWith('ladders-and-fangs-'));
    const saved = (await Promise.all(names.map(async (name) => (await caches.open(name)).keys()))).flat();
    const urls = saved.map((request) => request.url).filter((url) => url.startsWith(window.location.origin));
    await Promise.race([
      Promise.all(urls.map((url) => fetch(url, { cache: 'reload' }).catch(() => {}))),
      new Promise((resolve) => { setTimeout(resolve, 15000); }),
    ]);
  } catch (err) {
    /* no offline copy here: reloading is enough */
  }
  window.location.reload();
}
