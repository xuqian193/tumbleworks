// Tumbleworks — tools.js
// The build toolbar's behaviour: placing parts (with a ghost preview and
// snap-to-grid), welding, ropes, pins, the grab hand, and the eraser.
// Everything here is pure logic over the world; the renderer draws the ghost.

import { makeBox, makeCircle, makeJoint, makePinJoint, bodyAABB } from './physics.js';
import { weldNewPart } from './world.js';
import { TOOL_DEFS } from './config.js';

export function toolById(id) {
  return TOOL_DEFS.find((t) => t.id === id) ?? TOOL_DEFS[0];
}

// Drop a freshly placed part onto the nearest surface directly below it,
// when it hovers just above that surface (a gap of 1–12 px). The part keeps
// its x and angle; only the small vertical float is removed, so a beam
// clicked above a deck lands on the deck and a plank clicked above the
// ground lands on the ground. Parts placed further up are untouched —
// floating is a legitimate choice, and they fall when the sim runs.
export function restOnSurface(world, body) {
  const a = bodyAABB(body);
  let best = Infinity;
  for (const other of world.bodies) {
    const o = bodyAABB(other);
    // Real horizontal overlap, not an edge graze.
    if (Math.min(a.maxX, o.maxX) - Math.max(a.minX, o.minX) < 8) continue;
    const gap = o.minY - a.maxY; // other surface below this part's bottom
    if (gap > 0 && gap <= 12 && gap < best) best = gap;
  }
  if (best < Infinity) body.y += best;
}

export function bodyAt(world, x, y) {
  // Topmost body first (later bodies draw on top).
  for (let i = world.bodies.length - 1; i >= 0; i--) {
    const b = world.bodies[i];
    if (b.isStatic) continue;
    if (b.kind === 'circle') {
      if (Math.hypot(x - b.x, y - b.y) <= b.r + 2) return b;
    } else {
      const c = Math.cos(-b.angle), s = Math.sin(-b.angle);
      const dx = x - b.x, dy = y - b.y;
      const lx = dx * c - dy * s, ly = dx * s + dy * c;
      if (Math.abs(lx) <= b.w / 2 + 2 && Math.abs(ly) <= b.h / 2 + 2) return b;
    }
  }
  return null;
}

export function jointAt(world, x, y, maxDist = 10) {
  for (const j of world.joints) {
    const pa = world.jointPoint(j, true);
    const pb = j.bodyB ? world.jointPoint(j, false) : j.pin;
    const d = distToSegment(x, y, pa.x, pa.y, pb.x, pb.y);
    if (d < maxDist) return j;
  }
  return null;
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - x1) * dx + (py - y1) * dy) / lenSq;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

// Snap placement to a 10 px grid when enabled, so towers line up.
export function snap(v, enabled) {
  return enabled ? Math.round(v / 10) * 10 : v;
}

export class Builder {
  constructor(world) {
    this.world = world;
    this.tool = 'plank-wood';
    this.angle = 0; // placement rotation, radians
    this.gridSnap = true;
    this.partsUsed = 0;
    this.grabJoint = null; // soft pin joint while dragging
    this.ropeStart = null; // first body clicked with the rope tool
    this.mouse = { x: 0, y: 0, down: false };
    this.placedThisSession = [];
  }

  setWorld(world) {
    this.world = world;
    this.partsUsed = 0;
    this.grabJoint = null;
    this.ropeStart = null;
    this.placedThisSession = [];
  }

  costOf(toolId) {
    const def = toolById(toolId);
    if (toolId === 'plank-steel') return 3;
    if (toolId === 'wheel') return 2;
    return 1;
  }

