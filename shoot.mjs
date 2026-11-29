// Tumbleworks — shoot.mjs (dev tool, not part of the game)
// Takes the four staged screenshots over CDP with Node's built-in WebSocket:
//   node shoot.mjs
// Chrome must already be running with --remote-debugging-port=9335 and
// serve.ts on http://localhost:8080 (see the commands in the README notes).
// Shots are real renders of the game's own code, 1280x720 JPEG quality 80.

import { writeFileSync } from 'node:fs';

const PORT = 9335;
const SHOTS = [
  { name: '1-start.jpg', query: '?shot=start&seed=1' },
  { name: '2-bridge.jpg', query: '?shot=bridge&seed=1' },
  { name: '3-collapse.jpg', query: '?shot=collapse&seed=1' },
  { name: '4-flight.jpg', query: '?shot=flight&seed=1' },
];

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function getWsUrl() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/version`);
  const data = await res.json();
  return data.webSocketDebuggerUrl;
}

class CDP {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = [];
    ws.onmessage = (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.listeners) fn(msg);
      }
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

  waitFor(method, timeoutMs = 15000) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error(`timeout waiting for ${method}`)), timeoutMs);
      const fn = (msg) => {
        if (msg.method === method) {
          clearTimeout(timer);
          this.listeners = this.listeners.filter((l) => l !== fn);
          resolve(msg.params);
        }
      };
      this.listeners.push(fn);
    });
  }
}

async function main() {
  const browserWs = await getWsUrl();
  const ws = new WebSocket(browserWs);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  const cdp = new CDP(ws);
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  const send = (method, params = {}) => cdp.send('Target.sendMessageToTarget', {
    sessionId, message: JSON.stringify({ id: 0, method, params }),
  });
  // Simpler: talk to the target over its own websocket.
  const targetWs = new WebSocket(`ws://127.0.0.1:${PORT}/devtools/page/${targetId}`);
  await new Promise((resolve, reject) => {
    targetWs.onopen = resolve;
    targetWs.onerror = reject;
  });
  const page = new CDP(targetWs);
  await page.send('Page.enable');
  await page.send('Emulation.setDeviceMetricsOverride', {
    // Taller than the game so the page never scrolls; captureScreenshot
    // clips back to the 1280x720 canvas, so no scrollbar ever shows.
    width: 1280, height: 800, deviceScaleFactor: 1, mobile: false,
  });
  for (const shot of SHOTS) {
    await page.send('Page.navigate', { url: `file:///home/hatch/workspace/makefun/physics-sandbox-20261129/game/index.html${shot.query}` });
    await sleep(2500);
    const errors = await page.send('Runtime.evaluate', { expression: 'window.__tumbleworks ? "ok" : "MISSING"' });
    console.log(shot.name, 'state:', errors.result?.value);
    const { data } = await page.send('Page.captureScreenshot', {
      format: 'jpeg', quality: 80,
      clip: { x: 0, y: 0, width: 1280, height: 720, scale: 1 },
    });
    writeFileSync(`screenshots/${shot.name}`, Buffer.from(data, 'base64'));
    console.log('saved screenshots/' + shot.name);
  }
  targetWs.close();
  ws.close();
  process.exit(0);
}

main().catch((err) => { console.error(err); process.exit(1); });
