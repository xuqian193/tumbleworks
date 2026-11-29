// Tumbleworks — main.js
// The game loop and state machine: title → play → won/lost, the three
// challenges, the sandbox, mouse + keyboard play, wind gusts, and the DOM
// buttons under the canvas. The physics lives in physics.js; the scenes in
// world.js; the art in render.js.

import { newWorld, spawnSandboxStarter, spawnDominoRun, spawnCatapult,
  buildBridgeScene, buildTowerScene, buildKnockdownScene,
  cartReachedGoal, crownFell,
} from './world.js';
import { Builder, highestPartY } from './tools.js';
import { Renderer } from './render.js';
import { Input } from './input.js';
import { SoundBank } from './audio.js';
import { CHALLENGES, TOOL_DEFS, VIEW, WORLD } from './config.js';
import { applyShot } from './shots.js';

const canvas = document.getElementById('game');
const input = new Input(canvas);
const renderer = new Renderer(canvas);
const sound = new SoundBank();

const state = {
  world: null,
  builder: null,
  mode: 'sandbox',
  challenge: null,
  screen: 'title', // 'title' | 'play' | 'won' | 'lost'
  running: false,
  showStress: false,
  wind: 0,
  driving: false,
  driveTime: 0,
  cart: null,
  cartWheels: [],
  crown: null,
  wrecker: null,
  timerText: '',
  endText: '',
  starsText: '',
  stableTime: 0,
  settledTime: 0,
  shotMode: null,
  elapsed: 0,
};

function setMode(mode) {
  state.mode = mode;
  state.challenge = CHALLENGES.find((c) => c.id === mode) ?? null;
  state.world = newWorld(mode);
  state.builder = new Builder(state.world);
  state.cart = null; state.cartWheels = [];
  state.crown = null; state.wrecker = null;
  state.driving = false; state.driveTime = 0;
  state.stableTime = 0; state.settledTime = 0;
  state.wind = 0; state.timerText = '';
  state.screen = 'play';
  if (mode === 'sandbox') spawnSandboxStarter(state.world);
  else if (mode === 'bridge') {
    const { cart, wheels } = buildBridgeScene(state.world);
    state.cart = cart; state.cartWheels = wheels;
  } else if (mode === 'tower') buildTowerScene(state.world);
  else if (mode === 'knockdown') {
    const { crown, wrecker } = buildKnockdownScene(state.world);
    state.crown = crown; state.wrecker = wrecker;
  }
  updateModeButtons();
  updateDriveButton();
}

function starsFor(used, par, budget) {
  if (used <= par) return '★★★';
  if (used <= budget) return '★★☆';
  return '★☆☆';
}

function win(text) {
  if (state.screen !== 'play') return;
  state.screen = 'won';
  state.running = false;
  state.endText = text;
  const used = state.builder.partsUsed;
  const par = state.challenge?.par ?? 0;
  const budget = state.challenge?.budget ?? 0;
  state.starsText = state.challenge ? `Stars ${starsFor(used, par, budget)} — par ${par}, budget ${budget}` : 'Free play — no stars, just glory.';
  sound.win();
  renderer.burst(640, 300, '#e8b93c', 60, 420);
  renderer.burst(400, 350, '#3f7d4e', 40, 320);
  renderer.burst(880, 350, '#4d7ea6', 40, 320);
  updateDriveButton();
}

function lose(text) {
  if (state.screen !== 'play') return;
  state.screen = 'lost';
  state.running = false;
  state.endText = text;
  state.starsText = 'Press R to rebuild and try again.';
  sound.lose();
  updateDriveButton();
}

