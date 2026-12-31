// 配乐：三首公有领域的古典曲，只用两个方波声部，像雅达利 2600 的两个声道。
// 音符是自己写的，没有用任何录音。音长单位：八分音符。
(function (root) {
  const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  // 'F#4' → 频率；2600 只能发固定的几十个音，所以往它真能发的音上拉一点，微微走音
  const OFF = 0.35, MAX_CENTS = 20;
  function freq(name, tia = 5233) {
    const m = /^([A-G])([#b]?)(\d)$/.exec(name);
    if (!m) throw new Error('bad note ' + name);
    const midi = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (+m[3] + 1) * 12;
    const f = 440 * 2 ** ((midi - 69) / 12), real = tia / Math.max(1, Math.round(tia / f));
    const cents = Math.max(-MAX_CENTS, Math.min(MAX_CENTS, 1200 * Math.log2(real / f) * OFF));
    return f * 2 ** (cents / 1200);
  }
  const seq = s => s.trim().split(/\s+/).map(w => { const [n, d] = w.split(':'); return [n, +(d || 1)]; });

  // ---------- 下落：格里格《山魔王的宫殿》，B 小调 ----------
  const A = seq(`B3 C#4 D4 E4 F#4 D4 F#4:2   F4 C#4 F4:2 E4 C4 E4:2
                 B3 C#4 D4 E4 F#4 D4 F#4 B4  A4 F#4 D4 F#4 A4:4`);
  const B = seq(`F#4 G#4 A#4 B4 C#5 A#4 C#5:2  D5 A#4 D5:2 C#5 A#4 C#5:2
                 F#4 G#4 A#4 B4 C#5 A#4 C#5:2  D5 A#4 D5:2 C#5:4`);
  const BASS_A = seq('B2:2 F#2:2 B2:2 F#2:2  B2:2 F#2:2 B2:2 F#2:2  B2:2 F#2:2 B2:2 F#2:2  D3:2 A2:2 D3:2 A2:2');
  const BASS_B = seq('F#2:2 C#3:2 F#2:2 C#3:2  F#2:2 C#3:2 F#2:2 C#3:2  F#2:2 C#3:2 F#2:2 C#3:2  F#2:2 C#3:2 F#2:4');
  const FALL = { lead: [A, A, B, B].flat(), bass: [BASS_A, BASS_A, BASS_B, BASS_B].flat() };

  // ---------- 结算：肖邦《葬礼进行曲》，降 B 小调，只放一遍 ----------
  const DEAD = {
    lead: seq('Bb3:2 Bb3:1.5 Bb3:.5 Bb3:4  Db4:1.5 C4:.5 C4:1.5 Bb3:.5 Bb3:1.5 A3:.5 Bb3:2'),
    bass: seq('Bb2:2 F2:2 Gb2:2 Db3:2  Bb2:2 F2:2 Gb2:2 Bb2:2'),
  };

  // ---------- 开场：理查·施特劳斯《查拉图斯特拉如是说》，按开场时间表卡点 ----------
  // [秒, 音, 时长, 音量倍数]。划掉“周”时是大调和弦，写出“分”时掉成小调。
  function introNotes(I) {
    const n = [], put = (t, name, d, v = 1) => n.push([t, name, d, v]);
    const drum = (from, to) => { let k = 0; for (let t = from; t < to - .05; t += .2) put(t, k++ % 2 ? 'C3' : 'G2', .13, 1.5); };
    put(0, 'C2', I.strike, .9);
    put(I.l1, 'C4', I.l2 - I.l1); put(I.l2, 'G4', I.l3 - I.l2); put(I.l3, 'C5', I.strike - I.l3);
    put(I.strike, 'E5', I.fen - I.strike, 1.4); put(I.fen, 'Eb5', .75, 1.4); put(I.strike, 'C4', .95, 1.1);
    drum(I.fen + .6, I.why1);
    const m = (I.why1 + I.why2) / 2, c = I.why2 + .7;
    put(I.why1, 'C4', m - I.why1); put(m, 'G4', I.why2 - m); put(I.why2, 'C5', c - I.why2);
    put(c, 'Eb5', .2, 1.4); put(c + .2, 'E5', .55, 1.4); put(c, 'C4', .7, 1.1);
    // 第三次爬升：眼看最辉煌的和弦要响，主角被推下去，全部掐断
    const s = (I.push - I.walk) / 6;
    ['C4', 'G4', 'C5', 'E5', 'G5', 'B5'].forEach((x, i) => put(I.walk + i * s, x, s, 1.2 + i * .08));
    drum(I.walk, I.push);
    return n.sort((a, b) => a[0] - b[0]);
  }

  const VOL = { lead: .016, bass: .013 }, AHEAD = .12;
  class Music {
    constructor(introTimes) { this.intro = introNotes(introTimes); this.cut = introTimes.push; this.track = null; this.bus = null; }
    // 换曲：旧的立刻掐断
    start(ac, track) {
      this.stop(ac);
      this.bus = ac.createGain(); this.bus.connect(ac.destination);
      this.track = track; this.i = 0; this.voices = null;
    }
    stop(ac) { if (this.bus) this.bus.gain.setValueAtTime(0, ac.currentTime); this.bus = null; this.track = null; }
    note(ac, t, f, d, vol, cut = .9) {
      const o = ac.createOscillator(), v = ac.createGain(), len = Math.max(.03, d * cut);
      o.type = 'square'; o.frequency.setValueAtTime(f, t);
      v.gain.value = 0; v.gain.setValueAtTime(vol, t); v.gain.setValueAtTime(vol, t + len * .6); v.gain.linearRampToValueAtTime(0, t + len);
      o.connect(v).connect(this.bus); o.start(t); o.stop(t + len);
    }
    // 每帧叫一次。s: { mode, t: 这个模式过了几秒, row, boss, muted }
    update(ac, s) {
      if (!ac || (ac.state && ac.state !== 'running')) return;
      const want = s.mode === 'intro' ? (s.t < this.cut ? 'intro' : null)
        : s.mode === 'play' || s.mode === 'pause' ? 'fall' : s.mode === 'over' ? 'dead' : null;
      if (want !== this.track) want ? this.start(ac, want) : this.stop(ac);
      if (!want) return;
      this.bus.gain.setValueAtTime(s.muted ? 0 : 1, ac.currentTime);
      if (s.mode === 'pause') return;
      const now = ac.currentTime;
      if (want === 'intro') {
        while (this.i < this.intro.length && this.intro[this.i][0] < s.t + AHEAD) {
          const [t, name, d, v] = this.intro[this.i++], late = s.t - t;
          if (late < d) this.note(ac, now + Math.max(0, -late), freq(name), d - Math.max(0, late), VOL.lead * v, .97);
        }
        return;
      }
      const dead = want === 'dead';
      if (dead && s.t < 1.1 - AHEAD) return;   // 先让惨叫声放完
      const score = dead ? DEAD : FALL;
      // 掉得越深越快，见到 Boss 再推一把
      const eighth = 30 / (dead ? 76 : Math.min(250, 126 + s.row * 1.7) + (s.boss ? 18 : 0));
      // 两个声部共用一个节拍钟，变速时也不会错开
      if (!this.voices) { this.voices = ['lead', 'bass'].map(k => ({ k, i: 0, b: 0 })); this.beat = 0; this.at = 0; }
      const next = () => this.voices.filter(v => !dead || v.i < score[v.k].length).sort((a, b) => a.b - b.b)[0];
      let v = next();
      if (!v) return;
      const due = () => this.at + (v.b - this.beat) * eighth;
      if (due() < now) { this.beat = v.b; this.at = now + .02; }   // 从暂停或卡顿回来：接着放，不补错过的音
      while (v && due() < now + AHEAD) {
        this.at = due(); this.beat = v.b;
        const part = score[v.k], [name, d] = part[v.i % part.length];
        let f = freq(name), vol = VOL[v.k];
        if (!dead) {
          const stage = Math.floor(s.row / 16);            // 每过一个 Boss 更吵一层
          if (v.k === 'lead' && stage >= 1) f *= 2;
          vol *= Math.min(1.25, .7 + stage * .18);
          if (v.k === 'bass' && stage >= 2 && d === 2) this.note(ac, this.at + eighth, f * 2, eighth, vol * .8, .5);
        }
        this.note(ac, this.at, f, d * eighth, vol, dead ? .92 : d > 1 ? .6 : .72);
        v.i++; v.b += d; v = next();
      }
    }
  }

  const api = { Music, FALL, DEAD, introNotes, freq };
  if (typeof module !== 'undefined') module.exports = api; else root.TEMusic = api;
})(this);
