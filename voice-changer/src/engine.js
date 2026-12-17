/* Voice engine. Runs inside an AudioWorklet (or on the main thread as a fallback).
   Each voice is built from short grains cut on the speaker's own pitch pulses, so pitch
   (how high) and size (how big the throat sounds) move separately, with about 10-20 ms delay. */
const VOICES = {
  // hzT = the note this character speaks around, lim = how far a voice may be bent to get there, f2 = size for high speakers
  // streams: r = pitch ratio, f = formant ratio (below 1 = bigger body), g = level, lag = periods late, hz = fixed note, d = ms late, sway = drifting timing, pan = left to right
  // fx: eq = [type, hz, dB or Q...], drive, ring, comb (metal), echo, verb, noise
  normal:   { streams: [{ r: 1, f: 1, g: 1 }], fx: {} },
  overlord: { hzT: 84, lim: [.42, .80], f2: .90, streams: [{ r: 1, f: .81, g: 1 }, { r: .5, f: .72, g: .40 }],
              fx: { eq: [['low', 170, 5], ['peak', 2400, 3, .8], ['lp', 7200]], drive: 1.6, comb: [5.3, .42, .30], verb: [.55, .13] } },
  chipmunk: { hzT: 440, lim: [1.8, 3.0], f2: .95, streams: [{ r: 1, f: 1.62, g: 1 }], fx: { eq: [['hp', 190], ['peak', 3200, 2.5, .8]] } },
  robot:    { streams: [{ hz: 104, f: 1.0, g: 1 }, { hz: 156, f: 1.0, g: .34 }],
              fx: { eq: [['hp', 120], ['peak', 1700, 4, .9]], drive: 1.8, comb: [3.1, .55, .42] } },
  alien:    { streams: [{ r: 1.28, f: 1.22, g: 1, vib: [6.3, .075], fv: [1.7, .10] }, { r: .80, f: 1.20, g: .42, vib: [4.9, .06] }],
              fx: { ring: [62, .28], echo: [92, .30, .20] } },
  giant:    { hzT: 62, lim: [.34, .66], f2: .90, streams: [{ r: 1, f: .74, g: 1 }, { r: .985, f: .68, g: .30, lag: 1 }],
              fx: { eq: [['low', 130, 3.5], ['peak', 1900, 5, .7], ['lp', 6400]], drive: 1.35, verb: [.80, .10] } },
  ghost:    { streams: [{ whisper: 1, r: 1, f: .97, g: .8 }, { r: 1.0, f: .96, g: .42, vib: [3.1, .035] }],
              fx: { eq: [['hp', 230], ['peak', 3000, 5, .7]], echo: [290, .34, .15], verb: [.92, .24] } },
  radio:    { streams: [{ r: .97, f: 1, g: 1 }],
              fx: { eq: [['hp', 480], ['hp', 420], ['peak', 1500, 5, .9], ['lp', 3300], ['lp', 3600]], drive: 3.4, noise: .018, squelch: 1 } },
  squad:    { streams: [{ r: 1, f: 1, g: 1, pan: .1 }, { r: .72, f: .84, g: .62, d: 38, sway: .9, pan: -.8, vib: [.43, .05] }, { r: 1.30, f: 1.14, g: .52, d: 64, sway: .7, pan: .85, vib: [.61, .06] }, { r: 1.62, f: 1.27, g: .34, d: 92, sway: 1.1, pan: -.35, vib: [.37, .06] }],
              fx: { verb: [.45, .10] } },
};

