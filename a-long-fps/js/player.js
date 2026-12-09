import * as THREE from 'three';
import { clamp, damp, DEG, rand, smoothstep } from './util.js';
import { collideXZ } from './map.js';

const _fwd = new THREE.Vector3(), _right = new THREE.Vector3();

export class Player {
  constructor(game) {
    this.game = game;
    this.camera = game.camera;
    this.camera.rotation.order = 'YXZ';
    this.pos = new THREE.Vector3();
    this.vel = new THREE.Vector3();
    this.vy = 0; this.onGround = true;
    this.yaw = 0; this.pitch = 0;
    this.recoilPitch = 0; this.recoilYaw = 0; this.flinch = 0; this.roll = 0;
    this.hp = 100; this.armor = 100;
    this.radius = 0.35; this.height = 1.8;
    this.crouching = false; this.crouchT = 0; this.eyeH = 1.62;
    this.keys = {};
    this.bobPhase = 0; this.stepDist = 0; this.speed2D = 0; this.jumpBuffer = 0;
    this.sensitivity = 1;
    this.dead = false; this.deathT = 0;
    this.mouseDX = 0; this.mouseDY = 0;
    this.bindInput();
  }

  reset() {
    const s = this.game.map.playerSpawn;
    this.pos.set(s.x, this.game.map.groundHeightAt(s.x, s.z), s.z);
    this.vel.set(0, 0, 0); this.vy = 0; this.onGround = true;
    this.yaw = s.yaw; this.pitch = 0;
    this.recoilPitch = this.recoilYaw = this.flinch = this.roll = 0;
    this.hp = 100; this.armor = 100;
    this.dead = false; this.deathT = 0; this.crouchT = 0; this.crouching = false;
    this.keys = {}; this.stepDist = 0;
    this.camera.rotation.set(0, this.yaw, 0);
  }

  bindInput() {
    const canvas = this.game.canvas;
    document.addEventListener('keydown', (e) => {
      if (['Space', 'ControlLeft', 'ControlRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'KeyC', 'KeyR'].includes(e.code)) e.preventDefault();
      if (e.repeat) return;
      this.keys[e.code] = true;
      if (e.code === 'Space') this.jumpBuffer = 0.15;
      if (e.code === 'KeyR' && this.game.state === 'playing') this.game.weapon.startReload();
      if (e.code === 'Escape' && document.pointerLockElement) document.exitPointerLock();
    });
    document.addEventListener('keyup', (e) => { this.keys[e.code] = false; });
    window.addEventListener('blur', () => { this.keys = {}; this.game.weapon.trigger = false; });
    document.addEventListener('mousemove', (e) => {
      if (document.pointerLockElement !== canvas) return;
      if (this.game.state !== 'playing' && this.game.state !== 'roundEnd') return;
      const s = 0.0021 * this.sensitivity * (this.crouching ? 0.85 : 1);
      this.yaw -= e.movementX * s;
      this.pitch = clamp(this.pitch - e.movementY * s, -88 * DEG, 88 * DEG);
      this.mouseDX += e.movementX; this.mouseDY += e.movementY;
    });
    document.addEventListener('mousedown', (e) => {
      if (e.button !== 0) return;
      if (document.pointerLockElement !== canvas) return;
      if (this.game.state !== 'playing') return;
      this.game.weapon.trigger = true;
    });
    document.addEventListener('mouseup', (e) => { if (e.button === 0) this.game.weapon.trigger = false; });
  }

  addRecoil(pitch, yaw) { this.recoilPitch += pitch; this.recoilYaw += yaw; }

  get eyePos() { return this.camera.position; }
  get forwardDir() { return new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion); }
  get rightDir() { return new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion); }
  get upDir() { return new THREE.Vector3(0, 1, 0).applyQuaternion(this.camera.quaternion); }

