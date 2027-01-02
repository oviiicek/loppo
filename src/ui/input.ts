/** fingers and keys turned into one set of controls */
import type { Controls, Press } from '../game/game.ts';

interface Pointer { btn: string | null; stick: boolean; x: number; y: number; ox: number; oy: number; sx: number; sy: number; at: number; wandered: boolean }

const STICK_R = 52;

export class Input implements Controls {
  steer = 0;
  gas = 0;
  brake = 0;
  handbrake = false;
  moveX = 0;
  moveZ = 0;
  shoot = false;
  run = false;
  pressed = new Set<Press>();
  inCar = false;
  onPause: () => void = () => {};
  /** a short touch on the town itself, not on a button */
  onTap: (x: number, y: number) => void = () => {};
  private pointers = new Map<number, Pointer>();
  private keys = new Set<string>();
  private layer: HTMLElement;
  private stickEl: HTMLElement;
  private knobEl: HTMLElement;
  private lit = new Set<Element>();
  private smoothSteer = 0;

  constructor(layer: HTMLElement) {
    this.layer = layer;
    this.stickEl = layer.querySelector<HTMLElement>('#stick')!;
    this.knobEl = layer.querySelector<HTMLElement>('#knob')!;
    layer.addEventListener('pointerdown', (e) => this.down(e));
    addEventListener('pointermove', (e) => this.move(e), { passive: false });
    addEventListener('pointerup', (e) => this.up(e));
    addEventListener('pointercancel', (e) => this.up(e));
    layer.addEventListener('contextmenu', (e) => e.preventDefault());
    addEventListener('keydown', (e) => {
      if (e.repeat) return;
      const k = e.code;
      this.keys.add(k);
      if (k === 'KeyE' || k === 'KeyF' || k === 'Enter') this.pressed.add('enter');
      if (k === 'KeyH') this.pressed.add('horn');
      if (k === 'KeyR') this.pressed.add('radio');
      if (k === 'KeyQ') this.pressed.add('weapon');
      if (k === 'KeyT') this.pressed.add('talk');
      if (k === 'KeyG') this.pressed.add('fart');
      const digit = /^Digit([1-7])$/.exec(k);
      if (digit) this.pressed.add(`slot${Number(digit[1]) - 1}`);
      if (k === 'Escape' || k === 'KeyP') this.onPause();
      if (k.startsWith('Arrow') || k === 'Space') e.preventDefault();
    });
    addEventListener('keyup', (e) => this.keys.delete(e.code));
    addEventListener('blur', () => this.clear());
  }

