import * as THREE from 'three';
import { buildMap } from './map.js';
import { Player } from './player.js';
import { Weapon } from './weapon.js';
import { Bot, BOT_NAMES } from './bots.js';
import { Effects } from './effects.js';
import { SFX } from './audio.js';
import { HUD } from './hud.js';
import { rand, clamp, makeTexture } from './util.js';

const MAX_ROUNDS = 8;

class Game {
  constructor() {
    this.canvas = document.getElementById('c');
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(window.innerWidth, window.innerHeight);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.1;
    this.renderer.autoClear = false;

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(0xd9c9a3, 80, 200);
    this.camera = new THREE.PerspectiveCamera(74, window.innerWidth / window.innerHeight, 0.05, 700);

    this.setupLights();
    this.setupSky();

    this.map = buildMap(this.scene);
    this.effects = new Effects(this.scene);
    this.botsRoot = new THREE.Group(); this.scene.add(this.botsRoot);
    this.sfx = new SFX();
    this.player = new Player(this);
    this.weapon = new Weapon(this);
    this.hud = new HUD(this);

    this.bots = [];
    this.state = 'menu';
    this.maxRounds = MAX_ROUNDS;
    this.round = 0; this.spawnQueue = 0; this.spawnTimer = 0;
    this.roundEndTimer = 0; this.deathTimer = 0; this.losTimer = 0;
    this.time = 0; this.menuT = 0;
    this.raycaster = new THREE.Raycaster(); this.raycaster.far = 500;
    this.stats = this.freshStats();

    window.addEventListener('resize', () => this.onResize());
    document.addEventListener('pointerlockchange', () => this.onPointerLockChange());
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    this.bindUI();
    this.hud.setScreen('start');
    this.lastT = performance.now();
    requestAnimationFrame((t) => this.loop(t));
  }

  freshStats() { return { kills: 0, headshots: 0, shots: 0, hits: 0, startTime: 0 }; }

  /* ===================== 场景基础 ===================== */
  setupLights() {
    this.scene.add(new THREE.HemisphereLight(0xcfe3ff, 0x9c8660, 1.0));
    this.scene.add(new THREE.AmbientLight(0xffffff, 0.25));
    const sun = new THREE.DirectionalLight(0xfff1d6, 2.6);
    sun.position.set(28, 48, 30);
    sun.target.position.set(0, 0, 0);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    const sc = sun.shadow.camera;
    sc.left = -48; sc.right = 48; sc.top = 48; sc.bottom = -48; sc.near = 1; sc.far = 160;
    sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03;
    this.scene.add(sun); this.scene.add(sun.target);
  }

