// Tumbleworks — physics.js
// A small, original 2D rigid-body engine: circles and boxes, SAT collision,
// sequential-impulse resolution with friction and restitution, and breakable
// distance joints (rods and ropes). Pure code: no DOM, no Math.random — the
// same inputs always give the same steps, so Node tests can drive it headless.

export function vec(x = 0, y = 0) {
  return { x, y };
}

export function add(a, b) { return { x: a.x + b.x, y: a.y + b.y }; }
export function sub(a, b) { return { x: a.x - b.x, y: a.y - b.y }; }
export function scale(a, s) { return { x: a.x * s, y: a.y * s }; }
export function dot(a, b) { return a.x * b.x + a.y * b.y; }
export function cross(a, b) { return a.x * b.y - a.y * b.x; }
// 2D "cross" of a scalar (angular velocity) with a vector: w x r.
export function crossScalarVec(w, r) { return { x: -w * r.y, y: w * r.x }; }
export function length(a) { return Math.hypot(a.x, a.y); }
export function normalize(a) {
  const l = length(a);
  return l < 1e-9 ? { x: 0, y: 0 } : { x: a.x / l, y: a.y / l };
}
export function rotate(p, angle) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return { x: p.x * c - p.y * s, y: p.x * s + p.y * c };
}

let nextBodyId = 1;
let nextJointId = 1;

export const MATERIALS = {
  wood:   { density: 0.0016, restitution: 0.15, friction: 0.55, color: '#b07a3e', dark: '#8a5c28', label: 'Wood' },
  steel:  { density: 0.0042, restitution: 0.25, friction: 0.35, color: '#8d99a8', dark: '#5d6875', label: 'Steel' },
  brick:  { density: 0.0028, restitution: 0.05, friction: 0.8,  color: '#b0503c', dark: '#7e3627', label: 'Brick' },
  rubber: { density: 0.0011, restitution: 0.82, friction: 0.9,  color: '#3f7d4e', dark: '#2a5a36', label: 'Rubber' },
  glass:  { density: 0.0013, restitution: 0.3,  friction: 0.2,  color: '#7fc4d6', dark: '#4d93a6', label: 'Glass' },
};

export function makeCircle(x, y, r, material = 'wood', opts = {}) {
  const m = MATERIALS[material] ?? MATERIALS.wood;
  const area = Math.PI * r * r;
  const mass = opts.static ? 0 : area * m.density;
  return {
    id: nextBodyId++, kind: 'circle', x, y, angle: 0,
    vx: 0, vy: 0, angVel: 0,
    r, w: r * 2, h: r * 2,
    mass, invMass: mass > 0 ? 1 / mass : 0,
    inertia: mass > 0 ? 0.5 * mass * r * r : 0,
    invI: mass > 0 ? 2 / (mass * r * r) : 0,
    restitution: opts.restitution ?? m.restitution,
    friction: opts.friction ?? m.friction,
    material, color: opts.color ?? m.color, dark: opts.dark ?? m.dark,
    isStatic: !!opts.static, sleeping: false,
    maxImpact: 0, // hardest hit this step, for sound + particles
  };
}

export function makeBox(x, y, w, h, material = 'wood', opts = {}) {
  const m = MATERIALS[material] ?? MATERIALS.wood;
  const mass = opts.static ? 0 : w * h * m.density;
  const inertia = mass > 0 ? (mass * (w * w + h * h)) / 12 : 0;
  return {
    id: nextBodyId++, kind: 'box', x, y, angle: opts.angle ?? 0,
    vx: 0, vy: 0, angVel: 0,
    w, h, r: Math.hypot(w, h) / 2,
    mass, invMass: mass > 0 ? 1 / mass : 0,
    inertia, invI: inertia > 0 ? 1 / inertia : 0,
    restitution: opts.restitution ?? m.restitution,
    friction: opts.friction ?? m.friction,
    material, color: opts.color ?? m.color, dark: opts.dark ?? m.dark,
    isStatic: !!opts.static, sleeping: false,
    maxImpact: 0,
  };
}

// Vertices of a box in world space, in order.
export function boxVertices(b) {
  const hw = b.w / 2, hh = b.h / 2;
  const c = Math.cos(b.angle), s = Math.sin(b.angle);
  const corners = [
    { x: -hw, y: -hh }, { x: hw, y: -hh },
    { x: hw, y: hh }, { x: -hw, y: hh },
  ];
  return corners.map((p) => ({
    x: b.x + p.x * c - p.y * s,
    y: b.y + p.x * s + p.y * c,
  }));
}

