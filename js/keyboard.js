// keyboard.js
// Shortcuts for the whole app. Every key presses a button that's already on
// screen, so the keyboard can never do something a tap couldn't.
//
//   Space  roll          1-9    pick an option       Q / W  play a card
//   Esc    close, cancel, pause or resume

const el = (id) => document.getElementById(id);

const CLOSE_BUTTONS = {
  'log-modal': 'btn-log-close',
  'settings-modal': 'btn-settings-close',
  'stats-modal': 'btn-stats-close',
  'howtoplay-modal': 'btn-howtoplay-close',
  'about-modal': 'btn-about-close',
  'confirm-modal': 'btn-confirm-no',
};

function press(button) {
  if (!button || button.disabled || button.classList.contains('hidden')) return false;
  button.click();
  return true;
}

function escape(screen, overlay) {
  if (overlay) return press(el(CLOSE_BUTTONS[overlay.id]));
  if (screen === 'pause') return press(el('btn-resume'));
  if (screen !== 'game') return false;
  if (!el('emote-menu').classList.contains('hidden')) return press(el('btn-emote'));
  return press(el('btn-panel-cancel')) || press(el('btn-pause'));
}

function onKey(e) {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  const { screen } = document.documentElement.dataset;
  // The confirm dialog can sit on top of another one, so take the last.
  const overlay = Array.from(document.querySelectorAll('.overlay:not(.hidden)')).pop();
  let used = false;
  if (e.key === 'Escape') used = escape(screen, overlay);
  else if (screen !== 'game' || overlay || e.target.matches('input, select, textarea')) return;
  else if (e.key === ' ') {
    if (e.target.closest('button')) return; // Space already presses a focused button
    used = press(el('btn-roll'));
  } else if (/^[1-9]$/.test(e.key)) used = press(document.querySelectorAll('#panel-options .option')[Number(e.key) - 1]);
  else if (/^[qw]$/i.test(e.key)) used = press(document.querySelectorAll('#card-hand .card-slot')[e.key.toLowerCase() === 'q' ? 0 : 1]);
  if (used) e.preventDefault();
}

export function bindKeyboard() {
  document.addEventListener('keydown', onKey);
}
