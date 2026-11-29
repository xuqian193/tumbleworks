// Tumbleworks — render.js
// All the art, drawn in Canvas 2D: sky, hills, ground, materials with wood
// grain and steel rivets, ropes, stress heat, particles, the build toolbar,
// HUD, and the title / win / fail screens. No images anywhere — every pixel
// is drawn from the game's own code.

import { VIEW, WORLD, TOOL_DEFS, CHALLENGES } from './config.js';
import { GAP } from './world.js';

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.particles = [];
    this.floaters = []; // floating text popups
    this.shake = 0;
    this.time = 0;
  }

  burst(x, y, color, n = 14, speed = 260) {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.particles.push({
        x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 120,
        life: 0.5 + Math.random() * 0.5, max: 1, size: 2 + Math.random() * 4, color,
      });
    }
  }

  floater(x, y, text, color = '#fff') {
    this.floaters.push({ x, y, text, color, life: 1.4 });
  }

  addShake(amount) {
    this.shake = Math.min(14, this.shake + amount);
  }

  stepParticles(dt) {
    for (const p of this.particles) {
      p.vy += 900 * dt;
      p.x += p.vx * dt; p.y += p.vy * dt;
      p.life -= dt;
    }
    this.particles = this.particles.filter((p) => p.life > 0);
    for (const f of this.floaters) { f.y -= 34 * dt; f.life -= dt; }
    this.floaters = this.floaters.filter((f) => f.life > 0);
    this.shake = Math.max(0, this.shake - 40 * dt);
  }

  draw(state) {
    const { ctx } = this;
    this.time += 1 / 60;
    ctx.save();
    if (this.shake > 0.3) {
      ctx.translate((Math.random() - 0.5) * this.shake, (Math.random() - 0.5) * this.shake);
    }
    this.drawSky(state);
    this.drawGround(state);
    if (state.mode === 'tower') this.drawRibbon();
    this.drawAnchors(state);
    if (state.mode === 'bridge') this.drawFlag(state);
    this.drawJoints(state);
    this.drawBodies(state);
    this.drawGhost(state);
    this.drawParticles();
    ctx.restore();
    this.drawToolbar(state);
    this.drawHud(state);
    this.drawFloaters();
    if (state.screen === 'title') this.drawTitle(state);
    if (state.screen === 'won') this.drawEnd(state, true);
    if (state.screen === 'lost') this.drawEnd(state, false);
  }

  drawSky(state) {
    const { ctx } = this;
    const g = ctx.createLinearGradient(0, 0, 0, VIEW.H);
    g.addColorStop(0, '#8ec9e8');
    g.addColorStop(0.55, '#cfe9f2');
    g.addColorStop(1, '#f6e8c8');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    // Sun with a soft halo.
    const sg = ctx.createRadialGradient(1120, 110, 10, 1120, 110, 130);
    sg.addColorStop(0, 'rgba(255,236,160,0.95)');
    sg.addColorStop(0.35, 'rgba(255,214,110,0.55)');
    sg.addColorStop(1, 'rgba(255,214,110,0)');
    ctx.fillStyle = sg;
    ctx.fillRect(990, -20, 260, 260);
    ctx.fillStyle = '#ffd76e';
    ctx.beginPath(); ctx.arc(1120, 110, 42, 0, Math.PI * 2); ctx.fill();
    // Drifting clouds.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    const t = this.time * 6;
    for (const [cx, cy, s] of [[180, 110, 1], [520, 70, 0.7], [820, 150, 0.85], [1080, 220, 0.6]]) {
      const x = ((cx + t) % 1400) - 60;
      ctx.beginPath();
      ctx.ellipse(x, cy, 52 * s, 20 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x + 34 * s, cy + 6, 36 * s, 16 * s, 0, 0, Math.PI * 2);
      ctx.ellipse(x - 36 * s, cy + 7, 32 * s, 14 * s, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    // Rolling hills on the horizon.
    ctx.fillStyle = '#9dbb7e';
    ctx.beginPath();
    ctx.moveTo(0, 560);
    ctx.quadraticCurveTo(320, 480, 640, 545);
    ctx.quadraticCurveTo(960, 600, 1280, 520);
    ctx.lineTo(1280, WORLD.groundY);
    ctx.lineTo(0, WORLD.groundY);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#86a86c';
    ctx.beginPath();
    ctx.moveTo(0, 600);
    ctx.quadraticCurveTo(420, 540, 800, 595);
    ctx.quadraticCurveTo(1080, 630, 1280, 585);
    ctx.lineTo(1280, WORLD.groundY);
    ctx.lineTo(0, WORLD.groundY);
    ctx.closePath(); ctx.fill();
  }

  drawGround(state) {
    const { ctx } = this;
    ctx.fillStyle = '#5d7a52';
    if (state.mode === 'bridge') {
      ctx.fillRect(0, WORLD.groundY, GAP.left, VIEW.H - WORLD.groundY);
      ctx.fillRect(GAP.right, WORLD.groundY, VIEW.W - GAP.right, VIEW.H - WORLD.groundY);
      // The chasm: dark pit walls and a rocky floor far below.
      ctx.fillStyle = '#4a3d31';
      ctx.fillRect(GAP.left, WORLD.groundY, GAP.right - GAP.left, 160);
      ctx.fillStyle = '#33291f';
      ctx.fillRect(GAP.left, WORLD.groundY + 130, GAP.right - GAP.left, 30);
      // Grass tufts on both lips.
      ctx.strokeStyle = '#3f6b35'; ctx.lineWidth = 3;
      for (const x of [GAP.left - 26, GAP.left - 8, GAP.right + 8, GAP.right + 26]) {
        ctx.beginPath();
        ctx.moveTo(x, WORLD.groundY); ctx.lineTo(x - 4, WORLD.groundY - 12);
        ctx.moveTo(x, WORLD.groundY); ctx.lineTo(x + 4, WORLD.groundY - 12);
        ctx.stroke();
      }
    } else {
      ctx.fillRect(0, WORLD.groundY, VIEW.W, VIEW.H - WORLD.groundY);
    }
    // Grass lip.
    ctx.fillStyle = '#6f9a5e';
    if (state.mode === 'bridge') {
      ctx.fillRect(0, WORLD.groundY, GAP.left, 10);
      ctx.fillRect(GAP.right, WORLD.groundY, VIEW.W - GAP.right, 10);
    } else {
      ctx.fillRect(0, WORLD.groundY, VIEW.W, 10);
    }
  }

  drawRibbon() {
    const { ctx } = this;
    const y = 240;
    ctx.save();
    ctx.setLineDash([14, 10]);
    ctx.strokeStyle = '#c94f38';
    ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(60, y); ctx.lineTo(VIEW.W - 60, y); ctx.stroke();
    ctx.setLineDash([]);
    ctx.fillStyle = '#c94f38';
    ctx.font = 'bold 17px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('▲ BUILD ABOVE THIS LINE ▲', 70, y - 10);
    ctx.restore();
  }

  drawAnchors(state) {
    const { ctx } = this;
    for (const a of state.world.anchors ?? []) {
      ctx.fillStyle = '#7a5a34';
      ctx.beginPath(); ctx.arc(a.x, a.y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(a.x, a.y, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.55)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('ANCHOR', a.x, a.y + 24);
    }
  }

  drawFlag(state) {
    const { ctx } = this;
    const cart = state.cart;
    ctx.save();
    ctx.strokeStyle = '#8a5c28';
    ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(880, WORLD.groundY); ctx.lineTo(880, WORLD.groundY - 120); ctx.stroke();
    const wave = Math.sin(this.time * 4) * 4;
    ctx.fillStyle = cart && cart.x > GAP.right ? '#3f7d4e' : '#c94f38';
    ctx.beginPath();
    ctx.moveTo(880, WORLD.groundY - 120);
    ctx.quadraticCurveTo(912, WORLD.groundY - 112 + wave, 940, WORLD.groundY - 104);
    ctx.lineTo(940, WORLD.groundY - 78);
    ctx.quadraticCurveTo(912, WORLD.groundY - 86 + wave, 880, WORLD.groundY - 80);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(0,0,0,0.55)';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('GOAL', 905, WORLD.groundY - 126);
    ctx.restore();
  }

  drawJoints(state) {
    const { ctx } = this;
    for (const j of state.world.joints) {
      if (j.isGrab) continue;
      const pa = state.world.jointPoint(j, true);
      const pb = j.bodyB ? state.world.jointPoint(j, false) : j.pin;
      if (j.kind === 'rope') {
        // Sagging rope: a quadratic curve dipping below the straight line.
        const mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
        const sag = Math.min(26, Math.hypot(pb.x - pa.x, pb.y - pa.y) * 0.08);
        ctx.strokeStyle = j.strain > 0.75 ? '#d33' : '#8a6b3d';
        ctx.lineWidth = j.strain > 0.75 ? 4 : 3;
        ctx.beginPath();
        ctx.moveTo(pa.x, pa.y);
        ctx.quadraticCurveTo(mx, my + sag, pb.x, pb.y);
        ctx.stroke();
      } else {
        // Rod / nail. For a rod joint between a box and a wheel (the cart's
        // suspension), the two anchors coincide at the wheel centre — a
        // zero-length pin — so the joint line itself is invisible and the
        // wheel reads as detached, even though it hangs only 5 px below the
        // chassis. Draw the suspension arm instead: a bar from the wheel
        // centre to the box it hangs from. The bodies are drawn after the
        // joints, so they cover the parts of the bar inside them, leaving
        // only the span across the gap visible as a bracket.
        const a = j.bodyA, b = j.bodyB;
        const circle = a && a.kind === 'circle' ? a : b && b.kind === 'circle' ? b : null;
        const box = a && a.kind === 'box' ? a : b && b.kind === 'box' ? b : null;
        if (circle && box) {
          ctx.strokeStyle = j.strain > 0.75 ? '#d33' : '#4a5563';
          ctx.lineWidth = 8;
          ctx.beginPath(); ctx.moveTo(circle.x, circle.y); ctx.lineTo(box.x, box.y); ctx.stroke();
        } else {
          // A short steel strut with a bolt at each end.
          ctx.strokeStyle = j.strain > 0.75 ? '#d33' : '#4a5563';
          ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(pb.x, pb.y); ctx.stroke();
          ctx.fillStyle = j.strain > 0.75 ? '#d33' : '#3c4450';
          for (const p of [pa, pb]) {
            ctx.beginPath(); ctx.arc(p.x, p.y, 4, 0, Math.PI * 2); ctx.fill();
          }
        }
      }
    }
    // Grab hand line.
    if (state.builder?.grabJoint) {
      const j = state.builder.grabJoint;
      const pa = state.world.jointPoint(j, true);
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath(); ctx.moveTo(pa.x, pa.y); ctx.lineTo(j.pin.x, j.pin.y); ctx.stroke();
      ctx.setLineDash([]);
    }
  }

  drawBodies(state) {
    const { ctx } = this;
    for (const b of state.world.bodies) {
      if (b.isStatic && !b.isFlag) {
        // Ground slabs and walls are already painted; skip them.
        if (b.isGround || b.isWall) continue;
      }
      this.drawBody(state, b);
    }
  }

  drawBody(state, b) {
    const { ctx } = this;
    ctx.save();
    ctx.translate(b.x, b.y);
    ctx.rotate(b.angle);
    const stress = state.showStress ? this.bodyStress(state, b) : 0;
    if (b.kind === 'circle') {
      const r = b.r;
      const grad = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.1, 0, 0, r);
      grad.addColorStop(0, lighten(b.color, 0.35));
      grad.addColorStop(1, b.color);
      ctx.fillStyle = grad;
      ctx.beginPath(); ctx.arc(0, 0, r, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = b.dark; ctx.lineWidth = 2.5;
      ctx.stroke();
      if (b.isWheel) {
        // Hub + spokes so rolling is visible.
        ctx.fillStyle = b.dark;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = 'rgba(255,255,255,0.75)';
        ctx.lineWidth = 3;
        for (let i = 0; i < 3; i++) {
          const a = (i * Math.PI) / 3;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.32, Math.sin(a) * r * 0.32);
          ctx.lineTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9);
          ctx.stroke();
        }
      } else if (b.isCrown) {
        // Golden crown ball: draw crown spikes on top.
        ctx.fillStyle = '#e8b93c';
        ctx.beginPath();
        for (let i = 0; i < 3; i++) {
          const a = -Math.PI / 2 + (i - 1) * 0.5;
          ctx.moveTo(Math.cos(a - 0.18) * r * 0.9, Math.sin(a - 0.18) * r * 0.9);
          ctx.lineTo(Math.cos(a) * r * 1.45, Math.sin(a) * r * 1.45);
          ctx.lineTo(Math.cos(a + 0.18) * r * 0.9, Math.sin(a + 0.18) * r * 0.9);
        }
        ctx.fill();
      } else {
        // Shine arc so balls read as round.
        ctx.strokeStyle = 'rgba(255,255,255,0.55)';
        ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(0, 0, r * 0.72, Math.PI * 1.1, Math.PI * 1.6); ctx.stroke();
      }
    } else {
      const w = b.w, h = b.h;
      ctx.fillStyle = b.color;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      // Material texture.
      if (b.material === 'wood') {
        ctx.strokeStyle = 'rgba(0,0,0,0.18)';
        ctx.lineWidth = 1.5;
        for (const oy of [-h / 4, 0, h / 4]) {
          ctx.beginPath();
          ctx.moveTo(-w / 2 + 4, oy);
          ctx.bezierCurveTo(-w / 6, oy + 2, w / 6, oy - 2, w / 2 - 4, oy);
          ctx.stroke();
        }
      } else if (b.material === 'steel') {
        ctx.fillStyle = 'rgba(255,255,255,0.25)';
        ctx.fillRect(-w / 2, -h / 2, w, 3);
        ctx.fillStyle = b.dark;
        for (const rx of [-w / 2 + 8, w / 2 - 8]) {
          ctx.beginPath(); ctx.arc(rx, 0, 2.5, 0, Math.PI * 2); ctx.fill();
        }
      } else if (b.material === 'brick') {
        ctx.strokeStyle = 'rgba(0,0,0,0.22)';
        ctx.lineWidth = 1.5;
        ctx.beginPath(); ctx.moveTo(-w / 2, 0); ctx.lineTo(w / 2, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(0, -h / 2); ctx.lineTo(0, 0); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(-w / 4, 0); ctx.lineTo(-w / 4, h / 2); ctx.stroke();
        ctx.beginPath(); ctx.moveTo(w / 4, 0); ctx.lineTo(w / 4, h / 2); ctx.stroke();
      }
      ctx.strokeStyle = b.dark; ctx.lineWidth = 2.5;
      ctx.strokeRect(-w / 2, -h / 2, w, h);
      if (b.isCart) {
        // Little driver cab window.
        ctx.fillStyle = '#bfe3f2';
        ctx.fillRect(-w / 2 + 10, -h / 2 + 5, 26, 16);
        ctx.strokeStyle = '#33566f'; ctx.lineWidth = 2;
        ctx.strokeRect(-w / 2 + 10, -h / 2 + 5, 26, 16);
      }
    }
    // Stress heat: the hotter the joint strain, the redder the glow.
    if (stress > 0.45) {
      ctx.globalAlpha = Math.min(0.75, (stress - 0.45) * 1.4);
      ctx.fillStyle = stress > 0.8 ? '#ff2d1e' : '#ff7a1e';
      if (b.kind === 'circle') {
        ctx.beginPath(); ctx.arc(0, 0, b.r, 0, Math.PI * 2); ctx.fill();
      } else {
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();
    // Crown label above the golden ball.
    if (b.isCrown) {
      ctx.fillStyle = '#7a5a00';
      ctx.font = 'bold 13px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('👑 CROWN', b.x, b.y - b.r - 12);
    }
  }

  bodyStress(state, b) {
    let s = 0;
    for (const j of state.world.joints) {
      if (j.bodyA === b || j.bodyB === b) s = Math.max(s, j.strain);
    }
    return s;
  }

  drawGhost(state) {
    const { ctx } = this;
    const b = state.builder;
    if (!b || state.screen !== 'play') return;
    const def = TOOL_DEFS.find((t) => t.id === b.tool);
    if (!def || ['rope', 'pin', 'grab', 'erase'].includes(def.id)) return;
    const mx = b.mouse.x, my = b.mouse.y;
    if (my < 96 || my > WORLD.groundY + 40) return; // keep the ghost out of the toolbar
    ctx.save();
    ctx.globalAlpha = 0.55;
    ctx.translate(mx, my);
    ctx.rotate(b.angle);
    ctx.fillStyle = def.material === 'steel' ? '#8d99a8' : def.material === 'brick' ? '#b0503c' : '#b07a3e';
    if (def.shape === 'ball' || def.shape === 'wheel') {
      ctx.beginPath(); ctx.arc(0, 0, def.r, 0, Math.PI * 2); ctx.fill();
    } else {
      ctx.fillRect(-def.w / 2, -def.h / 2, def.w, def.h);
    }
    ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
    ctx.setLineDash([5, 4]);
    if (def.shape === 'ball' || def.shape === 'wheel') {
      ctx.beginPath(); ctx.arc(0, 0, def.r, 0, Math.PI * 2); ctx.stroke();
    } else {
      ctx.strokeRect(-def.w / 2, -def.h / 2, def.w, def.h);
    }
    ctx.restore();
    // Rope first-click marker.
    if (b.ropeStart) {
      ctx.fillStyle = '#ffd76e';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Rope tied here — click a second part', b.ropeStart.x, b.ropeStart.y - 34);
    }
  }

  drawParticles() {
    const { ctx } = this;
    for (const p of this.particles) {
      ctx.globalAlpha = Math.max(0, p.life / p.max);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size);
    }
    ctx.globalAlpha = 1;
  }

  drawFloaters() {
    const { ctx } = this;
    ctx.textAlign = 'center';
    ctx.font = 'bold 18px system-ui, sans-serif';
    for (const f of this.floaters) {
      ctx.globalAlpha = Math.min(1, f.life);
      ctx.fillStyle = f.color;
      ctx.fillText(f.text, f.x, f.y);
    }
    ctx.globalAlpha = 1;
  }

  // --- toolbar + HUD (screen-space, drawn after the world) ------------------
  drawToolbar(state) {
    const { ctx } = this;
    const barH = 64, y = VIEW.H - barH;
    ctx.fillStyle = 'rgba(28,34,40,0.94)';
    ctx.fillRect(0, y, VIEW.W, barH);
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.fillRect(0, y, VIEW.W, 2);
    const b = state.builder;
    const cellW = 100;
    TOOL_DEFS.forEach((def, i) => {
      const selected = b && b.tool === def.id;
      const cx = 10 + i * cellW;
      ctx.fillStyle = selected ? '#e8b93c' : 'rgba(255,255,255,0.10)';
      roundRect(ctx, cx, y + 8, cellW - 8, 48, 8);
      ctx.fill();
      ctx.fillStyle = selected ? '#1c2228' : '#fff';
      ctx.font = `bold 13px system-ui, sans-serif`;
      ctx.textAlign = 'left';
      ctx.fillText(`${def.key} ${def.name}`, cx + 8, y + 27);
      ctx.fillStyle = selected ? 'rgba(28,34,40,0.75)' : 'rgba(255,255,255,0.65)';
      ctx.font = '11px system-ui, sans-serif';
      ctx.fillText(def.desc.split('.')[0], cx + 8, y + 45);
    });
    // Right-hand cluster: play / pause, speed, stress, sound, help.
    const rx = 930;
    ctx.fillStyle = 'rgba(255,255,255,0.10)';
    roundRect(ctx, rx, y + 8, 240, 48, 8); ctx.fill();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 13px system-ui, sans-serif';
    ctx.textAlign = 'left';
    const running = state.running;
    ctx.fillText(`${running ? '⏸ SPACE: pause' : '▶ SPACE: play'}`, rx + 10, y + 26);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '12px system-ui, sans-serif';
    ctx.fillText(`S stress · M mute · R rotate · G grid`, rx + 10, y + 44);
  }

  drawHud(state) {
    const { ctx } = this;
    // Top bar.
    ctx.fillStyle = 'rgba(28,34,40,0.88)';
    ctx.fillRect(0, 0, VIEW.W, 46);
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('⚙ TUMBLEWORKS', 16, 30);
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillStyle = '#ffd76e';
    const modeName = state.mode === 'sandbox' ? 'Sandbox' : CHALLENGES.find((c) => c.id === state.mode)?.name ?? state.mode;
    ctx.fillText(modeName, 210, 30);
    // Challenge brief + budget.
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.font = '13px system-ui, sans-serif';
    if (state.challenge) {
      ctx.fillText(state.challenge.brief, 330, 30);
    } else {
      ctx.fillText('Build anything. Watch it stand — or fall gloriously.', 330, 30);
    }
    // Right side: parts / budget / timer. In a challenge the meter is the
    // build budget (player-placed parts); in the free sandbox there is no
    // budget, so show how many parts are in the scene — "Parts 0" next to
    // a full starter scene was a lie.
    ctx.textAlign = 'right';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 15px system-ui, sans-serif';
    const budget = state.challenge ? state.challenge.budget : Infinity;
    const used = state.builder ? state.builder.partsUsed : 0;
    const sceneParts = state.world.bodies.filter((b) => !b.isStatic).length;
    ctx.fillText(
      state.challenge ? `Parts ${used} / ${budget}` : `Parts ${sceneParts}`,
      VIEW.W - 220, 30,
    );
    if (state.timerText) {
      ctx.fillStyle = '#ffd76e';
      ctx.fillText(state.timerText, VIEW.W - 16, 30);
    }
    // Mode hint, on a dark pill so it stays readable against the sky.
    const hint = 'Tab: next mode  ·  the buttons below the canvas switch modes too';
    ctx.font = '12px system-ui, sans-serif';
    const hintW = ctx.measureText(hint).width;
    ctx.fillStyle = 'rgba(28,34,40,0.55)';
    roundRect(ctx, 10, 50, hintW + 16, 22, 6);
    ctx.fill();
    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(hint, 18, 65);
    // Wind indicator.
    if (state.wind !== 0) {
      ctx.fillStyle = '#fff';
      ctx.font = 'bold 14px system-ui, sans-serif';
      ctx.textAlign = 'right';
      ctx.fillText(state.wind > 0 ? '💨 wind →' : '💨 ← wind', VIEW.W - 16, 84);
      ctx.textAlign = 'left';
    }
  }

  drawTitle(state) {
    const { ctx } = this;
    ctx.fillStyle = 'rgba(20,28,36,0.55)';
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 64px system-ui, sans-serif';
    ctx.fillText('TUMBLEWORKS', VIEW.W / 2, 250);
    ctx.fillStyle = '#ffd76e';
    ctx.font = 'bold 24px system-ui, sans-serif';
    ctx.fillText('A physics sandbox where everything you build can break', VIEW.W / 2, 292);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillText('Planks, bricks, wheels and rope — nailed together by your own hand.', VIEW.W / 2, 330);
    ctx.fillText('Triangulate your bridges. Brace your towers. Then press SPACE and watch.', VIEW.W / 2, 356);
    ctx.font = 'bold 20px system-ui, sans-serif';
    ctx.fillStyle = '#e8b93c';
    ctx.fillText('CLICK TO START BUILDING  ·  1–9 pick a tool  ·  SPACE runs it', VIEW.W / 2, 420);
    ctx.fillStyle = 'rgba(255,255,255,0.7)';
    ctx.font = '14px system-ui, sans-serif';
    ctx.fillText('Three challenges + free sandbox · stress overlay with S · drag with the grab hand', VIEW.W / 2, 452);
  }

  drawEnd(state, won) {
    const { ctx } = this;
    ctx.fillStyle = won ? 'rgba(30,90,50,0.72)' : 'rgba(90,30,30,0.72)';
    ctx.fillRect(0, 0, VIEW.W, VIEW.H);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#fff';
    ctx.font = 'bold 52px system-ui, sans-serif';
    ctx.fillText(won ? '★ IT HELD! ★' : '💥 IT FELL APART', VIEW.W / 2, 300);
    ctx.font = '22px system-ui, sans-serif';
    ctx.fillText(state.endText ?? '', VIEW.W / 2, 344);
    ctx.font = '17px system-ui, sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.fillText(`Parts used: ${state.builder ? state.builder.partsUsed : 0}   ·   ${state.starsText ?? ''}`, VIEW.W / 2, 380);
    ctx.fillStyle = '#e8b93c';
    ctx.font = 'bold 19px system-ui, sans-serif';
    ctx.fillText('Press R to rebuild  ·  Tab for another challenge  ·  Click for sandbox', VIEW.W / 2, 430);
  }
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function lighten(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.min(255, ((n >> 16) & 255) + 255 * amount);
  const g = Math.min(255, ((n >> 8) & 255) + 255 * amount);
  const b = Math.min(255, (n & 255) + 255 * amount);
  return `rgb(${r | 0},${g | 0},${b | 0})`;
}