  private buttonAt(x: number, y: number): HTMLElement | null {
    const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-btn]');
    return el && this.layer.contains(el) ? el : null;
  }

  private down(e: PointerEvent) {
    // panels inside the control layer handle their own touches
    if ((e.target as HTMLElement).closest?.('[data-ui]')) return;
    e.preventDefault();
    const el = this.buttonAt(e.clientX, e.clientY);
    const btn = el?.dataset.btn ?? null;
    // the first thumb on the left walks; any other finger there is free to tap people
    const stick = !btn && !this.inCar && e.clientX < innerWidth * 0.55 && ![...this.pointers.values()].some((p) => p.stick);
    this.pointers.set(e.pointerId, { btn, stick, x: e.clientX, y: e.clientY, ox: e.clientX, oy: e.clientY, sx: e.clientX, sy: e.clientY, at: e.timeStamp, wandered: false });
    if (btn === 'enter' || btn === 'horn' || btn === 'radio' || btn === 'talk' || btn === 'fart') this.pressed.add(btn);
  }

  private move(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId);
    if (!p) return;
    e.preventDefault();
    p.x = e.clientX;
    p.y = e.clientY;
    if (Math.hypot(p.x - p.sx, p.y - p.sy) > 14) p.wandered = true;
    if (p.stick) {
      // the stick's centre follows a thumb that wanders too far
      const dx = p.x - p.ox, dy = p.y - p.oy, d = Math.hypot(dx, dy);
      if (d > STICK_R * 1.5) {
        p.ox += (dx / d) * (d - STICK_R * 1.5);
        p.oy += (dy / d) * (d - STICK_R * 1.5);
      }
      return;
    }
    const next = this.buttonAt(p.x, p.y)?.dataset.btn ?? null;
    // thumbs may slide between the driving buttons
    const slides = ['left', 'right', 'gas', 'brake', 'hand', 'shoot', 'run'];
    if (next && slides.includes(next)) p.btn = next;
    else if (!next && p.btn && !slides.includes(p.btn)) p.btn = null;
  }

  private up(e: PointerEvent) {
    const p = this.pointers.get(e.pointerId);
    this.pointers.delete(e.pointerId);
    if (p && e.type === 'pointerup' && !p.btn && !p.wandered && e.timeStamp - p.at < 320) this.onTap(e.clientX, e.clientY);
  }

  /** lets go of everything; with `held`, fingers still down stay where they are (a pause is no reason to lift them) */
  clear(held = false) {
    if (!held) this.pointers.clear();
    this.keys.clear();
    this.pressed.clear();
    this.poll(0.016);
  }

  poll(dt: number) {
    const held = new Set<string>();
    let sx = 0, sy = 0, stick: Pointer | null = null;
    for (const p of this.pointers.values()) {
      if (p.btn) held.add(p.btn);
      if (p.stick) {
        stick = p;
        sx = (p.x - p.ox) / STICK_R;
        sy = (p.y - p.oy) / STICK_R;
      }
    }
    const k = (...codes: string[]) => codes.some((c) => this.keys.has(c));
    const left = held.has('left') || k('ArrowLeft', 'KeyA');
    const right = held.has('right') || k('ArrowRight', 'KeyD');
    const up = k('ArrowUp', 'KeyW');
    const downKey = k('ArrowDown', 'KeyS');
    const want = (right ? 1 : 0) - (left ? 1 : 0);
    // ease the wheel so a tap makes a small correction
    this.smoothSteer += (want - this.smoothSteer) * Math.min(1, dt * (want ? 9 : 16));
    this.steer = Math.abs(this.smoothSteer) < 0.02 ? 0 : this.smoothSteer;
    this.gas = this.inCar && (held.has('gas') || up) ? 1 : 0;
    this.brake = this.inCar && (held.has('brake') || downKey) ? 1 : 0;
    this.handbrake = this.inCar && (held.has('hand') || k('Space'));
    this.run = !this.inCar && (held.has('run') || k('ShiftLeft', 'ShiftRight'));
    this.shoot = held.has('shoot') || k('KeyX', 'ControlLeft', 'ControlRight', 'KeyJ') || (!this.inCar && k('Space'));
    if (this.inCar) this.moveX = this.moveZ = 0;
    else {
      const kx = (right ? 1 : 0) - (left ? 1 : 0), kz = (downKey ? 1 : 0) - (up ? 1 : 0);
      this.moveX = kx || clamp1(sx);
      this.moveZ = kz || clamp1(sy);
    }

    // visuals
    if (stick && !this.inCar) {
      this.stickEl.style.display = 'block';
      this.stickEl.style.left = `${stick.ox}px`;
      this.stickEl.style.top = `${stick.oy}px`;
      const d = Math.max(1, Math.hypot(sx, sy));
      this.knobEl.style.transform = `translate(${(sx / d) * STICK_R}px, ${(sy / d) * STICK_R}px)`;
    } else this.stickEl.style.display = 'none';
    const now = new Set<Element>();
    for (const b of held) this.layer.querySelectorAll(`[data-btn="${b}"]`).forEach((el) => now.add(el));
    for (const el of this.lit) if (!now.has(el)) el.classList.remove('on');
    for (const el of now) el.classList.add('on');
    this.lit = now;
  }
}

const clamp1 = (v: number) => Math.max(-1, Math.min(1, v));
