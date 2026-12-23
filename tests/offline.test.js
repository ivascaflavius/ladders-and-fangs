// tests/offline.test.js
// The service worker's file list is written by hand; a module missing from it
// would only show up as a blank page for somebody who is offline.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const listed = readFileSync(new URL('sw.js', root), 'utf8').match(/const FILES = \[([\s\S]*?)\];/)[1].match(/'([^']+)'/g).map((s) => s.slice(1, -1));

test('every module and font is saved for offline play', () => {
  ['js', 'fonts'].forEach((folder) => readdirSync(new URL(`${folder}/`, root), { recursive: true })
    .filter((name) => /\.(js|woff2)$/.test(name))
    .forEach((name) => assert.ok(listed.includes(`${folder}/${name}`), `${folder}/${name} is missing from sw.js`)));
});

test('nothing listed is missing on disk', () => {
  listed.forEach((path) => assert.ok(existsSync(new URL(path, root)), `${path} does not exist`));
});
