import * as THREE from 'three';
import { rand, makeTexture } from './util.js';

const UP = new THREE.Vector3(0, 1, 0);

function softDot(size = 32) {
  return makeTexture(size, size, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.4, 'rgba(255,255,255,0.7)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}

function holeTexture() {
  return makeTexture(32, 32, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
    g.addColorStop(0, 'rgba(10,8,6,0.95)');
    g.addColorStop(0.45, 'rgba(30,24,18,0.7)');
    g.addColorStop(0.75, 'rgba(60,50,40,0.25)');
    g.addColorStop(1, 'rgba(60,50,40,0)');
    c.fillStyle = g; c.fillRect(0, 0, w, h);
  });
}

function flashTexture() {
  return makeTexture(64, 64, (c, w, h) => {
    c.translate(w / 2, h / 2);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.3, 'rgba(255,200,110,0.8)');
    g.addColorStop(1, 'rgba(255,150,40,0)');
    c.fillStyle = g; c.fillRect(-w / 2, -h / 2, w, h);
    c.fillStyle = 'rgba(255,230,160,0.9)';
    for (let i = 0; i < 4; i++) {
      c.rotate(Math.PI / 2);
      c.beginPath(); c.moveTo(0, -2); c.lineTo(30, 0); c.lineTo(0, 2); c.closePath(); c.fill();
    }
  });
}

const _v = new THREE.Vector3();
const _n = new THREE.Vector3();

/** 简单 GPU 点粒子系统 */
class Particles {
  constructor(scene, max, size, color, additive, gravity) {
    this.max = max; this.gravity = gravity;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.life = new Float32Array(max);
    for (let i = 0; i < max; i++) this.pos[i * 3 + 1] = -999;
    this.geometry = new THREE.BufferGeometry();
    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.pos, 3));
    this.material = new THREE.PointsMaterial({
      size, color, map: softDot(), transparent: true, opacity: 0.95, depthWrite: false,
      blending: additive ? THREE.AdditiveBlending : THREE.NormalBlending, sizeAttenuation: true,
    });
    this.points = new THREE.Points(this.geometry, this.material);
    this.points.frustumCulled = false;
    scene.add(this.points);
    this.cursor = 0;
  }
  burst(point, count, dir, speed = 3, spread = 1, life = 0.4) {
    for (let k = 0; k < count; k++) {
      const i = this.cursor++ % this.max;
      this.pos[i * 3] = point.x + rand(-0.03, 0.03);
      this.pos[i * 3 + 1] = point.y + rand(-0.03, 0.03);
      this.pos[i * 3 + 2] = point.z + rand(-0.03, 0.03);
      const s = rand(0.3, 1) * speed;
      this.vel[i * 3] = dir.x * s + rand(-1, 1) * spread;
      this.vel[i * 3 + 1] = dir.y * s + rand(-0.3, 1) * spread;
      this.vel[i * 3 + 2] = dir.z * s + rand(-1, 1) * spread;
      this.life[i] = rand(0.5, 1) * life;
    }
  }
  update(dt) {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      if (this.life[i] <= 0) { this.pos[i * 3 + 1] = -999; continue; }
      this.vel[i * 3 + 1] -= this.gravity * dt;
      this.pos[i * 3] += this.vel[i * 3] * dt;
      this.pos[i * 3 + 1] += this.vel[i * 3 + 1] * dt;
      this.pos[i * 3 + 2] += this.vel[i * 3 + 2] * dt;
    }
    this.geometry.attributes.position.needsUpdate = true;
  }
}

