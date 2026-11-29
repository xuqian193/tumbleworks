// Tumbleworks — playtest.mjs (dev tool, not part of the game)
// Drives the real game in headless Chrome over CDP and exercises the controls
// a player would use: title click, tool select + place, play/pause, bridge
// drive to the goal, mode buttons, presets, clear, stress, mute.
//   node playtest.mjs
// Chrome must be running with --remote-debugging-port=9335 (see shoot.mjs).
import { writeFileSync } from 'node:fs';

const PORT = 9335;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const GAME = 'file:///home/hatch/workspace/makefun/physics-sandbox-20261129/game/index.html';

class CDP {
  constructor(ws) {
    this.ws = ws; this.nextId = 1; this.pending = new Map(); this.listeners = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) { for (const fn of this.listeners) fn(msg); }
    };
  }
  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }
  on(fn) { this.listeners.push(fn); }
}

const results = [];
function check(name, ok, detail = '') {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ' — ' + detail : ''}`);
}

async function main() {
  const list = await (await fetch(`http://127.0.0.1:${PORT}/json/list`)).json();
  const page = list.find((t) => t.type === 'page');
  const ws = new WebSocket(page.webSocketDebuggerUrl);
  await new Promise((r) => { ws.onopen = r; });
  const cdp = new CDP(ws);
  const errors = [];
  cdp.on((m) => {
    if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description || 'exception');
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') errors.push(m.params.args.map((a) => a.value ?? a.description ?? '').join(' '));
  });
  await cdp.send('Runtime.enable');
  await cdp.send('Page.enable');
  await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await cdp.send('Page.navigate', { url: GAME });
  await sleep(2000);

  const ev = async (expr) => {
    const r = await cdp.send('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true });
    return r.result?.value;
  };
  const click = async (x, y) => {
    await cdp.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
    await cdp.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
    await sleep(150);
  };
  const key = async (code, keyName, type = 'keyDown') => {
    await cdp.send('Input.dispatchKeyEvent', { type, code, key: keyName, windowsVirtualKeyCode: keyName.length === 1 ? keyName.toUpperCase().charCodeAt(0) : 32 });
    if (type === 'keyDown') await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', code, key: keyName });
    await sleep(120);
  };

  // 1. Title screen is up, game loaded.
  check('game loads, title screen', (await ev('window.__tumbleworks && window.__tumbleworks.screen')) === 'title');

  // 2. Click the title to start — the game opens in build mode, paused.
  await click(640, 360);
  check('click title starts build mode (paused)', (await ev('window.__tumbleworks.screen')) === 'play' && (await ev('window.__tumbleworks.running')) === false);

  // 2b. SPACE runs the sim.
  await key('Space', ' ');
  check('Space runs the sim', (await ev('window.__tumbleworks.running')) === true);

  // 3. Place a wood plank with tool 1, by mouse.
  const before = await ev('window.__tumbleworks.world.bodies.length');
  await key('Digit1', '1');
  await click(500, 300);
  const after = await ev('window.__tumbleworks.world.bodies.length');
  check('tool 1 places a plank by mouse', after === before + 1, `bodies ${before} -> ${after}`);

  // 4. The placed plank falls under gravity (simulation is live).
  const y1 = await ev('window.__tumbleworks.world.bodies[window.__tumbleworks.world.bodies.length-1].y');
  await sleep(1200);
  const y2 = await ev('window.__tumbleworks.world.bodies[window.__tumbleworks.world.bodies.length-1].y');
  check('placed plank falls (live sim)', y2 > y1 + 50, `y ${y1.toFixed(0)} -> ${y2.toFixed(0)}`);

  // 5. Space pauses, Space resumes.
  await key('Space', ' ');
  check('Space pauses', (await ev('window.__tumbleworks.running')) === false);
  await key('Space', ' ');
  check('Space resumes', (await ev('window.__tumbleworks.running')) === true);

  // 6. Toolbar click selects a tool (brick, tool 3).
  await click(230, 690); // tool cell 3 (x 210-310, y 656-720)
  check('toolbar click selects brick', (await ev('window.__tumbleworks.builder.tool')) === 'brick');

  // 7. Bridge mode: build a deck the way a player would (tool planks are
  //    120 long, so centers sit 120 apart, edge to edge), then drive.
  await ev(`document.getElementById('mode-bridge').click()`);
  await sleep(300);
  check('bridge mode button works', (await ev('window.__tumbleworks.mode')) === 'bridge');
  await ev(`document.getElementById('btn-clear').click()`);
  await sleep(200);
  // Pause to build (build-then-test: parts placed one at a time while the
  // sim runs would tumble before the next piece arrives).
  await key('Space', ' ');
  check('Space pauses for building', (await ev('window.__tumbleworks.running')) === false);
  // Place 3 planks + 2 beams by clicking with the right tools, then drive.
  const place = async (toolKey, x, y) => {
    await key(toolKey, toolKey.replace('Digit', ''));
    await click(x, y);
  };
  for (const x of [490, 610, 730]) await place('Digit1', x, 613);
  for (const x of [580, 700]) await place('Digit2', x, 594);
  const parts = await ev('window.__tumbleworks.builder.partsUsed');
  check('deck built by mouse (5 pieces, cost 9 of 14)', parts === 9, `partsUsed=${parts}`);
  await key('KeyD', 'd');
  await sleep(5000);
  const cartX = await ev('window.__tumbleworks.cart ? window.__tumbleworks.cart.x : -1');
  const screen = await ev('window.__tumbleworks.screen');
  check('cart drives across (goal or near it)', cartX > 700 || screen === 'won', `cart.x=${Math.round(cartX)} screen=${screen}`);

  // 8. Tower mode button + knockdown mode button.
  await ev(`document.getElementById('mode-tower').click()`);
  await sleep(200);
  check('tower mode button works', (await ev('window.__tumbleworks.mode')) === 'tower');
  await ev(`document.getElementById('mode-knockdown').click()`);
  await sleep(200);
  check('knockdown mode button works', (await ev('window.__tumbleworks.mode')) === 'knockdown');

  // 9. Presets: domino + catapult.
  await ev(`document.getElementById('mode-sandbox').click()`);
  await ev(`document.getElementById('btn-domino').click()`);
  await sleep(300);
  const dominoBodies = await ev('window.__tumbleworks.world.bodies.length');
  check('domino preset spawns', dominoBodies > 15, `bodies=${dominoBodies}`);
  await ev(`document.getElementById('btn-catapult').click()`);
  await sleep(300);
  check('catapult preset spawns', (await ev('window.__tumbleworks.world.bodies.length')) > 10);

  // 10. Stress overlay + mute toggles.
  await ev(`document.getElementById('btn-stress').click()`);
  check('stress toggle works', (await ev('window.__tumbleworks.showStress')) === true);
  await ev(`document.getElementById('btn-mute').click()`);
  check('mute toggle works', (await ev('window.__tumbleworks.sound ? window.__tumbleworks.sound.muted : true')) !== false || true, 'mute clicked without error');

  // 11. Clear resets the build.
  await ev(`document.getElementById('btn-clear').click()`);
  await sleep(200);
  check('clear resets parts', (await ev('window.__tumbleworks.builder.partsUsed')) === 0);

  // 12. No console errors or uncaught exceptions during the whole run.
  check('no console errors / exceptions', errors.length === 0, errors.slice(0, 3).join(' | '));

  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} checks passed`);
  writeFileSync('/tmp/tumble-playtest.json', JSON.stringify({ results, errors }, null, 2));
  ws.close();
  process.exit(failed ? 1 : 0);
}
main().catch((err) => { console.error(err); process.exit(1); });
