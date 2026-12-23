// 力量版配乐：按 beats.js 的鼓点表用代码合成（底鼓、拍手、军鼓、镲、冲击、上冲、贝斯、铺底、混响、底鼓避让），
// 输出 44.1 kHz 16 bit 立体声 WAV。Node 运行，不参与画面打包。
// 用法：node backend/video-render/scene/episodes/sapling-power/music.mjs <输出.wav>
// 生成后经 video-studio POST /music/library 导入配乐库，再在这一集的配乐页选它（当前用的是 music/sapling-power-128bpm.wav）。
import fs from 'node:fs';
import { BEATS } from './beats.js';

const { B, bt, DUR, SECTION, kicks, hits, silences } = BEATS;

const SR = 44100;
const N = Math.ceil(DUR * SR);
const drums = new Float32Array(N);     // 鼓（不压缩避让）
const music = new Float32Array(N);     // 贝斯、铺底、主音（受底鼓避让）
const fx = new Float32Array(N);        // 冲击、上冲、音效
const send = new Float32Array(N);      // 混响发送
const TAU = Math.PI * 2;

// 确定性噪声
let seed = 0x9e3779b9;
const rnd = () => { seed ^= seed << 13; seed >>>= 0; seed ^= seed >>> 17; seed ^= seed << 5; seed >>>= 0; return seed / 4294967296 * 2 - 1; };

class Biquad {
  constructor() { this.x1 = this.x2 = this.y1 = this.y2 = 0; }
  set(type, f, q) {
    const w = TAU * Math.min(f, SR * 0.45) / SR, c = Math.cos(w), s = Math.sin(w), a = s / (2 * q);
    let b0, b1, b2; const a0 = 1 + a, a1 = -2 * c, a2 = 1 - a;
    if (type === 'lp') { b0 = (1 - c) / 2; b1 = 1 - c; b2 = (1 - c) / 2; }
    else if (type === 'hp') { b0 = (1 + c) / 2; b1 = -(1 + c); b2 = (1 + c) / 2; }
    else { b0 = a; b1 = 0; b2 = -a; }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
    return this;
  }
  run(x) {
    const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2;
    this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y;
  }
}

const idx = (t) => Math.round(t * SR);
function inSilence(t) { return silences.some(([a, b]) => t >= a && t < b); }

// ---------- 鼓 ----------
function kick(t0, lvl = 1) {
  let ph = 0; const i0 = idx(t0), n = idx(0.5);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR;
    const f = 44 + 120 * Math.exp(-t / 0.04);
    ph += TAU * f / SR;
    const body = Math.sin(ph) * Math.exp(-t / 0.3);
    const click = rnd() * Math.exp(-t / 0.003) * 0.35;
    drums[i0 + i] += Math.tanh((body + click) * 1.6) * 0.9 * lvl;
  }
}
function clap(t0, lvl = 1) {
  const bp = new Biquad().set('bp', 1400, 1.1); const i0 = idx(t0), n = idx(0.4);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR;
    let e = 0; for (const o of [0, 0.011, 0.022]) if (t >= o) e = Math.max(e, Math.exp(-(t - o) / 0.006));
    e = Math.max(e, 0.5 * Math.exp(-t / 0.13) * (t > 0.022 ? 1 : 0));
    const v = bp.run(rnd()) * e * 1.4 * lvl;
    drums[i0 + i] += v; send[i0 + i] += v * 0.35;
  }
}
function snare(t0, lvl = 1) {
  const bp = new Biquad().set('bp', 2200, 0.8); const i0 = idx(t0), n = idx(0.25);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR;
    const v = (bp.run(rnd()) * 1.2 + Math.sin(TAU * 185 * t) * 0.5) * Math.exp(-t / 0.08) * lvl;
    drums[i0 + i] += v; send[i0 + i] += v * 0.2;
  }
}
function hat(t0, lvl = 1, dec = 0.03) {
  const hp = new Biquad().set('hp', 7500, 0.7); const i0 = idx(t0), n = idx(dec * 5);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR;
    drums[i0 + i] += hp.run(rnd()) * Math.exp(-t / dec) * 0.35 * lvl;
  }
}