class Biquad {
  constructor() { this.z1 = this.z2 = 0; this.b0 = 1; this.b1 = this.b2 = this.a1 = this.a2 = 0; }
  set(sr, type, hz, x, q) {
    const w = 2 * Math.PI * Math.min(hz, sr * .45) / sr, c = Math.cos(w), s = Math.sin(w);
    let b0, b1, b2, a0, a1, a2;
    if (type === 'peak') {
      const A = Math.pow(10, x / 40), al = s / (2 * (q || 1));
      b0 = 1 + al * A; b1 = -2 * c; b2 = 1 - al * A; a0 = 1 + al / A; a1 = -2 * c; a2 = 1 - al / A;
    } else if (type === 'low') {
      const A = Math.pow(10, x / 40), al = s / 2 * Math.SQRT2, k = 2 * Math.sqrt(A) * al;
      b0 = A * ((A + 1) - (A - 1) * c + k); b1 = 2 * A * ((A - 1) - (A + 1) * c); b2 = A * ((A + 1) - (A - 1) * c - k);
      a0 = (A + 1) + (A - 1) * c + k; a1 = -2 * ((A - 1) + (A + 1) * c); a2 = (A + 1) + (A - 1) * c - k;
    } else {
      const al = s / (2 * (x || .707));
      if (type === 'lp') { b0 = b2 = (1 - c) / 2; b1 = 1 - c; } else { b0 = b2 = (1 + c) / 2; b1 = -(1 + c); }
      a0 = 1 + al; a1 = -2 * c; a2 = 1 - al;
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  run(x) {
    const y = this.b0 * x + this.z1;
    this.z1 = this.b1 * x - this.a1 * y + this.z2; this.z2 = this.b2 * x - this.a2 * y;
    return y;
  }
}

const soft = v => { const a = Math.abs(v); return a < .7 ? v : Math.sign(v) * (.7 + .26 * Math.tanh((a - .7) / .26)); };

class Delay {
  constructor(n) { this.b = new Float32Array(n); this.n = n; this.i = 0; }
  read(d) { let j = this.i - d; if (j < 0) j += this.n; return this.b[j]; }
  push(v) { this.b[this.i] = v; if (++this.i >= this.n) this.i = 0; }
  clear() { this.b.fill(0); }
}

/* One effects rack. Two exist so a voice change crossfades instead of clicking. */
class Rack {
  constructor(sr) {
    this.sr = sr; this.eq = []; for (let i = 0; i < 6; i++) this.eq.push(new Biquad());
    this.comb = new Delay(Math.ceil(sr * .02)); this.echo = new Delay(Math.ceil(sr * .6));
    const k = sr / 44100;
    this.tanks = [1116, 1188, 1277, 1356, 1422, 1491].map(n => ({ d: new Delay(Math.round(n * k) + 1), n: Math.round(n * k), lp: 0 }));
    this.apL = [556, 441].map(n => ({ d: new Delay(Math.round(n * k) + 1), n: Math.round(n * k) }));
    this.apR = [579, 464].map(n => ({ d: new Delay(Math.round(n * k) + 1), n: Math.round(n * k) }));
    this.ph = 0; this.seed = 7; this.l = this.r = 0; this.load({});
  }
  load(fx) {
    this.fx = fx; this.ne = 0;
    for (const e of fx.eq || []) { const b = this.eq[this.ne++]; b.z1 = b.z2 = 0; b.set(this.sr, e[0], e[1], e[2], e[3]); }
    this.comb.clear(); this.echo.clear();
    for (const t of this.tanks) { t.d.clear(); t.lp = 0; }
    for (const t of this.apL) t.d.clear(); for (const t of this.apR) t.d.clear();
    const ms = this.sr / 1000;
    this.combN = fx.comb ? Math.round(fx.comb[0] * ms) : 0; this.echoN = fx.echo ? Math.round(fx.echo[0] * ms) : 0;
  }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 2147483648 - 1; }
  /* a = effect amount, 1 = as designed; voice = 0..1 speech envelope */
  run(x, a, voice, squelch) {
    const fx = this.fx; let y = x;
    if (fx.ring) { this.ph += fx.ring[0] / this.sr; if (this.ph > 1) this.ph--; const m = Math.min(1, fx.ring[1] * a); y = y * (1 - m) + y * Math.sin(this.ph * 6.283185) * m * 1.5; }
    if (fx.noise) y += this.rnd() * (fx.noise * voice * a + squelch * .16 * Math.min(1.4, a));
    for (let i = 0; i < this.ne; i++) y = this.eq[i].run(y);
    if (fx.drive) { const g = 1 + (fx.drive - 1) * a; y = Math.tanh(y * g * 1.6) / (1.6 * Math.pow(g, .72)); }
    if (this.combN) { const d = this.comb.read(this.combN); this.comb.push(y + d * Math.min(.82, fx.comb[1] * (.5 + .5 * a))); y = y + d * fx.comb[2] * a; }
    if (this.echoN) { const d = this.echo.read(this.echoN); this.echo.push(y + d * Math.min(.75, fx.echo[1] * (.5 + .5 * a))); y = y + d * fx.echo[2] * a; }
    let l = y, r = y;
    if (fx.verb) {
      const fb = .70 + .26 * fx.verb[0], mix = fx.verb[1] * a; let s = 0;
      for (const t of this.tanks) { const o = t.d.read(t.n); t.lp = o * .72 + t.lp * .28; t.d.push(y * .16 + t.lp * fb); s += o; }
      let L = s, R = s;
      for (const t of this.apL) { const d = t.d.read(t.n), v = L + d * .5; t.d.push(v); L = d - v * .5; }
      for (const t of this.apR) { const d = t.d.read(t.n), v = R + d * .5; t.d.push(v); R = d - v * .5; }
      const dry = 1 - Math.min(.6, mix * .6);
      l = y * dry + L * mix * 1.6; r = y * dry + R * mix * 1.6;
    }
    this.l = l; this.r = r;
  }
}

class VoiceEngine {
  constructor(sr) {
    this.sr = sr; this.N = 32768; this.M = this.N - 1;
    this.x = new Float32Array(this.N); this.lp = new Float32Array(this.N); this.w = 0; this.t = 0;
    // decimated copy for the pitch tracker (about 12 kHz)
    this.D = Math.max(1, Math.round(sr / 12000)); this.dsr = sr / this.D; this.dn = 1024; this.dec = new Float32Array(this.dn); this.dw = 0; this.dc = 0;
    this.aa1 = new Biquad().set(sr, 'lp', 1100, .54); this.aa2 = new Biquad().set(sr, 'lp', 1100, 1.31);
    this.hp = new Biquad().set(sr, 'hp', 65, .707); this.l1 = new Biquad().set(sr, 'lp', 900, .707);
    this.minL = Math.floor(this.dsr / 520); this.maxL = Math.ceil(this.dsr / 56); this.W = Math.round(this.dsr * .017);
    this.df = new Float32Array(this.maxL + 2);
    this.P = sr / 140; this.hist = [0, 0, 0]; this.voiced = false; this.lastP = 0; this.miss = 0;
    this.base = Math.log(140); this.seen = 0; this.ratio = 1; this.bend = 1;   // the speaker's own middle note
    this.mark = 0; this.hasMark = false; this.pol = 1;
    this.win = new Float32Array(1025); for (let i = 0; i <= 1024; i++) this.win[i] = .5 - .5 * Math.cos(2 * Math.PI * i / 1024);
    this.G = 64; this.gp = new Float64Array(this.G); this.gi = new Float64Array(this.G); this.gh = new Float64Array(this.G);
    this.gd = new Float64Array(this.G); this.ga = new Float32Array(this.G); this.on = new Uint8Array(this.G); this.gb = new Uint8Array(this.G); this.bus = new Float64Array(4); this.late = [0, 1, 2, 3].map(() => new Delay(Math.ceil(sr * .2))); this.gNext = 0;
    this.st = []; for (let i = 0; i < 4; i++) this.st.push({ i, sw: i * 1.7, pan: 0, mix: 0, d: 0, rate: 1, next: 0, ph: 0, ph2: 0, g: 0 });
    this.racks = [new Rack(sr), new Rack(sr)]; this.ri = 0; this.xf = 1;
    this.env = 0; this.slowEnv = 0; this.floor = .0001; this.gate = 1; this.keep = 0; this.mins = new Float32Array(8).fill(1); this.mi = 0; this.mn = 1; this.mc = 0; this.agc = 8; this.learn = 0; this.said = 0; this.guard = false; this.la = [new Delay(72), new Delay(72)]; this.inR = 1e-4; this.outR = 1e-4; this.make = 1; this.gain = 1; this.best = { normal: 1.39, overlord: 1.39, chipmunk: 1.88, robot: 1.43, alien: 1.75, giant: 1.58, ghost: 1.49, radio: 2.27, squad: 1.15 }; this.lim = 1;
    this.sq = 0; this.wasOpen = false; this.seed = 99;
    this.pitch = 1; this.size = 1; this.amount = 1; this.volume = 1; this.hot = 0; this.duck = 1; this.feedback = false;
    this.level = 0; this.bright = 0; this.hpv = 0; this.pb = 0; this.peakIn = 0;
    this.voice('normal');
  }
  voice(id) {
    const v = VOICES[id] || VOICES.normal; this.id = id; this.v = v;
    this.ri ^= 1; this.racks[this.ri].load(v.fx); this.xf = 0;
    v.streams.forEach((s, i) => { this.st[i].next = this.t; if (s.d && this.st[i].mix < .001) this.late[i].clear(); });
    this.make = this.best[id] || 1; this.outR = .0156 / (this.make * this.make); this.aim();
  }
  set(p) { for (const k of ['pitch', 'size', 'amount', 'volume']) if (p[k] != null) this[k] = p[k]; if (p.guard != null) { this.guard = p.guard; this.hold = this.hot = 0; this.duck = 1; } if (p.prime) this.prime(p.prime); if (p.voice) this.voice(p.voice); }
  // a recording's level is known before it plays, so its first word starts at full volume
  prime(m) { this.inR = m.rms * m.rms; this.agc = Math.min(32, Math.max(.4, .11 / m.rms)); this.learn = this.sr; this.floor = m.floor; this.mins.fill(1); this.mins[this.mi] = m.floor; this.mn = 1; this.env = this.slowEnv = 0; this.gate = 1; this.keep = this.sr * .4; }
  rnd() { this.seed = (this.seed * 1664525 + 1013904223) >>> 0; return this.seed / 4294967296; }