  // Place the selected part at (x, y). Returns the body, or null.
  place(x, y, budget = Infinity) {
    const def = toolById(this.tool);
    if (this.costOf(this.tool) > budget - this.partsUsed) return null;
    const sx = snap(x, this.gridSnap), sy = snap(y, this.gridSnap);
    let body = null;
    if (def.shape === 'plank') {
      body = makeBox(sx, sy, def.w, def.h, def.material, { angle: this.angle });
    } else if (def.shape === 'box') {
      body = makeBox(sx, sy, def.w, def.h, def.material, { angle: this.angle });
    } else if (def.shape === 'ball' || def.shape === 'wheel') {
      body = makeCircle(sx, sy, def.r, def.material);
      if (def.shape === 'wheel') body.isWheel = true;
    } else {
      return null;
    }
    // Placement assist: a part clicked just above a surface drops to rest
    // flush on it instead of floating a few pixels up. A steel beam left
    // floating 7 px above a deck leaves a lip the cart's wheels cannot
    // climb; the same beam resting on the deck is only its own 12 px step,
    // which the cart crosses every time (verified 10/10 in the sweep).
    restOnSurface(this.world, body);
    const added = this.world.addBody(body);
    if (!added) return null;
    this.partsUsed += this.costOf(this.tool);
    this.placedThisSession.push(body);
    weldNewPart(this.world, body);
    return body;
  }

  // Rope tool: click two bodies in turn to tie them together.
  ropeClick(x, y) {
    const body = bodyAt(this.world, x, y);
    if (!body) { this.ropeStart = null; return null; }
    if (!this.ropeStart) { this.ropeStart = body; return 'first'; }
    if (this.ropeStart === body) { this.ropeStart = null; return null; }
    const a = this.ropeStart, b = body;
    this.ropeStart = null;
    // Tie the two bodies at their centres; the rope starts taut.
    const j = makeJoint(a, b, 0, 0, 0, 0, { kind: 'rope', breakStretch: 5 });
    // Rest length is the current distance, so the rope starts taut.
    const pa = this.world.jointPoint(j, true);
    const pb = this.world.jointPoint(j, false);
    j.restLength = Math.hypot(pb.x - pa.x, pb.y - pa.y);
    this.world.addJoint(j);
    this.partsUsed += 1;
    return j;
  }

  // Pin tool: pin a body to the sky at its own position, or unpin it.
  pinClick(x, y) {
    const body = bodyAt(this.world, x, y);
    if (!body) return null;
    const existing = this.world.joints.find((j) => j.bodyA === body && j.bodyB === null);
    if (existing) {
      existing.broken = true;
      this.world.joints = this.world.joints.filter((j) => j !== existing);
      return 'unpinned';
    }
    const j = makePinJoint(body, 0, 0, body.x, body.y, { kind: 'rod', breakStretch: 12 });
    this.world.addJoint(j);
    return j;
  }

  eraseAt(x, y) {
    const j = jointAt(this.world, x, y, 12);
    if (j) {
      j.broken = true;
      this.world.joints = this.world.joints.filter((jj) => jj !== j);
      return 'joint';
    }
    const body = bodyAt(this.world, x, y);
    if (body) {
      this.world.removeBody(body);
      return 'body';
    }
    return null;
  }

  // Grab hand: a soft pin joint to the mouse point; flinging works because
  // the joint pulls the body toward the cursor each frame.
  grabStart(x, y) {
    const body = bodyAt(this.world, x, y);
    if (!body) return null;
    this.grabJoint = makePinJoint(body, x - body.x, y - body.y, x, y, { kind: 'rope', breakStretch: 60 });
    this.grabJoint.isGrab = true;
    this.world.addJoint(this.grabJoint);
    return body;
  }

  grabMove(x, y) {
    if (this.grabJoint) {
      this.grabJoint.pin.x = x;
      this.grabJoint.pin.y = y;
    }
  }

  grabEnd() {
    if (!this.grabJoint) return;
    const j = this.grabJoint;
    this.grabJoint = null;
    j.broken = true;
    this.world.joints = this.world.joints.filter((jj) => jj !== j);
  }

  rotateStep(dir) {
    this.angle += dir * (Math.PI / 12);
    if (this.angle > Math.PI) this.angle -= Math.PI;
    if (this.angle < -Math.PI) this.angle += Math.PI;
  }
}

export function countParts(world) {
  return world.bodies.filter((b) => !b.isStatic).length;
}

export function highestPartY(world) {
  let top = Infinity;
  for (const b of world.bodies) {
    if (b.isStatic) continue;
    const aabb = bodyAABB(b);
    top = Math.min(top, aabb.minY);
  }
  return top;
}