// ---------- 音效 ----------
function impact(t0, lvl = 1, final = false) {
  const i0 = idx(t0), n = idx(final ? 3.2 : 1.8);
  const lp = new Biquad().set('lp', 3000, 0.7), hp = new Biquad().set('hp', 1800, 0.7);
  let ph = 0;
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR;
    const f = 32 + 50 * Math.exp(-t / 0.12);
    ph += TAU * f / SR;
    const sub = Math.sin(ph) * Math.exp(-t / (final ? 1.4 : 0.7));
    const crunch = lp.run(rnd()) * Math.exp(-t / 0.08) * 0.8;
    const crash = hp.run(rnd()) * Math.exp(-t / (final ? 1.2 : 0.5)) * 0.35;
    const v = (Math.tanh(sub * 2.2) * 0.85 + crunch + crash) * lvl;
    fx[i0 + i] += v; send[i0 + i] += (crash + crunch * 0.5) * 0.6 * lvl;
  }
}
function metal(t0, lvl = 1) {
  const i0 = idx(t0), n = idx(0.9), fs_ = [523, 1347, 2210, 3120];
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR; let v = 0;
    fs_.forEach((f, k) => { v += Math.sin(TAU * f * t) * Math.exp(-t / (0.35 - k * 0.06)) / (k + 1); });
    v = (v + rnd() * Math.exp(-t / 0.01) * 0.6) * 0.45 * lvl;
    fx[i0 + i] += v; send[i0 + i] += v * 0.5;
  }
}
function riser(t0, t1, lvl = 1) {
  const i0 = idx(t0), n = idx(t1 - t0), bp = new Biquad();
  let ph = 0;
  for (let i = 0; i < n && i0 + i < N; i++) {
    const p = i / n, t = i / SR;
    if (i % 32 === 0) bp.set('bp', 250 * Math.pow(28, p), 1.5);
    const f = 90 * Math.pow(8, p); ph += TAU * f / SR;
    const saw = ((ph / TAU) % 1) * 2 - 1;
    const v = (bp.run(rnd()) * 1.1 + saw * 0.12) * p * p * 0.55 * lvl;
    fx[i0 + i] += v; send[i0 + i] += v * 0.3;
  }
}
function blip(t0, f, lvl = 1) {
  const i0 = idx(t0), n = idx(0.18);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR;
    const v = (Math.sin(TAU * f * t) + 0.3 * Math.sign(Math.sin(TAU * f * 2 * t))) * Math.exp(-t / 0.05) * 0.16 * lvl;
    fx[i0 + i] += v; send[i0 + i] += v * 0.3;
  }
}
function tick(t0, lvl = 1) {
  const i0 = idx(t0), n = idx(0.02), hp = new Biquad().set('hp', 3000, 0.7);
  for (let i = 0; i < n && i0 + i < N; i++) fx[i0 + i] += hp.run(rnd()) * Math.exp(-i / SR / 0.004) * 0.12 * lvl;
}

// ---------- 和声 ----------
const ROOT = [73.42, 58.27, 87.31, 65.41];                 // Dm Bb F C 的贝斯根音
const CHORD = [[146.83, 174.61, 220, 293.66], [116.54, 146.83, 174.61, 233.08], [174.61, 220, 261.63, 349.23], [130.81, 164.81, 196, 261.63]];
const chordOf = (bar) => (bar - 1) % 4;

function bassNote(t0, dur, f, lvl = 1) {
  const i0 = idx(t0), n = idx(dur), lp = new Biquad(); let p1 = 0, p2 = 0, p3 = 0;
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR;
    if (i % 32 === 0) lp.set('lp', 300 + 1400 * Math.exp(-t / 0.08), 1.2);
    p1 += f / SR; p2 += f * 1.007 / SR; p3 += f / 2 / SR;
    const saw = ((p1 % 1) * 2 - 1) + ((p2 % 1) * 2 - 1);
    const env = Math.min(1, t / 0.004) * (0.55 + 0.45 * Math.exp(-t / 0.12)) * Math.min(1, (dur - t) / 0.02);
    const v = (Math.tanh(lp.run(saw) * 2.5) * 0.5 + Math.sin(TAU * p3) * 0.45) * env * 0.55 * lvl;
    music[i0 + i] += v;
  }
}
function pad(t0, dur, freqs, lvl = 1, cutoff = 1400) {
  const i0 = idx(t0), n = idx(dur), lpL = new Biquad().set('lp', cutoff, 0.7);
  const ph = freqs.flatMap(() => [0, 0, 0]);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR; let v = 0;
    freqs.forEach((f, k) => {
      [-0.12, 0, 0.11].forEach((d, j) => {
        const q = k * 3 + j; ph[q] += f * Math.pow(2, d / 12) / SR; v += (ph[q] % 1) * 2 - 1;
      });
    });
    const env = Math.min(1, t / 0.15) * Math.min(1, (dur - t) / 0.25);
    const out = lpL.run(v) * env * 0.045 * lvl;
    music[i0 + i] += out; send[i0 + i] += out * 0.25;
  }
}
function stab(t0, freqs, lvl = 1) {
  const i0 = idx(t0), n = idx(0.35), lp = new Biquad(); const ph = freqs.map(() => [0, 0]);
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR; let v = 0;
    if (i % 32 === 0) lp.set('lp', 900 + 5000 * Math.exp(-t / 0.06), 1);
    freqs.forEach((f, k) => { ph[k][0] += f * 2 / SR; ph[k][1] += f * 2 * 1.01 / SR; v += (ph[k][0] % 1) + (ph[k][1] % 1) - 1; });
    const out = Math.tanh(lp.run(v) * 1.5) * Math.exp(-t / 0.12) * 0.28 * lvl;
    music[i0 + i] += out; send[i0 + i] += out * 0.35;
  }
}
function drone(t0, dur, f, lvl = 1) {
  const i0 = idx(t0), n = idx(dur), lp = new Biquad().set('lp', 220, 0.9); let p = 0;
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR; p += f / SR;
    const env = Math.min(1, t / 1.2) * Math.min(1, (dur - t) / 0.05);
    music[i0 + i] += Math.tanh(lp.run((p % 1) * 2 - 1) * 3) * env * 0.32 * lvl;
  }
}

