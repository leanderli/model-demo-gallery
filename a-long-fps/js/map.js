import * as THREE from 'three';
import { makeTexture, speckle, blotches, cracks, rand, pick, inRect } from './util.js';

export const STEP_HEIGHT = 0.4;
const UP = new THREE.Vector3(0, 1, 0);

/**
 * XZ 平面圆形 (pos, radius) 与 AABB 列表的推挤碰撞。
 * feetY: 脚底高度, height: 角色高度。
 */
export function collideXZ(pos, radius, feetY, height, colliders) {
  for (let i = 0; i < colliders.length; i++) {
    const c = colliders[i];
    if (feetY + STEP_HEIGHT >= c.maxY) continue;   // 可以踏上 / 已在上方
    if (feetY + height <= c.minY) continue;        // 完全在下方（门楣等）
    const cx = pos.x < c.minX ? c.minX : pos.x > c.maxX ? c.maxX : pos.x;
    const cz = pos.z < c.minZ ? c.minZ : pos.z > c.maxZ ? c.maxZ : pos.z;
    const dx = pos.x - cx, dz = pos.z - cz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2), push = radius - d;
      pos.x += (dx / d) * push; pos.z += (dz / d) * push;
    } else {
      const l = pos.x - c.minX + radius, r = c.maxX - pos.x + radius;
      const t = pos.z - c.minZ + radius, b = c.maxZ - pos.z + radius;
      const m = Math.min(l, r, t, b);
      if (m === l) pos.x = c.minX - radius; else if (m === r) pos.x = c.maxX + radius;
      else if (m === t) pos.z = c.minZ - radius; else pos.z = c.maxZ + radius;
    }
  }
}