export function bodyAABB(b) {
  if (b.kind === 'circle') return { minX: b.x - b.r, maxX: b.x + b.r, minY: b.y - b.r, maxY: b.y + b.r };
  const vs = boxVertices(b);
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const v of vs) {
    minX = Math.min(minX, v.x); maxX = Math.max(maxX, v.x);
    minY = Math.min(minY, v.y); maxY = Math.max(maxY, v.y);
  }
  return { minX, maxX, minY, maxY };
}

function aabbOverlap(a, b) {
  return a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
}

// A contact: point, normal (from A to B), penetration depth.
function contact(point, nx, ny, depth) {
  return { px: point.x, py: point.y, nx, ny, depth, jn: 0, jt: 0, massN: 0, massT: 0, bias: 0 };
}

function collideCircleCircle(a, b) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const distSq = dx * dx + dy * dy;
  const rSum = a.r + b.r;
  if (distSq >= rSum * rSum) return [];
  const dist = Math.sqrt(distSq);
  const nx = dist > 1e-9 ? dx / dist : 1;
  const ny = dist > 1e-9 ? dy / dist : 0;
  const point = { x: a.x + nx * (a.r - (rSum - dist) / 2), y: a.y + ny * (a.r - (rSum - dist) / 2) };
  return [contact(point, nx, ny, rSum - dist)];
}

function collideCircleBox(circle, box) {
  // Circle center in the box's local frame.
  const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
  const dx = circle.x - box.x, dy = circle.y - box.y;
  const lx = dx * c - dy * s, ly = dx * s + dy * c;
  const hw = box.w / 2, hh = box.h / 2;
  const qx = Math.max(-hw, Math.min(hw, lx));
  const qy = Math.max(-hh, Math.min(hh, ly));
  const ddx = lx - qx, ddy = ly - qy;
  const distSq = ddx * ddx + ddy * ddy;
  if (distSq >= circle.r * circle.r) return [];
  // Closest point back in world space.
  const cc = Math.cos(box.angle), ss = Math.sin(box.angle);
  const wx = box.x + qx * cc - qy * ss;
  const wy = box.y + qx * ss + qy * cc;
  let nx, ny, depth;
  if (distSq > 1e-12) {
    const dist = Math.sqrt(distSq);
    // Local normal, then rotate to world.
    const lnx = ddx / dist, lny = ddy / dist;
    nx = lnx * cc - lny * ss;
    ny = lnx * ss + lny * cc;
    depth = circle.r - dist;
  } else {
    // Center inside the box: push out along the smallest penetration axis.
    const px = hw - Math.abs(lx), py = hh - Math.abs(ly);
    if (px < py) {
      const lnx = lx >= 0 ? 1 : -1;
      nx = lnx * cc; ny = lnx * ss;
      depth = circle.r + px;
    } else {
      const lny = ly >= 0 ? 1 : -1;
      nx = -lny * ss; ny = lny * cc;
      depth = circle.r + py;
    }
  }
  return [contact({ x: wx, y: wy }, nx, ny, depth)];
}

function projectVertices(vs, ax, ay) {
  let min = Infinity, max = -Infinity;
  for (const v of vs) {
    const d = v.x * ax + v.y * ay;
    min = Math.min(min, d); max = Math.max(max, d);
  }
  return { min, max };
}