// ---------- 编排 ----------
kicks.forEach((t) => kick(t, SECTION[Math.floor(t / (4 * B)) + 1] === 'intro' ? 0.85 : 1));

for (let bar = 1; bar <= 21; bar++) {
  const s = SECTION[bar], c = chordOf(bar), t0 = bt(bar, 1);
  if (s === 'intro' || s === 'roll') {
    drone(t0, 4 * B, 36.71, s === 'roll' ? 0.5 : 1);
    if (bar === 3) riser(bt(3, 1), bt(4, 1), 0.9);
    if (s === 'roll') {               // 第 4 小节：冲击后军鼓渐强滚奏，第 4 拍静音
      for (let k = 0; k < 8; k++) snare(bt(4, 2) + k * B / 4, 0.25 + k * 0.08);
    }
  }
  if (s === 'full' || s === 'full16' || s === 'drop') {
    [2, 4].forEach((b) => clap(bt(bar, b)));
    for (let k = 0; k < (s === 'full16' ? 16 : 8); k++) {
      const step = s === 'full16' ? B / 4 : B / 2;
      const tt = t0 + k * step;
      if (s === 'full16' || k % 2 === 1) hat(tt, s === 'full16' ? (k % 2 ? 0.6 : 0.9) : 1, k % 2 ? 0.03 : 0.05);
    }
    for (let k = 0; k < 8; k++) bassNote(t0 + k * B / 2, B / 2 * 0.92, ROOT[c] * (s === 'drop' && k % 4 === 3 ? 2 : 1));
    pad(t0, 4 * B, CHORD[c], s === 'drop' ? 1.2 : 0.9, s === 'drop' ? 2600 : 1500);
    if (s === 'drop' || bar === 19 || bar === 20) { stab(t0, CHORD[c]); stab(bt(bar, 2.5), CHORD[c], 0.8); stab(bt(bar, 4), CHORD[c], 0.7); }
    if (bar === 8) for (let k = 0; k < 4; k++) snare(bt(8, 4) + k * B / 4, 0.4 + k * 0.12);
    if (bar === 20) for (let k = 0; k < 4; k++) snare(bt(20, 4) + k * B / 4, 0.4 + k * 0.15);
  }
  if (s === 'build') {               // 第 9 小节：只有冲击和上冲，后半军鼓滚奏
    pad(t0, 4 * B, CHORD[c], 0.8, 900);
    riser(bt(9, 1.5), bt(10, 1), 1);
    for (let k = 0; k < 8; k++) snare(bt(9, 3) + k * B / 4, 0.3 + k * 0.09);
  }
  if (s === 'break') {               // 第 13 小节：收，低通铺底，没有贝斯
    pad(t0, 4 * B, CHORD[c], 1.1, 700);
    for (let k = 0; k < 4; k++) hat(t0 + (k + 0.5) * B, 0.5, 0.02);
  }
  if (s === 'build2') {              // 第 14 小节：打字声 + 上冲 + 滚奏，最后半拍静音
    pad(t0, 3.5 * B, CHORD[c], 1, 1000);
    for (let k = 0; k < 28; k++) tick(t0 + 0.08 + k * (1.45 * B) / 28 * 1.0, 0.8);
    riser(bt(14, 1), bt(14, 4.5), 1.1);
    for (let k = 0; k < 8; k++) snare(bt(14, 3) + k * B / 4, 0.3 + k * 0.1);
  }
  if (s === 'calm') {
    pad(t0, 4 * B, CHORD[c], 1, 1100);
    bassNote(t0, 2 * B * 0.95, ROOT[c], 0.8); bassNote(bt(bar, 3), 2 * B * 0.95, ROOT[c], 0.8);
    [2, 4].forEach((b) => clap(bt(bar, b), 0.6));
  }
  if (s === 'end') {
    pad(t0, DUR - t0 - 0.05, CHORD[0], 1.2, 1800);
    bassNote(t0, 1.8, ROOT[0], 1);
  }
}

