import * as THREE from 'three';
import { rand, randInt, pick, clamp, damp, DEG, angleDiff, approachAngle } from './util.js';
import { collideXZ } from './map.js';

export const BOT_NAMES = ['Phoenix', 'Elite Crew', 'Pirate', 'Balkan', 'Anarchist', 'Sabre', 'Professional', 'Guerrilla'];
const UP = new THREE.Vector3(0, 1, 0);
const _ray = new THREE.Raycaster();

function limb(a, b, th, mat, name, bot) {
  const len = a.distanceTo(b);
  const m = new THREE.Mesh(new THREE.BoxGeometry(th, th, len), mat);
  m.position.copy(a).add(b).multiplyScalar(0.5);
  m.lookAt(b);
  m.castShadow = true; m.name = name; m.userData.bot = bot;
  return m;
}

/** 射线与线段的最近距离（用于命中判定） */
export function raySegmentDistance(o, d, a, b) {
  const vx = b.x - a.x, vy = b.y - a.y, vz = b.z - a.z;
  const wx = o.x - a.x, wy = o.y - a.y, wz = o.z - a.z;
  const B = d.x * vx + d.y * vy + d.z * vz;
  const C = vx * vx + vy * vy + vz * vz;
  const D = d.x * wx + d.y * wy + d.z * wz;
  const E = vx * wx + vy * wy + vz * wz;
  const den = C - B * B;
  let s, t;
  if (den > 1e-6) { s = (B * E - C * D) / den; t = (E - B * D) / den; } else { s = 0; t = C > 1e-6 ? E / C : 0; }
  t = clamp(t, 0, 1); s = B * t - D; if (s < 0) s = 0;
  t = clamp((B * s + E) / C, 0, 1); s = Math.max(0, B * t - D);
  const px = o.x + d.x * s, py = o.y + d.y * s, pz = o.z + d.z * s;
  const qx = a.x + vx * t, qy = a.y + vy * t, qz = a.z + vz * t;
  return { dist: Math.hypot(px - qx, py - qy, pz - qz), t: s };
}

export class Bot {
  constructor(game, { name, round, spawn }) {
    this.game = game;
    this.name = name;
    this.pos = new THREE.Vector3(spawn.x, game.map.groundHeightAt(spawn.x, spawn.z), spawn.z);
    this.vel = new THREE.Vector3(); this.vy = 0;
    this.yaw = Math.PI / 2;
    this.radius = 0.38; this.height = 1.8;
    this.hp = 100; this.dead = false; this.removed = false;
    this.seen = false; this.alerted = false; this.canSee = false;
    this.lastSeen = new THREE.Vector3(); this.lastSeenTime = -99;
    this.acc = clamp(1.45 - round * 0.08, 0.85, 1.45);      // 越小越准
    this.reactFactor = clamp(1.5 - round * 0.08, 0.8, 1.5);
    this.reactT = 0;
    this.burst = 0; this.fireT = 0; this.pauseT = rand(0.2, 0.6);
    this.ammo = 30; this.reloadT = 0;
    this.strafeDir = 1; this.strafeT = 0;
    this.stuckT = 0; this.stuckCount = 0; this.lastCheckPos = this.pos.clone();
    this.avoidT = 0; this.avoidDir = 1;
    this.perceptionT = rand(0, 0.1);
    this.walkPhase = rand(0, 6); this.legSwing = 0; this.gunKick = 0;
    this.speed2D = 0;
    this.spotTime = -99; this.lastFire = -99;
    this.deathT = 0; this.fallDir = -1;

    const lane = pick([-3, -1, 1, 2.5]) + rand(-0.3, 0.3);
    this.wps = [
      [-27, rand(-1, 1)], [-18, lane], [-6, lane], [4, lane], [11, lane],
      [15.5, rand(-4, 4)], [19.5, rand(-3, 3)], [23, rand(-3, 3)], [26, rand(-5, 5)],
    ];
    this.wpIndex = 0; this.tempGoal = null;

    this._a = new THREE.Vector3(); this._b = new THREE.Vector3();
    this.build();
  }