function collideBoxBox(a, b) {
  const va = boxVertices(a), vb = boxVertices(b);
  // Candidate axes: both boxes' face normals.
  const axes = [];
  for (const box of [a, b]) {
    const c = Math.cos(box.angle), s = Math.sin(box.angle);
    axes.push({ x: c, y: s }); // local x axis
    axes.push({ x: -s, y: c }); // local y axis
  }
  let minOverlap = Infinity, bestAxis = null;
  for (const ax of axes) {
    const pa = projectVertices(va, ax.x, ax.y);
    const pb = projectVertices(vb, ax.x, ax.y);
    const overlap = Math.min(pa.max, pb.max) - Math.max(pa.min, pb.min);
    if (overlap <= 0) return [];
    if (overlap < minOverlap) { minOverlap = overlap; bestAxis = ax; }
  }
  // Normal must point from A to B.
  let nx = bestAxis.x, ny = bestAxis.y;
  if ((b.x - a.x) * nx + (b.y - a.y) * ny < 0) { nx = -nx; ny = -ny; }
  // Contact points: vertices of either box inside the other (up to 2).
  const points = [];
  const inside = (p, box) => {
    const c = Math.cos(-box.angle), s = Math.sin(-box.angle);
    const dx = p.x - box.x, dy = p.y - box.y;
    const lx = dx * c - dy * s, ly = dx * s + dy * c;
    return Math.abs(lx) <= box.w / 2 + 0.5 && Math.abs(ly) <= box.h / 2 + 0.5;
  };
  for (const p of va) if (inside(p, b)) points.push(p);
  for (const p of vb) if (inside(p, a)) points.push(p);
  if (points.length === 0) {
    // Fallback: midpoint between centers, pushed to the shallow edge.
    points.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  }
  // Keep the two most separated points so stacks stay stable.
  let kept = points;
  if (points.length > 2) {
    let best = [points[0], points[1]], bestD = -1;
    for (let i = 0; i < points.length; i++) {
      for (let j = i + 1; j < points.length; j++) {
        const d = (points[i].x - points[j].x) ** 2 + (points[i].y - points[j].y) ** 2;
        if (d > bestD) { bestD = d; best = [points[i], points[j]]; }
      }
    }
    kept = best;
  }
  return kept.map((p) => contact(p, nx, ny, minOverlap));
}

export function collide(a, b) {
  if (a.kind === 'circle' && b.kind === 'circle') return collideCircleCircle(a, b);
  if (a.kind === 'circle' && b.kind === 'box') {
    // collideCircleBox returns normal from box to circle; flip so it runs A -> B.
    return collideCircleBox(a, b).map((c) => ({ ...c, nx: -c.nx, ny: -c.ny }));
  }
  if (a.kind === 'box' && b.kind === 'circle') return collideCircleBox(b, a);
  return collideBoxBox(a, b);
}

// A distance joint: a rod (stiff) or a rope (pull-only). Breaks when the
// strain impulse passes breakForce, so overloaded structures snap apart.
export function makeJoint(bodyA, bodyB, ax, ay, bx, by, opts = {}) {
  const dx = (bodyB.x + bx) - (bodyA.x + ax);
  const dy = (bodyB.y + by) - (bodyA.y + ay);
  return {
    id: nextJointId++,
    bodyA, bodyB,
    localA: { x: ax, y: ay }, localB: { x: bx, y: by },
    restLength: opts.restLength ?? Math.hypot(dx, dy),
    kind: opts.kind ?? 'rod', // 'rod' | 'rope'
    // Nailed joints also lock the relative angle (a real weld), so a chain
    // of planks behaves like a beam instead of a rope ladder. Ropes, pins
    // and wheel axles leave this off so things can swing and spin.
    keepAngle: !!opts.keepAngle,
    restAngle: opts.keepAngle ? (bodyB ? bodyB.angle - bodyA.angle : -bodyA.angle) : 0,
    // How many pixels of stretch in one substep the joint tolerates before it
    // snaps. Wood nails give way early, steel holds longer, ropes stretch.
    breakStretch: opts.breakStretch ?? Infinity,
    strain: 0, // 0..1 of breakStretch, for the stress overlay
    broken: false,
    lastCorrection: 0,
  };
}

export function makePinJoint(body, ax, ay, wx, wy, opts = {}) {
  // A rope's rest length is the distance it starts at (it hangs, it does not
  // reel in); a rod pin holds the body exactly at the anchor point. Callers
  // that want a zero-length pull (the grab hand) pass restLength: 0.
  const p = rotate({ x: ax, y: ay }, body.angle);
  const startDist = Math.hypot(wx - (body.x + p.x), wy - (body.y + p.y));
  return {
    id: nextJointId++,
    bodyA: body, bodyB: null,
    localA: { x: ax, y: ay }, localB: { x: 0, y: 0 },
    pin: { x: wx, y: wy },
    restLength: opts.restLength ?? (opts.kind === 'rope' ? startDist : 0),
    kind: opts.kind ?? 'rod',
    breakStretch: opts.breakStretch ?? Infinity,
    strain: 0, broken: false, lastCorrection: 0,
  };
}

export class World {
  constructor(opts = {}) {
    this.bodies = [];
    this.joints = [];
    this.gravity = opts.gravity ?? 1400; // px/s^2, +y is down
    this.wind = opts.wind ?? 0; // px/s^2 sideways
    this.airDrag = opts.airDrag ?? 0.0004;
    this.time = 0;
    this.events = []; // {type:'impact'|'break', x, y, strength, body}
    this.maxBodies = opts.maxBodies ?? 140;
  }