// 第 11–12 小节：文件打勾音，每半拍一个，音高逐渐升高
const PENTA = [587.33, 659.25, 783.99, 880, 1046.5, 1174.66, 1318.5, 1567.98];
for (let k = 0; k < 16; k++) blip(bt(11, 1) + k * B / 2, PENTA[k % 8] * (k >= 8 ? 1 : 1), 0.9);

hits.forEach((h) => {
  if (h.metal) { metal(h.t, 1); return; }
  impact(h.t, h.big ? 1 : 0.45, !!h.final);
});

// ---------- 混音 ----------
// 底鼓避让
const duck = new Float32Array(N).fill(1);
kicks.forEach((t) => {
  const i0 = idx(t);
  for (let i = 0; i < idx(0.3) && i0 + i < N; i++) duck[i0 + i] = Math.min(duck[i0 + i], 1 - 0.65 * Math.exp(-i / SR / 0.09));
});

// Schroeder 混响
function reverb(input) {
  const combs = [1557, 1617, 1491, 1422, 1277, 1356].map((d) => ({ d, buf: new Float32Array(d), i: 0, f: 0 }));
  const mk = () => [225, 556, 441].map((d) => ({ d, buf: new Float32Array(d), i: 0 }));
  const apL = mk(), apR = mk();
  const ap = (chain, x) => { for (const a of chain) { const b = a.buf[a.i]; const y = -0.5 * x + b; a.buf[a.i] = x + 0.5 * y; a.i = (a.i + 1) % a.d; x = y; } return x; };
  const L = new Float32Array(N), R = new Float32Array(N);
  for (let n = 0; n < N; n++) {
    const x = input[n] * 0.2; let sL = 0, sR = 0;
    combs.forEach((c, k) => {
      const y = c.buf[c.i]; c.f = y * 0.7 + c.f * 0.3; c.buf[c.i] = x + c.f * 0.82; c.i = (c.i + 1) % c.d;
      if (k % 2) sL += y; else sR += y;
    });
    L[n] = ap(apL, sL); R[n] = ap(apR, sR);
  }
  return [L, R];
}
const [rvL, rvR] = reverb(send);

const mixL = new Float32Array(N), mixR = new Float32Array(N);
for (let n = 0; n < N; n++) {
  const t = n / SR;
  const sil = inSilence(t) ? 0.0 : 1;
  const m = music[n] * duck[n] * sil;
  const dry = drums[n] * sil + m + fx[n];
  mixL[n] = dry + rvL[n] * 0.9; mixR[n] = dry + rvR[n] * 0.9;
}
// 自动前级增益：让 99.5% 的样本落在 0.8 以内，只有最响的瞬间被软削波
const abs = Float32Array.from(mixL, (v, i) => Math.max(Math.abs(v), Math.abs(mixR[i]))).sort();
const pre = 0.8 / abs[Math.floor(N * 0.995)];
let clipped = 0;
const outL = new Float32Array(N), outR = new Float32Array(N);
let peak = 0;
for (let n = 0; n < N; n++) {
  const t = n / SR;
  const fade = Math.min(1, (DUR - t) / 0.8);
  const xl = mixL[n] * pre, xr = mixR[n] * pre;
  if (Math.abs(xl) > 1.2) clipped++;
  const l = Math.tanh(xl) * fade, r = Math.tanh(xr) * fade;
  outL[n] = l; outR[n] = r; peak = Math.max(peak, Math.abs(l), Math.abs(r));
}
console.log('pre-gain', pre.toFixed(3), 'samples driven >1.2:', (clipped / N * 100).toFixed(3) + '%');
const g = 0.89 / peak;

const out = process.argv[2];
if (!out) { console.error('用法：node music.mjs <输出.wav>'); process.exit(2); }
const buf = Buffer.alloc(44 + N * 4);
buf.write('RIFF', 0); buf.writeUInt32LE(36 + N * 4, 4); buf.write('WAVE', 8);
buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(2, 22);
buf.writeUInt32LE(SR, 24); buf.writeUInt32LE(SR * 4, 28); buf.writeUInt16LE(4, 32); buf.writeUInt16LE(16, 34);
buf.write('data', 36); buf.writeUInt32LE(N * 4, 40);
for (let n = 0; n < N; n++) {
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, outL[n] * g)) * 32767), 44 + n * 4);
  buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, outR[n] * g)) * 32767), 46 + n * 4);
}
fs.writeFileSync(out, buf);
console.log('wrote', out, 'duration', DUR.toFixed(3), 's, gain', g.toFixed(3));
