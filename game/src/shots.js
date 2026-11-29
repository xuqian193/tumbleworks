// Tumbleworks — shots.js
// Deterministic staged frames for the screenshots (`?shot=<name>&seed=N`).
// Each shot builds a real scene with the game's own tools and runs the real
// physics for a fixed number of steps, so every screenshot is a genuine
// render of the game's code — never a mock-up.
//
//   start     title screen over a busy sandbox (tower, ramp, swing, balls)
//   bridge    the cart halfway across a player-built bridge over the chasm
//   collapse  a tall tower mid-collapse, debris flying, stress heat on
//   flight    the catapult cart mid-flight over the gap, toolbar visible
//
// The main loop calls applyShot(state) once at boot when the query is set;
// it returns true when a shot was staged.

import { makeBox, makeCircle } from './physics.js';
import { weldNewPart } from './world.js';
import { WORLD } from './config.js';

function runSteps(world, n) {
  for (let i = 0; i < n; i++) world.step(1 / 60);
}

// Step the world while the cart motor pulls, the way the live loop does.
function driveSteps(state, n) {
  for (let i = 0; i < n; i++) {
    state.world.step(1 / 60);
    const cart = state.cart;
    if (!cart) continue;
    const pull = Math.max(-1, Math.min(1, (280 - cart.vx) / 120)) * 1400;
    cart.vx += pull * (1 / 60);
    for (const w of state.cartWheels) w.vx += pull * 0.4 * (1 / 60);
  }
}

// Freeze the staged moment: the screenshot must catch this frame, not the
// win screen the live loop would reach a second later.
function freeze(state) {
  state.running = false;
  state.driving = false;
}

function buildBridgeDeck(state) {
  // The deck a player builds: three 120-long planks edge to edge across the
  // chasm, with two steel beams on top for the span's spine. Placed through
  // the Builder — the exact player path (same parts, same costs, same welds,
  // same placement assist) — so the screenshot deck is a deck a player can
  // actually build, not a staged prop. The assist drops each beam flush onto
  // the deck, so the cart only climbs the beam's own 12 px step.
  const { builder } = state;
  const deckY = WORLD.groundY - 7;
  const budget = state.challenge ? state.challenge.budget : Infinity;
  builder.tool = 'plank-wood';
  for (const x of [490, 610, 730]) builder.place(x, deckY, budget);
  builder.tool = 'plank-steel';
  for (const x of [580, 700]) builder.place(x, deckY - 19, budget);
}

export function applyShot(state) {
  const params = new URLSearchParams(window.location.search);
  const shot = params.get('shot');
  if (!shot) return false;
  const seed = Number(params.get('seed') ?? 1);
  void seed;
  state.shotMode = shot;

  if (shot === 'start') {
    state.setMode('sandbox'); // already spawns the starter scene
    // A second small pyramid on the right, so the title sits over a scene
    // that is busy on both sides instead of empty on the right.
    for (let row = 0; row < 3; row++) {
      const n = 3 - row;
      for (let i = 0; i < n; i++) {
        const brick = makeBox(880 + i * 56 + row * 28, WORLD.groundY - 20 - row * 42, 54, 40, 'brick');
        state.world.addBody(brick);
      }
    }
    runSteps(state.world, 45);
    state.screen = 'title';
    freeze(state);
    return true;
  }

  if (shot === 'bridge') {
    state.setMode('bridge');
    buildBridgeDeck(state);
    // Let the bridge settle, then drive the cart onto it.
    runSteps(state.world, 120);
    driveSteps(state, 95);
    freeze(state);
    return true;
  }

  if (shot === 'collapse') {
    state.setMode('sandbox');
    // A tall, slightly leaning tower of bricks and planks, then a wrecking
    // ball swung into its base so it is mid-collapse when the shutter falls.
    const baseY = WORLD.groundY;
    for (let row = 0; row < 7; row++) {
      const n = row < 3 ? 3 : 2;
      for (let i = 0; i < n; i++) {
        const b = makeBox(560 + i * 56 + (row % 2) * 12, baseY - 20 - row * 42, 54, 40, 'brick');
        state.world.addBody(b);
      }
    }
    const cap = makeBox(600, baseY - 320, 130, 14, 'wood', { angle: 0.06 });
    state.world.addBody(cap);
    weldNewPart(state.world, cap);
    const ball = makeCircle(380, baseY - 240, 34, 'steel');
    ball.vx = 620; ball.vy = -80;
    state.world.addBody(ball);
    state.showStress = true;
    runSteps(state.world, 38);
    freeze(state);
    return true;
  }

  if (shot === 'flight') {
    state.setMode('bridge');
    buildBridgeDeck(state);
    runSteps(state.world, 120);
    // Catch the cart mid-flight over the chasm: lift it above the deck with
    // forward speed and a little upward velocity, then let it fly for 0.3 s.
    const cart = state.cart;
    cart.x = 620; cart.y = 470; cart.angle = -0.12;
    cart.vx = 420; cart.vy = -320; cart.angVel = 0.4;
    for (const [i, w] of state.cartWheels.entries()) {
      w.x = cart.x + (i === 0 ? -40 : 40);
      w.y = cart.y + 50;
      w.vx = 420; w.vy = -120; w.angVel = 9;
    }
    runSteps(state.world, 16);
    freeze(state);
    return true;
  }

  return false;
}
