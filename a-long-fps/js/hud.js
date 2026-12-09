import { clamp } from './util.js';

const $ = (id) => document.getElementById(id);

export class HUD {
  constructor(game) {
    this.game = game;
    this.hud = $('hud');
    this.hpEl = $('hp'); this.armorEl = $('armor'); this.hpBox = $('hpBox'); this.armorBox = $('armorBox');
    this.ammoMag = $('ammoMag'); this.ammoReserve = $('ammoReserve'); this.ammoBox = $('ammo'); this.reloadHint = $('reloadHint');
    this.roundNum = $('roundNum'); this.enemiesLeft = $('enemiesLeft'); this.killCount = $('killCount');
    this.killfeedEl = $('killfeed');
    this.banner = $('banner'); this.bannerTitle = $('bannerTitle'); this.bannerSub = $('bannerSub');
    this.hitmarkerEl = $('hitmarker');
    this.crosshair = $('crosshair');
    this.vignette = $('damageVignette'); this.dmgDir = $('dmgDir');
    this.radar = $('radar'); this.rctx = this.radar.getContext('2d');
    this.screens = { start: $('startScreen'), pause: $('pauseScreen'), dead: $('deathScreen') };
    this.flash = 0; this.dirT = 0; this.dirAngle = 0; this.bannerT = 0; this.hmT = 0;
    this.radarBg = this.buildRadarBg(game.map.radar);
  }

  setScreen(name) {
    for (const k in this.screens) this.screens[k].classList.toggle('hidden', k !== name);
    this.hud.classList.toggle('hidden', name === 'start');
  }

  buildRadarBg(r) {
    const c = document.createElement('canvas'); c.width = 220; c.height = 90;
    const ctx = c.getContext('2d');
    const W = c.width, H = c.height;
    const sx = W / (r.maxX - r.minX), sz = H / (r.maxZ - r.minZ);
    const rect = (x, z, w, d) => [(x - r.minX) * sx, (z - r.minZ) * sz, w * sx, d * sz];
    ctx.fillStyle = 'rgba(6,9,6,0.8)'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#2a3428'; for (const f of r.floors) ctx.fillRect(...rect(...f));
    ctx.fillStyle = '#3a4636'; ctx.fillRect(...rect(...r.ramp)); ctx.fillRect(...rect(...r.platform));
    ctx.fillStyle = '#161c16'; ctx.fillRect(...rect(...r.pit));
    ctx.fillStyle = '#5b6450'; for (const l of r.lows) ctx.fillRect(...rect(...l));
    ctx.fillStyle = '#98a18c'; for (const w of r.walls) ctx.fillRect(...rect(...w));
    ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(0.5, 0.5, W - 1, H - 1);
    // 标注
    ctx.fillStyle = 'rgba(255,255,255,0.45)'; ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'center';
    ctx.fillText('T', ...rect(-34, 4.5, 3, 0).slice(0, 2));
    ctx.fillText('A', ...rect(27, 9, 3, 0).slice(0, 2));
    ctx.fillText('LONG', ...rect(-13, -7.5, 3, 0).slice(0, 2));
    return c;
  }

  drawRadar(player, bots, now) {
    const ctx = this.rctx, r = this.game.map.radar;
    ctx.clearRect(0, 0, 220, 90);
    ctx.drawImage(this.radarBg, 0, 0);
    const sx = 220 / (r.maxX - r.minX), sz = 90 / (r.maxZ - r.minZ);
    const px = (player.pos.x - r.minX) * sx, pz = (player.pos.z - r.minZ) * sz;
    const f = player.forwardDir;
    const ang = Math.atan2(f.x, -f.z);
    // 视野扇形
    ctx.fillStyle = 'rgba(61,255,90,0.09)';
    ctx.beginPath(); ctx.moveTo(px, pz); ctx.arc(px, pz, 42, ang - Math.PI / 2 - 0.7, ang - Math.PI / 2 + 0.7); ctx.closePath(); ctx.fill();
    // 敌人
    for (const b of bots) {
      if (b.dead) continue;
      const age = now - b.spotTime;
      if (age > 1.6) continue;
      const a = 1 - age / 1.6;
      ctx.fillStyle = `rgba(255,70,50,${0.35 + 0.65 * a})`;
      ctx.beginPath(); ctx.arc((b.pos.x - r.minX) * sx, (b.pos.z - r.minZ) * sz, 3, 0, Math.PI * 2); ctx.fill();
    }
    // 玩家箭头
    ctx.save(); ctx.translate(px, pz); ctx.rotate(ang);
    ctx.fillStyle = '#3dff5a'; ctx.strokeStyle = 'rgba(0,0,0,0.8)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(0, -6); ctx.lineTo(4.5, 5); ctx.lineTo(0, 2.5); ctx.lineTo(-4.5, 5); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  showBanner(title, sub, cls = '', duration = 2.6) {
    this.bannerTitle.textContent = title;
    this.bannerSub.textContent = sub || '';
    this.banner.className = 'show ' + cls;
    this.bannerT = duration;
  }