function clearDynamics() {
  const keep = state.world;
  keep.clearDynamics();
  state.builder.partsUsed = 0;
  state.cart = null; state.cartWheels = [];
  state.crown = null; state.wrecker = null;
  if (state.mode === 'sandbox') spawnSandboxStarter(keep);
  else if (state.mode === 'bridge') {
    const { cart, wheels } = buildBridgeScene(keep);
    state.cart = cart; state.cartWheels = wheels;
  } else if (state.mode === 'knockdown') {
    const { crown, wrecker } = buildKnockdownScene(keep);
    state.crown = crown; state.wrecker = wrecker;
  }
  state.driving = false; state.driveTime = 0;
  state.stableTime = 0; state.settledTime = 0;
  state.screen = 'play';
  updateDriveButton();
}

// --- per-frame challenge logic ----------------------------------------------
function updateChallenges(dt) {
  const w = state.world;
  if (state.mode === 'bridge') {
    if (state.driving && state.cart) {
      state.driveTime += dt;
      // Motor: pull the cart toward 280 px/s. Strong enough to climb the
      // 15 px step up onto a plank deck.
      const target = 280;
      const pull = Math.max(-1, Math.min(1, (target - state.cart.vx) / 120)) * 1400;
      state.cart.vx += pull * dt;
      for (const wheel of state.cartWheels) wheel.vx += pull * 0.4 * dt;
      if (cartReachedGoal(state.cart)) {
        win(`${state.challenge.winText} Crossed in ${state.driveTime.toFixed(1)}s.`);
        return;
      }
      if (state.cart.y > WORLD.groundY + 110) {
        lose('The cart fell into the chasm. Brace the middle — triangles hold, squares fold.');
        return;
      }
      if (state.driveTime > 25) {
        lose('The cart never made it across in 25 seconds. Stuck? Try a flatter deck.');
        return;
      }
      state.timerText = `drive ${state.driveTime.toFixed(1)}s`;
    } else {
      state.timerText = 'Build a bridge, then press DRIVE';
    }
    return;
  }

  if (state.mode === 'tower') {
    // Wind gusts while the simulation runs.
    state.wind = state.running ? Math.sin(state.elapsed * 0.6) * 260 : 0;
    w.wind = state.wind;
    const top = highestPartY(w);
    if (state.running) {
      if (top <= 240) {
        state.stableTime += dt;
        state.timerText = `holding… ${(5 - state.stableTime).toFixed(1)}s`;
        if (state.stableTime >= 5) {
          win(`${state.challenge.winText} Held above the ribbon for 5 seconds in the wind.`);
          return;
        }
      } else {
        state.stableTime = 0;
        state.timerText = 'Build above the ribbon, then press SPACE';
      }
      if (w.movingCount(25) === 0 && top > 240) {
        state.settledTime += dt;
        if (state.settledTime > 2) {
          lose('Everything settled below the ribbon. Build taller — and brace it.');
          return;
        }
      } else state.settledTime = 0;
    } else {
      state.timerText = top <= 240 ? 'Above the line — press SPACE to test it' : 'Build above the ribbon, then press SPACE';
    }
    return;
  }

  if (state.mode === 'knockdown') {
    if (state.crown && crownFell(state.crown)) {
      win(`${state.challenge.winText} The crown is on the ground.`);
      return;
    }
    state.timerText = 'Knock the crown off the tower';
    return;
  }

  state.timerText = '';
}

// --- input ------------------------------------------------------------------
function toolbarToolAt(x) {
  const cellW = 100;
  const i = Math.floor((x - 10) / cellW);
  if (i >= 0 && i < TOOL_DEFS.length) return TOOL_DEFS[i].id;
  return null;
}