/* ===================== 程序化纹理 ===================== */
function makeTextures() {
  const plaster = makeTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#d6c69e'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 1400, ['#c8b78e', '#e0d2ab', '#bfae86', '#cdbd94', '#d0bf98'], 1, 3, 0.4);
    blotches(c, w, h, 7, '#7a6644', 0.03, 0.09);
    cracks(c, w, h, 4);
  });
  const trim = makeTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#b59c74'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 500, ['#a38b62', '#c4ad86'], 1, 3, 0.4);
  });
  const floor = makeTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#c7b183'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 2200, ['#b89f74', '#d4bd90', '#b0976c', '#cbb488', '#a08a62'], 1, 3, 0.35);
    blotches(c, w, h, 10, '#8f7a55', 0.04, 0.12);
    blotches(c, w, h, 6, '#e0cda3', 0.05, 0.12);
    for (let i = 0; i < 60; i++) {
      c.fillStyle = `rgba(90,75,55,${rand(0.15, 0.4)})`;
      c.beginPath(); c.ellipse(rand(0, w), rand(0, h), rand(1.5, 3.5), rand(1, 2.5), rand(0, 3), 0, Math.PI * 2); c.fill();
    }
  });
  const concrete = makeTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#a9a394'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 1800, ['#9b9585', '#b7b1a2', '#8e8878', '#b0aa9b'], 1, 3, 0.35);
    cracks(c, w, h, 3, 'rgba(60,55,45,0.35)');
  });
  const wood = makeTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#9a7a4c'; c.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 42) {
      c.fillStyle = 'rgba(60,40,20,0.35)'; c.fillRect(0, y, w, 2);
      c.fillStyle = 'rgba(255,230,180,0.08)'; c.fillRect(0, y + 2, w, 2);
    }
    for (let i = 0; i < 160; i++) {
      c.strokeStyle = `rgba(70,45,20,${rand(0.08, 0.25)})`; c.lineWidth = 1;
      const y = rand(0, h);
      c.beginPath(); c.moveTo(0, y); c.bezierCurveTo(w * 0.3, y + rand(-4, 4), w * 0.6, y + rand(-4, 4), w, y + rand(-3, 3)); c.stroke();
    }
    speckle(c, w, h, 400, ['#7a5c34', '#b08a58'], 1, 2, 0.3);
    c.fillStyle = '#6b4f2c';
    c.fillRect(0, 0, w, 14); c.fillRect(0, h - 14, w, 14); c.fillRect(0, 0, 14, h); c.fillRect(w - 14, 0, 14, h);
    c.strokeStyle = 'rgba(80,55,30,0.7)'; c.lineWidth = 12;
    c.beginPath(); c.moveTo(14, 14); c.lineTo(w - 14, h - 14); c.moveTo(w - 14, 14); c.lineTo(14, h - 14); c.stroke();
    c.fillStyle = 'rgba(30,20,10,0.6)'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 34px monospace'; c.fillText('SUPPLY', w / 2, h / 2);
    c.font = 'bold 15px monospace'; c.fillText('FRAGILE · 7.62×39', w / 2, h / 2 + 28);
  });
  const container = makeTexture(256, 256, (c, w, h) => {
    c.fillStyle = '#2e5f90'; c.fillRect(0, 0, w, h);
    for (let x = 0; x < w; x += 32) {
      c.fillStyle = 'rgba(0,0,0,0.2)'; c.fillRect(x, 0, 14, h);
      c.fillStyle = 'rgba(255,255,255,0.07)'; c.fillRect(x + 14, 0, 4, h);
    }
    for (let i = 0; i < 14; i++) {
      const x = rand(0, w), y = rand(0, h * 0.7);
      const g = c.createLinearGradient(0, y, 0, y + rand(30, 90));
      g.addColorStop(0, `rgba(120,60,25,${rand(0.25, 0.5)})`); g.addColorStop(1, 'rgba(120,60,25,0)');
      c.fillStyle = g; c.fillRect(x, y, rand(3, 10), 100);
    }
    speckle(c, w, h, 300, ['#1f4468', '#4a7fb0'], 1, 2, 0.25);
  });
  const metal = makeTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#4a4c4e'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 600, ['#3c3e40', '#5a5c5e', '#2f3133'], 1, 2, 0.35);
    c.fillStyle = 'rgba(255,255,255,0.12)'; c.fillRect(0, 0, w, 3);
  });
  const sandbag = makeTexture(256, 128, (c, w, h) => {
    c.fillStyle = '#b19c6c'; c.fillRect(0, 0, w, h);
    const bh = 32;
    for (let row = 0; row < h / bh; row++) {
      const off = row % 2 ? 32 : 0;
      for (let x = -64 + off; x < w; x += 64) {
        c.fillStyle = `rgb(${170 + rand(-15, 15) | 0},${150 + rand(-15, 15) | 0},${100 + rand(-15, 15) | 0})`;
        c.beginPath(); c.roundRect(x + 2, row * bh + 2, 60, bh - 4, 10); c.fill();
        c.strokeStyle = 'rgba(60,45,20,0.5)'; c.lineWidth = 2; c.stroke();
      }
    }
    speckle(c, w, h, 300, ['#9a8558', '#c9b48a'], 1, 2, 0.3);
  });
  const barrel = makeTexture(128, 128, (c, w, h) => {
    c.fillStyle = '#5f6e3d'; c.fillRect(0, 0, w, h);
    speckle(c, w, h, 500, ['#4e5b30', '#71804a', '#8a5a2a'], 1, 3, 0.4);
    c.fillStyle = 'rgba(0,0,0,0.35)'; c.fillRect(0, 30, w, 6); c.fillRect(0, 92, w, 6);
  });
  return { plaster, trim, floor, concrete, wood, container, metal, sandbag, barrel };
}

function signTexture(text, sub) {
  return makeTexture(512, 128, (c, w, h) => {
    c.fillStyle = '#2a2a28'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d9b86a'; c.lineWidth = 6; c.strokeRect(8, 8, w - 16, h - 16);
    c.fillStyle = '#f0d9a0'; c.textAlign = 'center'; c.textBaseline = 'middle';
    c.font = 'bold 64px "Microsoft YaHei", "PingFang SC", sans-serif'; c.fillText(text, w / 2, h / 2 - 10);
    c.font = 'bold 20px monospace'; c.fillStyle = '#c9b48a'; c.fillText(sub, w / 2, h / 2 + 40);
  });
}

