import * as THREE from 'three';
import { clamp, damp, rand, smoothstep, DEG, makeTexture } from './util.js';

const M4_MAG = 30, M4_RESERVE = 90;

function flashTexture() {
  return makeTexture(64, 64, (c, w, h) => {
    c.translate(w / 2, h / 2);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, w / 2);
    g.addColorStop(0, 'rgba(255,255,240,1)');
    g.addColorStop(0.3, 'rgba(255,200,110,0.85)');
    g.addColorStop(1, 'rgba(255,150,40,0)');
    c.fillStyle = g; c.fillRect(-w / 2, -h / 2, w, h);
    c.fillStyle = 'rgba(255,230,160,0.95)';
    for (let i = 0; i < 4; i++) { c.rotate(Math.PI / 2); c.beginPath(); c.moveTo(0, -3); c.lineTo(30, 0); c.lineTo(0, 3); c.closePath(); c.fill(); }
  });
}

/** 第一人称 M4A4 视角模型（独立场景，避免穿墙） */
export class Weapon {
  constructor(game) {
    this.game = game;
    this.player = game.player;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.01, 10);
    this.scene.add(this.camera);
    this.scene.add(new THREE.AmbientLight(0xffffff, 1.3));
    const key = new THREE.DirectionalLight(0xfff1dc, 2.4); key.position.set(0.6, 1, 0.4); this.scene.add(key);
    const fill = new THREE.DirectionalLight(0x9ab8e0, 0.9); fill.position.set(-1, 0.3, 0.5); this.scene.add(fill);

    this.magSize = M4_MAG;
    this.reset();

    this.buildModel();

