// recap.js
// The story of a finished match: who was ahead after every turn, and the one
// turn that changed it most. buildRecap() is pure; renderRecap() draws it.

import { T, logText } from './text.js';

const f = (n) => Math.round(n * 10) / 10;

// Log kinds that can explain a swing, most telling first.
const CAUSES = ['capture', 'trap', 'swap', 'ladder', 'snake', 'double'];

// One log group per turn, in step with state.history.
function turnGroups(log) {
  const groups = [];
  log.forEach((entry) => {
    if (entry.kind === 'turn') groups.push([]);
    else if (groups.length) groups[groups.length - 1].push(entry);
  });
  return groups;
}

// Leads are from `player`'s side: positive means they were ahead.
export function buildRecap(state, player) {
  const history = state.history || [];
  if (history.length < 2) return null;
  const sign = player === 'host' ? 1 : -1;
  const leads = [0, ...history.map(([host, guest]) => (host - guest) * sign)];
  const groups = turnGroups(state.log);
  let turn = 1;
  for (let i = 1; i < leads.length; i++) {
    if (Math.abs(leads[i] - leads[i - 1]) > Math.abs(leads[turn] - leads[turn - 1])) turn = i;
  }
  const entries = groups[turn - 1] || [];
  const cause = CAUSES.map((kind) => entries.find((e) => e.kind === kind)).find(Boolean) || entries[entries.length - 1];
  return { leads, turning: { turn, swing: leads[turn] - leads[turn - 1], text: cause ? logText(cause) : '' } };
}

const W = 320;
const H = 96;

export function renderRecap(root, state, player) {
  const recap = buildRecap(state, player);
  root.classList.toggle('hidden', !recap);
  if (!recap) return;
  const { leads, turning } = recap;
  const rival = player === 'host' ? 'guest' : 'host';
  const names = [state.players[player].name, state.players[rival].name];
  const reach = Math.max(20, ...leads.map(Math.abs)) * 1.12;
  const x = (i) => f((i / (leads.length - 1)) * W);
  const y = (lead) => f(H / 2 - (lead / reach) * (H / 2));
  const line = leads.map((lead, i) => `${x(i)},${y(lead)}`).join(' ');
  const area = `M0 ${H / 2}L${line.replace(/ /g, 'L')}L${W} ${H / 2}Z`;

  root.innerHTML = `<h3>${T.recap.title}</h3>
    <div class="recap-plot">
      <span class="recap-side"><i class="${player}"></i>${T.recap.ahead('')}</span>
      <svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img">
        <clipPath id="recapTop"><rect width="${W}" height="${H / 2}"/></clipPath>
        <clipPath id="recapLow"><rect y="${H / 2}" width="${W}" height="${H / 2}"/></clipPath>
        <path d="${area}" class="recap-area ${player}" clip-path="url(#recapTop)"/>
        <path d="${area}" class="recap-area ${rival}" clip-path="url(#recapLow)"/>
        <line x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" class="recap-zero"/>
        <polyline points="${line}" class="recap-line"/>
        <line y1="0" y2="${H}" class="recap-cursor"/>
      </svg>
      <span class="recap-dot" style="left:${f((x(turning.turn) / W) * 100)}%;top:${f((y(leads[turning.turn]) / H) * 100)}%"></span>
      <span class="recap-side low"><i class="${rival}"></i>${T.recap.ahead('')}</span>
    </div>
    <p class="recap-note"></p>`;
  root.querySelectorAll('.recap-side b').forEach((node, i) => { node.textContent = names[i]; });
  root.querySelector('svg').setAttribute('aria-label', T.recap.chart(turning.turn));

  // The note under the chart doubles as the readout while you point at it.
  const note = root.querySelector('.recap-note');
  const say = (strong, text) => {
    note.innerHTML = '<strong></strong> <span></span>';
    note.firstChild.textContent = strong;
    note.lastChild.textContent = text;
  };
  const summary = () => say(T.recap.turning(turning.turn), T.recap.swing(turning.text, Math.abs(turning.swing)));
  summary();
  const plot = root.querySelector('.recap-plot');
  const cursor = root.querySelector('.recap-cursor');
  plot.addEventListener('pointermove', (e) => {
    const box = plot.getBoundingClientRect();
    const i = Math.max(0, Math.min(leads.length - 1, Math.round(((e.clientX - box.left) / box.width) * (leads.length - 1))));
    cursor.setAttribute('x1', x(i));
    cursor.setAttribute('x2', x(i));
    plot.classList.add('pointing');
    say(i === 0 ? T.recap.start : T.recap.turn(i), leads[i] === 0 ? T.recap.level : T.recap.aheadBy(names[leads[i] > 0 ? 0 : 1], Math.abs(leads[i])));
  });
  plot.addEventListener('pointerleave', () => { plot.classList.remove('pointing'); summary(); });
}