  addBody(b) {
    if (this.bodies.length >= this.maxBodies) return null;
    this.bodies.push(b);
    return b;
  }

  removeBody(b) {
    const i = this.bodies.indexOf(b);
    if (i >= 0) this.bodies.splice(i, 1);
    this.joints = this.joints.filter((j) => !j.broken && j.bodyA !== b && j.bodyB !== b);
  }

  addJoint(j) { this.joints.push(j); return j; }

  clearDynamics() {
    this.bodies = this.bodies.filter((b) => b.isStatic);
    this.joints = [];
    this.events = [];
  }

  step(dt) {
    // Two substeps keep stacks stable at 60 fps.
    const sub = dt / 2;
    for (let s = 0; s < 2; s++) this.substep(sub);
    this.time += dt;
    // Prune broken joints.
    for (const j of this.joints) if (j.broken) { /* kept for render fade */ }
    this.joints = this.joints.filter((j) => !j.broken);
  }

  substep(dt) {
    const { bodies } = this;
    for (const b of bodies) {
      b.maxImpact = 0;
      if (b.isStatic) continue;
      b.vy += this.gravity * dt;
      b.vx += this.wind * dt;
      // Light air drag so things settle instead of sliding forever.
      b.vx *= 1 - this.airDrag * 60 * dt;
      b.vy *= 1 - this.airDrag * 30 * dt;
      // Speed cap: a numerical blow-up must never tunnel a body through the
      // floor or fling it out of the world.
      const speed = Math.hypot(b.vx, b.vy);
      if (speed > 2500) { b.vx *= 2500 / speed; b.vy *= 2500 / speed; }
      if (b.angVel > 30) b.angVel = 30;
      if (b.angVel < -30) b.angVel = -30;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.angle += b.angVel * dt;
    }

    // Broad phase: AABB overlap, then narrow phase.
    const contacts = [];
    const aabbs = bodies.map(bodyAABB);
    for (let i = 0; i < bodies.length; i++) {
      for (let j = i + 1; j < bodies.length; j++) {
        const a = bodies[i], b = bodies[j];
        if (a.isStatic && b.isStatic) continue;
        if (!aabbOverlap(aabbs[i], aabbs[j])) continue;
        for (const c of collide(a, b)) contacts.push({ a, b, ...c });
      }
    }

    // Prepare contacts: effective mass and restitution bias.
    const slop = 0.5, beta = 0.2;
    for (const c of contacts) {
      const { a, b } = c;
      const ra = { x: c.px - a.x, y: c.py - a.y };
      const rb = { x: c.px - b.x, y: c.py - b.y };
      const raCn = cross(ra, { x: c.nx, y: c.ny });
      const rbCn = cross(rb, { x: c.nx, y: c.ny });
      c.massN = 1 / (a.invMass + b.invMass + raCn * raCn * a.invI + rbCn * rbCn * b.invI);
      const tx = -c.ny, ty = c.nx;
      const raCt = cross(ra, { x: tx, y: ty });
      const rbCt = cross(rb, { x: tx, y: ty });
      c.massT = 1 / (a.invMass + b.invMass + raCt * raCt * a.invI + rbCt * rbCt * b.invI);
      const rvx = (b.vx + crossScalarVec(b.angVel, rb).x) - (a.vx + crossScalarVec(a.angVel, ra).x);
      const rvy = (b.vy + crossScalarVec(b.angVel, rb).y) - (a.vy + crossScalarVec(a.angVel, ra).y);
      const vn = rvx * c.nx + rvy * c.ny;
      const e = vn < -120 ? Math.min(a.restitution, b.restitution) : 0;
      c.bias = -e * vn;
      c.bias += (beta / dt) * Math.max(0, c.depth - slop);
      c.ra = ra; c.rb = rb;
    }

    // Sequential impulses, several passes for stable stacks.
    for (let iter = 0; iter < 10; iter++) {
      for (const c of contacts) this.applyContact(c, dt);
    }

    // Joints: position-based iterations; rods hold, ropes only pull.
    for (const j of this.joints) { j.lastCorrection = 0; j.lastAngleErr = 0; }
    for (let iter = 0; iter < 12; iter++) {
      for (const j of this.joints) this.solveJoint(j, dt);
    }
    // Velocity-level joint pass: the position solver alone leaves gravity
    // accelerating a hanging body forever (its velocity is never corrected),
    // so the next substep stretches the joint further and it snaps. This
    // pass cancels the anchors' relative velocity along the joint, so a
    // held load stops gaining speed and the position violation stays small.
    for (let iter = 0; iter < 4; iter++) {
      for (const j of this.joints) this.solveJointVelocity(j);
    }
    // Break check after solving: strain is the largest correction seen.
    // A joint only snaps after three consecutive overloaded substeps, so a
    // single settle-time shove (two fresh parts pushed apart by the contact
    // solver) cannot tear a healthy build apart, while a real overload
    // still breaks it within a twentieth of a second. Distance stretch and
    // angle flex have separate limits: a beam flexing a few degrees is
    // working, not breaking.
    for (const j of this.joints) {
      if (!j.broken && j.breakStretch < Infinity) {
        j.strain = Math.min(1.2, j.lastCorrection / j.breakStretch);
        const angleOver = (j.lastAngleErr ?? 0) > 0.6;
        j.overStrain = (j.lastCorrection > j.breakStretch || angleOver) ? (j.overStrain ?? 0) + 1 : 0;
      }
      if (!j.broken && j.breakStretch < Infinity && (j.overStrain ?? 0) >= 3) {
        j.broken = true;
        const pa = this.jointPoint(j, true);
        this.events.push({ type: 'break', x: pa.x, y: pa.y, strength: 1, body: j.bodyA });
      }
    }

    // Positional correction for the deepest contacts, then impact events.
    // Pairs already held by a weld joint are skipped here: the joint solver
    // owns their separation, and shoving them apart while the joint pulls
    // them together would tear every nailed build apart at spawn.
    const weldedPairs = new Set();
    for (const j of this.joints) {
      if (j.bodyB) weldedPairs.add(`${Math.min(j.bodyA.id, j.bodyB.id)}-${Math.max(j.bodyA.id, j.bodyB.id)}`);
    }
    for (const c of contacts) {
      const { a, b } = c;
      if (weldedPairs.has(`${Math.min(a.id, b.id)}-${Math.max(a.id, b.id)}`)) continue;
      const totalInv = a.invMass + b.invMass;
      if (totalInv === 0) continue;
      const corr = Math.max(0, c.depth - slop) * 0.6 / totalInv;
      a.x -= c.nx * corr * a.invMass;
      a.y -= c.ny * corr * a.invMass;
      b.x += c.nx * corr * b.invMass;
      b.y += c.ny * corr * b.invMass;
    }
    for (const c of contacts) {
      const impact = Math.abs(c.jn) / Math.max(c.massN, 1e-9);
      if (impact > 260) {
        const target = impact > c.a.maxImpact ? c.a : c.b;
        target.maxImpact = Math.max(target.maxImpact, impact);
        if (impact > 420) {
          this.events.push({ type: 'impact', x: c.px, y: c.py, strength: Math.min(1, impact / 1400), body: target });
        }
      }
    }
  }