  hitmarker(kill, headshot) {
    const el = this.hitmarkerEl;
    el.classList.remove('show', 'kill');
    void el.offsetWidth;
    el.classList.add('show');
    if (kill) el.classList.add('kill');
    this.hmT = 0.3;
  }

  killfeed(playerKills, victim, headshot) {
    const div = document.createElement('div');
    div.className = 'kf' + (playerKills ? '' : ' byEnemy');
    div.innerHTML = playerKills
      ? `<span class="ct">你</span><span class="w">M4A4</span>${headshot ? '<span class="hs">☠ 爆头</span>' : ''}<span class="t">${victim}</span>`
      : `<span class="t">${victim}</span><span class="w">AK47</span><span class="ct">你</span>`;
    this.killfeedEl.appendChild(div);
    while (this.killfeedEl.children.length > 6) this.killfeedEl.firstChild.remove();
    setTimeout(() => div.classList.add('out'), 3800);
    setTimeout(() => div.remove(), 4500);
  }

  damageFlash(fromPos) {
    this.flash = 1;
    if (fromPos) {
      const cam = this.game.player.camera;
      const v = fromPos.clone().sub(cam.position);
      const q = cam.quaternion.clone().invert();
      v.applyQuaternion(q);
      this.dirAngle = Math.atan2(v.x, -v.z);
      this.dirT = 1;
    }
  }

  showEnd(win) {
    const g = this.game, s = g.stats;
    $('endTitle').textContent = win ? '任务完成' : '你阵亡了';
    $('endSub').textContent = win ? 'MISSION ACCOMPLISHED · A 点守住了' : 'MISSION FAILED';
    $('deathScreen').classList.toggle('win', win);
    $('stRound').textContent = win ? g.maxRounds : g.round;
    $('stKills').textContent = s.kills;
    $('stHs').textContent = s.headshots;
    $('stAcc').textContent = (s.shots ? Math.round(s.hits / s.shots * 100) : 0) + '%';
    const t = Math.floor(g.time - s.startTime);
    $('stTime').textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`;
    this.setScreen('dead');
  }

  update(dt) {
    const g = this.game, p = g.player, w = g.weapon;
    const hp = Math.ceil(p.hp), armor = Math.ceil(p.armor);
    if (this._hp !== hp) { this._hp = hp; this.hpEl.textContent = hp; this.hpBox.classList.toggle('low', hp <= 30); }
    if (this._armor !== armor) { this._armor = armor; this.armorEl.textContent = armor; }
    if (this._ammo !== w.ammo || this._reserve !== w.reserve) {
      this._ammo = w.ammo; this._reserve = w.reserve;
      this.ammoMag.textContent = w.ammo; this.ammoReserve.textContent = w.reserve;
      this.ammoBox.classList.toggle('low', w.ammo <= 6);
    }
    const hint = w.reloading ? '换弹中…' : (w.ammo === 0 ? (w.reserve ? '按 R 换弹' : '弹药耗尽') : '');
    if (this._hint !== hint) { this._hint = hint; this.reloadHint.textContent = hint; }
    {
      const alive = g.bots.filter((b) => !b.dead).length + g.spawnQueue;
      if (this._alive !== alive) { this._alive = alive; this.enemiesLeft.textContent = alive; }
    }
    if (this._kills !== g.stats.kills) { this._kills = g.stats.kills; this.killCount.textContent = g.stats.kills; }
    if (this._round !== g.round) { this._round = g.round; this.roundNum.textContent = g.round; }

    const gap = 3 + w.spread * 1500;
    this.crosshair.style.setProperty('--gap', gap.toFixed(1) + 'px');
    this.crosshair.style.opacity = p.dead ? '0' : '1';

    this.flash = Math.max(0, this.flash - dt * 2.2);
    const lowHp = p.hp < 40 && !p.dead ? (40 - p.hp) / 40 * 0.55 : 0;
    this.vignette.style.opacity = String(clamp(Math.max(this.flash, lowHp), 0, 1));
    this.dirT = Math.max(0, this.dirT - dt * 1.4);
    this.dmgDir.style.opacity = String(this.dirT * 0.9);
    this.dmgDir.style.transform = `rotate(${this.dirAngle}rad)`;

    if (this.bannerT > 0) { this.bannerT -= dt; if (this.bannerT <= 0) this.banner.classList.remove('show'); }
    if (this.hmT > 0) { this.hmT -= dt; if (this.hmT <= 0) this.hitmarkerEl.classList.remove('show'); }

    this.drawRadar(p, g.bots, g.time);
  }
}
