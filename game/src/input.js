/**
 * NEON WILDS — Keyboard and mouse input handling with logical 1280x720 coordinate mapping.
 */

import { HEIGHT, WIDTH } from './config.js';

export class InputManager {
  /** @param {HTMLCanvasElement} canvas */
  constructor(canvas) {
    this.canvas = canvas;
    this.keysDown = new Set();
    this.justPressed = new Set();
    this.mouseX = WIDTH * 0.5;
    this.mouseY = HEIGHT * 0.5;
    this.mouseActive = false;
    this.mouseDown = false;
    this.clicks = [];
    this.wheelDelta = 0;

    this._onKeyDown = (e) => this._handleKeyDown(e);
    this._onKeyUp = (e) => this._handleKeyUp(e);
    this._onMouseMove = (e) => this._handleMouseMove(e);
    this._onMouseDown = (e) => this._handleMouseDown(e);
    this._onMouseUp = () => {
      this.mouseDown = false;
    };
    this._onWheel = (e) => {
      this.wheelDelta += Math.sign(e.deltaY);
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    canvas.addEventListener('mousemove', this._onMouseMove);
    canvas.addEventListener('mousedown', this._onMouseDown);
    window.addEventListener('mouseup', this._onMouseUp);
    canvas.addEventListener('wheel', this._onWheel, { passive: true });
  }

  _toLogical(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return { x: WIDTH * 0.5, y: HEIGHT * 0.5 };
    const scale = Math.min(rect.width / WIDTH, rect.height / HEIGHT);
    const drawnW = WIDTH * scale;
    const drawnH = HEIGHT * scale;
    const offsetX = rect.left + (rect.width - drawnW) * 0.5;
    const offsetY = rect.top + (rect.height - drawnH) * 0.5;
    return {
      x: Math.max(0, Math.min(WIDTH, (clientX - offsetX) / scale)),
      y: Math.max(0, Math.min(HEIGHT, (clientY - offsetY) / scale)),
    };
  }

  _handleKeyDown(e) {
    const code = e.code;
    if (
      code === 'Space' ||
      code === 'Tab' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }
    if (!this.keysDown.has(code)) {
      this.justPressed.add(code);
    }
    this.keysDown.add(code);
  }

  _handleKeyUp(e) {
    this.keysDown.delete(e.code);
  }

  _handleMouseMove(e) {
    const pt = this._toLogical(e.clientX, e.clientY);
    this.mouseX = pt.x;
    this.mouseY = pt.y;
    this.mouseActive = true;
  }

  _handleMouseDown(e) {
    if (e.button !== 0) return;
    const pt = this._toLogical(e.clientX, e.clientY);
    this.mouseX = pt.x;
    this.mouseY = pt.y;
    this.mouseActive = true;
    this.mouseDown = true;
    this.clicks.push(pt);
  }

  consumePress(code) {
    if (this.justPressed.has(code)) {
      this.justPressed.delete(code);
      return true;
    }
    return false;
  }

  isDown(code) {
    return this.keysDown.has(code);
  }

  getMoveVector() {
    let x = 0;
    let y = 0;
    if (this.isDown('KeyA') || this.isDown('ArrowLeft')) x -= 1;
    if (this.isDown('KeyD') || this.isDown('ArrowRight')) x += 1;
    if (this.isDown('KeyW') || this.isDown('ArrowUp')) y -= 1;
    if (this.isDown('KeyS') || this.isDown('ArrowDown')) y += 1;
    return { x, y };
  }

  endFrame() {
    this.justPressed.clear();
    this.clicks.length = 0;
    this.wheelDelta = 0;
  }

  destroy() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    this.canvas.removeEventListener('mousemove', this._onMouseMove);
    this.canvas.removeEventListener('mousedown', this._onMouseDown);
    window.removeEventListener('mouseup', this._onMouseUp);
    this.canvas.removeEventListener('wheel', this._onWheel);
  }
}