  update(dt) {
    const map = this.game.map;
    if (this.dead) {
      this.deathT += dt;
      const k = smoothstep(0, 1.1, this.deathT);
      const eye = 1.62 - k * 1.25;
      this.roll = k * 0.45;
      this.camera.position.set(this.pos.x, this.pos.y + eye, this.pos.z);
      this.camera.rotation.set(this.pitch - k * 0.15, this.yaw, this.roll);
      this.camera.updateMatrixWorld();
      return;
    }

    const k = this.keys;
    const fwdIn = (k.KeyW ? 1 : 0) - (k.KeyS ? 1 : 0);
    const strafeIn = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    const wantCrouch = !!(k.ControlLeft || k.ControlRight || k.KeyC);
    this.crouching = wantCrouch;
    this.crouchT = damp(this.crouchT, wantCrouch ? 1 : 0, 12, dt);
    const walk = !!k.ShiftLeft;
    const maxSpeed = wantCrouch ? 2.3 : walk ? 2.7 : 5.4;

    _fwd.set(-Math.sin(this.yaw), 0, -Math.cos(this.yaw));
    _right.set(Math.cos(this.yaw), 0, -Math.sin(this.yaw));
    let wx = _fwd.x * fwdIn + _right.x * strafeIn;
    let wz = _fwd.z * fwdIn + _right.z * strafeIn;
    const wl = Math.hypot(wx, wz);
    if (wl > 0) { wx = wx / wl * maxSpeed; wz = wz / wl * maxSpeed; }

    const accel = this.onGround ? 12 : 2;
    this.vel.x = damp(this.vel.x, wx, accel, dt);
    this.vel.z = damp(this.vel.z, wz, accel, dt);

    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    collideXZ(this.pos, this.radius, this.pos.y, this.height, map.colliders);

    // 垂直
    const ground = map.groundHeightAt(this.pos.x, this.pos.z);
    if (this.onGround) {
      if (ground < this.pos.y - 0.05) { this.onGround = false; this.vy = 0; }
      else this.pos.y = ground;
    }
    if (!this.onGround) {
      this.vy -= 16 * dt;
      this.pos.y += this.vy * dt;
      if (this.pos.y <= ground && this.vy <= 0) {
        this.pos.y = ground; this.vy = 0; this.onGround = true;
        this.game.sfx.land();
      }
    }
    this.jumpBuffer = Math.max(0, this.jumpBuffer - dt);
    if (this.onGround && (this.jumpBuffer > 0 || k.Space)) { this.vy = 6.2; this.onGround = false; this.jumpBuffer = 0; }

    // 脚步
    this.speed2D = Math.hypot(this.vel.x, this.vel.z);
    if (this.onGround && this.speed2D > 0.8) {
      this.bobPhase += dt * this.speed2D * 1.9;
      this.stepDist += this.speed2D * dt;
      if (this.stepDist > 2.4) { this.stepDist = 0; if (!walk) this.game.sfx.footstep(false); }
    } else this.stepDist = Math.min(this.stepDist, 1.8);

    // 摄像机
    const eye = 1.62 - this.crouchT * 0.48;
    const bobAmp = this.onGround ? clamp(this.speed2D / 5.4, 0, 1) : 0;
    const bobX = Math.cos(this.bobPhase) * 0.018 * bobAmp;
    const bobY = Math.abs(Math.sin(this.bobPhase)) * 0.028 * bobAmp;
    this.recoilPitch = damp(this.recoilPitch, 0, 9, dt);
    this.recoilYaw = damp(this.recoilYaw, 0, 9, dt);
    this.flinch = damp(this.flinch, 0, 10, dt);
    const targetRoll = -strafeIn * 0.5 * DEG * clamp(this.speed2D / 5.4, 0, 1);
    this.roll = damp(this.roll, targetRoll, 8, dt);
    this.camera.position.set(this.pos.x + bobX * Math.cos(this.yaw), this.pos.y + eye + bobY, this.pos.z - bobX * Math.sin(this.yaw));
    this.camera.rotation.set(this.pitch + this.recoilPitch + this.flinch, this.yaw + this.recoilYaw, this.roll);
    this.camera.updateMatrixWorld();
  }

  takeDamage(dmg, headshot, fromPos) {
    if (this.dead) return;
    let hpLoss = dmg;
    if (this.armor > 0) { hpLoss = dmg * 0.6; this.armor = Math.max(0, this.armor - dmg * 0.5); }
    this.hp -= hpLoss;
    this.flinch += rand(0.6, 1.4) * DEG;
    this.game.hud.damageFlash(fromPos);
    this.game.sfx.damage();
    if (this.hp <= 0) { this.hp = 0; this.dead = true; this.game.onPlayerDead(); }
  }
}
