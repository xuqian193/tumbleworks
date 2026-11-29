// Tumbleworks — world.js
// Scenes, presets and the build rules: the static arena, the three challenge
// layouts, the sandbox starter scene, and the "nail" rule that welds a newly
// placed part to whatever it touches, so bridges and towers can actually
// hold together (and then snap apart when overloaded).

import { World, makeBox, makeCircle, makeJoint, makePinJoint, boxVertices } from './physics.js';
import { VIEW, WORLD } from './config.js';
import { mulberry32, range } from './random.js';

export const GAP = { left: 520, right: 760, floorY: WORLD.groundY };

// Break thresholds for welded joints, in pixels of stretch per substep.
// Wood nails give way early, steel holds longer, ropes stretch.
const WELD_STRETCH = { wood: 6.0, steel: 12.0, brick: 6.0, rubber: 7.0, rope: 8.0 };

export function newWorld(mode = 'sandbox') {
  const world = new World({ gravity: WORLD.gravity, maxBodies: WORLD.maxBodies });
  buildArena(world, mode);
  return world;
}

function groundSlab(world, x, w) {
  const slab = makeBox(x + w / 2, WORLD.groundY + 30, w, 60, 'brick', { static: true });
  slab.color = '#5d7a52'; slab.dark = '#45603d';
  slab.isGround = true;
  world.addBody(slab);
  return slab;
}

function buildArena(world, mode) {
  if (mode === 'bridge') {
    groundSlab(world, 0, GAP.left);
    groundSlab(world, GAP.right, VIEW.W - GAP.right);
    // Chasm floor, far below, so a failed bridge is a visible drop, not a void.
    const pit = makeBox(VIEW.W / 2, WORLD.groundY + 130, GAP.right - GAP.left, 20, 'brick', { static: true });
    pit.color = '#4a3d31'; pit.dark = '#33291f'; pit.isGround = true;
    world.addBody(pit);
  } else {
    groundSlab(world, 0, VIEW.W);
  }
  // Side walls keep parts in play.
  const left = makeBox(-WORLD.wallThickness / 2 + 4, VIEW.H / 2, WORLD.wallThickness, VIEW.H, 'brick', { static: true });
  const right = makeBox(VIEW.W + WORLD.wallThickness / 2 - 4, VIEW.H / 2, WORLD.wallThickness, VIEW.H, 'brick', { static: true });
  left.isWall = true; right.isWall = true;
  left.color = '#6b5a44'; right.color = '#6b5a44';
  world.addBody(left); world.addBody(right);
  // Two sky anchors for rope play in every mode.
  world.anchors = [
    { x: 240, y: 90 }, { x: 1040, y: 90 },
  ];
}

// --- the weld ("nail") rule -------------------------------------------------
// When a part is placed, nail it to the dynamic parts it already touches:
// one rod joint per pair, so a plank laid across two others becomes a real
// span, and a stack of bricks becomes a wall — until the load snaps it.
// Only the five nearest bodies are welded: a bigger web over-constrains the
// solver and the joints fight each other until something snaps or flies off.
// Every weld also locks the relative angle (a real nail), so a chain of
// planks behaves like a beam — but the angle correction is deliberately
// softer than the distance one, so a slightly imperfect placement bends a
// little instead of fighting.
export function weldNewPart(world, body) {
  const touched = [];
  for (const other of world.bodies) {
    if (other === body || other.isStatic || other.isGround || other.isWall) continue;
    const pts = weldPoints(body, other);
    if (pts.length > 0) {
      touched.push({ other, p: pts[0], d: Math.hypot(other.x - body.x, other.y - body.y) });
    }
  }
  touched.sort((a, b) => a.d - b.d);
  const joints = [];
  for (const t of touched.slice(0, 5)) {
    const la = { x: t.p.x - body.x, y: t.p.y - body.y };
    const lb = { x: t.p.x - t.other.x, y: t.p.y - t.other.y };
    const laR = rotateBack(la, body.angle);
    const lbR = rotateBack(lb, t.other.angle);
    const stretch = WELD_STRETCH[body.material] ?? 4.0;
    const j = makeJoint(body, t.other, laR.x, laR.y, lbR.x, lbR.y, {
      kind: 'rod', breakStretch: stretch, keepAngle: true,
    });
    world.addJoint(j);
    joints.push(j);
  }
  return joints;
}