  /* ---------------- 模型 ---------------- */
  build() {
    const g = new THREE.Group();
    g.rotation.order = 'YXZ';
    this.group = g;
    const M = (c, r = 0.85, m = 0) => new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: m });
    const skin = M(0xc9956b), shirt = M(0x8c7b5c), vest = M(0x3b3830), pants = M(0x4a4740);
    const boots = M(0x2a2520), hair = M(0x2b2420), metal = M(0x232323, 0.45, 0.7), wood = M(0x7a4a22, 0.65);
    this.materials = [skin, shirt, vest, pants, boots, hair, metal, wood];
    const B = (w, h, d, mat, name) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
      m.castShadow = true; m.name = name; m.userData.bot = this; return m;
    };
    const makeLeg = (x) => {
      const lg = new THREE.Group(); lg.position.set(x, 0.82, 0);
      const thigh = B(0.17, 0.82, 0.2, pants, 'legs'); thigh.position.y = -0.41; lg.add(thigh);
      const boot = B(0.18, 0.12, 0.28, boots, 'legs'); boot.position.set(0, -0.76, 0.04); lg.add(boot);
      return lg;
    };
    this.legL = makeLeg(-0.11); this.legR = makeLeg(0.11);

    this.torso = new THREE.Group(); this.torso.position.y = 0.82;
    const torso = B(0.46, 0.6, 0.26, shirt, 'body'); torso.position.y = 0.3;
    const vestM = B(0.48, 0.42, 0.32, vest, 'body'); vestM.position.y = 0.3;
    const head = B(0.22, 0.26, 0.24, skin, 'head'); head.position.y = 0.74;
    const hairM = B(0.24, 0.1, 0.26, hair, 'head'); hairM.position.y = 0.9;
    const bandana = B(0.235, 0.05, 0.255, M(0x8a2a2a), 'head'); bandana.position.y = 0.8;
    this.materials.push(bandana.material);
    const armR = limb(new THREE.Vector3(0.27, 0.5, 0), new THREE.Vector3(0.14, 0.36, 0.3), 0.12, shirt, 'body', this);
    const armL = limb(new THREE.Vector3(-0.27, 0.5, 0), new THREE.Vector3(-0.02, 0.4, 0.62), 0.12, shirt, 'body', this);

    // AK47
    this.gun = new THREE.Group(); this.gun.position.set(0.12, 0.38, 0.25);
    const receiver = B(0.06, 0.09, 0.5, metal, 'gun'); this.gun.add(receiver);
    const hg = B(0.06, 0.07, 0.22, wood, 'gun'); hg.position.set(0, -0.005, 0.33); this.gun.add(hg);
    const barrel = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.34, 8), metal);
    barrel.rotation.x = Math.PI / 2; barrel.position.set(0, 0.02, 0.6); barrel.name = 'gun'; barrel.userData.bot = this; barrel.castShadow = true; this.gun.add(barrel);
    const stock = B(0.05, 0.1, 0.28, wood, 'gun'); stock.position.set(0, -0.02, -0.38); this.gun.add(stock);
    const mag = B(0.045, 0.2, 0.09, metal, 'gun'); mag.position.set(0, -0.13, 0.08); mag.rotation.x = 0.35; this.gun.add(mag);
    const grip = B(0.04, 0.1, 0.05, wood, 'gun'); grip.position.set(0, -0.1, -0.06); this.gun.add(grip);
    this.muzzle = new THREE.Object3D(); this.muzzle.position.set(0, 0.02, 0.78); this.gun.add(this.muzzle);

    this.torso.add(torso, vestM, head, hairM, bandana, armR, armL, this.gun);
    g.add(this.legL, this.legR, this.torso);

    // 血条
    const mkSprite = (color, opacity) => {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ color, transparent: true, opacity, depthTest: false, depthWrite: false }));
      s.position.y = 2.1; s.renderOrder = 999; s.raycast = () => {}; s.visible = false; return s;
    };
    this.hpBg = mkSprite(0x000000, 0.55); this.hpBg.scale.set(0.6, 0.07, 1);
    this.hpFg = mkSprite(0xff4040, 1); this.hpFg.scale.set(0.56, 0.04, 1); this.hpFg.center.set(0, 0.5); this.hpFg.position.x = -0.28;
    g.add(this.hpBg, this.hpFg);
    this.game.botsRoot.add(g);
  }

  eye(out) { return out.set(this.pos.x, this.pos.y + 1.58, this.pos.z); }

  /* ---------------- 逻辑 ---------------- */
  update(dt, now) {
    if (this.dead) { this.updateDeath(dt); return; }
    const g = this.game, p = g.player, map = g.map;

    // ---- 感知 ----
    this.perceptionT -= dt;
    if (this.perceptionT <= 0) {
      this.perceptionT = 0.08 + Math.random() * 0.04;
      const dist = this.pos.distanceTo(p.pos);
      let see = false;
      if (!p.dead && dist < 75) {
        this.eye(this._b);
        const dir = this._a.set(p.pos.x, p.pos.y + (p.crouching ? 0.95 : 1.5), p.pos.z).sub(this._b).normalize();
        if (this.seen || Math.abs(angleDiff(this.yaw, Math.atan2(dir.x, dir.z))) < 80 * DEG) {
          _ray.set(this._b, dir); _ray.far = dist + 1;
          const hits = _ray.intersectObjects(map.losMeshes, false);
          see = !hits.length || hits[0].distance > dist - 0.4;
        }
      }
      this.canSee = see;
      if (see) {
        this.lastSeen.copy(p.pos); this.lastSeenTime = now;
        if (!this.seen) { this.seen = true; this.reactT = rand(0.35, 0.75) * this.reactFactor; }
        this.alerted = true;
      }
    }
    const engaged = this.seen && now - this.lastSeenTime < 10 && !p.dead;

    let wx = 0, wz = 0, speed = this.alerted ? 5.0 : 4.2;
    let faceYaw = null;

    if (engaged) {
      const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z;
      const dist = Math.hypot(dx, dz) || 0.001;
      const targetYaw = Math.atan2(dx, dz);
      this.yaw = approachAngle(this.yaw, targetYaw, 8 * dt);
      if (this.canSee && dist < 55) {
        this.strafeT -= dt;
        if (this.strafeT <= 0) { this.strafeT = rand(0.7, 1.6); this.strafeDir = pick([-1, 0, 1, 1, -1]); }
        if (dist > 28) { wx = dx / dist * speed; wz = dz / dist * speed; }
        else { const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw); wx = rx * this.strafeDir * 2.2; wz = rz * this.strafeDir * 2.2; }
        this.updateFiring(dt, now, dist, targetYaw);
      } else {
        const tl = this._a.copy(this.lastSeen).sub(this.pos); tl.y = 0;
        const dl = tl.length();
        if (dl > 1.5) { wx = tl.x / dl * speed; wz = tl.z / dl * speed; }
        else { this.seen = false; }
        this.burst = 0; this.pauseT = 0.35;
      }
    } else {
      let goal = this.tempGoal || this.wps[this.wpIndex];
      let dx = goal[0] - this.pos.x, dz = goal[1] - this.pos.z;
      let dl = Math.hypot(dx, dz);
      if (dl < 1.4) {
        if (this.tempGoal) this.tempGoal = null;
        else if (this.wpIndex < this.wps.length - 1) this.wpIndex++;
        else this.wps[this.wpIndex] = [p.pos.x, p.pos.z];
        goal = this.tempGoal || this.wps[this.wpIndex];
        dx = goal[0] - this.pos.x; dz = goal[1] - this.pos.z; dl = Math.hypot(dx, dz);
      }
      if (dl > 0.01) { wx = dx / dl * speed; wz = dz / dl * speed; }
      this.burst = 0;
    }

    // 绕障：卡住时横向移动
    if (this.avoidT > 0) {
      this.avoidT -= dt;
      const ax = -wz, az = wx, al = Math.hypot(ax, az) || 1;
      wx = ax / al * speed * 0.9 * this.avoidDir; wz = az / al * speed * 0.9 * this.avoidDir;
    }

    // ---- 移动 ----
    this.vel.x = damp(this.vel.x, wx, 9, dt);
    this.vel.z = damp(this.vel.z, wz, 9, dt);
    this.pos.x += this.vel.x * dt; this.pos.z += this.vel.z * dt;
    collideXZ(this.pos, this.radius, this.pos.y, this.height, map.colliders);
    collideXZ(this.pos, this.radius, this.pos.y, this.height, map.botBlockers);
    for (const o of g.bots) {
      if (o === this || o.dead) continue;
      const dx = this.pos.x - o.pos.x, dz = this.pos.z - o.pos.z, d2 = dx * dx + dz * dz;
      if (d2 < 1.0 && d2 > 1e-6) { const d = Math.sqrt(d2), push = (1.0 - d) * 0.5; this.pos.x += dx / d * push; this.pos.z += dz / d * push; }
    }
    const ground = map.groundHeightAt(this.pos.x, this.pos.z);
    if (this.pos.y > ground + 0.02) {
      this.vy -= 16 * dt; this.pos.y += this.vy * dt;
      if (this.pos.y <= ground) { this.pos.y = ground; this.vy = 0; }
    } else { this.pos.y = ground; this.vy = 0; }

    // ---- 卡住检测 ----
    this.stuckT += dt;
    if (this.stuckT > 0.8) {
      const moved = this.pos.distanceTo(this.lastCheckPos);
      this.lastCheckPos.copy(this.pos); this.stuckT = 0;
      if (Math.hypot(wx, wz) > 0.5 && moved < 0.25) {
        this.stuckCount++;
        this.avoidT = 0.6; this.avoidDir = Math.random() < 0.5 ? -1 : 1;
        if (this.stuckCount >= 3) {
          this.stuckCount = 0; this.seen = false; this.tempGoal = null;
          let best = 0, bd = Infinity;
          this.wps.forEach((w, i) => { const d = Math.hypot(w[0] - this.pos.x, w[1] - this.pos.z); if (d < bd) { bd = d; best = i; } });
          this.wpIndex = Math.min(best + 1, this.wps.length - 1);
        }
      } else this.stuckCount = Math.max(0, this.stuckCount - 1);
    }

    // ---- 朝向与动画 ----
    if (!engaged && Math.hypot(wx, wz) > 0.3) this.yaw = approachAngle(this.yaw, Math.atan2(wx, wz), 6 * dt);
    this.speed2D = Math.hypot(this.vel.x, this.vel.z);
    const moving = this.speed2D > 0.6;
    if (moving) this.walkPhase += dt * this.speed2D * 2.2;
    this.legSwing = damp(this.legSwing, moving ? 0.75 : 0, 10, dt);
    const s = Math.sin(this.walkPhase) * this.legSwing;
    this.legL.rotation.x = s; this.legR.rotation.x = -s;
    this.torso.position.y = 0.82 + (moving ? Math.abs(Math.cos(this.walkPhase)) * 0.03 : 0);
    this.torso.rotation.x = damp(this.torso.rotation.x, moving ? 0.08 : 0, 6, dt);
    this.gunKick = damp(this.gunKick, 0, 14, dt);
    this.gun.position.z = 0.25 - this.gunKick * 0.06;
    this.gun.rotation.x = this.gunKick * 0.08;
    if (this.reloadT > 0) { this.gun.rotation.z = 0.5; } else this.gun.rotation.z = damp(this.gun.rotation.z, 0, 8, dt);

    const showBar = this.hp < 100 && this.hp > 0;
    this.hpBg.visible = this.hpFg.visible = showBar;
    if (showBar) this.hpFg.scale.x = 0.56 * Math.max(0, this.hp) / 100;

    this.group.position.copy(this.pos);
    this.group.rotation.y = this.yaw;
  }

  updateFiring(dt, now, dist, targetYaw) {
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) this.ammo = 30; return; }
    if (this.reactT > 0) { this.reactT -= dt; return; }
    if (Math.abs(angleDiff(this.yaw, targetYaw)) > 8 * DEG) return;
    if (this.burst > 0) {
      this.fireT -= dt;
      if (this.fireT <= 0) {
        this.shoot(now, dist);
        this.burst--; this.fireT = 0.1;
        if (this.burst === 0) this.pauseT = rand(0.5, 1.2);
      }
    } else {
      this.pauseT -= dt;
      if (this.pauseT <= 0) { this.burst = randInt(3, 6); this.fireT = 0; }
    }
  }

  shoot(now, dist) {
    if (this.ammo <= 0) { this.reloadT = 2.5; this.burst = 0; return; }
    this.ammo--; this.lastFire = now; this.gunKick = 1;
    const g = this.game, p = g.player;
    const muzzle = this.muzzle.getWorldPosition(new THREE.Vector3());
    const target = new THREE.Vector3(p.pos.x, p.pos.y + (p.crouching ? 0.75 : 1.1), p.pos.z);
    const err = (0.035 * dist + 0.45) * this.acc * (this.speed2D > 1 ? 1.5 : 1) * (p.speed2D > 3 ? 1.35 : 1) * (p.crouching ? 0.85 : 1);
    const dir = target.clone().sub(muzzle);
    const d = dir.length(); dir.normalize();
    const right = new THREE.Vector3().crossVectors(dir, UP).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir);
    const r = Math.sqrt(Math.random()) * err, a = rand(0, Math.PI * 2);
    dir.addScaledVector(right, Math.cos(a) * r / d).addScaledVector(up, Math.sin(a) * r / d).normalize();

    _ray.set(muzzle, dir); _ray.far = d + 40;
    const wall = _ray.intersectObjects(g.map.losMeshes, false);
    const wallDist = wall.length ? wall[0].distance : Infinity;
    const a0 = new THREE.Vector3(p.pos.x, p.pos.y + 0.2, p.pos.z);
    const b0 = new THREE.Vector3(p.pos.x, p.pos.y + (p.crouching ? 1.0 : 1.55), p.pos.z);
    const near = raySegmentDistance(muzzle, dir, a0, b0);
    let endPoint, hit = false;
    if (near.t > 0 && near.t < wallDist && near.dist < 0.36) { hit = true; endPoint = muzzle.clone().addScaledVector(dir, near.t); }
    else if (wall.length) endPoint = wall[0].point.clone();
    else endPoint = muzzle.clone().addScaledVector(dir, 80);

    g.effects.tracer(muzzle, endPoint, 0xffd090);
    g.effects.muzzleFlash(muzzle);

    // 空间音效
    const cam = p.camera;
    const rel = muzzle.clone().sub(cam.position);
    const camDist = rel.length();
    const rightCam = new THREE.Vector3(1, 0, 0).applyQuaternion(cam.quaternion);
    const pan = clamp(rel.normalize().dot(rightCam), -1, 1);
    g.sfx.enemyShot(camDist, pan);

    if (hit) p.takeDamage(rand(30, 36), false, this.pos);
    else {
      if (wall.length) {
        const n = wall[0].face.normal.clone().transformDirection(wall[0].object.matrixWorld);
        g.effects.impact(wall[0].point, n);
      }
      if (near.dist < 1.6 && near.t > 0 && near.t < d + 6) g.sfx.whiz(pan);
    }
    g.onBotFired(this);
  }

  hear(pos) {
    if (this.dead) return;
    this.alerted = true;
  }

  takeDamage(dmg, part, point, dir) {
    if (this.dead) return false;
    const now = this.game.time;
    this.hp -= dmg;
    this.seen = true; this.alerted = true;
    this.lastSeen.copy(this.game.player.pos); this.lastSeenTime = now;
    this.reactT = Math.max(this.reactT, 0.15);
    this.game.effects.bloodHit(point, dir);
    if (this.hp <= 0) { this.hp = 0; this.die(part === 'head'); return true; }
    return false;
  }

  die(headshot) {
    this.dead = true; this.deathT = 0; this.seen = false; this.canSee = false;
    this.hpBg.visible = this.hpFg.visible = false;
    this.fallDir = Math.random() < 0.75 ? -1 : 1;
    this.game.botsRoot.remove(this.group);
    this.game.scene.add(this.group);
    for (const o of this.game.bots) if (o !== this && !o.dead && o.pos.distanceTo(this.pos) < 25) o.hear(this.pos);
  }

  updateDeath(dt) {
    this.deathT += dt;
    const t = Math.min(1, this.deathT / 0.6), e = 1 - (1 - t) * (1 - t);
    this.group.rotation.x = this.fallDir * (Math.PI / 2) * e * 0.97;
    this.group.position.y = this.pos.y + e * 0.12;
    this.legL.rotation.x = damp(this.legL.rotation.x, 0.25, 5, dt);
    this.legR.rotation.x = damp(this.legR.rotation.x, -0.1, 5, dt);
    this.torso.rotation.x = damp(this.torso.rotation.x, 0, 5, dt);
    if (this.deathT > 6) {
      const o = clamp(1 - (this.deathT - 6), 0, 1);
      for (const m of this.materials) { m.transparent = true; m.opacity = o; }
      if (this.deathT > 7) { this.game.scene.remove(this.group); this.removed = true; }
    }
  }

  dispose() {
    this.game.scene.remove(this.group);
    this.game.botsRoot.remove(this.group);
    this.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
    for (const m of this.materials) m.dispose();
    this.hpBg.material.dispose(); this.hpFg.material.dispose();
  }
}