export class Effects {
  constructor(scene) {
    this.scene = scene;
    this.tracers = [];
    this.sparks = new Particles(scene, 300, 0.07, 0xffd890, true, 9);
    this.dust = new Particles(scene, 300, 0.16, 0xd8c6a2, false, 1.5);
    this.blood = new Particles(scene, 400, 0.09, 0x9c1414, false, 7);

    // 弹孔
    this.decalMat = new THREE.MeshBasicMaterial({ map: holeTexture(), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 });
    this.decalGeo = new THREE.PlaneGeometry(0.1, 0.1);
    this.decals = [];
    this.decalIdx = 0;
    for (let i = 0; i < 70; i++) {
      const m = new THREE.Mesh(this.decalGeo, this.decalMat);
      m.visible = false; m.matrixAutoUpdate = false;
      scene.add(m); this.decals.push(m);
    }

    // 枪口闪光（敌人）
    this.flashTex = flashTexture();
    this.flashes = [];
    for (let i = 0; i < 8; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashTex, color: 0xffd9a0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      s.visible = false; s.scale.set(0.5, 0.5, 1); s.raycast = () => {};
      scene.add(s); this.flashes.push({ sprite: s, life: 0 });
    }
    this.lights = [];
    for (let i = 0; i < 3; i++) {
      const l = new THREE.PointLight(0xffb060, 0, 14, 2);
      scene.add(l); this.lights.push({ light: l, life: 0 });
    }
    this.lightIdx = 0; this.flashIdx = 0;
  }

  tracer(from, to, color = 0xffe6a0) {
    const g = new THREE.BufferGeometry().setFromPoints([from.clone(), to.clone()]);
    const m = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false });
    const line = new THREE.Line(g, m);
    line.raycast = () => {};
    this.scene.add(line);
    this.tracers.push({ line, life: 0.09, max: 0.09 });
  }

  decal(point, normal) {
    const m = this.decals[this.decalIdx++ % this.decals.length];
    _v.copy(point).addScaledVector(normal, 0.012);
    m.position.copy(_v);
    m.lookAt(_v.x + normal.x, _v.y + normal.y, _v.z + normal.z);
    m.rotateZ(rand(0, Math.PI * 2));
    m.scale.setScalar(rand(0.8, 1.3));
    m.visible = true;
    m.updateMatrix();
  }

  impact(point, normal) {
    _n.copy(normal);
    this.sparks.burst(point, 7, _n, 4, 1.5, 0.3);
    this.dust.burst(point, 6, _n, 1.5, 0.6, 0.6);
    this.decal(point, normal);
  }

  bloodHit(point, dir) {
    this.blood.burst(point, 14, dir, 2.5, 1.2, 0.5);
  }

  muzzleFlash(pos) {
    const f = this.flashes[this.flashIdx++ % this.flashes.length];
    f.sprite.position.copy(pos);
    f.sprite.position.y += 0.0;
    f.sprite.material.rotation = rand(0, Math.PI * 2);
    f.sprite.scale.setScalar(rand(0.4, 0.6));
    f.sprite.visible = true;
    f.life = 0.05;
    const l = this.lights[this.lightIdx++ % this.lights.length];
    l.light.position.copy(pos);
    l.light.intensity = 40;
    l.life = 0.07;
  }

  update(dt) {
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i];
      t.life -= dt;
      if (t.life <= 0) {
        this.scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose();
        this.tracers.splice(i, 1);
      } else t.line.material.opacity = 0.85 * (t.life / t.max);
    }
    for (const f of this.flashes) {
      if (f.life > 0) { f.life -= dt; if (f.life <= 0) f.sprite.visible = false; }
    }
    for (const l of this.lights) {
      if (l.life > 0) { l.life -= dt; l.light.intensity = Math.max(0, 40 * (l.life / 0.07)); }
    }
    this.sparks.update(dt); this.dust.update(dt); this.blood.update(dt);
  }

  reset() {
    for (const t of this.tracers) { this.scene.remove(t.line); t.line.geometry.dispose(); t.line.material.dispose(); }
    this.tracers.length = 0;
    for (const d of this.decals) d.visible = false;
    for (const f of this.flashes) { f.life = 0; f.sprite.visible = false; }
    for (const l of this.lights) { l.life = 0; l.light.intensity = 0; }
    for (const p of [this.sparks, this.dust, this.blood]) { p.life.fill(0); for (let i = 0; i < p.max; i++) p.pos[i * 3 + 1] = -999; }
  }
}
