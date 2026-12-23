// version.js

// The version players see in About. Raise it, here and in package.json, when a
// release is worth a number (tests/release.test.js checks that they agree).
export const APP_VERSION = '1.0.0';

// Filled in when the site is published, so a running game notices every update,
// also one without a new number (see updates.js).
export const BUILD = 'dev';

// Raise this whenever game events or the match state change shape. Two players
// with different numbers are told to update instead of being connected.
export const PROTOCOL = 3;