    // 枪口闪光
    this.flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTexture(), color: 0xffe0b0, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: false }));
    this.flash.position.set(0, 0.015, -0.86); this.flash.scale.set(0.22, 0.22, 1); this.flash.visible = false;
    this.group.add(this.flash);
    this.flashLight = new THREE.PointLight(0xffb060, 0, 4, 2);
    this.flashLight.position.set(0.1, 0.1, -0.7);
    this.group.add(this.flashLight);
    this.flashT = 0;

    // 弹壳
    this.shells = []; this.shellIdx = 0;
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xd8b050, roughness: 0.35, metalness: 0.8 });
    for (let i = 0; i < 8; i++) {
      const m = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.005, 0.025, 6), shellMat);
      m.rotation.z = Math.PI / 2; m.visible = false;
      this.camera.add(m);
      this.shells.push({ mesh: m, vel: new THREE.Vector3(), life: 0, spin: 0 });
    }
  }

  reset() {
    this.ammo = M4_MAG; this.reserve = M4_RESERVE;
    this.reloading = false; this.reloadT = 0; this.reloadDur = 3.1;
    this.trigger = false; this.cooldown = 0; this.fireInterval = 0.09;
    this.spray = 0; this.lastShot = -10; this.time = 0;
    this.bobPhase = 0; this.swayX = 0; this.swayY = 0; this.kickZ = 0; this.kickRot = 0;
  }

  buildModel() {
    const g = new THREE.Group();
    this.group = g;
    this.camera.add(g);
    const metal = new THREE.MeshStandardMaterial({ color: 0x1b1b1d, roughness: 0.42, metalness: 0.75 });
    const poly = new THREE.MeshStandardMaterial({ color: 0x242426, roughness: 0.7, metalness: 0.1 });
    const glove = new THREE.MeshStandardMaterial({ color: 0x2a2d31, roughness: 0.9 });
    const sleeve = new THREE.MeshStandardMaterial({ color: 0x3b4a5c, roughness: 0.9 });
    const skin = new THREE.MeshStandardMaterial({ color: 0xc9956b, roughness: 0.8 });
    const part = (w, h, d, x, y, z, m, rx = 0, rz = 0) => {
      const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
      mesh.position.set(x, y, z); mesh.rotation.x = rx; mesh.rotation.z = rz;
      g.add(mesh); return mesh;
    };
    part(0.07, 0.1, 0.42, 0, 0, 0.05, metal);                       // 机匣
    part(0.065, 0.075, 0.32, 0, 0.0, -0.3, poly);                    // 护木
    part(0.035, 0.015, 0.34, 0, 0.058, -0.1, metal);                 // 导轨
    part(0.015, 0.05, 0.02, 0, 0.075, -0.5, metal);                  // 准星
    part(0.04, 0.03, 0.03, 0, 0.08, 0.14, metal);                    // 照门
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.34, 12), metal);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.015, -0.62); g.add(barrel);
    const brake = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.07, 12), metal);
    brake.rotation.x = Math.PI / 2; brake.position.set(0, 0.015, -0.8); g.add(brake);
    part(0.06, 0.085, 0.26, 0, -0.01, 0.38, poly);                   // 枪托
    part(0.065, 0.1, 0.03, 0, -0.01, 0.52, poly);                    // 托底
    part(0.05, 0.12, 0.06, 0, -0.1, 0.12, poly, 0.3);                // 握把
    this.mag = part(0.055, 0.19, 0.08, 0, -0.13, -0.04, metal, -0.2); // 弹匣
    this.magY = this.mag.position.y;
    // 手与手臂
    part(0.075, 0.08, 0.09, 0.01, -0.1, 0.13, glove, 0.3);           // 右手（握把）
    this.handL = part(0.075, 0.075, 0.1, 0.0, -0.055, -0.32, glove); // 左手（护木）
    this.handLBase = this.handL.position.clone();
    part(0.08, 0.08, 0.3, 0.05, -0.2, 0.3, sleeve, 0.9);             // 右前臂
    part(0.08, 0.08, 0.32, -0.07, -0.16, -0.17, sleeve, 0.55, 0.35); // 左前臂
    part(0.085, 0.02, 0.03, 0.01, -0.065, 0.13, skin, 0.3);          // 右手腕
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.015, -0.84); g.add(this.muzzle);
    g.scale.setScalar(0.92);
  }

  get spread() {
    const p = this.player;
    const move = clamp(p.speed2D / 5.4, 0, 1);
    let s = 0.0016 + move * 0.022 - p.crouchT * 0.0006 + Math.min(this.spray, 12) * 0.0011;
    if (!p.onGround) s += 0.06;
    return Math.max(0.0008, s);
  }

  startReload() {
    if (this.reloading || this.ammo >= this.magSize || this.reserve <= 0 || this.player.dead) return;
    this.reloading = true; this.reloadT = 0;
    this.game.sfx.reload();
  }

  update(dt) {
    const p = this.player;
    this.time += dt;
    this.cooldown -= dt;
    if (p.dead) this.trigger = false;

    if (this.reloading) {
      this.reloadT += dt;
      if (this.reloadT >= this.reloadDur) {
        this.reloading = false;
        const take = Math.min(this.magSize - this.ammo, this.reserve);
        this.ammo += take; this.reserve -= take;
      }
    } else if (this.trigger && this.game.state === 'playing' && this.cooldown <= 0) {
      if (this.ammo > 0) this.fire();
      else if (this.reserve > 0) this.startReload();
      else { this.game.sfx.dryFire(); this.cooldown = 0.25; }
    }
    if (this.time - this.lastShot > 0.4) this.spray = 0;

    // ---- 动画 ----
    const moving = p.onGround && p.speed2D > 0.8;
    if (moving) this.bobPhase += dt * p.speed2D * 1.9;
    const k = clamp(p.speed2D / 5.4, 0, 1) * (p.onGround ? 1 : 0.2);
    const bx = Math.cos(this.bobPhase) * 0.012 * k, by = Math.abs(Math.sin(this.bobPhase)) * 0.01 * k;
    const sx = clamp(-p.mouseDX * 0.0005, -0.05, 0.05), sy = clamp(p.mouseDY * 0.0005, -0.05, 0.05);
    p.mouseDX = 0; p.mouseDY = 0;
    this.swayX = damp(this.swayX, sx, 8, dt); this.swayY = damp(this.swayY, sy, 8, dt);
    this.kickZ = damp(this.kickZ, 0, 11, dt); this.kickRot = damp(this.kickRot, 0, 11, dt);
    const crouchOff = p.crouchT * 0.02;
    this.group.position.set(0.27 + bx + this.swayX * 0.5, -0.26 + by + this.swayY * 0.5 + crouchOff, -0.5 + this.kickZ);
    this.group.rotation.set(this.kickRot + this.swayY * 0.6, this.swayX * 0.8, bx * 0.6);

    if (this.reloading) {
      const t = this.reloadT / this.reloadDur;
      const env = smoothstep(0, 0.12, t) - smoothstep(0.88, 1, t);
      this.group.rotation.z += 0.38 * env;
      this.group.rotation.x -= 0.22 * env;
      this.group.position.y -= 0.07 * env;
      const out = smoothstep(0.18, 0.28, t) - smoothstep(0.45, 0.55, t);
      this.mag.visible = out < 0.98;
      this.mag.position.y = this.magY - 0.35 * out;
      const reach = smoothstep(0.15, 0.28, t) * (1 - smoothstep(0.5, 0.62, t));
      this.handL.position.lerpVectors(this.handLBase, new THREE.Vector3(0.0, -0.17, -0.02), reach);
    } else {
      this.mag.visible = true; this.mag.position.y = this.magY;
      this.handL.position.copy(this.handLBase);
    }

    this.flashT -= dt;
    if (this.flashT <= 0) { this.flash.visible = false; this.flashLight.intensity = 0; }

    for (const s of this.shells) {
      if (s.life <= 0) continue;
      s.life -= dt;
      s.vel.y -= 9.8 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      s.mesh.rotation.x += s.spin * dt; s.mesh.rotation.z += s.spin * 0.6 * dt;
      if (s.life <= 0) s.mesh.visible = false;
    }
  }

  ejectShell() {
    const s = this.shells[this.shellIdx++ % this.shells.length];
    s.mesh.visible = true;
    s.mesh.position.set(this.group.position.x + 0.04, this.group.position.y + 0.04, this.group.position.z - 0.02);
    s.vel.set(rand(1.2, 1.8), rand(1.6, 2.3), rand(-0.3, 0.2));
    s.spin = rand(12, 22); s.life = 0.6;
  }

  fire() {
    this.ammo--; this.cooldown = this.fireInterval; this.lastShot = this.time; this.spray++;
    const p = this.player;
    const dir = p.forwardDir, right = p.rightDir, up = p.upDir;
    const a = Math.sqrt(Math.random()) * this.spread, phi = rand(0, Math.PI * 2);
    dir.addScaledVector(right, Math.cos(phi) * a).addScaledVector(up, Math.sin(phi) * a).normalize();
    const origin = p.eyePos.clone();
    const res = this.game.playerShoot(origin, dir);
    const mz = this.muzzle.getWorldPosition(new THREE.Vector3());
    p.camera.localToWorld(mz);
    this.game.effects.tracer(mz, res.point);
    // 后坐力
    const i = this.spray;
    const pitchKick = (0.25 + 0.12 * Math.min(i, 8)) * DEG;
    const yawKick = (i > 5 ? Math.sin(i * 0.9) * 0.4 : rand(-0.15, 0.15)) * DEG;
    p.addRecoil(pitchKick, yawKick);
    this.kickZ += 0.04; this.kickRot += 0.035;
    this.flash.visible = true;
    this.flash.material.rotation = rand(0, Math.PI * 2);
    this.flash.scale.setScalar(rand(0.18, 0.28));
    this.flashT = 0.045; this.flashLight.intensity = 25;
    this.ejectShell();
    this.game.sfx.playerShot();
    this.game.stats.shots++;
    this.game.onPlayerFired();
  }
}
