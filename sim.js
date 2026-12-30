// TE ½ 原型：纯逻辑，不碰画面。同一个种子 + 同样的输入 = 同样的一局。
(function (root) {
  const CFG = {
    wellL: 20, wellR: 140, lanes: 5,
    step: 1 / 120,
    playerY: 40, playerSpeed: 125, dragSpeed: 260,   // 键盘速度、鼠标或手指拖动的跟随速度
    startPower: 10,
    fireRate: 7, bulletSpeed: 210, bulletDmg: 0.13,   // 每发伤害 = 战斗力 × 这个数
    teamAt: [60, 600],                                // 到这个数字变成 2 个、3 个人
    teamGap: 13,
    scroll: 46, scrollPerRow: 0.35, scrollMax: 85,
    rowGap: 82,                                       // 两排东西之间的距离
    growth: 1.17,                                     // 每排的数字通胀
    cart: 0.24, candy: 0.05,                          // 相对当前通胀水平
    enemyBase: 0.42, enemyPerRow: 0.03, boss: 3.2,
    dropChance: 0.35, phoneChance: 0.14, chargeTime: 7, chargeRate: 2.2,
    gateEvery: 5, bossEvery: 16,
  };

  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  class Sim {
    constructor(seed) {
      this.r = rng(seed);
      this.x = 80; this.power = CFG.startPower; this.best = this.power;
      this.row = 0; this.dist = 0; this.nextRow = 30; this.t = 0;
      this.fireT = 0; this.phone = 0; this.charge = 0;
      this.things = []; this.bullets = []; this.events = [];
      this.dead = false; this.killer = null; this.kills = 0; this.carts = 0;
    }
    get speed() { return Math.min(CFG.scrollMax, CFG.scroll + this.row * CFG.scrollPerRow); }
    get level() { return CFG.startPower * Math.pow(CFG.growth, this.row); }
    get team() { return 1 + CFG.teamAt.filter(p => this.power >= p).length; }
    get half() { return 4 + (this.team - 1) * CFG.teamGap / 2; }
    get depth() { return Math.floor(this.dist / 10); }
    laneX(i) { return CFG.wellL + (i + 0.5) * (CFG.wellR - CFG.wellL) / CFG.lanes; }
    val(f) { return Math.max(1, Math.round(this.level * f)); }
    add(kind, x, y, o) { this.things.push(Object.assign({ kind, x, y, w: 8, h: 12, age: 0, flash: 0 }, o)); }

    spawnRow() {
      const r = this.r, n = ++this.row, y = 200;
      if (n % CFG.bossEvery === 0) {
        this.add('boss', 80, y, { v: this.val(CFG.boss + n * 0.02), w: 32, h: 52, x0: 80 });
        return;
      }
      if (n % CFG.gateEvery === 0) { this.spawnGate(y); return; }
      const lanes = [0, 1, 2, 3, 4];
      for (let i = 4; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [lanes[i], lanes[j]] = [lanes[j], lanes[i]]; }
      const foes = Math.min(3, 1 + Math.floor(r() * (1.3 + n * 0.05)));
      for (let i = 0; i < foes; i++) {
        const x = this.laneX(lanes[i]);
        const hp = this.val((CFG.enemyBase + n * CFG.enemyPerRow) * (0.6 + r() * 0.8));
        this.add(r() < 0.6 ? 'agent' : 'scientist', x, y, { v: hp, h: 16, x0: x, ph: r() * 6 });
        if (r() < 0.5) this.add('cart', x, y + 26, { v: this.val(CFG.cart * 1.5), skin: Math.floor(r() * 4) });
      }
      this.add('cart', this.laneX(lanes[foes]), y, { v: this.val(CFG.cart), skin: Math.floor(r() * 4) });
      if (r() < CFG.phoneChance) this.add('phone', this.laneX(lanes[4]), y + 8, { v: 0 });
      else for (let k = 0; k < 3; k++) this.add('candy', this.laneX(lanes[4]), y + k * 12, { v: this.val(CFG.candy), w: 4, h: 4 });
    }

    spawnGate(y) {
      const r = this.r;
      const good = r() < 0.5 ? { op: '×', v: r() < 0.35 ? 3 : 2 } : { op: '+', v: this.val(0.5 + r() * 0.9) };
      const k = r();
      const other = k < 0.35 ? { op: '−', v: this.val(0.3 + r() * 0.4) }
        : k < 0.6 ? { op: '÷', v: 2 }
        : good.op === '×' ? { op: '+', v: this.val(0.5 + r() * 1.2) } : { op: '×', v: 2 };
      const flip = r() < 0.5, id = this.row;
      this.add('gate', 50, y, { ...(flip ? good : other), w: 60, h: 18, id });
      this.add('gate', 110, y, { ...(flip ? other : good), w: 60, h: 18, id });
    }

    gain(v, x, y) {
      this.power += v; this.best = Math.max(this.best, this.power);
      this.events.push({ t: 'gain', v, x, y });
    }
    lose(v, who) {
      this.power -= v;
      this.events.push({ t: 'hurt', v, x: this.x, y: CFG.playerY });
      if (this.power <= 0) { this.power = 0; this.dead = true; this.killer = who; this.events.push({ t: 'dead' }); }
    }

    // dir: -1..1 键盘方向；target: 指针所在的 x（可为 null）
    step(dt, dir, target) {
      if (this.dead) return;
      this.t += dt;
      // 记下上一步的位置，画面用来补间
      this.px = this.x; this.pdist = this.dist;
      for (const o of this.things) { o.px = o.x; o.py = o.y; }
      for (const b of this.bullets) b.py = b.y;
      const max = (target != null ? CFG.dragSpeed : CFG.playerSpeed) * dt;
      if (target != null) this.x += Math.max(-max, Math.min(max, target - this.x));
      else this.x += dir * max;
      const h = this.half;
      this.x = Math.max(CFG.wellL + h + 1, Math.min(CFG.wellR - h - 1, this.x));

      const dy = this.speed * dt;
      this.dist += dy; this.nextRow -= dy;
      if (this.nextRow <= 0) {
        this.spawnRow();
        this.nextRow += CFG.rowGap * (this.row % CFG.bossEvery === 0 ? 2.6 : 1);
      }

      this.charge = Math.max(0, this.charge - dt);
      this.fireT -= dt * (this.charge > 0 ? CFG.chargeRate : 1);
      if (this.fireT <= 0) {
        this.fireT += 1 / CFG.fireRate;
        const n = this.team;
        for (let i = 0; i < n; i++)
          this.bullets.push({ x: this.x + (i - (n - 1) / 2) * CFG.teamGap, y: CFG.playerY + 9, d: this.power * CFG.bulletDmg / Math.pow(n, 0.6) });
        this.events.push({ t: 'shoot' });
      }
      for (const b of this.bullets) b.y += CFG.bulletSpeed * dt;

      for (const o of this.things) {
        o.age += dt; o.flash = Math.max(0, o.flash - dt);
        o.y -= dy * (o.kind === 'boss' ? 0.55 : 1);
        if (o.kind === 'scientist') o.x = Math.max(CFG.wellL + 5, Math.min(CFG.wellR - 5, o.x0 + Math.sin(o.age * 2.4 + o.ph) * 14));
        if (o.kind === 'agent' && o.y < 150) o.x += Math.sign(this.x - o.x) * Math.min(9 * dt, Math.abs(this.x - o.x));
        if (o.kind === 'boss') o.x = o.x0 + Math.sin(o.age * 0.9) * 36;
        if (o.kind === 'agent' || o.kind === 'scientist' || o.kind === 'boss') this.shootAt(o);
        if (!o.gone && Math.abs(o.y - CFG.playerY) < (o.h + 12) / 2) this.touch(o, h);
        if (this.dead) return;
      }
      this.bullets = this.bullets.filter(b => !b.gone && b.y < 196);
      this.things = this.things.filter(o => !o.gone && o.y > -30);
    }

    shootAt(o) {
      for (const b of this.bullets) {
        if (b.gone || o.gone || Math.abs(b.x - o.x) > o.w / 2 + 2 || Math.abs(b.y - o.y) > o.h / 2 + 2) continue;
        b.gone = true; o.v -= b.d; o.flash = 0.06;
        if (o.v > 0) { this.events.push({ t: 'hit' }); continue; }
        o.gone = true; this.kills++;
        this.events.push({ t: 'kill', x: o.x, y: o.y, big: o.kind === 'boss' });
        if (o.kind === 'boss') for (let i = -2; i <= 2; i++) this.add('cart', 80 + i * 22, o.y + 10 + Math.abs(i) * 8, { v: this.val(0.5), skin: i + 2 & 3 });
        else if (this.r() < CFG.dropChance) this.add('cart', o.x, o.y, { v: this.val(CFG.cart), skin: Math.floor(this.r() * 4) });
      }
    }

    touch(o, h) {
      if (o.kind === 'gate') {
        if (o.y > CFG.playerY || (this.x < 80) !== (o.x < 80)) return;
        for (const g of this.things) if (g.kind === 'gate' && g.id === o.id) g.gone = true;
        if (o.op === '×') this.gain(this.power * (o.v - 1), this.x, 60);
        else if (o.op === '+') this.gain(o.v, this.x, 60);
        else if (o.op === '÷') this.lose(this.power * (1 - 1 / o.v), 'gate');
        else this.lose(o.v, 'gate');
        this.events.push({ t: 'gate' });
        return;
      }
      if (Math.abs(o.x - this.x) > o.w / 2 + h) return;
      o.gone = true;
      if (o.kind === 'cart' || o.kind === 'candy') { if (o.kind === 'cart') this.carts++; this.gain(o.v, o.x, o.y); }
      else if (o.kind === 'phone') {
        this.phone++;
        this.events.push({ t: 'phone' });
        if (this.phone === 3) { this.phone = 0; this.charge = CFG.chargeTime; this.events.push({ t: 'charge' }); }
      } else {
        this.events.push({ t: 'kill', x: o.x, y: o.y, big: false });
        if (o.kind === 'agent' && this.phone > 0) this.phone--;   // 特工会没收电话零件
        this.lose(Math.max(1, Math.ceil(o.v)), o.kind);
      }
    }
  }

  function fmt(n) {
    n = Math.max(0, Math.ceil(n));
    const u = ['', 'K', 'M', 'B', 'T', 'Q'];
    let i = 0;
    while (n >= 1000 && i < u.length - 1) { n /= 1000; i++; }
    return i === 0 ? String(n) : (n < 10 ? (Math.floor(n * 10) / 10).toFixed(1) : String(Math.floor(n))) + u[i];
  }

  // 结算称号：[战力最高值达到多少, 称号, 理由]。从低到高排。
  const TITLES = [
    [0, '自由落体练习生', '练习时长两秒半'],
    [30, '退货柜台常客', '包装都没拆就退了'],
    [100, '五周工期受害者', '需求是昨天提的'],
    [300, '推坑特工的业绩', '他这个月达标了'],
    [1e3, '新墨西哥拾荒者', '捡到的全是同一款'],
    [5e3, '北美林则徐', '掩埋了大量卡带'],
    [3e4, '填埋场包工头', '水泥是你亲手浇的'],
    [2e5, '雅达利清仓之神', '仓库空了，坑满了'],
    [1e6, '大崩溃第一责任人', '1983 年是你干的'],
    [1e7, '广告里的那个玩家', '原来真有人能过关'],
    [1e8, 'Make No Mistakes', '唯一的错是点开它'],
    [1e9, '真·3A 大作', 'AAA 是你的惨叫声'],
  ];
  const titleFor = p => TITLES.filter(t => p >= t[0]).pop();

  const api = { CFG, Sim, fmt, TITLES, titleFor };
  if (typeof module !== 'undefined') module.exports = api; else root.TE = api;
})(this);
