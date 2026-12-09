import * as THREE from 'three';

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;
export const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
export const randInt = (a, b) => Math.floor(rand(a, b + 1));
export const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];
export const damp = (a, b, lambda, dt) => lerp(a, b, 1 - Math.exp(-lambda * dt));
export const smoothstep = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const DEG = Math.PI / 180;
export const inRect = (r, x, z) => x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ;

export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function approachAngle(a, b, maxStep) {
  const d = angleDiff(a, b);
  return Math.abs(d) <= maxStep ? b : a + Math.sign(d) * maxStep;
}

/** 生成 canvas 纹理 */
export function makeTexture(w, h, draw, repeatX = 1, repeatY = 1) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeatX, repeatY);
  t.anisotropy = 8;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function speckle(c, w, h, count, colors, smin = 1, smax = 3, alpha = 0.3) {
  for (let i = 0; i < count; i++) {
    c.fillStyle = pick(colors);
    c.globalAlpha = rand(alpha * 0.3, alpha);
    const s = rand(smin, smax);
    c.fillRect(rand(0, w), rand(0, h), s, s);
  }
  c.globalAlpha = 1;
}

export function blotches(c, w, h, count, color, amin = 0.03, amax = 0.1) {
  for (let i = 0; i < count; i++) {
    c.fillStyle = color;
    c.globalAlpha = rand(amin, amax);
    c.beginPath();
    c.ellipse(rand(0, w), rand(0, h), rand(15, 60), rand(8, 30), rand(0, Math.PI), 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
}

export function cracks(c, w, h, count, color = 'rgba(80,65,45,0.3)') {
  c.strokeStyle = color; c.lineWidth = 1;
  for (let i = 0; i < count; i++) {
    c.beginPath();
    let x = rand(0, w), y = rand(0, h);
    c.moveTo(x, y);
    for (let k = 0; k < 6; k++) { x += rand(-15, 15); y += rand(5, 20); c.lineTo(x, y); }
    c.stroke();
  }
}
