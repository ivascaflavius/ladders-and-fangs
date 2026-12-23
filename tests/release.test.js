// tests/release.test.js
// What a release depends on: one version number, and a publishing step that
// copies everything the game loads.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { APP_VERSION, BUILD } from '../js/version.js';
import { isNewer } from '../js/updates.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');

test('the version is the same everywhere', () => {
  assert.match(APP_VERSION, /^\d+\.\d+\.\d+$/);
  assert.equal(JSON.parse(read('package.json')).version, APP_VERSION);
  assert.equal(JSON.parse(read('package-lock.json')).version, APP_VERSION);
});

test('a running game recognises a newer copy, and only that', () => {
  const source = read('js/version.js');
  assert.equal(isNewer(source), false);
  assert.equal(isNewer(source.replace(`'${APP_VERSION}'`, "'99.0.0'")), true);
  assert.equal(isNewer(source.replace("BUILD = 'dev'", "BUILD = 'abc123'")), true, 'the publishing step fills this in');
  assert.equal(BUILD, 'dev');
  assert.equal(isNewer('<h1>Sign in to the hotel Wi-Fi</h1>'), false);
});

test('everything saved for offline play is also published', () => {
  const copied = read('.github/workflows/pages.yml').match(/cp -r (.+?) _site\//)[1].split(' ');
  const files = read('sw.js').match(/const FILES = \[([\s\S]*?)\];/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));
  [...files.filter((f) => f !== './'), 'sw.js'].forEach((f) => assert.ok(copied.includes(f.split('/')[0]), `${f} is not published`));
});

test('the picture shown when the game is shared exists and is published', () => {
  const image = read('index.html').match(/og:image" content="https:\/\/ivascaflavius\.github\.io\/ladders-and-fangs\/([^"]+)"/)[1];
  assert.ok(existsSync(new URL(image, root)));
  assert.ok(read('.github/workflows/pages.yml').includes(`cp ${image} `));
});