input.onMouseDown = (x, y) => {
  sound.ensure();
  if (state.screen === 'title') {
    state.screen = 'play';
    // Build first, test after: the sim starts paused so parts placed one
    // at a time stay where the player put them instead of tumbling away
    // before the next piece arrives. SPACE (or the Play button) runs it.
    state.running = false;
    sound.startMusic();
    sound.click();
    return;
  }
  if (state.screen === 'won' || state.screen === 'lost') {
    setMode('sandbox');
    return;
  }
  // Toolbar row picks a tool.
  if (y >= VIEW.H - 64) {
    const tool = toolbarToolAt(x);
    if (tool) { state.builder.tool = tool; sound.click(); }
    return;
  }
  if (y < 46) return; // top bar is not the playfield
  const b = state.builder;
  b.mouse.x = x; b.mouse.y = y;
  const tool = b.tool;
  if (tool === 'grab') { b.grabStart(x, y); return; }
  if (tool === 'erase') {
    const hit = b.eraseAt(x, y);
    if (hit) sound.erase();
    return;
  }
  if (tool === 'rope') {
    const r = b.ropeClick(x, y);
    if (r && r !== 'first') sound.place();
    else sound.click();
    return;
  }
  if (tool === 'pin') {
    const r = b.pinClick(x, y);
    if (r) sound.place();
    return;
  }
  const budget = state.challenge ? state.challenge.budget : Infinity;
  const placed = b.place(x, y, budget);
  if (placed) sound.place();
  else if (budget !== Infinity) renderer.floater(x, y - 20, 'Over budget!', '#ff8a7a');
};

input.onMouseUp = () => {
  state.builder?.grabEnd();
};

input.onMouseMove = (x, y) => {
  if (!state.builder) return;
  state.builder.mouse.x = x;
  state.builder.mouse.y = y;
  state.builder.grabMove(x, y);
};

input.onKey = (code) => {
  sound.ensure();
  if (code === 'Space') {
    if (state.screen === 'title') {
      state.screen = 'play';
      state.running = false;
      sound.startMusic();
    } else if (state.screen === 'play') {
      state.running = !state.running;
      sound.click();
    } else {
      setMode('sandbox');
    }
    return;
  }
  if (state.screen !== 'play') {
    if (code === 'KeyR') setMode(state.mode);
    // The end screen promises "Tab for another challenge" — honour it.
    else if (code === 'Tab') cycleMode();
    return;
  }
  const toolIndex = ['Digit1', 'Digit2', 'Digit3', 'Digit4', 'Digit5', 'Digit6', 'Digit7', 'Digit8', 'Digit9'].indexOf(code);
  if (toolIndex >= 0 && toolIndex < TOOL_DEFS.length) {
    state.builder.tool = TOOL_DEFS[toolIndex].id;
    sound.click();
    return;
  }
  switch (code) {
    case 'KeyR': state.builder.rotateStep(1); break;
    case 'KeyG': state.builder.gridSnap = !state.builder.gridSnap; break;
    case 'KeyS': state.showStress = !state.showStress; break;
    case 'KeyM': sound.toggleMute(); break;
    case 'KeyC': clearDynamics(); break;
    case 'KeyD':
      if (state.mode === 'bridge') toggleDrive();
      break;
    case 'Tab':
      cycleMode();
      break;
    case 'KeyP': case 'Escape':
      state.running = !state.running;
      break;
    default: break;
  }
};

function cycleMode() {
  const order = ['sandbox', 'bridge', 'tower', 'knockdown'];
  const next = order[(order.indexOf(state.mode) + 1) % order.length];
  setMode(next);
}

function toggleDrive() {
  if (state.mode !== 'bridge' || !state.cart) return;
  state.driving = !state.driving;
  if (state.driving) {
    state.running = true;
    state.driveTime = 0;
    sound.click();
  }
  updateDriveButton();
}

// --- DOM buttons ------------------------------------------------------------
function updateModeButtons() {
  for (const m of ['sandbox', 'bridge', 'tower', 'knockdown']) {
    const el = document.getElementById(`mode-${m}`);
    if (el) el.classList.toggle('active', state.mode === m);
  }
}

function updateDriveButton() {
  const el = document.getElementById('btn-drive');
  if (!el) return;
  el.disabled = state.mode !== 'bridge' || state.screen !== 'play';
  el.textContent = state.driving ? '■ Stop the cart' : '▶ Drive the cart';
}