/* ===================== 地图构建 ===================== */
export function buildMap(scene) {
  const root = new THREE.Group(); root.name = 'map'; scene.add(root);
  const colliders = [], losMeshes = [], surfaces = [], radarWalls = [], radarLows = [], botBlockers = [];
  const T = makeTextures();
  const matCache = new Map();

  function mat(name, rx, ry, o = {}) {
    const key = `${name}|${rx.toFixed(2)}|${ry.toFixed(2)}|${o.rough ?? ''}|${o.metal ?? ''}`;
    if (!matCache.has(key)) {
      const t = T[name].clone(); t.needsUpdate = true; t.repeat.set(rx, ry);
      matCache.set(key, new THREE.MeshStandardMaterial({ map: t, roughness: o.rough ?? 0.95, metalness: o.metal ?? 0.0 }));
    }
    return matCache.get(key);
  }

  function box(x, y, z, w, h, d, tex, o = {}) {
    const tile = o.tile || 3;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), o.material || mat(tex, Math.max(w, d) / tile, h / tile, o));
    m.position.set(x, y, z);
    m.castShadow = o.cast !== false; m.receiveShadow = true;
    root.add(m);
    if (o.collide !== false) colliders.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, minY: y - h / 2, maxY: y + h / 2 });
    if (o.los !== false) losMeshes.push(m);
    if (o.surface) surfaces.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2, h: y + h / 2 });
    if (o.radar === 'wall') radarWalls.push([x - w / 2, z - d / 2, w, d]);
    else if (o.radar === 'low') radarLows.push([x - w / 2, z - d / 2, w, d]);
    if (o.trim) box(x, 0.18, z, w + 0.12, 0.36, d + 0.12, 'trim', { collide: false, cast: false, los: false, tile: 2 });
    return m;
  }

  function cyl(x, y, z, r, h, tex, o = {}) {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r, r, h, 18), o.material || mat(tex, 2, 1, o));
    m.position.set(x, y, z); m.castShadow = o.cast !== false; m.receiveShadow = true;
    root.add(m);
    if (o.collide !== false) colliders.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, minY: y - h / 2, maxY: y + h / 2 });
    if (o.los !== false) losMeshes.push(m);
    if (o.surface) surfaces.push({ minX: x - r, maxX: x + r, minZ: z - r, maxZ: z + r, h: y + h / 2 });
    if (o.radar === 'low') radarLows.push([x - r, z - r, r * 2, r * 2]);
    return m;
  }

  function wedge(x0, x1, z0, z1, h0, h1, material) {
    const A = [x0, h0, z0], B = [x1, h1, z0], C = [x1, h1, z1], D = [x0, h0, z1];
    const A0 = [x0, 0, z0], B0 = [x1, 0, z0], C0 = [x1, 0, z1], D0 = [x0, 0, z1];
    const pos = [], uv = [];
    const push = (a, b, c) => { for (const p of [a, b, c]) { pos.push(...p); uv.push(p[0] / 3, (p[2] + p[1]) / 3); } };
    push(A, B, C); push(A, C, D);      // 斜面
    push(A, B0, B); push(A, A0, B0);   // 侧面 z0
    push(D, C, C0); push(D, C0, D0);   // 侧面 z1
    push(B, C0, C); push(B, B0, C0);   // 背面
    push(A0, C0, B0); push(A0, D0, C0);// 底面
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    material.side = THREE.DoubleSide;
    const m = new THREE.Mesh(g, material);
    m.castShadow = true; m.receiveShadow = true;
    root.add(m); losMeshes.push(m);
    return m;
  }

  /* ---------- 地面 ---------- */
  box(-11, -0.5, 0, 50, 1, 28.5, 'floor', { collide: false, cast: false, tile: 4 });     // 长道 + T 房间
  box(24, -0.5, -3, 20, 1, 22, 'floor', { collide: false, cast: false, tile: 4 });      // A 点（坑以北）
  box(27, -0.5, 11, 14, 1, 6, 'floor', { collide: false, cast: false, tile: 4 });       // 鹅角
  box(17, -1.9, 11, 6, 1, 6, 'floor', { collide: false, cast: false, tile: 4 });        // 坑底 (顶 -1.4)

  /* ---------- 坑 (pit) ---------- */
  box(14, -0.7, 11, 0.5, 1.4, 6, 'concrete', { tile: 2 });        // 西壁
  box(17, -0.7, 8, 6, 1.4, 0.5, 'concrete', { tile: 2 });         // 北壁
  box(17, -0.7, 14, 6, 1.4, 0.5, 'concrete', { tile: 2 });        // 南壁
  box(20, -0.35, 11, 0.5, 0.7, 6, 'concrete', { tile: 2 });       // 东壁（台阶上方）
  box(19.25, -1.05, 11, 1.5, 0.7, 6, 'concrete', { tile: 2, surface: true, radar: null }); // 台阶
  botBlockers.push({ minX: 14, maxX: 20, minZ: 8, maxZ: 14, minY: -2, maxY: 0.5 });

  /* ---------- A 点高台 + 坡道 ---------- */
  box(28, 0.55, 0, 12, 1.1, 16, 'concrete', { tile: 4, surface: true, radar: 'low' });
  { const t = T.concrete.clone(); t.needsUpdate = true; t.repeat.set(4, 1);
    wedge(18, 22, -8, 8, 0, 1.1, new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 })); }
  // 高台边缘护栏（南侧一段，装饰+掩体）
  box(28, 1.35, 7.9, 10, 0.5, 0.25, 'concrete', { tile: 2, surface: true, radar: null });

  /* ---------- 长道外墙 ---------- */
  box(-7, 3.5, -6.25, 42, 7, 0.5, 'plaster', { trim: true, radar: 'wall' });
  box(-7, 3.5, 6.25, 42, 7, 0.5, 'plaster', { trim: true, radar: 'wall' });
  /* ---------- A 点外墙 ---------- */
  box(24, 3.5, -14.25, 20, 7, 0.5, 'plaster', { trim: true, radar: 'wall' });
  box(24, 3.5, 14.25, 20, 7, 0.5, 'plaster', { trim: true, radar: 'wall' });
  box(34.25, 3.5, 0, 0.5, 7, 28.5, 'plaster', { trim: true, radar: 'wall' });
  /* ---------- 长道出口两侧墙 (x=14) ---------- */
  box(14, 3.5, 10.25, 0.5, 7, 8, 'plaster', { trim: true, radar: 'wall' });
  box(14, 3.5, -10.25, 0.5, 7, 8, 'plaster', { trim: true, radar: 'wall' });
  box(14, 6, 0, 0.5, 2, 12, 'plaster', { tile: 2, radar: null });  // 出口门梁
  { // 门梁上的标牌
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 0.85),
      new THREE.MeshStandardMaterial({ map: signTexture('A 大道', 'LONG · A SITE →'), roughness: 0.8 }));
    sign.position.set(13.72, 6.0, 0); sign.rotation.y = -Math.PI / 2;
    root.add(sign);
  }
  { // 长道南墙上的指示牌
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 0.75),
      new THREE.MeshStandardMaterial({ map: signTexture('A 点 →', 'SITE A · CT'), roughness: 0.8 }));
    sign.position.set(9, 3.6, 5.98); sign.rotation.y = Math.PI;
    root.add(sign);
  }

  /* ---------- T 出生房间 + 长道大门 ---------- */
  box(-36.25, 3.5, 0, 0.5, 7, 12.5, 'plaster', { trim: true, radar: 'wall' });
  box(-32, 3.5, -6.25, 8, 7, 0.5, 'plaster', { trim: true, radar: 'wall' });
  box(-32, 3.5, 6.25, 8, 7, 0.5, 'plaster', { trim: true, radar: 'wall' });
  box(-28, 3.5, -3.95, 0.5, 7, 4.7, 'plaster', { trim: true, radar: 'wall' });   // 门左侧
  box(-28, 3.5, 3.95, 0.5, 7, 4.7, 'plaster', { trim: true, radar: 'wall' });    // 门右侧
  box(-28, 5.5, 0, 0.5, 3, 3.2, 'plaster', { tile: 2, radar: 'wall' });          // 门楣
  box(-28, 2, -1.7, 0.7, 4, 0.2, 'metal', { collide: false, tile: 2 });           // 门框
  box(-28, 2, 1.7, 0.7, 4, 0.2, 'metal', { collide: false, tile: 2 });
  box(-28, 4.05, 0, 0.7, 0.1, 3.6, 'metal', { collide: false, tile: 2 });
  for (const s of [-1, 1]) {  // 打开的铁门
    const door = new THREE.Mesh(new THREE.BoxGeometry(0.1, 3.9, 1.2), mat('metal', 1, 3, { rough: 0.6, metal: 0.5 }));
    door.position.set(-27.55, 1.95, s * 2.1); door.rotation.y = s * 1.15;
    door.castShadow = true; door.receiveShadow = true;
    root.add(door); losMeshes.push(door);
  }

  /* ---------- 长道掩体 ---------- */
  box(-7, 1.3, 4.5, 6, 2.6, 2.8, 'container', { surface: true, radar: 'low', rough: 0.6, metal: 0.3, tile: 3 }); // 蓝色集装箱
  cyl(-2.5, 0.55, 3.5, 0.42, 1.1, 'barrel', { surface: true, radar: 'low', rough: 0.7, metal: 0.3 });
  cyl(-1.6, 0.55, 4.3, 0.42, 1.1, 'barrel', { surface: true, radar: 'low', rough: 0.7, metal: 0.3 });
  box(-3.3, 0.6, 5.2, 1.2, 1.2, 1.2, 'wood', { surface: true, radar: 'low', tile: 1.2 }); // 集装箱旁的木箱（可跳上集装箱）
  box(4, 0.6, -4.6, 1.2, 1.2, 1.2, 'wood', { surface: true, radar: 'low', tile: 1.2 });    // 木箱堆
  box(4, 1.75, -4.6, 1.1, 1.1, 1.1, 'wood', { surface: true, radar: 'low', tile: 1.1 });
  box(-18, 0.55, -4.9, 1.1, 1.1, 1.1, 'wood', { surface: true, radar: 'low', tile: 1.1 }); // 零散木箱
  // 墙边碎石（装饰）
  for (let i = 0; i < 14; i++) {
    const s = rand(0.15, 0.4);
    const x = rand(-26, 12), side = pick([-1, 1]);
    const m = new THREE.Mesh(new THREE.BoxGeometry(s, s * 0.6, s * rand(0.7, 1.3)), mat('concrete', 1, 1));
    m.position.set(x, s * 0.3, side * rand(5.3, 5.8)); m.rotation.y = rand(0, 3);
    m.castShadow = true; m.receiveShadow = true; root.add(m); losMeshes.push(m);
  }
  // 北墙管道
  { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 41, 10), mat('metal', 1, 20, { rough: 0.5, metal: 0.7 }));
    p.position.set(-7, 3.3, -5.9); p.rotation.z = Math.PI / 2; p.castShadow = true; root.add(p); }
  { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 41, 10), mat('metal', 1, 20, { rough: 0.5, metal: 0.7 }));
    p.position.set(-7, 0.65, -5.9); p.rotation.z = Math.PI / 2; p.castShadow = true; root.add(p); }

  /* ---------- A 点掩体 ---------- */
  box(27, 2.1, -2, 2.6, 2, 2.6, 'wood', { surface: true, radar: 'low', tile: 2.6 });     // 大箱
  box(27, 3.4, -2, 1.4, 1.4, 1.4, 'wood', { surface: true, radar: 'low', tile: 1.4 });
  box(31.5, 1.7, 5, 1.2, 1.2, 1.2, 'wood', { surface: true, radar: 'low', tile: 1.2 });  // 可跳上的小箱
  box(24.5, 1.55, 6.5, 2.4, 0.9, 0.9, 'sandbag', { surface: true, radar: 'low', tile: 2 });// 沙袋
  box(30, 0.6, 11, 1.2, 1.2, 1.2, 'wood', { surface: true, radar: 'low', tile: 1.2 });   // 鹅角
  box(31.3, 0.6, 11.3, 1.2, 1.2, 1.2, 'wood', { surface: true, radar: 'low', tile: 1.2 });
  cyl(16, 0.55, -11, 0.42, 1.1, 'barrel', { surface: true, radar: 'low', rough: 0.7, metal: 0.3 }); // A 点角落油桶
  cyl(-35, 0.55, 4.5, 0.42, 1.1, 'barrel', { surface: true, radar: 'low', rough: 0.7, metal: 0.3 });
  cyl(-34.2, 0.55, 5.0, 0.42, 1.1, 'barrel', { surface: true, radar: 'low', rough: 0.7, metal: 0.3 });

  /* ---------- 地面高度 ---------- */
  const ramp = { minX: 18, maxX: 22, minZ: -8, maxZ: 8 };
  const pit = { minX: 14, maxX: 20, minZ: 8, maxZ: 14 };
  const pitStep = { minX: 18.5, maxX: 20, minZ: 8, maxZ: 14 };
  function groundHeightAt(x, z) {
    let h = 0;
    if (inRect(pit, x, z)) h = -1.4;
    if (inRect(pitStep, x, z)) h = -0.7;
    if (inRect(ramp, x, z)) h = Math.max(h, 1.1 * (x - 18) / 4);
    for (let i = 0; i < surfaces.length; i++) {
      const s = surfaces[i];
      if (x >= s.minX && x <= s.maxX && z >= s.minZ && z <= s.maxZ && s.h > h) h = s.h;
    }
    return h;
  }

  const playerSpawn = { x: 29, z: 2, yaw: Math.PI / 2 };
  const tSpawns = [];
  for (let i = 0; i < 8; i++) tSpawns.push({ x: rand(-34.5, -30), z: -4 + i * 1.1 + rand(-0.3, 0.3) });

  const radar = {
    minX: -36.5, maxX: 34.5, minZ: -14.5, maxZ: 14.5,
    walls: radarWalls, lows: radarLows,
    floors: [[-36, -6, 8, 12], [-28, -6, 42, 12], [14, -14, 20, 28]],
    pit: [14, 8, 6, 6], platform: [22, -8, 12, 16], ramp: [18, -8, 4, 16],
  };

  return { root, colliders, losMeshes, botBlockers, surfaces, groundHeightAt, playerSpawn, tSpawns, radar };
}