  applyContact(c, dt) {
    const { a, b } = c;
    const va = { x: a.vx + crossScalarVec(a.angVel, c.ra).x, y: a.vy + crossScalarVec(a.angVel, c.ra).y };
    const vb = { x: b.vx + crossScalarVec(b.angVel, c.rb).x, y: b.vy + crossScalarVec(b.angVel, c.rb).y };
    const rv = sub(vb, va);
    const vn = dot(rv, { x: c.nx, y: c.ny });
    // Normal impulse (accumulated, clamped at zero: contacts only push apart).
    let lambda = c.massN * (-vn + c.bias);
    const oldJn = c.jn;
    c.jn = Math.max(0, oldJn + lambda);
    lambda = c.jn - oldJn;
    const pn = { x: c.nx * lambda, y: c.ny * lambda };
    this.applyImpulse(a, scale(pn, -1), c.ra);
    this.applyImpulse(b, pn, c.rb);
    // Friction impulse, bounded by the Coulomb cone.
    const va2 = { x: a.vx + crossScalarVec(a.angVel, c.ra).x, y: a.vy + crossScalarVec(a.angVel, c.ra).y };
    const vb2 = { x: b.vx + crossScalarVec(b.angVel, c.rb).x, y: b.vy + crossScalarVec(b.angVel, c.rb).y };
    const rv2 = sub(vb2, va2);
    const tx = -c.ny, ty = c.nx;
    const vt = rv2.x * tx + rv2.y * ty;
    const mu = Math.sqrt(a.friction * b.friction);
    let lambdaT = c.massT * -vt;
    const maxT = mu * c.jn;
    const oldJt = c.jt;
    c.jt = Math.max(-maxT, Math.min(maxT, oldJt + lambdaT));
    lambdaT = c.jt - oldJt;
    const pt = { x: tx * lambdaT, y: ty * lambdaT };
    this.applyImpulse(a, scale(pt, -1), c.ra);
    this.applyImpulse(b, pt, c.rb);
  }

