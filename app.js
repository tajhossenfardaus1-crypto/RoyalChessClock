/**
 * ROYAL CHESS CLOCK
 * Premium two-player chess clock
 * Vanilla JS - no dependencies
 */
(() => {
  'use strict';

  // --------------------------------------------------
  // Constants & Defaults
  // --------------------------------------------------
  const STORAGE_KEY = 'royalChessClockSettings';
  const RUNTIME_KEY = 'royalChessClockRuntime';
  const DEFAULTS = {
    p1Minutes: 5,
    p2Minutes: 5,
    incrementSeconds: 0,
    presetLabel: '5+0',
    sound: true,
    vibration: true
  };

  const MIN_TOTAL_MS = 1000; // at least 1 second total per player
  const MAX_MINUTES = 180;
  const MAX_INCREMENT = 60;
  const TICK_MS = 200;

  // --------------------------------------------------
  // State
  // --------------------------------------------------
  const state = {
    config: {
      p1Ms: DEFAULTS.p1Minutes * 60 * 1000,
      p2Ms: DEFAULTS.p2Minutes * 60 * 1000,
      incrementMs: DEFAULTS.incrementSeconds * 1000,
      label: DEFAULTS.presetLabel
    },
    players: {
      1: { remainingMs: DEFAULTS.p1Minutes * 60 * 1000, moves: 0 },
      2: { remainingMs: DEFAULTS.p2Minutes * 60 * 1000, moves: 0 }
    },
    activePlayer: null,      // 1 | 2 | null
    status: 'idle',          // idle | running | paused | finished
    winner: null,            // 1 | 2 | null
    turnStartedAt: 0,        // performance.now() timestamp
    activeRemainingAtTurnStart: 0,
    settings: {
      sound: DEFAULTS.sound,
      vibration: DEFAULTS.vibration
    },
    intervalId: null,
    rafId: null,
    audioCtx: null,
    lastDisplayed: { 1: '', 2: '' },
    confirmAction: null
  };

  // --------------------------------------------------
  // DOM
  // --------------------------------------------------
  const $ = (id) => document.getElementById(id);

  const dom = {
    panel1: $('panel1'),
    panel2: $('panel2'),
    time1: $('time1'),
    time2: $('time2'),
    indicator1: $('indicator1'),
    indicator2: $('indicator2'),
    turnText1: $('turnText1'),
    turnText2: $('turnText2'),
    moves1: $('moves1'),
    moves2: $('moves2'),
    presetLabel1: $('presetLabel1'),
    presetLabel2: $('presetLabel2'),
    statusLine: $('statusLine'),

    btnPauseResume: $('btnPauseResume'),
    pauseResumeIcon: $('pauseResumeIcon'),
    pauseResumeText: $('pauseResumeText'),
    btnRestart: $('btnRestart'),
    btnSettings: $('btnSettings'),
    btnSound: $('btnSound'),
    btnVibration: $('btnVibration'),
    btnFullscreen: $('btnFullscreen'),
    soundState: $('soundState'),
    vibrationState: $('vibrationState'),
    fullscreenState: $('fullscreenState'),

    settingsModal: $('settingsModal'),
    btnCloseSettings: $('btnCloseSettings'),
    btnDoneSettings: $('btnDoneSettings'),
    btnApplyCustom: $('btnApplyCustom'),
    btnResetSettings: $('btnResetSettings'),
    customP1Minutes: $('customP1Minutes'),
    customP2Minutes: $('customP2Minutes'),
    customIncrement: $('customIncrement'),
    settingSound: $('settingSound'),
    settingVibration: $('settingVibration'),
    presetGroups: $('presetGroups'),
    settingsFooterNote: $('settingsFooterNote'),

    gameOverModal: $('gameOverModal'),
    gameOverResult: $('gameOverResult'),
    gameOverDetail: $('gameOverDetail'),
    btnNewGame: $('btnNewGame'),
    btnGameOverClose: $('btnGameOverClose'),

    confirmModal: $('confirmModal'),
    confirmTitle: $('confirmTitle'),
    confirmMessage: $('confirmMessage'),
    btnConfirmCancel: $('btnConfirmCancel'),
    btnConfirmOk: $('btnConfirmOk')
  };

  // --------------------------------------------------
  // Utilities
  // --------------------------------------------------
  function clamp(n, min, max) {
    return Math.min(max, Math.max(min, n));
  }

  function now() {
    return performance.now();
  }

  function formatTime(ms) {
    const total = Math.max(0, Math.ceil(ms / 1000)); // round up so 0.1s shows as 0:01 until truly zero
    // But when exactly 0, show 0:00
    if (ms <= 0) return '0:00';
    const totalSeconds = Math.ceil(ms / 1000);
    const hours = Math.floor(totalSeconds / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;

    if (hours > 0) {
      return String(hours) + ':' + String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0');
    }
    return String(minutes) + ':' + String(seconds).padStart(2, '0');
  }

  function formatTimePrecise(ms) {
    // For display: show tenths when under 20 seconds
    if (ms <= 0) return '0:00.0';
    if (ms < 20000) {
      const tenths = Math.ceil(ms / 100) / 10;
      // ensure we don't show 20.0 due to boundary
      if (tenths >= 20) return '0:20';
      const whole = Math.floor(tenths);
      const tenth = Math.round((tenths - whole) * 10);
      if (tenth === 10) {
        return '0:' + String(whole + 1).padStart(2, '0') + '.0';
      }
      return '0:' + String(whole).padStart(2, '0') + '.' + String(tenth);
    }
    return formatTime(ms);
  }

  function getDisplayTime(ms) {
    // Use precise display under 20 seconds for tension/readability
    if (ms > 0 && ms < 20000) {
      return formatTimePrecise(ms);
    }
    return formatTime(ms);
  }

  function isEditableTarget(target) {
    if (!target) return false;
    const tag = target.tagName ? target.tagName.toLowerCase() : '';
    if (tag === 'input' || tag === 'textarea' || tag === 'select') return true;
    if (target.isContentEditable) return true;
    return false;
  }

  function vibrate(pattern) {
    if (!state.settings.vibration) return;
    if (navigator.vibrate && typeof navigator.vibrate === 'function') {
      try {
        navigator.vibrate(pattern);
      } catch (e) {
        // ignore vibration errors
      }
    }
  }

  // --------------------------------------------------
  // Audio
  // --------------------------------------------------
  function ensureAudioContext() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;
    if (!state.audioCtx) {
      try {
        state.audioCtx = new AudioCtx();
      } catch (e) {
        state.audioCtx = null;
        return null;
      }
    }
    if (state.audioCtx.state === 'suspended') {
      state.audioCtx.resume().catch(() => {});
    }
    return state.audioCtx;
  }

  function playTone(options) {
    if (!state.settings.sound) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;

    const opts = options || {};
    const freq = opts.freq || 660;
    const duration = opts.duration || 0.08;
    const type = opts.type || 'sine';
    const volume = opts.volume || 0.045;
    const attack = 0.008;
    const release = 0.06;

    try {
      const start = ctx.currentTime;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq, start);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(volume, start + attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration + release);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + release + 0.02);
    } catch (e) {
      // ignore audio errors
    }
  }

  function soundMove() {
    playTone({ freq: 520, duration: 0.05, volume: 0.04, type: 'sine' });
  }

  function soundStart() {
    playTone({ freq: 440, duration: 0.06, volume: 0.035, type: 'sine' });
  }

  function soundSwitch() {
    playTone({ freq: 620, duration: 0.05, volume: 0.04, type: 'sine' });
  }

  function soundPause() {
    playTone({ freq: 320, duration: 0.06, volume: 0.03, type: 'sine' });
  }

  function soundWarning() {
    playTone({ freq: 280, duration: 0.1, volume: 0.04, type: 'triangle' });
  }

  function soundGameOver() {
    if (!state.settings.sound) return;
    const ctx = ensureAudioContext();
    if (!ctx) return;
    try {
      const t = ctx.currentTime;
      const notes = [
        { f: 440, at: 0.0, d: 0.12 },
        { f: 349.23, at: 0.14, d: 0.14 },
        { f: 261.63, at: 0.30, d: 0.32 }
      ];
      notes.forEach((n) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(n.f, t + n.at);
        gain.gain.setValueAtTime(0.0001, t + n.at);
        gain.gain.exponentialRampToValueAtTime(0.05, t + n.at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + n.at + n.d);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t + n.at);
        osc.stop(t + n.at + n.d + 0.05);
      });
    } catch (e) {
      // ignore
    }
  }

  // --------------------------------------------------
  // Storage
  // --------------------------------------------------
  function loadSettings() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return;

      const p1Minutes = toNumber(parsed.p1Minutes, DEFAULTS.p1Minutes);
      const p2Minutes = toNumber(parsed.p2Minutes, DEFAULTS.p2Minutes);
      const incrementSeconds = toNumber(parsed.incrementSeconds, DEFAULTS.incrementSeconds);
      const presetLabel = typeof parsed.presetLabel === 'string' && parsed.presetLabel.trim() ? parsed.presetLabel.trim() : DEFAULTS.presetLabel;
      const sound = typeof parsed.sound === 'boolean' ? parsed.sound : DEFAULTS.sound;
      const vibration = typeof parsed.vibration === 'boolean' ? parsed.vibration : DEFAULTS.vibration;

      const config = normalizeConfig(p1Minutes, p2Minutes, incrementSeconds, presetLabel);
      state.config = config;
      state.settings.sound = sound;
      state.settings.vibration = vibration;
    } catch (e) {
      // ignore corrupted storage
    }
  }

  function saveSettings() {
    try {
      const payload = {
        p1Minutes: state.config.p1Ms / 60000,
        p2Minutes: state.config.p2Ms / 60000,
        incrementSeconds: state.config.incrementMs / 1000,
        presetLabel: state.config.label,
        sound: state.settings.sound,
        vibration: state.settings.vibration
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
    } catch (e) {
      // ignore storage errors
    }
  }

  function toNumber(value, fallback) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
  }

  function saveRuntime() {
    try {
      const payload = {
        status: state.status,
        activePlayer: state.activePlayer,
        winner: state.winner,
        p1RemainingMs: getLiveRemaining(1),
        p2RemainingMs: getLiveRemaining(2),
        p1Moves: state.players[1].moves,
        p2Moves: state.players[2].moves,
        // Save a precise snapshot for running clocks
        savedAtEpoch: Date.now(),
        activeRemainingAtSave: state.status === 'running' && state.activePlayer ? getLiveRemaining(state.activePlayer) : null,
        config: {
          p1Ms: state.config.p1Ms,
          p2Ms: state.config.p2Ms,
          incrementMs: state.config.incrementMs,
          label: state.config.label
        }
      };
      localStorage.setItem(RUNTIME_KEY, JSON.stringify(payload));
    } catch (e) {
      // ignore
    }
  }

  function clearRuntime() {
    try {
      localStorage.removeItem(RUNTIME_KEY);
    } catch (e) {
      // ignore
    }
  }

  function loadRuntime() {
    try {
      const raw = localStorage.getItem(RUNTIME_KEY);
      if (!raw) return false;
      const p = JSON.parse(raw);
      if (!p || typeof p !== 'object') return false;

      // Only restore if config matches current config (same time control)
      const cfg = p.config;
      if (!cfg) return false;
      const sameConfig = Number(cfg.p1Ms) === state.config.p1Ms &&
        Number(cfg.p2Ms) === state.config.p2Ms &&
        Number(cfg.incrementMs) === state.config.incrementMs;
      if (!sameConfig) return false;

      const status = p.status;
      if (status !== 'idle' && status !== 'running' && status !== 'paused' && status !== 'finished') return false;

      const p1RemainingMs = clamp(toNumber(p.p1RemainingMs, state.config.p1Ms), 0, 24 * 60 * 60 * 1000);
      const p2RemainingMs = clamp(toNumber(p.p2RemainingMs, state.config.p2Ms), 0, 24 * 60 * 60 * 1000);
      const p1Moves = Math.max(0, Math.floor(toNumber(p.p1Moves, 0)));
      const p2Moves = Math.max(0, Math.floor(toNumber(p.p2Moves, 0)));

      state.players[1].remainingMs = p1RemainingMs;
      state.players[2].remainingMs = p2RemainingMs;
      state.players[1].moves = p1Moves;
      state.players[2].moves = p2Moves;
      state.winner = (p.winner === 1 || p.winner === 2) ? p.winner : null;
      state.activePlayer = (p.activePlayer === 1 || p.activePlayer === 2) ? p.activePlayer : null;
      state.status = status;

      if (state.status === 'running' && state.activePlayer) {
        const savedAtEpoch = toNumber(p.savedAtEpoch, NaN);
        const activeRemainingAtSave = toNumber(p.activeRemainingAtSave, state.players[state.activePlayer].remainingMs);
        let remaining = activeRemainingAtSave;
        if (Number.isFinite(savedAtEpoch)) {
          const elapsedSinceSave = Math.max(0, Date.now() - savedAtEpoch);
          remaining = Math.max(0, activeRemainingAtSave - elapsedSinceSave);
        }
        state.players[state.activePlayer].remainingMs = remaining;
        state.activeRemainingAtTurnStart = remaining;
        state.turnStartedAt = now();

        if (state.players[state.activePlayer].remainingMs <= 0) {
          state.players[state.activePlayer].remainingMs = 0;
          state.status = 'finished';
          state.winner = state.activePlayer === 1 ? 2 : 1;
          state.activePlayer = null;
          state.turnStartedAt = 0;
          state.activeRemainingAtTurnStart = 0;
        }
      } else if (state.status === 'paused' && state.activePlayer) {
        state.activeRemainingAtTurnStart = state.players[state.activePlayer].remainingMs;
        state.turnStartedAt = 0;
      } else if (state.status === 'finished') {
        state.activePlayer = null;
        state.turnStartedAt = 0;
        state.activeRemainingAtTurnStart = 0;
      } else {
        state.status = 'idle';
        state.activePlayer = null;
        state.winner = null;
        state.turnStartedAt = 0;
        state.activeRemainingAtTurnStart = 0;
      }

      return true;
    } catch (e) {
      return false;
    }
  }

  // --------------------------------------------------
  // Config / Presets
  // --------------------------------------------------
  function normalizeConfig(p1Minutes, p2Minutes, incrementSeconds, label) {
    let p1 = clamp(toNumber(p1Minutes, DEFAULTS.p1Minutes), 0, MAX_MINUTES);
    let p2 = clamp(toNumber(p2Minutes, DEFAULTS.p2Minutes), 0, MAX_MINUTES);
    let inc = clamp(toNumber(incrementSeconds, DEFAULTS.incrementSeconds), 0, MAX_INCREMENT);

    // Round to sensible precision (allow decimals but keep clean)
    p1 = Math.round(p1 * 100) / 100;
    p2 = Math.round(p2 * 100) / 100;
    inc = Math.round(inc * 10) / 10;

    let p1Ms = Math.round(p1 * 60 * 1000);
    let p2Ms = Math.round(p2 * 60 * 1000);
    let incMs = Math.round(inc * 1000);

    // Ensure minimum total time
    if (p1Ms < MIN_TOTAL_MS) p1Ms = MIN_TOTAL_MS;
    if (p2Ms < MIN_TOTAL_MS) p2Ms = MIN_TOTAL_MS;
    if (incMs < 0) incMs = 0;

    let finalLabel = typeof label === 'string' && label.trim() ? label.trim() : formatConfigLabel(p1Ms, p2Ms, incMs);
    return {
      p1Ms: p1Ms,
      p2Ms: p2Ms,
      incrementMs: incMs,
      label: finalLabel
    };
  }

  function formatConfigLabel(p1Ms, p2Ms, incMs) {
    const p1Min = formatMinutesValue(p1Ms / 60000);
    const p2Min = formatMinutesValue(p2Ms / 60000);
    const incSec = formatSecondsValue(incMs / 1000);
    if (p1Min === p2Min) {
      return p1Min + '+' + incSec;
    }
    return p1Min + '/' + p2Min + '+' + incSec;
  }

  function formatMinutesValue(mins) {
    if (Math.abs(mins - Math.round(mins)) < 0.001) return String(Math.round(mins));
    return String(Number(mins.toFixed(2))).replace(/\.0+$/, '').replace(/(\.\d*?)0+$/, '$1');
  }

  function formatSecondsValue(secs) {
    if (Math.abs(secs - Math.round(secs)) < 0.001) return String(Math.round(secs));
    return String(Number(secs.toFixed(1))).replace(/\.0$/, '');
  }

  function configFromPreset(p1Minutes, p2Minutes, incrementSeconds, label) {
    return normalizeConfig(p1Minutes, p2Minutes, incrementSeconds, label);
  }

  function getPresetConfigFromButton(btn) {
    const raw = btn.getAttribute('data-preset') || '';
    const label = btn.getAttribute('data-label') || '';
    const parts = raw.split('|');
    if (parts.length !== 2) return null;
    const minutes = toNumber(parts[0], NaN);
    const increment = toNumber(parts[1], NaN);
    if (!Number.isFinite(minutes) || !Number.isFinite(increment)) return null;
    return configFromPreset(minutes, minutes, increment, label || (minutes + '+' + increment));
  }

  // --------------------------------------------------
  // Core Clock Engine
  // --------------------------------------------------
  function getLiveRemaining(player) {
    if (state.status === 'running' && state.activePlayer === player) {
      const elapsed = now() - state.turnStartedAt;
      return Math.max(0, state.activeRemainingAtTurnStart - elapsed);
    }
    return Math.max(0, state.players[player].remainingMs);
  }

  function syncActivePlayerRemaining() {
    if (state.status !== 'running' || !state.activePlayer) return;
    const p = state.activePlayer;
    const remaining = getLiveRemaining(p);
    state.players[p].remainingMs = remaining;
    state.activeRemainingAtTurnStart = remaining;
    state.turnStartedAt = now();
  }

  function stopLoop() {
    if (state.intervalId !== null) {
      clearInterval(state.intervalId);
      state.intervalId = null;
    }
    if (state.rafId !== null) {
      cancelAnimationFrame(state.rafId);
      state.rafId = null;
    }
  }

  function startLoop() {
    stopLoop();
    state.intervalId = setInterval(tick, TICK_MS);
    // Use rAF for smooth display updates
    const rafTick = () => {
      if (state.status !== 'running') {
        state.rafId = null;
        return;
      }
      renderTimes();
      state.rafId = requestAnimationFrame(rafTick);
    };
    state.rafId = requestAnimationFrame(rafTick);
  }

  function tick() {
    if (state.status !== 'running' || !state.activePlayer) return;

    const p = state.activePlayer;
    const remaining = getLiveRemaining(p);

    // Update stored value for consistency
    // (don't overwrite activeRemainingAtTurnStart/turnStartedAt; they are the source of truth)
    if (remaining <= 0) {
      state.players[p].remainingMs = 0;
      endGameByTimeout(p);
      return;
    }

    // Update display (also handled by rAF, but interval ensures updates in background/throttled cases)
    renderTimes();
  }

  function beginTurn(player, options) {
    const opts = options || {};
    if (state.status === 'finished') return;
    if (player !== 1 && player !== 2) return;

    state.activePlayer = player;
    state.status = 'running';
    state.activeRemainingAtTurnStart = state.players[player].remainingMs;
    state.turnStartedAt = now();

    if (opts.playSound === 'start') {
      soundStart();
    } else if (opts.playSound === 'switch') {
      soundSwitch();
    }

    if (opts.vibratePattern) {
      vibrate(opts.vibratePattern);
    }

    startLoop();
    saveRuntime();
    render();
  }

  function pauseGame(manual) {
    if (state.status !== 'running' || !state.activePlayer) return;
    syncActivePlayerRemaining();
    state.status = 'paused';
    stopLoop();
    if (manual) {
      soundPause();
      vibrate(15);
    }
    saveRuntime();
    render();
  }

  function resumeGame() {
    if (state.status !== 'paused' || !state.activePlayer) return;
    // Ensure the active player still has time
    if (state.players[state.activePlayer].remainingMs <= 0) {
      endGameByTimeout(state.activePlayer);
      return;
    }
    state.status = 'running';
    state.activeRemainingAtTurnStart = state.players[state.activePlayer].remainingMs;
    state.turnStartedAt = now();
    soundStart();
    vibrate(10);
    startLoop();
    saveRuntime();
    render();
  }

  function switchTurn(fromPlayer) {
    if (state.status !== 'running') return;
    if (state.activePlayer !== fromPlayer) return;

    // Calculate actual remaining for the player who just moved
    const elapsed = now() - state.turnStartedAt;
    let remaining = state.activeRemainingAtTurnStart - elapsed;
    if (remaining <= 0) {
      state.players[fromPlayer].remainingMs = 0;
      endGameByTimeout(fromPlayer);
      return;
    }

    // Apply increment to the player who completed the turn
    const increment = state.config.incrementMs;
    remaining = remaining + increment;
    state.players[fromPlayer].remainingMs = remaining;
    state.players[fromPlayer].moves += 1;

    const nextPlayer = fromPlayer === 1 ? 2 : 1;

    // If somehow next player has no time (shouldn't happen), end game
    if (state.players[nextPlayer].remainingMs <= 0) {
      endGameByTimeout(nextPlayer);
      return;
    }

    state.activePlayer = nextPlayer;
    state.activeRemainingAtTurnStart = state.players[nextPlayer].remainingMs;
    state.turnStartedAt = now();

    soundSwitch();
    vibrate(12);
    saveRuntime();
    render();
  }

  function startNewGame() {
    stopLoop();
    state.players[1].remainingMs = state.config.p1Ms;
    state.players[2].remainingMs = state.config.p2Ms;
    state.players[1].moves = 0;
    state.players[2].moves = 0;
    state.activePlayer = null;
    state.status = 'idle';
    state.winner = null;
    state.turnStartedAt = 0;
    state.activeRemainingAtTurnStart = 0;
    clearRuntime();
    closeGameOverModal();
    render();
  }

  function endGameByTimeout(loser) {
    if (state.status === 'finished') return;
    stopLoop();
    const loserPlayer = (loser === 1 || loser === 2) ? loser : state.activePlayer;
    if (loserPlayer === 1 || loserPlayer === 2) {
      state.players[loserPlayer].remainingMs = 0;
    }
    state.status = 'finished';
    state.activePlayer = null;
    state.winner = loserPlayer === 1 ? 2 : 1;
    state.turnStartedAt = 0;
    state.activeRemainingAtTurnStart = 0;

    saveRuntime();
    soundGameOver();
    vibrate([40, 40, 80]);
    render();
    showGameOverModal();
  }

  function handlePlayerAreaPress(player) {
    if (state.status === 'finished') return;

    // Ensure audio context can start from a user gesture
    ensureAudioContext();

    if (state.status === 'idle') {
      // First tap starts the game. Tapping a player's area starts that player's clock.
      beginTurn(player, { playSound: 'start', vibratePattern: 10 });
      return;
    }

    if (state.status === 'paused') {
      // When paused, ignore panel taps to avoid accidental moves.
      // User should use Resume.
      flashStatus('Game is paused. Use Resume to continue.');
      return;
    }

    if (state.status === 'running') {
      if (state.activePlayer === player) {
        switchTurn(player);
      } else {
        // Tapped the inactive side - ignore
        flashStatus('It is not your turn.');
      }
    }
  }

  // --------------------------------------------------
  // Rendering
  // --------------------------------------------------
  let statusFlashTimer = null;
  let defaultStatusText = 'Tap a player\'s area to begin.';

  function setDefaultStatus() {
    if (state.status === 'idle') {
      defaultStatusText = 'Tap a player\'s area to begin.';
    } else if (state.status === 'running') {
      defaultStatusText = 'Tap the active clock to end your turn.';
    } else if (state.status === 'paused') {
      defaultStatusText = 'Game paused.';
    } else if (state.status === 'finished') {
      const winnerName = state.winner === 1 ? 'Player 1' : 'Player 2';
      defaultStatusText = winnerName + ' wins on time.';
    }
    dom.statusLine.textContent = defaultStatusText;
  }

  function flashStatus(message) {
    dom.statusLine.textContent = message;
    if (statusFlashTimer) clearTimeout(statusFlashTimer);
    statusFlashTimer = setTimeout(() => {
      statusFlashTimer = null;
      setDefaultStatus();
    }, 1400);
  }

  function renderTimes() {
    renderPlayerTime(1);
    renderPlayerTime(2);
  }

  function renderPlayerTime(player) {
    const ms = getLiveRemaining(player);
    const text = getDisplayTime(ms);
    const el = player === 1 ? dom.time1 : dom.time2;
    if (state.lastDisplayed[player] !== text) {
      el.textContent = text;
      state.lastDisplayed[player] = text;
    }

    // urgency classes
    el.classList.toggle('time-low', ms > 0 && ms < 60000);
    el.classList.toggle('time-critical', ms > 0 && ms < 20000);
  }

  function render() {
    renderTimes();

    // Moves
    dom.moves1.textContent = 'Moves: ' + state.players[1].moves;
    dom.moves2.textContent = 'Moves: ' + state.players[2].moves;

    // Labels
    const label = state.config.label || formatConfigLabel(state.config.p1Ms, state.config.p2Ms, state.config.incrementMs);
    dom.presetLabel1.textContent = label;
    dom.presetLabel2.textContent = label;

    // Panel states
    syncPanelState(1);
    syncPanelState(2);

    // Pause/Resume button
    renderPauseResumeButton();

    // Toggle buttons
    dom.btnSound.setAttribute('aria-pressed', state.settings.sound ? 'true' : 'false');
    dom.soundState.textContent = state.settings.sound ? 'ON' : 'OFF';
    dom.btnVibration.setAttribute('aria-pressed', state.settings.vibration ? 'true' : 'false');
    dom.vibrationState.textContent = state.settings.vibration ? 'ON' : 'OFF';
    dom.settingSound.checked = state.settings.sound;
    dom.settingVibration.checked = state.settings.vibration;

    // Fullscreen state
    updateFullscreenUI();

    // Status
    setDefaultStatus();

    // Active preset button highlight
    syncPresetButtons();
  }

  function syncPanelState(player) {
    const panel = player === 1 ? dom.panel1 : dom.panel2;
    const indicatorText = player === 1 ? dom.turnText1 : dom.turnText2;

    panel.classList.remove('active', 'inactive', 'winner', 'loser', 'disabled-turn');

    if (state.status === 'finished') {
      if (state.winner === player) {
        panel.classList.add('winner');
        indicatorText.textContent = 'Winner';
      } else {
        panel.classList.add('loser');
        indicatorText.textContent = 'Time Out';
      }
      return;
    }

    if (state.status === 'idle') {
      indicatorText.textContent = 'Ready';
      return;
    }

    if (state.status === 'paused') {
      if (state.activePlayer === player) {
        panel.classList.add('active');
        indicatorText.textContent = 'Paused';
      } else {
        panel.classList.add('inactive');
        indicatorText.textContent = 'Waiting';
      }
      return;
    }

    if (state.status === 'running') {
      if (state.activePlayer === player) {
        panel.classList.add('active');
        indicatorText.textContent = 'Your Turn';
      } else {
        panel.classList.add('inactive');
        indicatorText.textContent = 'Waiting';
      }
    }
  }

  function renderPauseResumeButton() {
    const icon = dom.pauseResumeIcon;
    const text = dom.pauseResumeText;

    if (state.status === 'idle') {
      text.textContent = 'Start';
      icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7V5z"/></svg>';
      dom.btnPauseResume.setAttribute('aria-label', 'Start game');
      dom.btnPauseResume.title = 'Start';
      return;
    }

    if (state.status === 'running') {
      text.textContent = 'Pause';
      icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5h2.5v14H8V5zm5.5 0H16v14h-2.5V5z"/></svg>';
      dom.btnPauseResume.setAttribute('aria-label', 'Pause game');
      dom.btnPauseResume.title = 'Pause';
      return;
    }

    if (state.status === 'paused') {
      text.textContent = 'Resume';
      icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7V5z"/></svg>';
      dom.btnPauseResume.setAttribute('aria-label', 'Resume game');
      dom.btnPauseResume.title = 'Resume';
      return;
    }

    // finished
    text.textContent = 'Start';
    icon.innerHTML = '<svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor" aria-hidden="true"><path d="M8 5l11 7-11 7V5z"/></svg>';
    dom.btnPauseResume.setAttribute('aria-label', 'Start new game');
    dom.btnPauseResume.title = 'Start';
  }

  function syncPresetButtons() {
    const buttons = dom.presetGroups.querySelectorAll('.preset-btn[data-preset]');
    const currentKey = String(state.config.p1Ms) + '|' + String(state.config.p2Ms) + '|' + String(state.config.incrementMs);
    buttons.forEach((btn) => {
      const preset = getPresetConfigFromButton(btn);
      if (!preset) {
        btn.classList.remove('active');
        return;
      }
      const key = String(preset.p1Ms) + '|' + String(preset.p2Ms) + '|' + String(preset.incrementMs);
      btn.classList.toggle('active', key === currentKey);
    });
  }

  // --------------------------------------------------
  // Modals
  // --------------------------------------------------
  function openModal(modalEl) {
    modalEl.classList.add('open');
    modalEl.setAttribute('aria-hidden', 'false');
  }

  function closeModal(modalEl) {
    modalEl.classList.remove('open');
    modalEl.setAttribute('aria-hidden', 'true');
  }

  function isModalOpen(modalEl) {
    return modalEl.classList.contains('open');
  }

  function openSettings() {
    syncSettingsForm();
    dom.settingsFooterNote.textContent = 'Changes are saved automatically.';
    openModal(dom.settingsModal);
  }

  function closeSettings() {
    closeModal(dom.settingsModal);
  }

  function showGameOverModal() {
    const winnerName = state.winner === 1 ? 'Player 1' : 'Player 2';
    const loserName = state.winner === 1 ? 'Player 2' : 'Player 1';
    dom.gameOverResult.textContent = winnerName + ' wins on time.';
    dom.gameOverDetail.textContent = loserName + '\'s clock reached zero.';
    openModal(dom.gameOverModal);
  }

  function closeGameOverModal() {
    closeModal(dom.gameOverModal);
  }

  function showConfirm(title, message, okLabel, action) {
    dom.confirmTitle.textContent = title;
    dom.confirmMessage.textContent = message;
    dom.btnConfirmOk.textContent = okLabel || 'Confirm';
    state.confirmAction = typeof action === 'function' ? action : null;
    openModal(dom.confirmModal);
  }

  function closeConfirm() {
    closeModal(dom.confirmModal);
    state.confirmAction = null;
  }

  function runConfirmAction() {
    const action = state.confirmAction;
    closeConfirm();
    if (action) action();
  }

  // --------------------------------------------------
  // Settings / Config actions
  // --------------------------------------------------
  function syncSettingsForm() {
    dom.customP1Minutes.value = formatMinutesValue(state.config.p1Ms / 60000);
    dom.customP2Minutes.value = formatMinutesValue(state.config.p2Ms / 60000);
    dom.customIncrement.value = formatSecondsValue(state.config.incrementMs / 1000);
    dom.settingSound.checked = state.settings.sound;
    dom.settingVibration.checked = state.settings.vibration;
    syncPresetButtons();
  }

  function isGameActive() {
    return state.status === 'running' || state.status === 'paused';
  }

  function applyConfig(newConfig, sourceLabel) {
    const applyNow = () => {
      state.config = newConfig;
      saveSettings();
      startNewGame(); // resets clock and renders
      syncSettingsForm();
      const label = sourceLabel || 'Time control applied.';
      dom.settingsFooterNote.textContent = label;
      flashStatus('Time control set to ' + state.config.label + '.');
    };

    if (isGameActive()) {
      showConfirm(
        'Change time control?',
        'The current game is in progress. Applying a new time control will reset both clocks and move counts.',
        'Apply & Reset',
        applyNow
      );
      return;
    }

    applyNow();
  }

  function applyCustomConfig() {
    const p1 = toNumber(dom.customP1Minutes.value, NaN);
    const p2 = toNumber(dom.customP2Minutes.value, NaN);
    const inc = toNumber(dom.customIncrement.value, NaN);

    if (!Number.isFinite(p1) || !Number.isFinite(p2) || !Number.isFinite(inc)) {
      dom.settingsFooterNote.textContent = 'Please enter valid numbers for all time fields.';
      return;
    }
    if (p1 < 0 || p2 < 0 || inc < 0) {
      dom.settingsFooterNote.textContent = 'Values cannot be negative.';
      return;
    }
    if (p1 > MAX_MINUTES || p2 > MAX_MINUTES) {
      dom.settingsFooterNote.textContent = 'Minutes must be between 0 and ' + MAX_MINUTES + '.';
      return;
    }
    if (inc > MAX_INCREMENT) {
      dom.settingsFooterNote.textContent = 'Increment must be between 0 and ' + MAX_INCREMENT + ' seconds.';
      return;
    }

    const p1Ms = Math.round(p1 * 60 * 1000);
    const p2Ms = Math.round(p2 * 60 * 1000);
    const incMs = Math.round(inc * 1000);
    if (p1Ms < MIN_TOTAL_MS || p2Ms < MIN_TOTAL_MS) {
      dom.settingsFooterNote.textContent = 'Each player must have at least 1 second on the clock.';
      return;
    }

    const config = normalizeConfig(p1, p2, inc, formatConfigLabel(p1Ms, p2Ms, incMs));
    // Keep the user's actual values in form normalized
    applyConfig(config, 'Custom time control applied.');
  }

  function resetSettings() {
    const doReset = () => {
      state.settings.sound = DEFAULTS.sound;
      state.settings.vibration = DEFAULTS.vibration;
      state.config = normalizeConfig(DEFAULTS.p1Minutes, DEFAULTS.p2Minutes, DEFAULTS.incrementSeconds, DEFAULTS.presetLabel);
      saveSettings();
      startNewGame();
      syncSettingsForm();
      dom.settingsFooterNote.textContent = 'Settings restored to defaults.';
      flashStatus('Settings reset to defaults.');
    };

    if (isGameActive()) {
      showConfirm(
        'Reset settings?',
        'This will restore default settings and the default 5+0 time control. The current game will be reset.',
        'Reset & Restart',
        doReset
      );
      return;
    }
    doReset();
  }

  // --------------------------------------------------
  // Controls
  // --------------------------------------------------
  function handlePauseResume() {
    ensureAudioContext();
    if (state.status === 'idle') {
      // Start with Player 1 by default when using Start button
      beginTurn(1, { playSound: 'start', vibratePattern: 10 });
      return;
    }
    if (state.status === 'running') {
      pauseGame(true);
      return;
    }
    if (state.status === 'paused') {
      resumeGame();
      return;
    }
    if (state.status === 'finished') {
      startNewGame();
      beginTurn(1, { playSound: 'start', vibratePattern: 10 });
    }
  }

  function handleRestart() {
    if (isGameActive()) {
      showConfirm(
        'Restart game?',
        'The current game is in progress. Restarting will reset both clocks and move counts.',
        'Restart',
        () => {
          startNewGame();
          flashStatus('Clock reset.');
          vibrate(10);
        }
      );
      return;
    }

    // Idle or finished: restart immediately
    startNewGame();
    flashStatus('Clock reset.');
    vibrate(10);
  }

  function toggleSound() {
    state.settings.sound = !state.settings.sound;
    saveSettings();
    render();
    if (state.settings.sound) {
      ensureAudioContext();
      soundMove();
    }
  }

  function toggleVibration() {
    state.settings.vibration = !state.settings.vibration;
    saveSettings();
    render();
    if (state.settings.vibration) {
      vibrate(12);
    }
  }

  async function toggleFullscreen() {
    try {
      const doc = document;
      const el = document.documentElement;
      const isFullscreen = !!(doc.fullscreenElement || doc.webkitFullscreenElement || doc.msFullscreenElement);

      if (!isFullscreen) {
        if (el.requestFullscreen) {
          await el.requestFullscreen();
        } else if (el.webkitRequestFullscreen) {
          await el.webkitRequestFullscreen();
        } else if (el.msRequestFullscreen) {
          await el.msRequestFullscreen();
        } else {
          flashStatus('Fullscreen is not supported on this device.');
          return;
        }
      } else {
        if (doc.exitFullscreen) {
          await doc.exitFullscreen();
        } else if (doc.webkitExitFullscreen) {
          await doc.webkitExitFullscreen();
        } else if (doc.msExitFullscreen) {
          await doc.msExitFullscreen();
        }
      }
    } catch (e) {
      flashStatus('Fullscreen could not be toggled.');
    }
    updateFullscreenUI();
  }

  function updateFullscreenUI() {
    const isFullscreen = !!(document.fullscreenElement || document.webkitFullscreenElement || document.msFullscreenElement);
    dom.btnFullscreen.setAttribute('aria-pressed', isFullscreen ? 'true' : 'false');
    dom.fullscreenState.textContent = isFullscreen ? 'ON' : 'OFF';
  }

  // --------------------------------------------------
  // Event Wiring
  // --------------------------------------------------
  function bindEvents() {
    // Player panels
    dom.panel1.addEventListener('click', (e) => {
      e.preventDefault();
      handlePlayerAreaPress(1);
    });
    dom.panel2.addEventListener('click', (e) => {
      e.preventDefault();
      handlePlayerAreaPress(2);
    });

    // Keyboard activation for panels
    [dom.panel1, dom.panel2].forEach((panel) => {
      panel.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          const player = Number(panel.getAttribute('data-player'));
          handlePlayerAreaPress(player);
        }
      });
    });

    // Prevent context menu on panels (long-press)
    [dom.panel1, dom.panel2].forEach((panel) => {
      panel.addEventListener('contextmenu', (e) => e.preventDefault());
    });

    // Control buttons
    dom.btnPauseResume.addEventListener('click', handlePauseResume);
    dom.btnRestart.addEventListener('click', handleRestart);
    dom.btnSettings.addEventListener('click', () => {
      ensureAudioContext();
      openSettings();
    });
    dom.btnSound.addEventListener('click', toggleSound);
    dom.btnVibration.addEventListener('click', toggleVibration);
    dom.btnFullscreen.addEventListener('click', toggleFullscreen);

    // Settings modal
    dom.btnCloseSettings.addEventListener('click', closeSettings);
    dom.btnDoneSettings.addEventListener('click', closeSettings);
    dom.settingsModal.addEventListener('click', (e) => {
      if (e.target === dom.settingsModal) closeSettings();
    });

    // Presets
    dom.presetGroups.addEventListener('click', (e) => {
      const btn = e.target.closest('.preset-btn[data-preset]');
      if (!btn) return;
      const config = getPresetConfigFromButton(btn);
      if (!config) return;
      applyConfig(config, 'Preset applied.');
    });

    // Custom time
    dom.btnApplyCustom.addEventListener('click', applyCustomConfig);
    dom.btnResetSettings.addEventListener('click', resetSettings);

    // Settings toggles in modal
    dom.settingSound.addEventListener('change', () => {
      state.settings.sound = !!dom.settingSound.checked;
      saveSettings();
      render();
      if (state.settings.sound) {
        ensureAudioContext();
        soundMove();
      }
    });
    dom.settingVibration.addEventListener('change', () => {
      state.settings.vibration = !!dom.settingVibration.checked;
      saveSettings();
      render();
      if (state.settings.vibration) vibrate(12);
    });

    // Game over modal
    dom.btnNewGame.addEventListener('click', () => {
      closeGameOverModal();
      startNewGame();
    });
    dom.btnGameOverClose.addEventListener('click', closeGameOverModal);
    dom.gameOverModal.addEventListener('click', (e) => {
      if (e.target === dom.gameOverModal) closeGameOverModal();
    });

    // Confirm modal
    dom.btnConfirmCancel.addEventListener('click', closeConfirm);
    dom.btnConfirmOk.addEventListener('click', runConfirmAction);
    dom.confirmModal.addEventListener('click', (e) => {
      if (e.target === dom.confirmModal) closeConfirm();
    });

    // Fullscreen changes
    document.addEventListener('fullscreenchange', updateFullscreenUI);
    document.addEventListener('webkitfullscreenchange', updateFullscreenUI);

    // Visibility / lifecycle
    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('pageshow', handleVisibilityChange);
    window.addEventListener('focus', handleVisibilityChange);
    window.addEventListener('pagehide', saveRuntime);
    window.addEventListener('beforeunload', saveRuntime);

    // Prevent double-tap zoom on buttons/panels (extra safety on some Android browsers)
    document.addEventListener('dblclick', (e) => {
      // Prevent zoom on rapid taps on controls/panels
      if (e.target.closest('.player-panel') || e.target.closest('.ctrl-btn') || e.target.closest('.toggle-btn') || e.target.closest('.icon-btn')) {
        e.preventDefault();
      }
    }, { passive: false });

    // Keyboard shortcuts (when not typing)
    document.addEventListener('keydown', handleGlobalKeydown);

    // Prevent accidental form submission-like behavior
    document.addEventListener('touchmove', (e) => {
      // allow scrolling inside modal body
      if (e.target.closest('.modal-body')) return;
      // prevent page rubber-band scrolling on game screen
      if (e.target.closest('.app')) {
        e.preventDefault();
      }
    }, { passive: false });
  }

  function handleGlobalKeydown(e) {
    if (isEditableTarget(e.target)) return;

    if (e.key === 'Escape') {
      if (isModalOpen(dom.confirmModal)) { closeConfirm(); return; }
      if (isModalOpen(dom.gameOverModal)) { closeGameOverModal(); return; }
      if (isModalOpen(dom.settingsModal)) { closeSettings(); return; }
      return;
    }

    // Space toggles pause/resume when not in modal
    if (e.key === ' ' && !isModalOpen(dom.settingsModal) && !isModalOpen(dom.confirmModal) && !isModalOpen(dom.gameOverModal)) {
      e.preventDefault();
      handlePauseResume();
    }
  }

  function handleVisibilityChange() {
    if (state.status !== 'running') {
      // Still render to keep UI fresh
      renderTimes();
      if (document.hidden) saveRuntime();
      return;
    }

    // Recalculate from timestamps (source of truth)
    const remaining = getLiveRemaining(state.activePlayer);
    if (remaining <= 0) {
      state.players[state.activePlayer].remainingMs = 0;
      endGameByTimeout(state.activePlayer);
      return;
    }

    // Sync stored remaining so UI is accurate immediately
    state.players[state.activePlayer].remainingMs = remaining;
    // Keep turnStartedAt/activeRemainingAtTurnStart as-is (they are already correct)
    renderTimes();
    saveRuntime();

    // Ensure loop is running when visible
    if (!document.hidden && state.status === 'running') {
      // restart rAF loop if it was dropped
      if (state.rafId === null) {
        const rafTick = () => {
          if (state.status !== 'running') {
            state.rafId = null;
            return;
          }
          renderTimes();
          state.rafId = requestAnimationFrame(rafTick);
        };
        state.rafId = requestAnimationFrame(rafTick);
      }
      if (state.intervalId === null) {
        state.intervalId = setInterval(tick, TICK_MS);
      }
    }
  }

  // --------------------------------------------------
  // Service Worker
  // --------------------------------------------------
  function registerServiceWorker() {
    if (!('serviceWorker' in navigator)) return;
    // Service workers require secure context (https/localhost)
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('./service-worker.js').catch((err) => {
        // Registration may fail on file:// or non-secure contexts; app still works online.
        console.warn('Service worker registration failed:', err);
      });
    });
  }

  // --------------------------------------------------
  // Init
  // --------------------------------------------------
  function init() {
    loadSettings();
    // Initialize player times from config
    state.players[1].remainingMs = state.config.p1Ms;
    state.players[2].remainingMs = state.config.p2Ms;
    state.players[1].moves = 0;
    state.players[2].moves = 0;
    state.activePlayer = null;
    state.status = 'idle';
    state.winner = null;

    const restored = loadRuntime();
    bindEvents();
    render();

    // If a running game was restored, resume the loop
    if (restored && state.status === 'running' && state.activePlayer) {
      startLoop();
      render();
    } else if (restored && state.status === 'finished') {
      // Show result for finished restored game
      render();
      showGameOverModal();
    }

    registerServiceWorker();
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }

})();