  setupSky() {
    const tex = makeTexture(4, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#4a8fd6');
      g.addColorStop(0.35, '#8fbfe8');
      g.addColorStop(0.5, '#cfdfee');
      g.addColorStop(0.56, '#e6dcc3');
      g.addColorStop(1, '#d9c9a3');
      c.fillStyle = g; c.fillRect(0, 0, w, h);
    });
    const sky = new THREE.Mesh(new THREE.SphereGeometry(500, 24, 16),
      new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, fog: false, depthWrite: false }));
    sky.name = 'sky';
    this.scene.add(sky);
    // 远处沙丘剪影
    const duneMat = new THREE.MeshStandardMaterial({ color: 0xcdb68a, roughness: 1 });
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2 + rand(-0.2, 0.2);
      const d = new THREE.Mesh(new THREE.SphereGeometry(rand(20, 40), 12, 8), duneMat);
      d.position.set(Math.cos(a) * rand(150, 220), rand(-22, -10), Math.sin(a) * rand(150, 220));
      d.scale.y = 0.35; this.scene.add(d);
    }
  }

  onResize() {
    const w = window.innerWidth, h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    this.weapon.camera.aspect = w / h; this.weapon.camera.updateProjectionMatrix();
  }

  /* ===================== UI 绑定 ===================== */
  bindUI() {
    const $ = (id) => document.getElementById(id);
    const sens = $('sens'), sens2 = $('sens2'), sv = $('sensVal'), sv2 = $('sensVal2');
    const setSens = (v) => { this.player.sensitivity = parseFloat(v); sens.value = v; sens2.value = v; sv.textContent = parseFloat(v).toFixed(1); sv2.textContent = parseFloat(v).toFixed(1); };
    sens.addEventListener('input', () => setSens(sens.value));
    sens2.addEventListener('input', () => setSens(sens2.value));

    const requestLock = () => {
      const p = this.canvas.requestPointerLock();
      if (p && p.catch) p.catch(() => { $('lockHint').textContent = '鼠标锁定失败，请再次点击“继续”'; });
    };
    $('btnStart').addEventListener('click', () => { this.sfx.init(); this.sfx.click(); this.startGame(); requestLock(); });
    $('btnResume').addEventListener('click', () => { $('lockHint').textContent = ''; requestLock(); });
    $('btnRestart').addEventListener('click', () => { this.sfx.click(); this.startGame(); requestLock(); });
    $('btnAgain').addEventListener('click', () => { this.sfx.click(); this.startGame(); requestLock(); });
    this.canvas.addEventListener('click', () => {
      if (this.state === 'playing' && document.pointerLockElement !== this.canvas) requestLock();
    });
  }

  onPointerLockChange() {
    const locked = document.pointerLockElement === this.canvas;
    if (locked) {
      if (this.state === 'paused') { this.state = 'playing'; this.hud.setScreen(null); }
    } else if (this.state === 'playing' || this.state === 'roundEnd') {
      this.state = 'paused';
      this.weapon.trigger = false;
      this.player.keys = {};
      this.hud.setScreen('pause');
    }
  }

  /* ===================== 流程 ===================== */
  startGame() {
    for (const b of this.bots) b.dispose();
    this.bots = []; this.spawnQueue = 0;
    this.effects.reset();
    this.stats = this.freshStats();
    this.stats.startTime = this.time;
    this.round = 0; this.roundEndTimer = 0; this.deathTimer = 0;
    this.player.reset();
    this.weapon.reset();
    this.hud.setScreen(null);
    this.state = 'playing';
    this.nextRound();
  }

  nextRound() {
    this.round++;
    this.spawnQueue = Math.min(2 + this.round, 8);
    this.spawnTimer = 1.0;
    if (this.round > 1) {
      this.player.hp = Math.min(100, this.player.hp + 30);
      this.player.armor = 100;
      this.weapon.reserve = Math.max(this.weapon.reserve, 90);
      if (!this.weapon.reloading && this.weapon.ammo < 30) this.weapon.startReload();
    }
    this.hud.showBanner(`第 ${this.round} 回合`, `T 来袭 × ${this.spawnQueue}`, '', 2.4);
    this.sfx.roundStart();
  }

  spawnBot() {
    const s = this.map.tSpawns[Math.floor(rand(0, this.map.tSpawns.length))];
    const used = this.bots.filter((b) => !b.dead).length;
    const bot = new Bot(this, { name: `${BOT_NAMES[(this.round + used) % BOT_NAMES.length]}-${used + 1}`, round: this.round, spawn: s });
    this.bots.push(bot);
  }

  onBotFired(bot) { for (const b of this.bots) if (b !== bot && b.pos.distanceTo(bot.pos) < 30) b.hear(bot.pos); }
  onPlayerFired() { for (const b of this.bots) if (b.pos.distanceTo(this.player.pos) < 70) b.hear(this.player.pos); }

  playerShoot(origin, dir) {
    this.raycaster.set(origin, dir);
    const hits = this.raycaster.intersectObjects([this.map.root, this.botsRoot], true);
    const hit = hits.find((h) => h.object.visible && h.object.type === 'Mesh' && h.distance > 0.05);
    if (!hit) return { point: origin.clone().addScaledVector(dir, 200) };
    const bot = hit.object.userData.bot;
    if (bot && !bot.dead) {
      const part = hit.object.name;
      if (part === 'gun') {
        this.effects.impact(hit.point, dir.clone().negate());
        return { point: hit.point };
      }
      const dmg = part === 'head' ? 132 : part === 'legs' ? 24 : 33;
      this.stats.hits++;
      const killed = bot.takeDamage(dmg, part, hit.point, dir);
      if (part === 'head') this.sfx.headshot(); else this.sfx.hit();
      this.hud.hitmarker(killed, part === 'head');
      if (killed) this.onBotKilled(bot, part === 'head');
      return { point: hit.point };
    }
    const n = hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : dir.clone().negate();
    this.effects.impact(hit.point, n);
    return { point: hit.point };
  }

  onBotKilled(bot, headshot) {
    this.stats.kills++;
    if (headshot) this.stats.headshots++;
    this.hud.killfeed(true, bot.name, headshot);
    this.sfx.kill();
    this.checkRoundEnd();
  }

  checkRoundEnd() {
    if (this.state !== 'playing') return;
    if (this.spawnQueue > 0) return;
    if (this.bots.some((b) => !b.dead)) return;
    if (this.round >= this.maxRounds) {
      this.state = 'victory';
      this.sfx.victory();
      this.hud.showBanner('任务完成', 'A 点守住了', 'win', 3);
      setTimeout(() => { if (this.state === 'victory') { document.exitPointerLock(); this.hud.showEnd(true); this.state = 'ended'; } }, 2600);
      return;
    }
    this.state = 'roundEnd';
    this.roundEndTimer = 3.6;
    this.sfx.roundWin();
    this.hud.showBanner('回合胜利', `准备第 ${this.round + 1} 回合 · 补充弹药`, 'win', 3);
  }

  onPlayerDead() {
    this.state = 'dead';
    this.deathTimer = 0;
    this.weapon.trigger = false;
    this.sfx.death();
    this.hud.killfeed(false, this.nearestBotName(), false);
  }

  nearestBotName() {
    let best = null, bd = Infinity;
    for (const b of this.bots) { if (b.dead) continue; const d = b.pos.distanceTo(this.player.pos); if (d < bd) { bd = d; best = b; } }
    return best ? best.name : 'T';
  }

  /* ===================== 循环 ===================== */
  loop(t) {
    requestAnimationFrame((tt) => this.loop(tt));
    const dt = Math.min(0.05, (t - this.lastT) / 1000);
    this.lastT = t;
    this.time += dt;
    this.update(dt);
    this.render();
  }

  update(dt) {
    switch (this.state) {
      case 'menu': {
        this.menuT += dt;
        const a = this.menuT * 0.08;
        this.camera.position.set(10 + Math.cos(a) * 14, 6.5 + Math.sin(this.menuT * 0.3) * 0.4, Math.sin(a) * 14);
        this.camera.lookAt(4, 1.2, 0);
        this.effects.update(dt);
        break;
      }
      case 'paused': case 'ended': break;
      default: {
        this.player.update(dt);
        this.weapon.update(dt);
        for (const b of this.bots) b.update(dt, this.time);
        if (this.bots.some((b) => b.removed)) this.bots = this.bots.filter((b) => !b.removed);

        if (this.state === 'playing') {
          if (this.spawnQueue > 0) {
            this.spawnTimer -= dt;
            if (this.spawnTimer <= 0) { this.spawnBot(); this.spawnQueue--; this.spawnTimer = rand(0.9, 1.6); }
          }
          this.updateSpotting(dt);
          if (this.spawnQueue === 0 && !this.bots.some((b) => !b.dead)) this.checkRoundEnd();
        } else if (this.state === 'roundEnd') {
          this.roundEndTimer -= dt;
          if (this.roundEndTimer <= 0) { this.state = 'playing'; this.nextRound(); }
        } else if (this.state === 'dead') {
          this.deathTimer += dt;
          if (this.deathTimer > 1.8) {
            document.exitPointerLock();
            this.hud.showEnd(false);
            this.state = 'ended';
          }
        }
        this.effects.update(dt);
        this.hud.update(dt);
      }
    }
  }

  updateSpotting(dt) {
    this.losTimer -= dt;
    if (this.losTimer > 0) return;
    this.losTimer = 0.1;
    const p = this.player;
    const fwd = p.forwardDir;
    const eye = p.eyePos;
    const v = new THREE.Vector3();
    for (const b of this.bots) {
      if (b.dead) continue;
      if (this.time - b.lastFire < 1.5) { b.spotTime = this.time; continue; }
      b.eye(v).sub(eye);
      const d = v.length();
      if (d > 80) continue;
      v.divideScalar(d);
      if (v.dot(fwd) < 0.42) continue;  // ~65° 半角
      this.raycaster.set(eye, v); this.raycaster.far = d;
      const hits = this.raycaster.intersectObjects(this.map.losMeshes, false);
      if (!hits.length || hits[0].distance > d - 0.5) b.spotTime = this.time;
    }
  }

  render() {
    this.renderer.clear();
    this.renderer.render(this.scene, this.camera);
    if (this.state !== 'menu' && this.state !== 'ended') {
      this.renderer.clearDepth();
      this.renderer.render(this.weapon.scene, this.weapon.camera);
    }
  }
}

const game = new Game();
window.__game = game; // 调试/测试用