function rotateBack(p, angle) {
  const c = Math.cos(-angle), s = Math.sin(-angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

// Contact points between two fresh parts: near-touching vertices and edge
// midpoints. Kept to two joints per pair so structures stay solvable.
function weldPoints(a, b) {
  const pts = [];
  const candidates = [];
  if (a.kind === 'box') candidates.push(...boxVertices(a));
  else candidates.push({ x: a.x, y: a.y });
  if (b.kind === 'box') candidates.push(...boxVertices(b));
  else candidates.push({ x: b.x, y: b.y });
  // Edge midpoints of boxes catch plank-on-plank contact.
  for (const body of [a, b]) {
    if (body.kind !== 'box') continue;
    const vs = boxVertices(body);
    for (let i = 0; i < 4; i++) {
      const p = vs[i], q = vs[(i + 1) % 4];
      candidates.push({ x: (p.x + q.x) / 2, y: (p.y + q.y) / 2 });
    }
  }
  const near = (p, body) => {
    if (body.kind === 'circle') return Math.hypot(p.x - body.x, p.y - body.y) <= body.r + 14;
    const c = Math.cos(-body.angle), s = Math.sin(-body.angle);
    const dx = p.x - body.x, dy = p.y - body.y;
    const lx = dx * c - dy * s, ly = dx * s + dy * c;
    return Math.abs(lx) <= body.w / 2 + 10 && Math.abs(ly) <= body.h / 2 + 10;
  };
  for (const p of candidates) {
    if (near(p, a) && near(p, b)) pts.push(p);
  }
  // Deduplicate to the two most separated points. The dedup radius is small
  // (6px) so the two corners of a shared plank edge both survive: two nails
  // 14px apart resist rotation, one nail is just a hinge.
  const out = [];
  for (const p of pts) {
    if (!out.some((q) => Math.hypot(p.x - q.x, p.y - q.y) < 6)) out.push(p);
  }
  out.sort((p, q) => p.x - q.x);
  return out.slice(0, 2);
}

// --- presets ----------------------------------------------------------------

export function spawnSandboxStarter(world) {
  // A small brick tower, a rope swing, and three balls to roll.
  const rand = mulberry32(20261129);
  const baseY = WORLD.groundY;
  for (let row = 0; row < 3; row++) {
    const n = 3 - row;
    for (let i = 0; i < n; i++) {
      const brick = makeBox(180 + i * 56 + row * 28, baseY - 20 - row * 42, 54, 40, 'brick');
      world.addBody(brick);
    }
  }
  // (No ramp here: a plank leaning on the pyramid intersected its bricks
  // and the contact solver launched them into the air at spawn.)
  for (let i = 0; i < 3; i++) {
    const ball = makeCircle(520 + i * 60, baseY - 60 - range(rand, 0, 90), 22, 'rubber');
    ball.color = ['#3f7d4e', '#c98a2e', '#4d7ea6'][i];
    world.addBody(ball);
  }
  // A rope swing from the left sky anchor, for instant fun.
  const seat = makeBox(240, 210, 64, 12, 'wood');
  world.addBody(seat);
  const pin = makePinJoint(seat, 0, 0, 240, 90, { kind: 'rope', breakStretch: 5 });
  world.addJoint(pin);
  return world;
}

export function spawnDominoRun(world) {
  const rand = mulberry32(77);
  const baseY = WORLD.groundY;
  let x = 700;
  for (let i = 0; i < 9; i++) {
    const d = makeBox(x, baseY - 34, 12, 68, 'wood', { angle: 0 });
    d.color = i % 2 ? '#b07a3e' : '#c98a2e';
    world.addBody(d);
    x += 46;
  }
  const ball = makeCircle(640, baseY - 90, 24, 'rubber');
  ball.vx = 420; ball.color = '#c94f38';
  world.addBody(ball);
  // A plank seesaw at the end for a payoff.
  const seesaw = makeBox(1160, baseY - 40, 150, 12, 'wood', { angle: 0.12 });
  world.addBody(seesaw);
  const topBall = makeCircle(1210, baseY - 130, 20, 'rubber');
  world.addBody(topBall);
  return world;
}

export function spawnCatapult(world) {
  const baseY = WORLD.groundY;
  // Fulcrum + arm + counterweight: a working catapult the player can trigger.
  const fulcrum = makeBox(300, baseY - 30, 40, 60, 'brick');
  world.addBody(fulcrum);
  const arm = makeBox(300, baseY - 78, 260, 12, 'wood', { angle: -0.18 });
  arm.isCatapultArm = true;
  world.addBody(arm);
  const weight = makeBox(190, baseY - 110, 44, 44, 'steel');
  world.addBody(weight);
  weldNewPart(world, weight);
  const shot = makeCircle(415, baseY - 120, 20, 'rubber');
  shot.color = '#c94f38';
  world.addBody(shot);
  // A target tower downrange.
  for (let row = 0; row < 4; row++) {
    const n = 4 - row;
    for (let i = 0; i < n; i++) {
      world.addBody(makeBox(980 + i * 56 + row * 28, baseY - 20 - row * 42, 54, 40, 'brick'));
    }
  }
  return { arm, shot };
}

// --- challenge layouts ------------------------------------------------------

export function buildBridgeScene(world) {
  // The cart: chassis + two wheels, wheels pinned by rod joints so they spin.
  const baseY = WORLD.groundY;
  // The cart starts 160 px left of the deck with a clear runway: it needs
  // a little speed to mount the 14 px step up onto a plank deck. Starting
  // it pressed against the step wedges the front wheel and it rocks forever.
  // The chassis sits clear above the wheels (no overlap): at spawn a
  // chassis overlapping its own wheels gets launched by the contact solver.
  const chassis = makeBox(300, baseY - 80, 110, 30, 'wood');
  chassis.isCart = true; chassis.color = '#4d7ea6'; chassis.dark = '#33566f';
  world.addBody(chassis);
  const wheels = [];
  for (const wx of [260, 340]) {
    const wheel = makeCircle(wx, baseY - 30, 30, 'rubber');
    wheel.color = '#2e2a26'; wheel.dark = '#171412';
    world.addBody(wheel);
    wheels.push(wheel);
    const j = makeJoint(chassis, wheel, wx - chassis.x, 50, 0, 0, { kind: 'rod', breakStretch: 8 });
    world.addJoint(j);
  }
  // A flag on the far bank marks the goal. It stands well clear of the
  // deck's end (x = 820) and of the cart's path: a pole at the goal line
  // would block both the deck and the cart.
  const flag = makeBox(880, baseY - 60, 6, 120, 'steel', { static: true });
  flag.isFlag = true; flag.color = '#c94f38';
  world.addBody(flag);
  return { cart: chassis, wheels };
}

export function buildTowerScene(world) {
  // Nothing preset: the player builds from the ground up. A ribbon line at
  // y = 240 is drawn by the renderer; the challenge checks the topmost part.
  return {};
}

export function buildKnockdownScene(world) {
  const baseY = WORLD.groundY;
  // Brick tower with a golden crown ball on top.
  for (let row = 0; row < 5; row++) {
    const n = row < 2 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      world.addBody(makeBox(900 + i * 56 + (row % 2) * 14, baseY - 20 - row * 42, 54, 40, 'brick'));
    }
  }
  const crown = makeCircle(928, baseY - 240, 22, 'steel');
  crown.isCrown = true; crown.color = '#e8b93c'; crown.dark = '#a67c14';
  world.addBody(crown);
  // The wrecking ball hangs from the left sky anchor on a rope.
  const ball = makeCircle(300, 300, 34, 'steel');
  ball.color = '#3a3f46'; ball.dark = '#22252a';
  ball.isWrecker = true;
  world.addBody(ball);
  const rope = makePinJoint(ball, 0, 0, 300, 90, { kind: 'rope', breakStretch: 9 });
  world.addJoint(rope);
  return { crown, wrecker: ball };
}

export function cartReachedGoal(cart) {
  return cart && cart.x > GAP.right + 60;
}

export function crownFell(crown) {
  return crown && crown.y > WORLD.groundY - 30;
}