  track() { // YIN-style pitch tracker on the decimated signal
    const W = this.W, d = this.dec, m = this.dn - 1, e = this.dw - 1, L = this.maxL, df = this.df;
    if (this.dw < W + L + 4) return;
    let run = 0, best = -1, bv = 9, en = 0;
    for (let i = 0; i < W; i++) { const a = d[(e - i) & m]; en += a * a; }
    en = Math.sqrt(en / W);
    if (en < Math.max(.002, this.floor * this.agc * 1.3)) { this.noVoice(); return; }
    df[0] = 1;
    for (let l = 1; l <= L; l++) {
      let s = 0; for (let i = 0; i < W; i++) { const q = d[(e - i) & m] - d[(e - i - l) & m]; s += q * q; }
      run += s; df[l] = run > 0 ? s * l / run : 1;
    }
    const thr = this.voiced ? .22 : .15;
    for (let l = this.minL; l < L; l++) if (df[l] < thr && df[l] <= df[l + 1]) { best = l; bv = df[l]; break; }
    if (best < 0) { for (let l = this.minL; l < L; l++) if (df[l] < bv) { bv = df[l]; best = l; } if (bv > (this.voiced ? .42 : .26)) { this.noVoice(); return; } }
    const a = df[best - 1], b = df[best], c = df[best + 1], q = a + c - 2 * b;
    let p = (best + (q > 1e-9 ? .5 * (a - c) / q : 0)) * this.D;
    if (this.voiced && this.lastP) { // resist octave slips
      const r = p / this.lastP; if ((r > 1.7 || r < .6) && this.miss < 3) { this.miss++; return; }
    }
    this.miss = 0; const h = this.hist; h[0] = h[1]; h[1] = h[2]; h[2] = p; if (!this.voiced) h[0] = h[1] = p;
    p = Math.max(Math.min(h[0], h[1]), Math.min(Math.max(h[0], h[1]), h[2]));
    this.P = this.voiced ? this.P + .6 * (p - this.P) : p; this.lastP = p;
    if (!this.voiced) { this.voiced = true; this.hasMark = false; }
    this.un = 0;
    if (++this.seen > 2) { const k = Math.max(.006, 1 / Math.min(this.seen, 60)); this.base += (Math.log(this.sr / this.P) - this.base) * k; this.aim(); }
  }
  aim() { // how far to bend this speaker to reach the character's note
    const v = this.v; if (!v.hzT) { this.ratio = 1; this.bend = 1; return; }
    const hz = Math.exp(this.base); this.ratio = Math.max(v.lim[0], Math.min(v.lim[1], v.hzT / hz));
    const hi = Math.max(0, Math.min(1, (hz - 120) / 90)); this.bend = 1 + (v.f2 - 1) * hi;
  }
  noVoice() { if (this.voiced && ++this.un > 2) { this.voiced = false; this.hasMark = false; } }

