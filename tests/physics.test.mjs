// Tumbleworks — tests/physics.test.mjs
// Headless tests for the physics engine and the build rules. Run with:
//   node --test tests/physics.test.mjs
// The engine is pure (no DOM), so Node can drive it directly.

import test from 'node:test';
import assert from 'node:assert/strict';
import {
  World, makeBox, makeCircle, makeJoint, makePinJoint, collide,
} from '../game/src/physics.js';
import { weldNewPart, buildBridgeScene, newWorld, GAP } from '../game/src/world.js';
import { Builder, restOnSurface } from '../game/src/tools.js';
import { WORLD } from '../game/src/config.js';

const GROUND = WORLD.groundY;

function settle(world, seconds = 2) {
  const steps = Math.round(seconds * 60);
  for (let i = 0; i < steps; i++) world.step(1 / 60);
}

test('a dropped rubber ball bounces and comes to rest on the ground', () => {
  const world = newWorld('sandbox');
  const ball = makeCircle(640, 200, 22, 'rubber');
  world.addBody(ball);
  let maxBounceY = Infinity;
  for (let i = 0; i < 240; i++) {
    world.step(1 / 60);
    if (i > 30) maxBounceY = Math.min(maxBounceY, ball.y);
  }
  // It bounced (rose well above the resting height) and ended near the floor.
  assert.ok(maxBounceY < GROUND - 60, `ball never bounced high, lowest y ${maxBounceY}`);
  assert.ok(Math.abs(ball.y - (GROUND - 22)) < 6, `ball rests at y=${ball.y}, expected ~${GROUND - 22}`);
  assert.ok(Math.abs(ball.vy) < 40, `ball still moving vy=${ball.vy}`);
});

test('a stack of bricks settles and stays standing', () => {
  const world = newWorld('sandbox');
  const bricks = [];
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) {
      const b = makeBox(640 + i * 56 + row * 28, GROUND - 20 - row * 42, 54, 40, 'brick');
      world.addBody(b);
      bricks.push(b);
    }
  }
  settle(world, 3);
  assert.equal(world.movingCount(30), 0, 'stack is still moving after 3s');
  for (const b of bricks) {
    assert.ok(b.y < GROUND + 2, `brick sank through the floor, y=${b.y}`);
    assert.ok(Math.abs(b.angle) < 0.2, `brick tipped over, angle=${b.angle}`);
  }
});

test('two boxes resting on each other collide (SAT, no sinking)', () => {
  const a = makeBox(400, 300, 60, 60, 'wood');
  const b = makeBox(400, 340, 60, 60, 'wood');
  const contacts = collide(a, b);
  assert.ok(contacts.length > 0, 'overlapping boxes must report contacts');
  assert.ok(contacts[0].depth > 0, 'penetration depth must be positive');
});

test('a circle and a box collide with a sane normal', () => {
  const c = makeCircle(400, 300, 20, 'rubber');
  const b = makeBox(400, 330, 80, 40, 'wood');
  const contacts = collide(c, b);
  assert.ok(contacts.length > 0, 'circle touching a box must report a contact');
  assert.ok(contacts[0].ny > 0.5, `normal should point down from box to circle, got ny=${contacts[0].ny}`);
});

test('welded planks hold a span until overloaded, then snap', () => {
  const world = newWorld('sandbox');
  const a = makeBox(500, 400, 120, 14, 'wood');
  const b = makeBox(620, 400, 120, 14, 'wood');
  world.addBody(a); world.addBody(b);
  weldNewPart(world, b);
  assert.ok(world.joints.length >= 1, 'touching planks should be nailed together');
  settle(world, 1);
  assert.ok(world.joints.length >= 1, 'welded planks should still be joined after settling');
  // Now hang a heavy steel block on the joint and watch it snap. The block
  // is dropped from high up so the overload is decisive, not marginal:
  // a light tap on a weld that rests on the ground barely strains it.
  const weight = makeBox(560, 200, 80, 80, 'steel');
  world.addBody(weight);
  let snapped = false;
  for (let i = 0; i < 240; i++) {
    world.step(1 / 60);
    if (world.joints.length === 0) { snapped = true; break; }
  }
  assert.ok(snapped, 'an overloaded weld should snap apart');
});

test('a rope only pulls, never pushes', () => {
  const world = newWorld('sandbox');
  const anchor = makeBox(640, 100, 10, 10, 'steel', { static: true });
  world.addBody(anchor);
  const ball = makeCircle(640, 300, 20, 'rubber');
  world.addBody(ball);
  const rope = makePinJoint(ball, 0, 0, 640, 100, { kind: 'rope', breakStretch: 50 });
  world.addJoint(rope);
  settle(world, 2);
  // The ball hangs at rope length below the anchor, not on the floor.
  const dist = Math.hypot(ball.x - 640, ball.y - 100);
  assert.ok(dist > 180 && dist < 230, `rope should hold the ball ~200px below the anchor, dist=${dist}`);
});

