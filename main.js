/**
 * Chess Clock — timer logic
 *
 * Each clock is an independent object that owns its own state:
 *   - secondsLeft : remaining time in seconds
 *   - intervalId  : reference to the running setInterval (null when paused)
 *   - displayEl   : the <span> element that shows the time
 */

const INITIAL_SECONDS = 5 * 60; // 5 minutes

// ── Helpers ────────────────────────────────────────────────

/**
 * Convert a total number of seconds to a "mm:ss" string.
 * @param {number} totalSeconds
 * @returns {string}
 */
function formatTime(totalSeconds) {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
}

// ── Clock factory ──────────────────────────────────────────

/**
 * Create a clock object bound to a display element.
 * The clock starts paused; call clock.start() to begin counting.
 *
 * @param {HTMLElement} displayEl  Element whose textContent shows the time.
 * @returns {{ start: Function, pause: Function, reset: Function, isRunning: Function }}
 */
function createClock(displayEl, initialSeconds = INITIAL_SECONDS, onExpire = null) {
  let startSeconds = initialSeconds;
  let secondsLeft  = initialSeconds;
  let intervalId   = null;

  function render() {
    displayEl.textContent = formatTime(secondsLeft);
  }

  function tick() {
    if (secondsLeft <= 0) {
      pause();
      if (onExpire) onExpire();
      return;
    }
    secondsLeft -= 1;
    render();
    if (secondsLeft === 0) {
      pause();
      if (onExpire) onExpire();
    }
  }

  function start() {
    if (intervalId !== null || secondsLeft <= 0) return; // already running or expired
    intervalId = setInterval(tick, 1000);
  }

  function pause() {
    if (intervalId === null) return;
    clearInterval(intervalId);
    intervalId = null;
  }

  function reset() {
    pause();
    secondsLeft = startSeconds;
    render();
  }

  function resetTo(newSeconds) {
    pause();
    startSeconds = newSeconds;
    secondsLeft  = newSeconds;
    render();
  }

  function isRunning() {
    return intervalId !== null;
  }

  // Render the initial time immediately
  render();

  return { start, pause, reset, resetTo, isRunning };
}

// ── End-of-game alert (beep + vibration) ─────────────────────────────────

function playExpireAlert() {
  // Short double-beep via Web Audio API (no external files needed)
  try {
    const ctx = new (window.AudioContext || window.webkitAudioContext)();
    [0, 0.22].forEach(offset => {
      const osc   = ctx.createOscillator();
      const gain  = ctx.createGain();
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.type            = 'square';
      osc.frequency.value = 440;
      gain.gain.setValueAtTime(0.35, ctx.currentTime + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + offset + 0.18);
      osc.start(ctx.currentTime + offset);
      osc.stop(ctx.currentTime + offset + 0.18);
    });
  } catch (_) { /* AudioContext unavailable — fail silently */ }

  // Haptic feedback on supported mobile devices
  if (navigator.vibrate) navigator.vibrate([150, 80, 150]);
}

// ── Initialise clocks (both paused at start) ─────────────────────────────

const clockP1 = createClock(
  document.getElementById('time-p1'),
  INITIAL_SECONDS,
  () => handleExpiry('p1'),
);
const clockP2 = createClock(
  document.getElementById('time-p2'),
  INITIAL_SECONDS,
  () => handleExpiry('p2'),
);

// ── Turn-switching logic ───────────────────────────────────────────────────

let gameActive = false; // set to true only after "Start Game" is pressed
let gameOver   = false; // set to true when a clock expires

// 'p1' | 'p2' | null — which clock is currently counting down
let activeClock = null;

const panelP1 = document.getElementById('panel-p1');
const panelP2 = document.getElementById('panel-p2');

/**
 * Map a clock key to its clock object and panel element.
 */
const CLOCKS = {
  p1: { clock: clockP1, panel: panelP1 },
  p2: { clock: clockP2, panel: panelP2 },
};

const OPPONENT = { p1: 'p2', p2: 'p1' };

/**
 * Update .active / .inactive CSS classes to reflect the current turn.
 */
function updateActiveStyles() {
  for (const [key, { panel }] of Object.entries(CLOCKS)) {
    panel.classList.toggle('active',   key === activeClock);
    panel.classList.toggle('inactive', activeClock !== null && key !== activeClock);
  }
}

/**
 * Handle a tap on one of the two panels.
 *
 * Rules:
 *  - Tapping the idle panel  → that player's clock starts; opponent's stops.
 *  - Tapping the running panel → current clock pauses; opponent's starts.
 *  - Nothing running + first tap → start the tapped player (P1 by convention).
 *
 * @param {string} tappedId  'p1' or 'p2'
 */
/**
 * Called by a clock's onExpire callback when its timer hits zero.
 * Pauses both clocks, marks the loser's panel, blocks further taps.
 * @param {string} expiredId  'p1' or 'p2'
 */