function wireDom() {
  for (const m of ['sandbox', 'bridge', 'tower', 'knockdown']) {
    const el = document.getElementById(`mode-${m}`);
    if (el) el.addEventListener('click', () => { sound.ensure(); sound.click(); setMode(m); });
  }
  const drive = document.getElementById('btn-drive');
  if (drive) drive.addEventListener('click', () => { sound.ensure(); toggleDrive(); });
  const clear = document.getElementById('btn-clear');
  if (clear) clear.addEventListener('click', () => { sound.ensure(); clearDynamics(); });
  const domino = document.getElementById('btn-domino');
  if (domino) domino.addEventListener('click', () => {
    sound.ensure();
    if (state.mode !== 'sandbox') setMode('sandbox');
    spawnDominoRun(state.world);
    state.running = true;
    sound.place();
  });
  const catapult = document.getElementById('btn-catapult');
  if (catapult) catapult.addEventListener('click', () => {
    sound.ensure();
    if (state.mode !== 'sandbox') setMode('sandbox');
    spawnCatapult(state.world);
    state.running = true;
    sound.place();
  });
  const play = document.getElementById('btn-play');
  if (play) play.addEventListener('click', () => {
    sound.ensure();
    if (state.screen === 'title') {
      // Enter build mode paused, exactly like clicking the canvas — the
      // Play button must not be a second, different way into the game.
      state.screen = 'play'; sound.startMusic();
      state.running = false;
      play.textContent = '▶ Play';
      return;
    }
    state.running = !state.running;
    play.textContent = state.running ? '⏸ Pause' : '▶ Play';
  });
  const stress = document.getElementById('btn-stress');
  if (stress) stress.addEventListener('click', () => {
    state.showStress = !state.showStress;
    stress.classList.toggle('active', state.showStress);
  });
  const mute = document.getElementById('btn-mute');
  if (mute) mute.addEventListener('click', () => {
    sound.ensure();
    const muted = sound.toggleMute();
    mute.textContent = muted ? '🔇 Muted' : '🔊 Sound';
  });
}

// --- main loop --------------------------------------------------------------
let last = performance.now();
let acc = 0;

function frame(now) {
  const dtMs = Math.min(100, now - last);
  last = now;
  const dt = dtMs / 1000;
  state.elapsed += dt;

  // Keyboard edge actions that need per-frame polling.
  if (input.wheelDelta !== 0) {
    state.builder.rotateStep(input.wheelDelta > 0 ? 1 : -1);
  }

  if (state.running && state.screen === 'play') {
    acc += dt;
    const step = 1 / 60;
    let n = 0;
    while (acc >= step && n < 5) {
      state.world.step(step);
      updateChallenges(step);
      acc -= step;
      n++;
      if (state.screen !== 'play') break;
    }
    if (n === 5) acc = 0;
  } else {
    acc = 0;
    if (state.mode === 'tower') { state.wind = 0; state.world.wind = 0; }
  }

  // World events → sound + particles + shake.
  for (const ev of state.world.events) {
    if (ev.type === 'impact') {
      sound.thud(ev.strength);
      renderer.burst(ev.x, ev.y, '#d8c9a8', Math.round(4 + ev.strength * 10), 140 + ev.strength * 200);
      if (ev.strength > 0.6) renderer.addShake(ev.strength * 6);
    } else if (ev.type === 'break') {
      sound.snap();
      renderer.burst(ev.x, ev.y, '#b07a3e', 22, 300);
      renderer.addShake(7);
      renderer.floater(ev.x, ev.y - 24, 'SNAP!', '#ff8a7a');
    }
  }
  state.world.events.length = 0;

  renderer.stepParticles(dt);
  renderer.draw(state);
  input.endFrame();
  requestAnimationFrame(frame);
}

// --- boot -------------------------------------------------------------------
setMode('sandbox');
state.setMode = setMode; // shots.js stages scenes through this
state.screen = 'title';
state.running = false;
wireDom();
const staged = applyShot(state);
if (staged) {
  // Shots run their own fixed steps; keep the world live for the camera.
  if (state.shotMode !== 'start') state.screen = 'play';
}
window.__tumbleworks = state;
requestAnimationFrame(frame);
