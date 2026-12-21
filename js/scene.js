// scene.js
// The painted backdrop behind every screen, one per board theme, plus a few
// drifting particles (fireflies, dust, embers). Pure decoration.

const PALETTES = {
  classic: {
    dark: { sky: ['#0b1f24', '#17443c'], glow: '#bdf5c9', far: '#143a34', mid: '#0f2c28', near: '#0a1f1c', accent: '#1d5a45' },
    light: { sky: ['#cfeee6', '#f4f6d6'], glow: '#fffbe0', far: '#a9d6b2', mid: '#86c096', near: '#64a67a', accent: '#4f9468' },
  },
  crossfire: {
    dark: { sky: ['#1d1638', '#8a4a3e'], glow: '#ffcf87', far: '#4a2f4d', mid: '#33223f', near: '#1f1630', accent: '#6b4552' },
    light: { sky: ['#fde6c4', '#fff6e0'], glow: '#fffdf2', far: '#ecc891', mid: '#deb072', near: '#cb9656', accent: '#b98145' },
  },
  switchback: {
    dark: { sky: ['#14090f', '#5c1a1c'], glow: '#ff7a33', far: '#3a141a', mid: '#270e14', near: '#17080c', accent: '#ff5a24' },
    light: { sky: ['#f6d9cf', '#ffeede'], glow: '#ffb27a', far: '#d9a596', mid: '#c4887b', near: '#a86d63', accent: '#e8632c' },
  },
};

// A row of overlapping tree crowns; sin() instead of random so it's stable.
function canopy(baseY, size, seed) {
  let crowns = '';
  for (let x = -60, i = 0; x < 1680; i++) {
    const r = size * (0.55 + 0.3 * Math.abs(Math.sin(i * 2.1 + seed)));
    crowns += `<ellipse cx="${x.toFixed(0)}" cy="${(baseY - 22 * Math.abs(Math.sin(i * 1.3 + seed))).toFixed(0)}" rx="${r.toFixed(0)}" ry="${(r * 0.8).toFixed(0)}"/>`;
    x += r * 1.05;
  }
  return `${crowns}<rect x="-60" y="${baseY}" width="1740" height="${920 - baseY}"/>`;
}

function frond(x, y, angle, scale, fill) {
  let leaves = '';
  for (let i = 0; i < 9; i++) {
    const at = 40 + i * 34;
    const l = 105 - i * 8;
    leaves += `<path d="M${at} 0q${l * 0.4} -${l * 0.75} ${l} -${l * 0.8}q-${l * 0.25} ${l * 0.7} -${l * 0.85} ${l * 0.8}z"/><path d="M${at} 0q${l * 0.4} ${l * 0.75} ${l} ${l * 0.8}q-${l * 0.25} -${l * 0.7} -${l * 0.85} -${l * 0.8}z"/>`;
  }
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${scale})" fill="${fill}"><path d="M0 -5L370 0L0 5z"/>${leaves}</g>`;
}