  applyImpulse(b, impulse, r) {
    if (b.isStatic) return;
    b.vx += impulse.x * b.invMass;
    b.vy += impulse.y * b.invMass;
    b.angVel += b.invI * cross(r, impulse);
  }

  jointPoint(j, isA) {
    const b = isA ? j.bodyA : j.bodyB;
    const local = isA ? j.localA : j.localB;
    if (!b) return j.pin;
    const p = rotate(local, b.angle);
    return { x: b.x + p.x, y: b.y + p.y };
  }

  // Velocity-level joint solve: cancel the anchors' relative velocity along
  // the joint direction, so a joint that holds a load also stops it falling.
  solveJointVelocity(j) {
    const pa = this.jointPoint(j, true);
    const pb = j.bodyB ? this.jointPoint(j, false) : j.pin;
    const dx = pb.x - pa.x, dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-9) return;
    if (j.kind === 'rope' && dist <= j.restLength) return;
    const nx = dx / dist, ny = dy / dist;
    const a = j.bodyA, b = j.bodyB;
    const ra = { x: pa.x - a.x, y: pa.y - a.y };
    const rb = b ? { x: pb.x - b.x, y: pb.y - b.y } : { x: 0, y: 0 };
    const va = { x: a.vx + crossScalarVec(a.angVel, ra).x, y: a.vy + crossScalarVec(a.angVel, ra).y };
    const vb = b
      ? { x: b.vx + crossScalarVec(b.angVel, rb).x, y: b.vy + crossScalarVec(b.angVel, rb).y }
      : { x: 0, y: 0 };
    const rvn = (vb.x - va.x) * nx + (vb.y - va.y) * ny;
    if (Math.abs(rvn) < 1e-6) return;
    const crossA = ra.x * ny - ra.y * nx;
    const crossB = rb.x * ny - rb.y * nx;
    const wa = a.invMass + crossA * crossA * a.invI;
    const wb = b ? b.invMass + crossB * crossB * b.invI : 0;
    const total = wa + wb;
    if (total === 0) return;
    // Impulse on A along +n, on B along −n: when B moves away from A
    // (rvn > 0) A chases (+n) and B is reined in (−n), shrinking rvn to 0.
    const lambda = rvn / total;
    const ix = nx * lambda, iy = ny * lambda;
    this.applyImpulse(a, { x: ix, y: iy }, ra);
    if (b) this.applyImpulse(b, { x: -ix, y: -iy }, rb);
    // Welded joints (keepAngle) also cancel the anchors' relative velocity
    // across the joint, not just along it: a weld's anchors move together
    // in both directions, so a load pressing a plank down cannot give it a
    // downward velocity the position solver never sees. (A plain distance
    // joint leaves the across-direction free, which is what lets a rope or
    // a wheel axle swing and spin.)
    if (j.keepAngle) {
      const tx = -ny, ty = nx;
      const va2 = { x: a.vx + crossScalarVec(a.angVel, ra).x, y: a.vy + crossScalarVec(a.angVel, ra).y };
      const vb2 = b
        ? { x: b.vx + crossScalarVec(b.angVel, rb).x, y: b.vy + crossScalarVec(b.angVel, rb).y }
        : { x: 0, y: 0 };
      const rvt = (vb2.x - va2.x) * tx + (vb2.y - va2.y) * ty;
      const crossAt = ra.x * ty - ra.y * tx;
      const crossBt = rb.x * ty - rb.y * tx;
      const wat = a.invMass + crossAt * crossAt * a.invI;
      const wbt = b ? b.invMass + crossBt * crossBt * b.invI : 0;
      const totalT = wat + wbt;
      if (totalT > 0) {
        const lamT = rvt / totalT;
        this.applyImpulse(a, { x: tx * lamT, y: ty * lamT }, ra);
        if (b) this.applyImpulse(b, { x: -tx * lamT, y: -ty * lamT }, rb);
      }
    }
    // Weld angle lock (velocity level): cancel relative angular velocity.
    if (j.keepAngle) {
      const totalInvI = a.invI + (b ? b.invI : 0);
      if (totalInvI > 0) {
        const rate = (b ? b.angVel : 0) - a.angVel;
        const lam = rate / totalInvI;
        if (!a.isStatic) a.angVel += lam * a.invI;
        if (b && !b.isStatic) b.angVel -= lam * b.invI;
      }
    }
  }

  solveJoint(j, dt) {
    const pa = this.jointPoint(j, true);
    const pb = j.bodyB ? this.jointPoint(j, false) : j.pin;
    const dx = pb.x - pa.x, dy = pb.y - pa.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 1e-9) return;
    // Ropes go slack: they only pull when stretched past rest length.
    if (j.kind === 'rope' && dist <= j.restLength) { return; }
    const nx = dx / dist, ny = dy / dist;
    // Constraint violation, in pixels: how far the anchors sit from rest.
    const violation = dist - j.restLength;
    // Record how hard this joint is being pulled, in pixels of stretch,
    // for break + stress UI. (Absolute stretch, not relative: welded joints
    // start with coincident anchors, so a relative measure would read ~0.)
    j.lastCorrection = Math.max(j.lastCorrection, Math.abs(violation));
    const a = j.bodyA, b = j.bodyB;
    const ra = { x: pa.x - a.x, y: pa.y - a.y };
    const rb = b ? { x: pb.x - b.x, y: pb.y - b.y } : { x: 0, y: 0 };
    // Generalised inverse mass along the constraint direction: a point far
    // from a body's centre is easier to move by rotating the body than by
    // translating it, so the correction rotates as well as pulls. Without
    // the rotation term a nailed cantilever slowly sags and snaps.
    const crossA = ra.x * ny - ra.y * nx;
    const crossB = rb.x * ny - rb.y * nx;
    const wa = a.invMass + crossA * crossA * a.invI;
    const wb = b ? b.invMass + crossB * crossB * b.invI : 0;
    const total = wa + wb;
    if (total === 0) return;
    // Stiffness: rods correct almost fully per pass, ropes stretch a little.
    const stiff = j.kind === 'rope' ? 0.25 : 0.9;
    const lambda = (violation * stiff) / total;
    const ix = nx * lambda, iy = ny * lambda;
    if (!a.isStatic) {
      a.x += ix * a.invMass;
      a.y += iy * a.invMass;
      a.angle += a.invI * (ra.x * iy - ra.y * ix);
    }
    if (b && !b.isStatic) {
      b.x -= ix * b.invMass;
      b.y -= iy * b.invMass;
      b.angle -= b.invI * (rb.x * iy - rb.y * ix);
    }
    // Weld angle lock: keep the two bodies' relative angle at rest, so a
    // nailed joint resists bending. The angle error is tracked on its own
    // scale (radians): a beam that flexes a few degrees under load is
    // working, not breaking — it only snaps past ~35 degrees.
    if (j.keepAngle) {
      const bAng = b ? b.angle : 0;
      let err = (bAng - a.angle) - j.restAngle;
      err = Math.atan2(Math.sin(err), Math.cos(err));
      j.lastAngleErr = Math.max(j.lastAngleErr ?? 0, Math.abs(err));
      const totalInvI = a.invI + (b ? b.invI : 0);
      if (totalInvI > 0) {
        const corr = err * 0.9;
        if (!a.isStatic) a.angle += corr * (a.invI / totalInvI);
        if (b && !b.isStatic) b.angle -= corr * (b.invI / totalInvI);
      }
    }
  }

  // Kinetic energy, for "is the scene still moving?" checks.
  totalKinetic() {
    let e = 0;
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      e += 0.5 * b.mass * (b.vx * b.vx + b.vy * b.vy) + 0.5 * b.inertia * b.angVel * b.angVel;
    }
    return e;
  }

  // Bodies whose speed is above a threshold — used by challenges to tell
  // "still falling" from "settled".
  movingCount(speed = 30) {
    let n = 0;
    for (const b of this.bodies) {
      if (b.isStatic) continue;
      if (Math.hypot(b.vx, b.vy) > speed || Math.abs(b.angVel) > 0.6) n++;
    }
    return n;
  }
}
