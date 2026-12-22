// rng.js
// The one source of randomness for the rules and the computer. Normally that
// is Math.random(); withSeed() swaps in a repeatable sequence, which is how
// everyone gets the same dice in the daily challenge.

let source = Math.random;

export const random = () => source();

function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}

// mulberry32: tiny, and identical in every browser.
export function seededRandom(text) {
  let a = hash(text);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Runs fn with a repeatable sequence; a null key leaves the dice to chance.
export function withSeed(key, fn) {
  if (key === null) return fn();
  const before = source;
  source = seededRandom(key);
  try {
    return fn();
  } finally {
    source = before;
  }
}