const DRAW = {
  classic: (c) => `<circle cx="1180" cy="210" r="260" fill="url(#sceneGlow)"/><circle cx="1180" cy="210" r="62" fill="${c.glow}" opacity=".85"/>
    <g fill="${c.far}">${canopy(600, 95, 1)}</g><g fill="${c.mid}">${canopy(710, 125, 2.4)}</g><g fill="${c.near}">${canopy(825, 160, 4)}</g>
    ${frond(-40, 330, 28, 1.15, c.accent)}${frond(-60, 520, -22, 1.2, c.near)}${frond(-20, 60, 50, 1, c.near)}
    ${frond(1640, 360, 150, 1.15, c.accent)}${frond(1660, 560, 202, 1.2, c.near)}${frond(1620, 40, 128, 1, c.near)}`,

  crossfire: (c) => {
    const pyramid = (cx, base, w, steps, fill) => Array.from({ length: steps }, (_, i) => {
      const half = (w / 2) * (1 - i / steps);
      return `<rect x="${cx - half}" y="${base - (i + 1) * (w / steps / 2.4)}" width="${half * 2}" height="${w / steps / 2.4 + 1}" fill="${fill}"/>`;
    }).join('') + `<rect x="${cx - w * 0.035}" y="${base - w / 2.4}" width="${w * 0.07}" height="${w / 2.4}" fill="rgba(0,0,0,.14)"/>`;
    const column = (x, h) => `<g fill="${c.near}"><rect x="${x}" y="${900 - h}" width="86" height="${h}"/><rect x="${x - 18}" y="${900 - h}" width="122" height="30"/><rect x="${x - 10}" y="${930 - h}" width="106" height="16"/></g>
      <g fill="${c.accent}" opacity=".4"><rect x="${x + 14}" y="${950 - h}" width="8" height="${h}"/><rect x="${x + 39}" y="${950 - h}" width="8" height="${h}"/><rect x="${x + 64}" y="${950 - h}" width="8" height="${h}"/></g>`;
    return `<circle cx="800" cy="470" r="430" fill="url(#sceneGlow)"/><circle cx="800" cy="470" r="120" fill="${c.glow}" opacity=".8"/>
      ${pyramid(330, 760, 640, 9, c.far)}${pyramid(1310, 760, 560, 8, c.far)}${pyramid(800, 800, 520, 8, c.mid)}
      <path d="M-20 900V770Q400 720 800 765T1620 750V900z" fill="${c.mid}"/>${column(40, 640)}${column(230, 430)}${column(1470, 660)}${column(1290, 380)}
      <path d="M-20 900V850Q500 815 900 845T1620 835V900z" fill="${c.near}"/>`;
  },

  switchback: (c) => `<ellipse cx="800" cy="300" rx="560" ry="330" fill="url(#sceneGlow)"/>
    <path d="M-20 900V640L160 520L290 610L420 480L560 620L700 640V900z M1620 900V620L1450 500L1320 600L1190 510L1050 630L900 640V900z" fill="${c.far}"/>
    <path d="M130 900L640 330Q665 306 700 316Q800 350 900 316Q935 306 960 330L1470 900z" fill="${c.mid}"/>
    <path d="M660 318Q800 366 940 318Q900 350 800 352Q700 350 660 318z" fill="${c.accent}"/>
    <g fill="none" stroke="${c.accent}" stroke-linecap="round" stroke-linejoin="round"><path d="M735 342Q742 430 700 500T650 640T560 800T540 900" stroke-width="17"/><path d="M868 344Q850 440 905 520T930 660T1040 790T1060 900" stroke-width="20"/><path d="M800 352Q806 430 790 500T815 610" stroke-width="10"/></g>
    <path d="M-20 900V700L70 610L130 720L230 660L300 790L430 760L520 850L700 830L860 860L1040 820L1160 760L1260 800L1340 670L1420 730L1530 590L1620 690V900z" fill="${c.near}"/>`,
};

export function renderScene(boardId, dark) {
  const root = document.getElementById('scene');
  if (!root) return;
  const id = PALETTES[boardId] ? boardId : 'classic';
  const c = PALETTES[id][dark ? 'dark' : 'light'];
  let motes = '';
  for (let i = 0; i < 18; i++) {
    const r = (n) => Math.abs(Math.sin(i * 12.9898 + n * 78.233));
    motes += `<i style="left:${(r(1) * 100).toFixed(1)}%;top:${(20 + r(2) * 78).toFixed(1)}%;--s:${(3 + r(3) * 5).toFixed(1)}px;animation-duration:${(9 + r(4) * 10).toFixed(1)}s;animation-delay:-${(r(5) * 18).toFixed(1)}s"></i>`;
  }
  root.innerHTML = `<svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" aria-hidden="true">
    <defs><linearGradient id="sceneSky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c.sky[0]}"/><stop offset="1" stop-color="${c.sky[1]}"/></linearGradient>
    <radialGradient id="sceneGlow"><stop offset="0" stop-color="${c.glow}" stop-opacity=".5"/><stop offset="1" stop-color="${c.glow}" stop-opacity="0"/></radialGradient></defs>
    <rect width="1600" height="900" fill="url(#sceneSky)"/>${DRAW[id](c)}</svg><div class="motes">${motes}</div>`;
}