  marks() { // keep pulse marks locked to the speaker's glottal pulses
    const P = this.P, w = this.w, lp = this.lp, M = this.M;
    if (!this.hasMark) {
      const hi = Math.floor(w - .3 * P), lo = Math.floor(hi - P); let mx = 0, mn = 0, im = lo, ii = lo;
      for (let i = lo; i < hi; i++) { const v = lp[i & M]; if (v > mx) { mx = v; im = i; } if (v < mn) { mn = v; ii = i; } }
      this.pol = mx >= -mn ? 1 : -1; this.mark = this.pol > 0 ? im : ii; this.hasMark = true; return;
    }
    if (w - this.mark > 6 * P) { this.hasMark = false; this.marks(); return; }
    const S = Math.max(2, Math.round(.13 * P)), a = Math.round(.72 * P), b = Math.round(.22 * P);
    while (this.mark + P + S + b < w) {
      const c = Math.round(this.mark + P), m0 = this.mark; let bs = -1e9, bo = 0;
      for (let o = -S; o <= S; o += 2) {
        let s = 0, e1 = 1e-9; for (let k = -a; k < b; k += 4) { const u = lp[(m0 + k) & M], v = lp[(c + o + k) & M]; s += u * v; e1 += v * v; }
        s = s / Math.sqrt(e1) * (1 - .12 * Math.abs(o) / S); if (s > bs) { bs = s; bo = o; }
      }
      let mk = c + bo, pk = -1e9, pi = mk; const R = Math.round(.14 * P);
      for (let i = mk - R; i <= mk + R && i < w; i++) { const v = this.pol * lp[i & M]; if (v > pk) { pk = v; pi = i; } }
      const lim = Math.max(1, .02 * P); mk += Math.round(Math.max(-lim, Math.min(lim, (pi - mk) * .2)));
      this.mark = mk;
    }
  }
  grain(pos, inc, half, amp, bus) {
    let k = this.gNext; for (let n = 0; n < this.G && this.on[k]; n++) k = (k + 1) % this.G;
    this.gNext = (k + 1) % this.G;
    this.gp[k] = pos; this.gi[k] = inc; this.gh[k] = 0; this.gd[k] = inc / (2 * half); this.ga[k] = amp; this.gb[k] = bus; this.on[k] = 1;
  }
  launch(s, q) {
    const v = this.voiced, P = v ? this.P : Math.min(this.P, this.sr * .0055);
    let f = s.f * this.bend * this.size; if (s.fv) f *= 1 + s.fv[1] * this.amount * Math.sin(q.ph2);
    f = Math.max(.4, Math.min(2.4, f));
    const half = P / f;                                    // grain half length on the way out
    if (this.t < q.next - half) return;
    if (q.next < this.t - half) q.next = this.t + half;    // fell behind, restart from now
    if (s.whisper) {
      const pos = this.w - 2 * P * Math.max(.6, 1 - 1 / f) - this.rnd() * P * .8;
      this.grain(pos, f, P, (this.rnd() < .5 ? -1 : 1) * s.g * 1.15, q.i); q.next += half * (.25 + .6 * this.rnd()); return;
    }
    if (!v) { // breath and consonants: plain overlap-add, no added buzz
      const pos = this.w - 2 * P * Math.max(0, 1 - 1 / f) - 1.2 * Math.min(this.P, this.sr * .008) - (s.lag || 0) * this.P * .9;
      this.grain(pos, f, P, s.g * (f > 1.15 ? .8 : 1), q.i); q.next += half; return;
    }
    this.marks();
    let r = s.hz ? s.hz * this.pitch * P / this.sr : s.r * this.ratio * this.pitch; if (s.vib) r *= 1 + s.vib[1] * this.amount * Math.sin(q.ph);
    r = Math.max(.2, Math.min(4, r)); const hop = P / r;
    const late = (s.lag || 0) * P, pos = this.mark - Math.round(late) - P;
    this.grain(pos, f, P, s.g * Math.min(1, Math.pow(f / r, .85)), q.i);
    q.next += Math.max(hop, half * .12);
  }

