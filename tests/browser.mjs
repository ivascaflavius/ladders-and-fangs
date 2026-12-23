// Opens the real page at five screen sizes and plays: npm run test:browser
// Needs `npm install` and, once, `npx playwright install chromium`.
// To use an installed Chrome instead: BROWSER=chrome npm run test:browser
// A picture of anything that fails is left in tests/out.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import assert from 'node:assert/strict';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';
import { serve } from '../tools/serve.mjs';
import { PROTOCOL } from '../js/version.js';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const OUT = path.join(ROOT, 'tests/out');
const SIZES = {
  'small phone': [360, 640, true], phone: [390, 844, true], 'phone on its side': [780, 360, true], tablet: [744, 1133, true], ultrawide: [1720, 720, false],
};
const only = process.argv.slice(2).join(' ');
const server = await serve(0);
const home = `http://localhost:${server.address().port}/`;
const browser = await chromium.launch({ channel: process.env.BROWSER || undefined });
let failed = 0;

// Stands in for Trystero: tabs of one browser talk to each other directly, so
// nothing here depends on the network. Rooms are kept apart by app id, as there.
const FAKE_TRYSTERO = `
export const selfId = Math.random().toString(36).slice(2);
export function joinRoom({ appId }, code) {
  const channel = new BroadcastChannel(appId + code);
  const peers = new Set();
  let join = () => {}, leave = () => {}, receive = () => {};
  const post = (m) => channel.postMessage({ from: selfId, ...m });
  const meet = (id) => { if (!peers.has(id)) { peers.add(id); join(id); } };
  channel.onmessage = ({ data: m }) => {
    if (m.kind === 'here') { const isNew = !peers.has(m.from); if (isNew) post({ kind: 'here' }); meet(m.from); }
    if (m.kind === 'gone' && peers.delete(m.from)) leave(m.from);
    if (m.kind === 'data') receive(m.data, m.from);
  };
  setTimeout(() => post({ kind: 'here' }), 50);
  return {
    makeAction: () => [(data) => post({ kind: 'data', data }), (fn) => { receive = fn; }],
    onPeerJoin: (fn) => { join = fn; }, onPeerLeave: (fn) => { leave = fn; },
    getPeers: () => Object.fromEntries([...peers].map((p) => [p, {}])),
    leave: () => { post({ kind: 'gone' }); channel.close(); },
  };
}`;

async function newContext([width, height, touch], { language = 'en-GB', serviceWorkers = 'block' } = {}) {
  const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch, locale: language, serviceWorkers });
  await context.route('https://esm.sh/**', (route) => route.fulfill({ contentType: 'text/javascript', headers: { 'access-control-allow-origin': '*' }, body: FAKE_TRYSTERO }));
  return context;
}

async function open(context, { url = home, protocol } = {}) {
  const page = await context.newPage();
  page.setDefaultTimeout(20000);
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  page.on('request', (r) => { if (!r.url().startsWith(new URL(url).origin) && !r.url().startsWith('https://esm.sh/') && !/^(data|blob):/.test(r.url())) page.errors.push(`contacted ${r.url()}`); });
  if (protocol) {
    await page.route('**/js/version.js', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ response, body: (await response.text()).replace(`PROTOCOL = ${PROTOCOL}`, `PROTOCOL = ${protocol}`) });
    });
  }
  await page.goto(url);
  await screen(page, 'menu');
  return page;
}
const screen = (page, name) => page.waitForFunction((n) => document.documentElement.dataset.screen === n, name);
const click = (page, id) => page.locator(`#${id}`).click();

async function test(name, run) {
  if (only && !name.includes(only)) return;
  const contexts = [];
  const start = async (...args) => { const c = await newContext(...args); contexts.push(c); return c; };
  try {
    await run(start);
    for (const page of contexts.flatMap((c) => c.pages())) assert.deepEqual(page.errors, []);
    console.log(`ok    ${name}`);
  } catch (e) {
    failed += 1;
    console.log(`FAIL  ${name}\n      ${String(e.stack).split('\n').slice(0, 12).join('\n      ')}`);
    fs.mkdirSync(OUT, { recursive: true });
    for (const [i, page] of contexts.flatMap((c) => c.pages()).entries()) await page.screenshot({ path: path.join(OUT, `${name.replace(/[^a-z0-9]+/gi, '-')}-${i}.png`) }).catch(() => {});
  } finally { for (const c of contexts) await c.close(); }
}

