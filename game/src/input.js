// Tumbleworks — input.js
// Keyboard + mouse, in canvas coordinates. The game owns what each key does;
// this file only records state and normalises events.

export class Input {
  constructor(canvas) {
    this.canvas = canvas;
    this.keys = new Set();
    this.pressed = new Set(); // keys pressed since last poll (edge-triggered)
    this.mouse = { x: 0, y: 0, down: false, clicked: false, rightDown: false };
    this.wheelDelta = 0;
    this.onKey = null; // (code) => void, set by main.js for shortcuts
    this.onMouseDown = null;
    this.onMouseUp = null;
    this.onMouseMove = null;

    window.addEventListener('keydown', (e) => {
      if (e.repeat) return;
      this.keys.add(e.code);
      this.pressed.add(e.code);
      if (this.onKey) this.onKey(e.code);
      if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    canvas.addEventListener('mousemove', (e) => {
      const p = this.toCanvas(e);
      this.mouse.x = p.x; this.mouse.y = p.y;
      if (this.onMouseMove) this.onMouseMove(p.x, p.y);
    });
    canvas.addEventListener('mousedown', (e) => {
      const p = this.toCanvas(e);
      this.mouse.x = p.x; this.mouse.y = p.y;
      if (e.button === 2) { this.mouse.rightDown = true; return; }
      this.mouse.down = true;
      this.mouse.clicked = true;
      if (this.onMouseDown) this.onMouseDown(p.x, p.y, e);
    });
    window.addEventListener('mouseup', (e) => {
      if (e.button === 2) { this.mouse.rightDown = false; return; }
      this.mouse.down = false;
      if (this.onMouseUp) this.onMouseUp(this.mouse.x, this.mouse.y);
    });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    canvas.addEventListener('wheel', (e) => {
      this.wheelDelta += e.deltaY;
      e.preventDefault();
    }, { passive: false });
    window.addEventListener('blur', () => { this.keys.clear(); this.mouse.down = false; });
  }

  toCanvas(e) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (this.canvas.width / rect.width),
      y: (e.clientY - rect.top) * (this.canvas.height / rect.height),
    };
  }

  down(code) { return this.keys.has(code); }

  // Edge-triggered: true once per physical press.
  wasPressed(code) {
    if (this.pressed.has(code)) { this.pressed.delete(code); return true; }
    return false;
  }

  endFrame() {
    this.pressed.clear();
    this.mouse.clicked = false;
    this.wheelDelta = 0;
  }
}
