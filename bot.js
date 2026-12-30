// 无画面试玩机器人：node bot.js  用来看难度曲线，不是玩家的替代品。
const { Sim, CFG, fmt, titleFor } = require('./sim.js');
const bots = {
  idle: () => 80,
  random: (s, m) => { if (!(m.t > s.t)) { m.t = s.t + 0.7; m.x = 25 + ((s.t * 7919) % 110); } return m.x; },
  // 会看数字的玩家：每 0.15 秒挑一次最划算的位置
  decent: (s, m) => {
    if (m.t > s.t) return m.x;
    m.t = s.t + 0.15;
    let best = -1e99;
    for (let x = 26; x <= 134; x += 6) {
      let sc = -Math.abs(x - s.x) * 0.0008 * s.power;
      for (const o of s.things) {
        const d = o.y - CFG.playerY;
        if (d < -8 || d > 130) continue;
        const near = 1 / (1 + d / 40), hit = Math.abs(o.x - x) < o.w / 2 + s.half + 2;
        if (o.kind === 'gate') {
          if ((x < 80) !== (o.x < 80)) continue;
          sc += near * (o.op === '×' ? s.power * (o.v - 1) : o.op === '+' ? o.v : o.op === '÷' ? -s.power / 2 : -o.v);
        } else if (!hit) continue;
        else if (o.kind === 'cart' || o.kind === 'candy') sc += near * o.v;
        else if (o.kind === 'phone') sc += near * s.power * 0.2;
        else sc += d > 45 ? s.power * 0.08 * near : -o.v * 1.5 * near;
      }
      if (sc > best) { best = sc; m.x = x; }
    }
    return m.x;
  },
};
const only = process.argv[2];   // node bot.js decent 只跑一个
for (const [name, f] of Object.entries(bots)) {
  if (only && only !== name) continue;
  const out = [];
  for (let seed = 1; seed <= 200; seed++) {
    const s = new Sim(seed), m = { t: 0, x: 80 };
    while (!s.dead && s.t < 600) { s.step(CFG.step, 0, f(s, m)); s.events.length = 0; }
    if (!Number.isFinite(s.power)) throw new Error('bad power, seed ' + seed);
    out.push(s);
  }
  out.sort((a, b) => a.t - b.t);
  const q = p => out[Math.floor(p * 199)];
  const by = {}; out.forEach(s => by[s.killer] = (by[s.killer] || 0) + 1);
  console.log(name.padEnd(7), [0.1, 0.5, 0.9].map(p => `${q(p).t.toFixed(0)}s row${q(p).row} max ${fmt(q(p).best)} ${titleFor(q(p).best)[1]}`).join(' | '), JSON.stringify(by));
}