/** Anything cut off, spilling out of its button, or without wording. */
const problems = (page) => page.evaluate(() => {
  const out = [];
  const label = (n) => (n.id || n.textContent.trim() || n.className).slice(0, 50);
  if (document.documentElement.scrollWidth > window.innerWidth) out.push('the page is wider than the screen');
  const overlay = [...document.querySelectorAll('.overlay:not(.hidden)')].at(-1);
  const root = overlay || document.querySelector('.screen.active');
  for (const n of root.querySelectorAll('button, a[href], input, select, h2')) {
    const r = n.getBoundingClientRect();
    if (!r.width || !r.height || n.closest('.board, .emote-menu')) continue;
    if (r.left < -1 || r.right > window.innerWidth + 1) out.push(`${label(n)}: past the side of the screen`);
    if (n.matches('button, a, h2') && n.scrollWidth > n.clientWidth + 2) out.push(`${label(n)}: wording doesn't fit`);
    if (n.matches('button, a') && !n.matches('.card-slot') && !n.textContent.trim() && !n.getAttribute('aria-label')) out.push(`${label(n)}: has no wording`);
  }
  if (/undefined|\[object|=>/.test(document.body.innerText)) out.push('broken wording on the page');
  return out;
});
const fine = async (page, where) => assert.deepEqual(await problems(page), [], where);

/** Plays whatever is offered until the match has gone a few turns. */
async function playTurns(page, turns) {
  await page.waitForFunction((goal) => {
    if (Number(document.getElementById('stat-turn').textContent.match(/\d+/)?.[0]) >= goal) return true;
    const roll = document.getElementById('btn-roll');
    const option = document.querySelector('#panel-options .option:not(:disabled)');
    if (!roll.disabled) roll.click(); else option?.click();
    return false;
  }, turns, { polling: 200, timeout: 90000 });
}

for (const [size, box] of Object.entries(SIZES)) {
  for (const language of ['en-GB', 'ro-RO']) {
    await test(`every screen fits, ${size}, ${language}`, async (start) => {
      const page = await open(await start(box, { language }));
      assert.equal(await page.evaluate(() => document.documentElement.lang), language.slice(0, 2));
      await page.evaluate(() => document.fonts.ready);
      await fine(page, 'menu');
      for (const [button, close] of [['btn-stats', 'btn-stats-close'], ['btn-about', 'btn-about-close'], ['btn-menu-identity', 'btn-settings-close']]) {
        await click(page, button);
        await fine(page, button);
        await click(page, close);
      }
      for (const button of ['btn-local', 'btn-host', 'btn-vs-computer']) {
        await click(page, button);
        await screen(page, 'setup');
        await fine(page, `setup, ${button}`);
        await click(page, 'btn-setup-back');
      }
      await click(page, 'btn-join');
      await fine(page, 'join');
      await click(page, 'btn-cancel-join');
      await click(page, 'btn-vs-computer');
      await click(page, 'btn-setup-start');
      await screen(page, 'game');
      await click(page, 'btn-roll');
      await page.locator('#panel-options .option').first().waitFor();
      await fine(page, 'game');
      await click(page, 'btn-pause');
      await fine(page, 'pause');
      await click(page, 'btn-pause-rules');
      await fine(page, 'rules');
      await click(page, 'btn-howtoplay-close');
      await click(page, 'btn-pause-log');
      await fine(page, 'log');
    });
  }
}

await test('a match against the computer plays, and survives a reload', async (start) => {
  const page = await open(await start(SIZES.phone));
  await click(page, 'btn-vs-computer');
  await click(page, 'btn-setup-start');
  await screen(page, 'game');
  await playTurns(page, 7);
  await page.reload();
  await screen(page, 'menu');
  await click(page, 'btn-continue');
  await screen(page, 'game');
});

await test('a finished match shows the result', async (start) => {
  const page = await open(await start(SIZES.phone, { language: 'ro-RO' }));
  await click(page, 'btn-vs-computer');
  await page.locator('#setup-length button').last().click();
  await click(page, 'btn-setup-start');
  await screen(page, 'game');
  // Put our only pawn one step from home, as a saved match.
  await page.waitForFunction(() => localStorage.getItem('laddersAndFangs.solo.v1'));
  await page.evaluate(() => {
    const key = 'laddersAndFangs.solo.v1';
    const save = JSON.parse(localStorage.getItem(key));
    save.state.players.host.tokens[0] = 94;
    save.state.passedDie = 6;
    localStorage.setItem(key, JSON.stringify(save));
  });
  await page.reload();
  await screen(page, 'menu');
  await click(page, 'btn-continue');
  await click(page, 'btn-roll');
  await page.locator('#panel-options .option', { hasText: '100' }).first().click();
  await screen(page, 'game-over');
  assert.match(await page.locator('#game-over-title').innerText(), /Ai câștigat!/);
  await fine(page, 'game over');
});

await test('changing the language changes everything at once, also during a match', async (start) => {
  const page = await open(await start(SIZES.phone));
  await click(page, 'btn-vs-computer');
  await click(page, 'btn-setup-start');
  await playTurns(page, 3);
  await click(page, 'btn-pause');
  await click(page, 'btn-pause-settings');
  await page.locator('#settings-language').selectOption('ro');
  await click(page, 'btn-settings-close');
  assert.equal(await page.locator('#btn-resume').innerText(), 'Continuă');
  await click(page, 'btn-pause-log');
  assert.match(await page.locator('#event-log').innerText(), /^Tura 1/);
  assert.doesNotMatch(await page.locator('#event-log').innerText(), /rolled|moved/);
  await click(page, 'btn-log-close');
  await click(page, 'btn-resume');
  assert.match(await page.locator('#stat-turn').innerText(), /^Tura/);
  await page.reload();
  await screen(page, 'menu');
  assert.equal(await page.locator('#btn-about').getAttribute('aria-label'), 'Despre');
});

async function hostAndJoin(context, mine, theirs) {
  const host = await open(context, { protocol: mine });
  await click(host, 'btn-host');
  await click(host, 'btn-setup-start');
  await screen(host, 'host-waiting');
  await host.waitForFunction(() => localStorage.getItem('laddersAndFangs.session.v1'));
  const code = await host.locator('#room-code-display').innerText();
  // Tabs of one browser share storage, and the guest must not find the host's room there.
  await host.evaluate(() => localStorage.removeItem('laddersAndFangs.session.v1'));
  const guest = await open(context, { protocol: theirs });
  await click(guest, 'btn-join');
  await guest.locator('#join-code-input').fill(code);
  await click(guest, 'btn-join-submit');
  return [host, guest];
}

await test('two players online meet and play', async (start) => {
  const [host, guest] = await hostAndJoin(await start(SIZES.ultrawide));
  await Promise.all([screen(host, 'game'), screen(guest, 'game')]);
  await click(host, 'btn-roll');
  await host.locator('#panel-options .option').first().click();
  await guest.waitForFunction(() => /rolled/.test(document.getElementById('live-log').textContent));
});

for (const [who, mine, theirs] of [['guest', PROTOCOL + 1, PROTOCOL], ['host', PROTOCOL, PROTOCOL + 1]]) {
  await test(`different versions are told so, ${who} is older`, async (start) => {
    const [host, guest] = await hostAndJoin(await start(SIZES.phone), mine, theirs);
    await Promise.all([screen(host, 'version'), screen(guest, 'version')]);
    const [older, newer] = who === 'guest' ? [guest, host] : [host, guest];
    assert.match(await older.locator('#version-hint').innerText(), /Your copy of the game is older/);
    assert.ok(await older.locator('#btn-version-update').isVisible());
    assert.match(await newer.locator('#version-hint').innerText(), /opponent’s copy of the game is older/);
    assert.equal(await newer.locator('#btn-version-update').isVisible(), false);
    await fine(older, 'version');
    await click(newer, 'btn-version-back');
    await screen(newer, 'menu');
  });
}

// Publishes a new version of a copy of the game while a player has it open.
await test('a new version is offered on the menu and switched to, and works offline', async (start) => {
  const site = fs.mkdtempSync(path.join(os.tmpdir(), 'ladders-and-fangs-'));
  for (const f of ['index.html', 'style.css', 'sw.js', 'manifest.webmanifest', 'js', 'fonts', 'icons']) fs.cpSync(path.join(ROOT, f), path.join(site, f), { recursive: true });
  const live = await serve(0, '127.0.0.1', site);
  try {
    const context = await start(SIZES['small phone'], { serviceWorkers: 'allow' });
    const page = await open(context, { url: `http://localhost:${live.address().port}/` });
    await page.waitForFunction(() => navigator.serviceWorker.controller);
    const bar = page.locator('#update-bar');
    const look = () => page.evaluate(async () => (await import('./js/updates.js')).checkForUpdate());
    await look();
    assert.equal(await bar.isVisible(), false);

    const version = path.join(site, 'js/version.js');
    fs.writeFileSync(version, fs.readFileSync(version, 'utf8').replace(/APP_VERSION = '[^']+'/, "APP_VERSION = '99.0.0'"));
    await click(page, 'btn-vs-computer');
    await click(page, 'btn-setup-start');
    await look();
    assert.equal(await bar.isVisible(), false, 'not during a match');
    await page.reload();
    await screen(page, 'menu'); // a reload gets the new one by itself
    fs.writeFileSync(version, fs.readFileSync(version, 'utf8').replace("'99.0.0'", "'99.1.0'"));
    await look();
    await bar.waitFor();
    await fine(page, 'update bar');
    await Promise.all([page.waitForEvent('load'), click(page, 'btn-update')]);
    await screen(page, 'menu');
    assert.equal(await bar.isVisible(), false);
    await click(page, 'btn-about');
    assert.match(await page.locator('#about-version').innerText(), /99\.1\.0/);

    await context.setOffline(true);
    await page.reload();
    await screen(page, 'menu');
    assert.ok(await page.evaluate(async () => { await document.fonts.load('600 20px Fredoka'); return document.fonts.check('600 20px Fredoka'); }));
    await click(page, 'btn-about');
    assert.match(await page.locator('#about-version').innerText(), /99\.1\.0/);
    page.errors = page.errors.filter((e) => !/ERR_INTERNET_DISCONNECTED/.test(e)); // that's the point
  } finally {
    live.close();
    live.closeAllConnections();
    fs.rmSync(site, { recursive: true, force: true });
  }
});

await browser.close();
server.close();
server.closeAllConnections();
console.log(failed ? `${failed} failed` : 'All fine');
process.exitCode = failed ? 1 : 0;