  process(inp, L, R, n) {
    const M = this.M, sr = this.sr, G = this.G, x = this.x, win = this.win, S = this.v.streams, amt = this.amount;
    const ea = 1 - Math.exp(-1 / (.004 * sr)), er = 1 - Math.exp(-1 / (.07 * sr)), slow = 1 - Math.exp(-1 / (.35 * sr)), la = 1 - Math.exp(-1 / (.0005 * sr)), lr = 1 - Math.exp(-1 / (.09 * sr));
    const sl = 1 - Math.exp(-1 / (.02 * sr)), qt = Math.round(.25 * sr), hd = Math.round(.33 * sr), vh = Math.round(.25 * sr), gl = 1 - Math.exp(-1 / (.012 * sr)), xfs = 1 / (.03 * sr), rackA = this.racks[this.ri], rackB = this.racks[this.ri ^ 1];
    for (let i = 0; i < n; i++) {
      // in: clean up, steady the level, open the gate
      let s = this.hp.run(inp ? inp[i] : 0); const as = Math.abs(s); if (as > this.peakIn) this.peakIn = as;
      this.env += (as - this.env) * (as > this.env ? ea : er);
      // room noise = the quietest moment of the last two seconds, so long sentences never count as noise
      this.slowEnv += (as - this.slowEnv) * sl; if (this.slowEnv < this.mn && this.slowEnv > .00002) this.mn = this.slowEnv;
      if (++this.mc >= qt) { this.mc = 0; this.mins[this.mi] = this.mn; this.mi = (this.mi + 1) & 7; this.mn = 1; let m = 1; for (let k = 0; k < 8; k++) if (this.mins[k] < m) m = this.mins[k]; this.floor = m < 1 ? Math.min(m, .03) : .0001; }
      // soft gate: opens on anything above the room, waits a third of a second before easing down, and never mutes fully
      const talk = this.env > Math.max(.00012, this.floor * 2.2); if (talk) this.keep = hd; else if (this.keep > 0) this.keep--;
      this.gate += ((this.keep > 0 ? 1 : 0) - this.gate) * (this.keep > 0 ? ea * 3 : er * .4);
      if (this.voiced) this.said = vh; else if (this.said > 0) this.said--; // a pitched voice was heard in the last quarter second
      const speech = this.said > 0 && this.env > Math.max(.0003, this.floor * 3);
      if (speech) { // speech level, learned fast at first and then slowly
        const k = Math.max(slow, 1 / (++this.learn + sr * .03)); this.inR += (s * s - this.inR) * k;
        const want = Math.min(32, Math.max(.4, .11 / Math.sqrt(this.inR + 1e-9))); this.agc += (want - this.agc) * (want < this.agc ? slow * (this.learn < sr * .5 ? 30 : 6) : Math.max(slow, this.learn < sr * .5 ? slow * 8 : slow));
      }
      if (this.v.fx.squelch) { if (this.wasOpen && this.gate < .35) { this.sq = 1; this.wasOpen = false; } if (speech && this.gate > .8) this.wasOpen = true; this.sq *= 1 - 1 / (.075 * sr); }
      s *= this.agc * (.22 + .78 * this.gate);
      const w = this.w; x[w & M] = s; this.lp[w & M] = this.l1.run(s);
      const d = this.aa2.run(this.aa1.run(s)); if (++this.dc >= this.D) { this.dc = 0; this.dec[this.dw & (this.dn - 1)] = d; if ((++this.dw & 63) === 0) this.track(); }
      this.w = this.t = w + 1;
      // grains
      for (let k = 0; k < S.length; k++) { const q = this.st[k], sk = S[k]; if (sk.vib) { q.ph += 6.283185 * sk.vib[0] / sr; if (q.ph > 6.283185) q.ph -= 6.283185; } if (sk.fv) { q.ph2 += 6.283185 * sk.fv[0] / sr; if (q.ph2 > 6.283185) q.ph2 -= 6.283185; } this.launch(sk, q); }
      let y = 0, side = 0; const bus = this.bus; bus[0] = bus[1] = bus[2] = bus[3] = 0;
      for (let k = 0; k < G; k++) if (this.on[k]) {
        const h = this.gh[k], p = this.gp[k], j = Math.floor(p), u = p - j;
        if (p >= 0 && p + 2 < this.w + 1) {
          const a = x[(j - 1) & M], b = x[j & M], c = x[(j + 1) & M], e = x[(j + 2) & M], c1 = .5 * (c - a), c2 = a - 2.5 * b + 2 * c - .5 * e, c3 = .5 * (e - a) + 1.5 * (b - c), wi = h * 1024, wj = wi | 0;
          bus[this.gb[k]] += (((c3 * u + c2) * u + c1) * u + b) * (win[wj] + (win[wj + 1] - win[wj]) * (wi - wj)) * this.ga[k];
        }
        this.gp[k] = p + this.gi[k]; if ((this.gh[k] = h + this.gd[k]) >= 1) this.on[k] = 0;
      }
      // effects, with a 30 ms crossfade when the voice changes
      for (let k = 0; k < 4; k++) {
        let v = bus[k]; if (v !== v) v = 0; const sk = S[k], q = this.st[k], late = sk && sk.d ? 1 : 0;
        q.pan += ((sk && sk.pan || 0) - q.pan) * gl; q.mix += (late - q.mix) * gl;
        if (late) { q.d = sk.d; q.rate = sk.sway; }
        if (q.mix > .0005) { // this voice trails the speaker a little, and never by quite the same amount
          const dl = this.late[k]; q.sw += 6.283185 * q.rate / sr; if (q.sw > 6.283185) q.sw -= 6.283185;
          const at = q.d * sr / 1000 * (1 + .16 * Math.sin(q.sw)), a0 = at | 0, u = at - a0; dl.push(v); v = v * (1 - q.mix) + (dl.read(a0) * (1 - u) + dl.read(a0 + 1) * u) * q.mix;
        }
        y += v; side += v * q.pan;
      }
      const vv = this.gate; rackA.run(y, amt, vv, this.sq); let l = rackA.l, r = rackA.r;
      if (this.xf < 1) { rackB.run(y, amt, vv, 0); const g = this.xf; l = l * g + rackB.l * (1 - g); r = r * g + rackB.r * (1 - g); this.xf = Math.min(1, g + xfs); }
      if (l !== l || r !== r) { l = r = 0; rackA.load(rackA.fx); this.make = this.gain = 1; this.outR = .01; this.lim = 1; this.level = 0; this.hpv = 0; }
      l -= side * .5; r += side * .5;
      // out: match loudness between voices, guard against howl, limit
      if (speech && this.gate > .6) { const o = (l + r) * .5; this.outR += (o * o - this.outR) * slow * 1.6; const want = Math.min(4, Math.max(.3, .125 / Math.sqrt(this.outR + 1e-6))); this.make += (want - this.make) * slow * 1.2; this.best[this.id] = this.make; }
      this.gain += (this.make * this.volume * this.duck - this.gain) * gl; const g = this.gain; l *= g; r *= g;
      const pk = Math.max(Math.abs(l), Math.abs(r)), tg = pk > .82 ? .82 / pk : 1; this.lim += (tg - this.lim) * (tg < this.lim ? la : lr); // the limiter sees 1.5 ms ahead, so loud starts bend instead of clipping
      const dl = this.la[0].read(71), dr = this.la[1].read(71); this.la[0].push(l); this.la[1].push(r);
      L[i] = soft(dl * this.lim); R[i] = soft(dr * this.lim);
      // numbers for the face
      const m = (L[i] + R[i]) * .5, am = Math.abs(m); this.level += (am - this.level) * (am > this.level ? ea * 1.2 : er * 1.4);
      const hi = m - this.pb; this.pb = m; this.hpv += (Math.abs(hi) - this.hpv) * er;
    }
    // howl guard: speech is loud only part of the time, a speaker feeding the mic is loud nearly all of it
    this.hot += ((this.level > .12 ? 1 : 0) - this.hot) * (1 - Math.exp(-n / (2.2 * sr)));
    if (this.guard && this.hot > .86 && !(this.hold > 0)) { this.feedback = true; this.hold = 1.4; this.hot = 0; }
    if (this.hold > 0) { this.hold -= n / sr; this.duck += (.04 - this.duck) * .2; } else this.duck += (1 - this.duck) * .02;
    this.bright = this.hpv / (this.level + 1e-4);
  }
  delay() { return 1.9 * this.P / this.sr; }
}
// loudness of the spoken parts and of the room, from 20 ms frames
function measure(x, sr) {
  const n = Math.round(sr * .02), f = []; for (let i = 0; i + n <= x.length; i += n) { let s = 0; for (let k = 0; k < n; k++) s += x[i + k] * x[i + k]; f.push(Math.sqrt(s / n)); }
  const o = [...f].sort((a, b) => a - b), top = o[Math.floor(o.length * .95)] || .01, on = f.filter(v => v > top * .1); let e = 0; for (const v of on) e += v * v;
  return { rms: Math.max(.0005, Math.sqrt(e / Math.max(1, on.length))), floor: Math.max(.00005, Math.min((o.find(v => v > .00002) || .0001) * .8, top * .05)) };
}
if (typeof module !== 'undefined') module.exports = { VoiceEngine, VOICES, measure };