test('the bridge cart rolls and its wheels spin freely on rod joints', () => {
  const world = newWorld('bridge');
  const { cart, wheels } = buildBridgeScene(world);
  assert.equal(wheels.length, 2, 'cart has two wheels');
  assert.ok(world.joints.length >= 2, 'wheels are pinned to the chassis');
  cart.vx = 200;
  for (const w of wheels) w.vx = 200;
  settle(world, 1);
  assert.ok(cart.x > 400, `cart should have rolled right, x=${cart.x}`);
  assert.ok(Math.abs(wheels[0].angVel) > 0.5, 'wheels should spin while rolling');
});

test('the same steps are deterministic', () => {
  const run = () => {
    const world = newWorld('sandbox');
    const ball = makeCircle(500, 200, 22, 'rubber');
    ball.vx = 130;
    world.addBody(ball);
    const box = makeBox(700, 400, 80, 80, 'wood');
    world.addBody(box);
    settle(world, 2);
    return [ball.x, ball.y, box.x, box.y, box.angle];
  };
  const a = run();
  const b = run();
  assert.deepEqual(a, b, 'identical inputs must give identical positions');
});

test('a box dropped on its corner does not tunnel through the floor', () => {
  const world = newWorld('sandbox');
  const box = makeBox(640, 100, 70, 70, 'wood', { angle: 0.7 });
  box.vy = 900;
  world.addBody(box);
  settle(world, 2);
  assert.ok(box.y < GROUND + 40, `fast box tunneled through the floor, y=${box.y}`);
});

test('the chasm gap is really a gap (bridge mode has no floor in the middle)', () => {
  const world = newWorld('bridge');
  const ball = makeCircle((GAP.left + GAP.right) / 2, 300, 20, 'rubber');
  world.addBody(ball);
  settle(world, 1.5);
  // It falls past the ground line into the pit, not onto a hidden floor.
  assert.ok(ball.y > GROUND + 60, `ball should fall into the chasm, y=${ball.y}`);
});

test('a player-built deck holds the cart across the chasm (bridge crossing)', () => {
  // Regression test for the verified crossing: the shipped deck design
  // (three 120-long planks edge to edge + two steel beams) placed the way
  // a player places parts, settled, then driven with the same motor pull
  // main.js applies (toward 280 px/s, 1400 px/s^2). The cart must get
  // past the far bank (x > 820 is the goal) with the deck still jointed.
  const world = newWorld('bridge');
  const { cart, wheels } = buildBridgeScene(world);
  const b = new Builder(world);
  b.tool = 'plank-wood';
  for (const x of [490, 610, 730]) b.place(x, WORLD.groundY - 7, 14);
  b.tool = 'plank-steel';
  for (const x of [580, 700]) b.place(x, WORLD.groundY - 26, 14);
  assert.equal(b.partsUsed, 9, 'deck costs 3 planks + 2 beams at 3 each');
  const jointsBefore = world.joints.length;
  assert.ok(jointsBefore >= 5, `deck should be nailed together, joints=${jointsBefore}`);
  settle(world, 2);
  let reached = false;
  for (let i = 0; i < 600; i++) {
    const pull = Math.max(-1, Math.min(1, (280 - cart.vx) / 120)) * 1400;
    cart.vx += pull * (1 / 60);
    for (const w of wheels) w.vx += pull * 0.4 * (1 / 60);
    world.step(1 / 60);
    if (cart.x > 820) { reached = true; break; }
  }
  assert.ok(reached, `cart never reached the goal, x=${cart.x.toFixed(0)}`);
  assert.ok(world.joints.length >= 5, `deck fell apart under the cart, joints=${world.joints.length}`);
});

test('a part clicked just above a surface lands flush on it (placement assist)', () => {
  // A steel beam clicked 7 px above a plank must not float there: the
  // floating lip is a step the cart cannot reliably climb, so the assist
  // drops the beam to rest on the plank. A part clicked further up is
  // untouched — floating is a legitimate choice.
  const world = newWorld('sandbox');
  const plank = makeBox(640, 600, 120, 14, 'wood');
  world.addBody(plank); // plank top face at y = 593
  const beam = makeBox(640, 580, 120, 12, 'steel'); // bottom at 586, gap 7
  restOnSurface(world, beam);
  assert.equal(beam.y, 587, `beam should rest flush on the plank, y=${beam.y}`);
  const high = makeBox(640, 500, 120, 12, 'steel'); // gap 87, too far
  restOnSurface(world, high);
  assert.equal(high.y, 500, 'a part well above a surface must not move');
  const overlapping = makeBox(640, 595, 120, 12, 'steel'); // already touching
  restOnSurface(world, overlapping);
  assert.equal(overlapping.y, 595, 'an overlapping part must not move');
});