function handleExpiry(expiredId) {
  // Pause both clocks defensively (opponent may still be ticking if
  // resetTo(0) was used as an edge case)
  clockP1.pause();
  clockP2.pause();

  activeClock = null;
  gameActive  = false;
  gameOver    = true;

  // Visually mark the loser
  CLOCKS[expiredId].panel.classList.remove('active', 'inactive');
  CLOCKS[expiredId].panel.classList.add('expired');

  const winnerId = OPPONENT[expiredId];
  CLOCKS[winnerId].panel.classList.remove('active', 'inactive');

  // Show in-game reset button
  document.getElementById('reset-btn').classList.remove('hidden');

  playExpireAlert();
}

function handleTap(tappedId) {
  if (!gameActive || gameOver) return;
  if (activeClock === tappedId) {
    // Tapping the currently running side switches the turn.
    const opponentId = OPPONENT[tappedId];
    CLOCKS[tappedId].clock.pause();
    CLOCKS[opponentId].clock.start();
    activeClock = opponentId;
  } else {
    // Tapping the idle side (or first tap) starts that player's clock.
    if (activeClock !== null) {
      CLOCKS[activeClock].clock.pause();
    }
    CLOCKS[tappedId].clock.start();
    activeClock = tappedId;
  }

  updateActiveStyles();
}

// Attach listeners to both panels
panelP1.addEventListener('click', () => handleTap('p1'));
panelP2.addEventListener('click', () => handleTap('p2'));

// ── Settings modal ─────────────────────────────────────────────────────────

const settingsModal = document.getElementById('settings-modal');
const settingsBtn   = document.getElementById('settings-btn');
const startBtn      = document.getElementById('start-btn');
const diffToggle    = document.getElementById('diff-time-toggle');
const sameGroup     = document.getElementById('same-time-group');
const diffGroup     = document.getElementById('diff-time-group');
const timeBothInput = document.getElementById('time-both');
const timeP1Input   = document.getElementById('time-p1-input');
const timeP2Input   = document.getElementById('time-p2-input');
const presetBtns    = document.querySelectorAll('.preset-btn');

// ── Preset chips ───────────────────────────────────────────

presetBtns.forEach(btn => {
  btn.addEventListener('click', () => {
    const mins = btn.dataset.mins;
    timeBothInput.value = mins;
    timeP1Input.value   = mins;
    timeP2Input.value   = mins;
    presetBtns.forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
  });
});

// ── Same / different time toggle ───────────────────────────

diffToggle.addEventListener('change', () => {
  const useDiff = diffToggle.checked;
  sameGroup.classList.toggle('hidden', useDiff);
  diffGroup.classList.toggle('hidden', !useDiff);
  if (useDiff) {
    timeP1Input.value = timeBothInput.value;
    timeP2Input.value = timeBothInput.value;
  }
});

// ── Helpers ────────────────────────────────────────────────

function clampToSeconds(inputEl) {
  const v = parseInt(inputEl.value, 10);
  const clamped = Math.max(1, Math.min(180, isNaN(v) ? 5 : v));
  inputEl.value = clamped;
  return clamped * 60;
}

// ── Start game ─────────────────────────────────────────────

function startNewGame(secsP1, secsP2) {
  // Clear expired state from both panels
  for (const { panel } of Object.values(CLOCKS)) {
    panel.classList.remove('active', 'inactive', 'expired');
  }

  clockP1.resetTo(secsP1);
  clockP2.resetTo(secsP2);
  activeClock = null;
  gameActive  = true;
  gameOver    = false;

  document.getElementById('reset-btn').classList.add('hidden');
  updateActiveStyles();
}

startBtn.addEventListener('click', () => {
  let secsP1, secsP2;

  if (diffToggle.checked) {
    secsP1 = clampToSeconds(timeP1Input);
    secsP2 = clampToSeconds(timeP2Input);
  } else {
    secsP1 = secsP2 = clampToSeconds(timeBothInput);
  }

  startNewGame(secsP1, secsP2);
  settingsModal.classList.add('hidden');
});

// ── Re-open settings ───────────────────────────────────────

settingsBtn.addEventListener('click', () => {
  if (activeClock !== null) {
    CLOCKS[activeClock].clock.pause();
    activeClock = null;
    updateActiveStyles();
  }
  gameActive = false;
  settingsModal.classList.remove('hidden');
});

// ── In-game reset button ───────────────────────────────────

document.getElementById('reset-btn').addEventListener('click', () => {
  // Re-use the last configured times by opening the settings modal,
  // so the user can confirm or change time before restarting.
  for (const { panel } of Object.values(CLOCKS)) {
    panel.classList.remove('active', 'inactive', 'expired');
  }
  gameActive = false;
  gameOver   = false;
  document.getElementById('reset-btn').classList.add('hidden');
  settingsModal.classList.remove('hidden');
});

