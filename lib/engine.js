import { $, clamp, fmtTime } from './util.js';
import { DEMOS, getDemo } from './synth.js';
import { makePeaks, makeOverview, detectBpm } from './analysis.js';
import { knobHTML, makeKnob, makeFader } from './controls.js';
import { wavBlob } from './wav.js';
import { createBackdrop, createOrb, hexA, lerpColor } from './visuals.js';
import { makeDemoArt, makeFallbackArt, extractCover, toThumb, videoFrame } from './art.js';

// Mesin Spinify: dua deck, mixer, efek, pad, dan perpustakaan lagu.
// Dipanggil sekali dari useEffect, mengembalikan fungsi pembersih.
export function initSpinify() {
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const cssv = n => getComputedStyle(document.documentElement).getPropertyValue(n).trim();
const C = { a: cssv('--a'), b: cssv('--b'), hot: cssv('--hot'), ok: cssv('--ok'), warn: cssv('--warn'), well: cssv('--well'), text: cssv('--text'), dim: cssv('--dim') };
const HOTCOL = ['#ff4d5e', '#fce100', '#6ccb5f', '#ff9d3d'];
function fit(c) {
  const w = Math.max(1, Math.round(c.clientWidth * DPR)), h = Math.max(1, Math.round(c.clientHeight * DPR));
  if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
}

/* ============ Audio engine ============ */
let ctx = null;
const M = {};          // simpul master
const decks = {};
const statusEl = $('#status');
let toastT = 0;
function toast(msg) { statusEl.textContent = msg; statusEl.classList.remove('flash'); void statusEl.offsetWidth; statusEl.classList.add('flash'); clearTimeout(toastT); toastT = setTimeout(() => { statusEl.textContent = ctx ? `Audio aktif · ${(ctx.sampleRate / 1000).toFixed(1)} kHz` : 'Tekan PLAY untuk mengaktifkan audio.'; }, 3000); }

let noiseBuf = null;
function ensureAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return ctx; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) { statusEl.textContent = 'Browser ini tidak mendukung Web Audio.'; throw new Error('no webaudio'); }
  ctx = new AC({ latencyHint: 'interactive' });
  const c = ctx;
  M.bus = c.createGain();
  M.comp = c.createDynamicsCompressor();
  M.comp.threshold.value = -8; M.comp.knee.value = 6; M.comp.ratio.value = 12; M.comp.attack.value = .003; M.comp.release.value = .12;
  M.vol = c.createGain(); M.vol.gain.value = .8;
  M.an = c.createAnalyser(); M.an.fftSize = 2048; M.an.smoothingTimeConstant = .8;
  M.bus.connect(M.comp); M.comp.connect(M.vol); M.vol.connect(M.an); M.an.connect(c.destination);
  if (c.createMediaStreamDestination) { M.rec = c.createMediaStreamDestination(); M.an.connect(M.rec); }
  M.fbuf = new Uint8Array(M.an.frequencyBinCount);
  M.tbuf = new Float32Array(M.an.fftSize);
  // echo
  M.delay = c.createDelay(2); M.delay.delayTime.value = .45;
  M.fb = c.createGain(); M.fb.gain.value = .45;
  M.echoSend = c.createGain(); M.echoSend.gain.value = 0;
  M.bus.connect(M.echoSend); M.echoSend.connect(M.delay); M.delay.connect(M.fb); M.fb.connect(M.delay); M.delay.connect(M.comp);
  // reverb
  const irLen = Math.floor(c.sampleRate * 1.8), ir = c.createBuffer(2, irLen, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < irLen; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3); }
  M.conv = c.createConvolver(); M.conv.buffer = ir;
  M.revSend = c.createGain(); M.revSend.gain.value = 0;
  M.bus.connect(M.revSend); M.revSend.connect(M.conv); M.conv.connect(M.comp);
  // sfx
  M.sfx = c.createGain(); M.sfx.gain.value = .9; M.sfx.connect(M.comp);
  noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
  const nd = noiseBuf.getChannelData(0); for (let i = 0; i < nd.length; i++) nd[i] = Math.random() * 2 - 1;
  Object.values(decks).forEach(d => d.initNodes());
  applyMaster(); applyXf();
  statusEl.textContent = `Audio aktif · ${(c.sampleRate / 1000).toFixed(1)} kHz`; statusEl.classList.add('on');
  return c;
}

const eqDb = v => v < 0 ? 40 * v : 6 * v;
class Deck {
  constructor(id) {
    this.id = id; this.root = $('#deck' + id);
    this.col = id === 'A' ? C.a : C.b;
    Object.assign(this, { buf: null, peaks: null, ov: null, bpm: 120, anchorT: 0, p0: 0, t0: 0, playing: false, scratchOnly: false, src: null,
      loop: null, cue: 0, hot: [null, null, null, null], pct: 0, base: 1, nudge: 0, range: 8, scr: null, bend: 0, angle: 0, cueHeld: false,
      taps: [], vu: 0, delMode: false, xfg: 1, last: {}, brk: null });
    this.par = { trim: 0, hi: 0, mid: 0, low: 0, filt: 0, vol: .8 };
    this.q = s => this.root.querySelector(s);
    this.wave = this.q('.wave'); this.ovw = this.q('.ovw'); this.wg = this.wave.getContext('2d'); this.og = this.ovw.getContext('2d');
    this.vuC = $('#vu' + id); this.vbuf = new Float32Array(512);
    this.bind();
  }
  get dur() { return this.buf ? this.buf.duration : 0; }
  get rate() { return this.scr ? this.bend : this.base * (1 + this.nudge); }
  region() { return this.loop ? [this.loop.a, this.loop.b] : [0, this.dur]; }
  getPos() {
    if (!this.buf) return 0;
    if (!this.playing || !ctx) return this.p0;
    let p = this.p0 + (ctx.currentTime - this.t0) * this.rate;
    const [a, b] = this.region();
    if (p >= b && b > a) p = a + ((p - a) % (b - a));
    return p;
  }
  anchor() { if (this.playing && ctx) { this.p0 = this.getPos(); this.t0 = ctx.currentTime; } }
  initNodes() {
    const c = ctx, P = this.par;
    this.trim = c.createGain();
    this.low = c.createBiquadFilter(); this.low.type = 'lowshelf'; this.low.frequency.value = 250;
    this.mid = c.createBiquadFilter(); this.mid.type = 'peaking'; this.mid.frequency.value = 1000; this.mid.Q.value = .9;
    this.high = c.createBiquadFilter(); this.high.type = 'highshelf'; this.high.frequency.value = 4000;
    this.filt = c.createBiquadFilter(); this.filt.type = 'lowpass'; this.filt.frequency.value = 22000; this.filt.Q.value = .7;
    this.ch = c.createGain(); this.xf = c.createGain();
    this.an = c.createAnalyser(); this.an.fftSize = 512;
    this.trim.connect(this.low); this.low.connect(this.mid); this.mid.connect(this.high); this.high.connect(this.filt); this.filt.connect(this.ch);
    this.ch.connect(this.an); this.ch.connect(this.xf); this.xf.connect(M.bus);
    this.applyPar('trim'); this.applyPar('hi'); this.applyPar('mid'); this.applyPar('low'); this.applyPar('filt'); this.applyPar('vol');
  }
  applyPar(k) {
    if (!ctx) return;
    const t = ctx.currentTime, P = this.par;
    if (k === 'trim') this.trim.gain.setTargetAtTime(Math.pow(10, P.trim * 12 / 20), t, .015);
    if (k === 'hi') this.high.gain.setTargetAtTime(eqDb(P.hi), t, .015);
    if (k === 'mid') this.mid.gain.setTargetAtTime(eqDb(P.mid), t, .015);
    if (k === 'low') this.low.gain.setTargetAtTime(eqDb(P.low), t, .015);
    if (k === 'vol') this.ch.gain.setTargetAtTime(P.vol * P.vol * 1.2, t, .012);
    if (k === 'filt') {
      const v = P.filt;
      if (Math.abs(v) < .03) { this.filt.type = 'lowpass'; this.filt.frequency.setTargetAtTime(22000, t, .02); this.filt.Q.value = .7; }
      else if (v < 0) { this.filt.type = 'lowpass'; this.filt.Q.value = 1.4; this.filt.frequency.setTargetAtTime(20000 * Math.pow(80 / 20000, -v), t, .02); }
      else { this.filt.type = 'highpass'; this.filt.Q.value = 1.4; this.filt.frequency.setTargetAtTime(20 * Math.pow(900, v), t, .02); }
    }
  }
  /* --- sumber audio --- */
  startSource() {
    if (!this.buf || !ctx) return;
    this.stopSource();
    const s = ctx.createBufferSource(); s.buffer = this.buf; s.loop = true;
    const [a, b] = this.region(); s.loopStart = a; s.loopEnd = b;
    s.playbackRate.value = this.rate; s.connect(this.trim);
    this.src = s; this.t0 = ctx.currentTime; s.start(0, clamp(this.p0, 0, this.dur - .01)); this.playing = true;
  }
  stopSource() { if (this.src) { try { this.src.stop(); } catch (e) {} this.src.disconnect(); this.src = null; } }
  changeRate(fn) { this.anchor(); fn(); if (this.src) this.src.playbackRate.value = this.rate; }
  /* --- transport --- */
  toggle() {
    ensureAudio(); if (!this.buf) return;
    if (this.cueHeld) { this.cueHeld = false; return; }
    if (this.brk) { this.stopBrake(); return; }
    if (this.playing && !this.scratchOnly) { this.p0 = this.getPos(); this.stopSource(); this.playing = false; }
    else { this.scratchOnly = false; this.startSource(); }
  }
  /* --- brake: platter melambat sampai berhenti --- */
  brake() {
    ensureAudio(); if (!this.buf || !this.playing || this.scratchOnly || this.scr) return;
    if (this.brk) { this.stopBrake(); return; }
    this.brk = { t0: performance.now(), dur: 1500 };
    toast(`Deck ${this.id} direm. Tekan PLAY untuk membatalkan.`);
  }
  stopBrake() { this.brk = null; this.changeRate(() => { this.nudge = 0; }); }
  stepBrake() {
    if (!this.playing) { this.brk = null; this.nudge = 0; return; }
    const k = Math.min(1, (performance.now() - this.brk.t0) / this.brk.dur), f = Math.pow(1 - k, 1.6);
    this.changeRate(() => { this.nudge = f - 1; });
    if (k >= 1) { this.brk = null; this.p0 = this.getPos(); this.stopSource(); this.playing = false; this.nudge = 0; }
  }
  cueDown() {
    ensureAudio(); if (!this.buf) return;
    if (this.playing) { this.stopSource(); this.playing = false; this.p0 = this.cue; this.cueHeld = false; }
    else { if (Math.abs(this.p0 - this.cue) > .02) this.cue = this.p0; this.startSource(); this.cueHeld = true; }
  }
  cueUp() { if (this.cueHeld) { this.cueHeld = false; this.stopSource(); this.playing = false; this.p0 = this.cue; } }
  seek(t) {
    if (!this.buf) return;
    if (this.loop && (t < this.loop.a || t >= this.loop.b)) this.clearLoop();
    this.p0 = clamp(t, 0, this.dur - .01);
    if (this.playing && ctx) this.startSource();
  }
  setPct(p, fromFader) {
    this.changeRate(() => { this.pct = p; this.base = 1 + p / 100; });
    if (!fromFader) this.tempo.set(p, true);
  }
  setRange(r) { this.range = r; this.tempo.setRange(-r, r); this.q('.range').textContent = '±' + r + '%'; }
  setLoop(n) {
    if (!this.buf) return; ensureAudio();
    if (this.loop && this.loop.n === n) { this.clearLoop(); return; }
    this.anchor();
    const bl = 60 / this.bpm, pos = this.getPos();
    let a = this.anchorT + Math.round((pos - this.anchorT) / bl) * bl; if (a < 0) a = 0;
    let b = Math.min(this.dur, a + n * bl);
    this.loop = { a, b, n };
    if (this.src) { this.src.loopStart = a; this.src.loopEnd = b; }
  }
  clearLoop() {
    if (!this.loop) return;
    const pos = this.getPos(); this.loop = null;
    if (this.playing && ctx) { this.p0 = pos; this.t0 = ctx.currentTime; } else this.p0 = pos;
    if (this.src) { this.src.loopStart = 0; this.src.loopEnd = this.dur; }
  }
  other() { return decks[this.id === 'A' ? 'B' : 'A']; }
  sync() {
    const o = this.other(); if (!o.buf || !this.buf) return;
    const target = o.bpm * o.base / this.bpm, pct = (target - 1) * 100;
    const need = [8, 16, 50].find(r => Math.abs(pct) <= r);
    if (!need) { toast('Selisih tempo terlalu jauh untuk di-sync.'); return; }
    if (need > this.range) this.setRange(need);
    this.setPct(pct);
    if (this.playing && o.playing && ctx && !this.scr) {
      const bo = 60 / o.bpm, bm = 60 / this.bpm;
      const po = ((o.getPos() - o.anchorT) / bo) % 1, pm = ((this.getPos() - this.anchorT) / bm) % 1;
      let d = po - pm; d -= Math.round(d);
      this.seek(this.getPos() + d * bm);
    }
    toast(`Deck ${this.id} disamakan dengan Deck ${o.id}: ${(this.bpm * this.base).toFixed(1)} BPM`);
  }
  tap() {
    const now = performance.now();
    if (this.taps.length && now - this.taps[this.taps.length - 1] > 2000) this.taps = [];
    this.taps.push(now); if (this.taps.length > 8) this.taps.shift();
    if (this.taps.length >= 3) {
      const iv = (this.taps[this.taps.length - 1] - this.taps[0]) / (this.taps.length - 1);
      const eff = 60000 / iv; this.setBpm(Math.round(eff / this.rate * 10) / 10);
    }
  }
  setBpm(v) { if (v >= 40 && v <= 240) { this.bpm = v; this.q('.bpm-in').value = v.toFixed(1); if (this.loop) this.clearLoop(); } }
  hotPad(i) {
    if (!this.buf) return; ensureAudio();
    if (this.delMode) { this.hot[i] = null; this.delMode = false; this.q('.del').classList.remove('act'); return; }
    if (this.hot[i] == null) this.hot[i] = this.getPos(); else this.seek(this.hot[i]);
    const rc = this.root.querySelectorAll('.hc')[i].getBoundingClientRect();
    bg.burst(rc.left + rc.width / 2, rc.top + rc.height / 2, HOTCOL[i], 14);
  }
  /* --- scratch --- */
  jogAngle(e) { const r = this.q('.jog').getBoundingClientRect(); return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) * 180 / Math.PI; }
  jogDown(e) {
    ensureAudio(); if (!this.buf) return;
    const jog = this.q('.jog'); jog.setPointerCapture(e.pointerId);
    if (!this.playing) { this.scratchOnly = true; this.bend = 0; this.scr = { ang: this.jogAngle(e), t: performance.now(), v: 0, last: performance.now() }; this.startSource(); }
    else { this.anchor(); this.scr = { ang: this.jogAngle(e), t: performance.now(), v: 0, last: performance.now() }; this.bend = 0; if (this.src) this.src.playbackRate.value = 0; }
  }
  jogMove(e) {
    if (!this.scr) return;
    const a = this.jogAngle(e); let d = a - this.scr.ang; d = ((d + 540) % 360) - 180;
    const now = performance.now(), dt = (now - this.scr.t) / 1000;
    this.scr.ang = a; this.scr.t = now; this.scr.last = now; this.angle += d;
    if (dt > 0) this.scr.v = this.scr.v * .5 + (d / dt) * .5;
    this.setBend(clamp(this.scr.v / 200, 0, 4));
  }
  setBend(r) { this.anchor(); this.bend = r; if (this.src) this.src.playbackRate.value = r; }
  jogUp() {
    if (!this.scr) return;
    this.anchor(); this.scr = null;
    if (this.scratchOnly) { this.scratchOnly = false; this.stopSource(); this.playing = false; }
    else if (this.src) this.src.playbackRate.value = this.rate;
  }
  /* --- muat track --- */
  setArt(url) {
    this.art = url || null;
    const has = !!url, img = has ? `url("${url}")` : '';
    this.q('.plabel').style.backgroundImage = img;
    this.q('.d-art').style.backgroundImage = img;
    this.q('.plat').classList.toggle('has-art', has);
    this.q('.d-art').classList.toggle('on', has);
  }
  async setArtFile(file) {
    if (!file || !/^image\//.test(file.type)) { toast('Pilih file gambar (JPG, PNG, atau WebP).'); return; }
    const url = await toThumb(file);
    if (url) { this.setArt(url); toast('Gambar deck ' + this.id + ' diganti.'); } else toast('Gambar tidak bisa dibaca.');
  }
  setTrack(buf, name, sub, bpm, anchorT, art) {
    if (this.playing) { this.stopSource(); this.playing = false; }
    this.scr = null; this.scratchOnly = false; this.loop = null; this.brk = null; this.nudge = 0;
    this.buf = buf; this.p0 = 0; this.cue = 0; this.hot = [null, null, null, null]; this.anchorT = anchorT || 0;
    this.peaks = makePeaks(buf); this.ov = makeOverview(this.peaks);
    this.setName(name); this.q('.d-sub').textContent = sub;
    this.setBpm(bpm);
    this.setArt(art);
    this.root.classList.remove('swap'); void this.root.offsetWidth; this.root.classList.add('swap');
    clearTimeout(this.swT); this.swT = setTimeout(() => this.root.classList.remove('swap'), 1000);
  }
  setName(name) {
    const el = this.q('.d-name'); el.textContent = '';
    const sp = document.createElement('span'); sp.className = 'mq'; sp.textContent = name; el.appendChild(sp);
    requestAnimationFrame(() => { const over = sp.scrollWidth - el.clientWidth; if (over > 4) { sp.style.setProperty('--shift', (-over - 6) + 'px'); sp.classList.add('scroll'); } });
  }
  loadDemo(id) {
    const d = DEMOS.find(x => x.id === id);
    this.setTrack(getDemo(id), d.name, d.sub, d.bpm, 0, makeDemoArt(id));
  }
  loadTrack(t) {
    this.setTrack(t.buf, t.name, `${t.video ? 'Audio dari video' : 'File'} · ${fmtTime(t.buf.duration).replace(/\.\d/, '')} · BPM terdeteksi`, t.bpm, t.anchor, t.art);
    this.q('.sel').selectedIndex = -1;
  }
  loadFile(file) { if (file) libAdd([file], this); }
  /* --- DOM --- */
  bind() {
    const q = this.q;
    const sel = q('.sel');
    sel.innerHTML = DEMOS.map(d => `<option value="${d.id}">${d.name}</option>`).join('');
    sel.addEventListener('change', () => this.loadDemo(sel.value));
    const file = q('.file');
    q('.openlbl').addEventListener('click', () => { try { ensureAudio(); } catch (e) {} });
    file.addEventListener('change', () => { libAdd([...file.files], this); file.value = ''; });
    this.root.addEventListener('dragover', e => { e.preventDefault(); });
    this.root.addEventListener('drop', e => {
      e.preventDefault();
      const fs = e.dataTransfer ? [...e.dataTransfer.files] : [];
      const img = fs.find(f => /^image\//.test(f.type)), rest = fs.filter(f => f !== img);
      if (img) this.setArtFile(img);
      if (rest.length) libAdd(rest, this);
    });
    const artIn = q('.artfile');
    artIn.addEventListener('change', () => { this.setArtFile(artIn.files[0]); artIn.value = ''; });
    q('.play').addEventListener('click', () => this.toggle());
    const cue = q('.cue');
    cue.addEventListener('pointerdown', e => { cue.setPointerCapture(e.pointerId); this.cueDown(); });
    cue.addEventListener('pointerup', () => this.cueUp()); cue.addEventListener('pointercancel', () => this.cueUp());
    q('.sync').addEventListener('click', () => this.sync());
    q('.brake').addEventListener('click', () => this.brake());
    [['.nm', -.06], ['.np', .06]].forEach(([s, v]) => {
      const b = q(s);
      b.addEventListener('pointerdown', e => { b.setPointerCapture(e.pointerId); this.changeRate(() => { this.nudge = v; }); });
      const rel = () => { if (this.nudge) this.changeRate(() => { this.nudge = 0; }); };
      b.addEventListener('pointerup', rel); b.addEventListener('pointercancel', rel);
    });
    q('.tap').addEventListener('click', () => this.tap());
    q('.grid').addEventListener('click', () => { if (this.buf) { this.anchorT = this.getPos(); toast(`Grid deck ${this.id} dipasang di posisi ini.`); } });
    q('.bpm-in').addEventListener('change', e => this.setBpm(parseFloat(e.target.value) || this.bpm));
    q('.range').addEventListener('click', () => { const r = [8, 16, 50]; this.setRange(r[(r.indexOf(this.range) + 1) % 3]); });
    this.tempo = makeFader(q('.tempo'), { orient: 'v', min: -8, max: 8, def: 0,
      snap: (v, a, b) => Math.abs(v) < (b - a) * .008 ? 0 : v, onInput: v => this.setPct(v, true) });
    q('.tempo').classList.add('mid');
    q('.d-badge').textContent = this.id;
    this.leds = [...this.root.querySelectorAll('.leds i')];
    const hcs = this.root.querySelectorAll('.hc');
    hcs.forEach((b, i) => {
      b.style.setProperty('--hc', HOTCOL[i]);
      b.addEventListener('click', () => this.hotPad(i));
      b.addEventListener('contextmenu', e => { e.preventDefault(); this.hot[i] = null; });
    });
    q('.del').addEventListener('click', () => { this.delMode = !this.delMode; q('.del').classList.toggle('act', this.delMode); });
    this.root.querySelectorAll('.lp').forEach(b => b.addEventListener('click', () => this.setLoop(+b.dataset.n)));
    this.ovw.addEventListener('pointerdown', e => {
      if (!this.buf) return; ensureAudio(); this.ovw.setPointerCapture(e.pointerId);
      const go = ev => { const r = this.ovw.getBoundingClientRect(); this.seek(clamp((ev.clientX - r.left) / r.width, 0, 1) * this.dur); };
      go(e); const mv = ev => go(ev); const up = () => { this.ovw.removeEventListener('pointermove', mv); this.ovw.removeEventListener('pointerup', up); };
      this.ovw.addEventListener('pointermove', mv); this.ovw.addEventListener('pointerup', up);
    });
    const jog = q('.jog');
    jog.addEventListener('pointerdown', e => this.jogDown(e));
    jog.addEventListener('pointermove', e => this.jogMove(e));
    jog.addEventListener('pointerup', () => this.jogUp()); jog.addEventListener('pointercancel', () => this.jogUp());
    // knob strip
    const id = this.id, P = this.par;
    const mk = (k, label) => makeKnob($(`#k-${id}-${k}`), { min: -1, max: 1, def: 0, onInput: v => { P[k] = v; this.applyPar(k); } });
    mk('trim'); mk('hi'); mk('mid'); mk('low'); mk('filt');
    this.vol = makeFader($(`#vol${id}`), { orient: 'v', min: 0, max: 1, def: .8, onInput: v => { P.vol = v; this.applyPar('vol'); } });
  }
  setText(el, s) { if (this.last[el] !== s) { this.last[el] = s; this.q(el).textContent = s; } }
  frame(dt) {
    if (this.brk) this.stepBrake();
    const pos = this.getPos(), on = this.playing && !this.scratchOnly;
    // scratch: kecepatan meluruh bila tangan berhenti
    if (this.scr && performance.now() - this.scr.last > 70 && this.bend !== 0) { this.scr.v = 0; this.setBend(0); }
    if (!this.scr && on) this.angle += this.rate * 200 * dt;
    this.q('.plat').style.transform = `rotate(${this.angle % 360}deg)`;
    this.q('.play').classList.toggle('act', on);
    this.root.classList.toggle('on', on);
    let beat = 0, idx = -1;
    if (on && this.buf && !this.scr) {
      const ph = (pos - this.anchorT) / (60 / this.bpm); idx = Math.floor(ph);
      beat = Math.exp(-(ph - idx) * 5) * (((idx % 4) + 4) % 4 === 0 ? 1 : .6);
    }
    if (reduce) beat = 0;
    if (Math.abs(beat - (this.lastBeat || 0)) > .015) { this.lastBeat = beat; this.root.style.setProperty('--beat', beat.toFixed(3)); }
    if (idx !== this.lastIdx) { this.lastIdx = idx; const bi = ((idx % 4) + 4) % 4; this.leds.forEach((l, i) => l.classList.toggle('on', idx >= 0 && i === bi)); }
    this.beat = beat;
    this.q('.cue').classList.toggle('act', this.cueHeld);
    this.q('.brake').classList.toggle('act', !!this.brk);
    this.root.querySelectorAll('.lp').forEach(b => b.classList.toggle('act', !!this.loop && this.loop.n === +b.dataset.n));
    this.root.querySelectorAll('.hc').forEach((b, i) => { b.classList.toggle('set', this.hot[i] != null); });
    this.setText('.t-el', fmtTime(pos));
    this.setText('.t-rem', '-' + fmtTime(this.dur - pos));
    this.setText('.bpm', this.buf ? (this.bpm * this.rate).toFixed(1) : '--');
    this.setText('.pitch', (this.pct >= 0 ? '+' : '') + this.pct.toFixed(1) + '%');
    this.drawZoom(pos); this.drawOvw(pos);
    if (ctx && this.an) { this.vu = Math.max(this.level(this.an), this.vu - dt * 1.4); } else this.vu = 0;
    this.vpk = Math.max(this.vu, (this.vpk || 0) - dt * .35);
    drawVU(this.vuC, this.vu, this.vpk);
  }
  level(an) {
    an.getFloatTimeDomainData(this.vbuf); let pk = 0;
    for (let i = 0; i < this.vbuf.length; i++) { const v = Math.abs(this.vbuf[i]); if (v > pk) pk = v; }
    return clamp((20 * Math.log10(pk + 1e-6) + 48) / 48, 0, 1);
  }
  drawZoom(pos) {
    const c = this.wave, g = this.wg; fit(c);
    const W = c.width, H = c.height; g.fillStyle = C.well; g.fillRect(0, 0, W, H);
    if (!this.buf) { g.fillStyle = C.dim; g.font = `${12 * DPR}px monospace`; g.textAlign = 'center'; g.fillText('Memuat track…', W / 2, H / 2 + 4); return; }
    const win = 6, t0 = pos - win / 2, mid = H / 2, sr = this.buf.sampleRate, pk = this.peaks, dur = this.dur;
    const bl = 60 / this.bpm;
    for (let n = Math.ceil((t0 - this.anchorT) / bl); ; n++) {
      const t = this.anchorT + n * bl; if (t > pos + win / 2) break;
      const x = Math.round((t - t0) / win * W), bar = ((n % 4) + 4) % 4 === 0;
      g.fillStyle = bar ? 'rgba(255,255,255,.34)' : 'rgba(255,255,255,.13)'; g.fillRect(x, 0, bar ? 2 * DPR : DPR, H);
    }
    const step = 2 * DPR; let cur = '';
    for (let x = 0; x < W; x += step) {
      const t = t0 + (x / W) * win; if (t < 0 || t >= dur) continue;
      const i0 = Math.floor(t * sr / 256), i1 = Math.floor((t + win / W * step) * sr / 256); let m = 0;
      for (let i = i0; i <= i1; i++) { const v = pk[i] || 0; if (v > m) m = v; }
      const f = x < W / 2 ? 'dim' : 'full'; if (f !== cur) { cur = f; g.globalAlpha = f === 'dim' ? .45 : 1; g.fillStyle = this.col; }
      const h = Math.max(1, m * H * .46); g.fillRect(x, mid - h, step - 1, h * 2);
    }
    g.globalAlpha = 1;
    const X = t => (t - t0) / win * W;
    if (this.loop) { g.globalAlpha = .22; g.fillStyle = C.ok; g.fillRect(X(this.loop.a), 0, X(this.loop.b) - X(this.loop.a), H); g.globalAlpha = 1; g.fillStyle = C.ok; g.fillRect(X(this.loop.a), 0, 2 * DPR, H); g.fillRect(X(this.loop.b), 0, 2 * DPR, H); }
    g.fillStyle = C.warn; g.fillRect(X(this.cue), 0, 2 * DPR, H);
    this.hot.forEach((h, i) => { if (h != null) { g.fillStyle = HOTCOL[i]; g.fillRect(X(h), 0, 2 * DPR, H); g.fillRect(X(h), 0, 12 * DPR, 12 * DPR); g.fillStyle = '#000'; g.font = `700 ${9 * DPR}px monospace`; g.textAlign = 'left'; g.fillText(i + 1, X(h) + 3 * DPR, 9.5 * DPR); } });
    const bt = this.beat || 0;
    if (bt > .01) { g.globalAlpha = .10 * bt; g.fillStyle = this.col; g.fillRect(0, 0, W, H); g.globalAlpha = 1; }
    const ef = g.createLinearGradient(0, 0, W, 0);
    ef.addColorStop(0, hexA(C.well, 1)); ef.addColorStop(.12, hexA(C.well, 0)); ef.addColorStop(.88, hexA(C.well, 0)); ef.addColorStop(1, hexA(C.well, 1));
    g.fillStyle = ef; g.fillRect(0, 0, W, H);
    const pg = g.createLinearGradient(W / 2 - 14 * DPR, 0, W / 2 + 14 * DPR, 0);
    pg.addColorStop(0, 'rgba(255,255,255,0)'); pg.addColorStop(.5, `rgba(255,255,255,${.18 + .35 * bt})`); pg.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = pg; g.fillRect(W / 2 - 14 * DPR, 0, 28 * DPR, H);
    g.fillStyle = '#fff'; g.fillRect(W / 2 - DPR, 0, 2 * DPR, H);
  }
  drawOvw(pos) {
    const c = this.ovw, g = this.og; fit(c);
    const W = c.width, H = c.height; g.fillStyle = C.well; g.fillRect(0, 0, W, H);
    if (!this.buf) return;
    const N = this.ov.length, px = pos / this.dur * W, bw = Math.max(1, W / N);
    for (let i = 0; i < N; i++) {
      const x = i / N * W, h = Math.max(1, this.ov[i] * H * .46);
      g.globalAlpha = x < px ? .35 : .95; g.fillStyle = this.col; g.fillRect(x, H / 2 - h, bw + .5, h * 2);
    }
    g.globalAlpha = 1;
    const X = t => t / this.dur * W;
    if (this.loop) { g.globalAlpha = .3; g.fillStyle = C.ok; g.fillRect(X(this.loop.a), 0, Math.max(2, X(this.loop.b) - X(this.loop.a)), H); g.globalAlpha = 1; }
    g.fillStyle = C.warn; g.fillRect(X(this.cue), 0, DPR, H);
    this.hot.forEach((h, i) => { if (h != null) { g.fillStyle = HOTCOL[i]; g.fillRect(X(h), 0, 2 * DPR, H); } });
    g.fillStyle = '#fff'; g.fillRect(px - DPR, 0, 2 * DPR, H);
  }
}

/* ============ Mixer, crossfader, master ============ */
let xfCurve = 'mix', xfVal = 0, xfCtl, dkXf, masterKnob, echoKnob, revKnob, autoRaf = 0;
function xfGains() {
  const x = (xfVal + 1) / 2;
  if (xfCurve === 'cut') return [x < .92 ? 1 : (1 - x) / .08, x > .08 ? 1 : x / .08];
  return [Math.cos(x * Math.PI / 2), Math.sin(x * Math.PI / 2)];
}
function applyXf() {
  const [ga, gb] = xfGains(); decks.A.xfg = ga; decks.B.xfg = gb;
  if (!ctx || !decks.A.xf) return;
  decks.A.xf.gain.setTargetAtTime(ga, ctx.currentTime, .008); decks.B.xf.gain.setTargetAtTime(gb, ctx.currentTime, .008);
}
let masterVal = .8, echoVal = 0, revVal = 0;
function applyMaster() {
  if (!ctx) return; const t = ctx.currentTime;
  M.vol.gain.setTargetAtTime(masterVal, t, .015);
  M.echoSend.gain.setTargetAtTime(echoVal * .8, t, .02);
  M.revSend.gain.setTargetAtTime(revVal * .9, t, .02);
}
function autoFade() {
  cancelAnimationFrame(autoRaf);
  const from = xfVal, to = from < 0 ? 1 : -1, dur = 8000, t0 = performance.now();
  const step = now => { const k = Math.min(1, (now - t0) / dur); xfCtl.set(from + (to - from) * k); if (k < 1) autoRaf = requestAnimationFrame(step); };
  autoRaf = requestAnimationFrame(step);
  toast('Transisi otomatis 8 detik ke Deck ' + (to > 0 ? 'B' : 'A') + '.');
}

/* ============ Meter dan spektrum ============ */
function drawVU(c, lvl, pk = 0) {
  fit(c); const g = c.getContext('2d'), W = c.width, H = c.height, n = 16, gap = 2 * DPR, h = (H - gap * (n - 1)) / n;
  g.clearRect(0, 0, W, H);
  const pi = Math.min(n - 1, Math.floor(pk * n));
  for (let i = 0; i < n; i++) {
    const col = i >= 14 ? C.hot : i >= 11 ? C.warn : C.ok, y = H - (i + 1) * h - i * gap;
    if (lvl > (i + .5) / n) { g.shadowColor = col; g.shadowBlur = 6 * DPR; g.fillStyle = col; }
    else if (i === pi && pk > .05) { g.shadowBlur = 0; g.fillStyle = col; g.globalAlpha = .85; }
    else { g.shadowBlur = 0; g.fillStyle = 'rgba(255,255,255,.08)'; }
    g.fillRect(0, y, W, h); g.globalAlpha = 1;
  }
  g.shadowBlur = 0;
}
const specC = $('#spec'), specG = specC.getContext('2d');
const BARS = 56, EDGES = Array.from({ length: BARS + 1 }, (_, i) => Math.round(2 * Math.pow(620 / 2, i / BARS)));
const specVals = new Float32Array(BARS), specPeaks = new Float32Array(BARS);
function drawSpec(dt) {
  fit(specC); const W = specC.width, H = specC.height; specG.clearRect(0, 0, W, H);
  if (ctx && M.an) M.an.getByteFrequencyData(M.fbuf);
  const bw = W / BARS;
  for (let i = 0; i < BARS; i++) {
    let m = 0; if (ctx && M.fbuf) for (let k = EDGES[i]; k <= Math.max(EDGES[i], EDGES[i + 1] - 1); k++) if (M.fbuf[k] > m) m = M.fbuf[k];
    const tgt = m / 255; specVals[i] = tgt > specVals[i] ? tgt : specVals[i] - dt * 1.2; if (specVals[i] < 0) specVals[i] = 0;
    specPeaks[i] = Math.max(specVals[i], specPeaks[i] - dt * .5);
    const idle = .04 + .03 * Math.sin(performance.now() / 600 + i * .5);
    const v = Math.max(specVals[i], idle);
    const h = Math.max(2 * DPR, v * (H - 8 * DPR)), col = lerpColor(C.a, C.b, i / BARS);
    specG.shadowColor = col; specG.shadowBlur = specVals[i] > .15 ? 10 * DPR * specVals[i] : 0;
    specG.fillStyle = col; specG.globalAlpha = specVals[i] > .02 ? .95 : .35;
    specG.fillRect(i * bw + 1, H - h - 2 * DPR, bw - 2, h);
    specG.shadowBlur = 0; specG.globalAlpha = .9; specG.fillStyle = C.text;
    if (specPeaks[i] > .05) specG.fillRect(i * bw + 1, H - specPeaks[i] * (H - 8 * DPR) - 5 * DPR, bw - 2, 2 * DPR);
  }
  specG.globalAlpha = 1;
}

/* ============ Sample pad ============ */
const PADS = [
  { n: 'KICK', k: '1', c: '#ff4d5e', f: t => { const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + .12); g.gain.setValueAtTime(1, t); g.gain.exponentialRampToValueAtTime(.001, t + .45); o.connect(g); g.connect(M.sfx); o.start(t); o.stop(t + .5); } },
  { n: 'SNARE', k: '2', c: '#fce100', f: t => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1800; const g = ctx.createGain(); g.gain.setValueAtTime(.8, t); g.gain.exponentialRampToValueAtTime(.001, t + .22); s.connect(f); f.connect(g); g.connect(M.sfx); s.start(t); s.stop(t + .25); const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.value = 190; const g2 = ctx.createGain(); g2.gain.setValueAtTime(.5, t); g2.gain.exponentialRampToValueAtTime(.001, t + .12); o.connect(g2); g2.connect(M.sfx); o.start(t); o.stop(t + .15); } },
  { n: 'HAT', k: '3', c: '#6ccb5f', f: t => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'highpass'; f.frequency.value = 7500; const g = ctx.createGain(); g.gain.setValueAtTime(.45, t); g.gain.exponentialRampToValueAtTime(.001, t + .09); s.connect(f); f.connect(g); g.connect(M.sfx); s.start(t); s.stop(t + .12); } },
  { n: 'CLAP', k: '4', c: '#ff9d3d', f: t => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 1500; f.Q.value = 1; const g = ctx.createGain(); g.gain.setValueAtTime(0, t); for (let i = 0; i < 3; i++) { g.gain.setValueAtTime(.9, t + i * .012); g.gain.exponentialRampToValueAtTime(.1, t + i * .012 + .01); } g.gain.setValueAtTime(.8, t + .036); g.gain.exponentialRampToValueAtTime(.001, t + .25); s.connect(f); f.connect(g); g.connect(M.sfx); s.start(t); s.stop(t + .3); } },
  { n: 'HORN', k: '5', c: '#3ec6ff', hold: true, f: t => { const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.35, t + .02); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 3200; const os = [311, 370, 466].map((fr, i) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = fr; o.detune.value = i * 4 - 4; o.connect(lp); o.start(t); return o; }); lp.connect(g); g.connect(M.sfx); return () => { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, .06); os.forEach(o => o.stop(n + .4)); }; } },
  { n: 'SIREN', k: '6', c: '#ff5c8a', hold: true, f: t => { const o = ctx.createOscillator(); o.type = 'square'; o.frequency.value = 760; const l = ctx.createOscillator(); l.frequency.value = 1.4; const lg = ctx.createGain(); lg.gain.value = 320; l.connect(lg); lg.connect(o.frequency); const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.16, t + .03); o.connect(g); g.connect(M.sfx); o.start(t); l.start(t); return () => { const n = ctx.currentTime; g.gain.cancelScheduledValues(n); g.gain.setTargetAtTime(0, n, .05); o.stop(n + .3); l.stop(n + .3); }; } },
  { n: 'LASER', k: '7', c: '#6ccb5f', f: t => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.setValueAtTime(3000, t); o.frequency.exponentialRampToValueAtTime(110, t + .3); const g = ctx.createGain(); g.gain.setValueAtTime(.3, t); g.gain.exponentialRampToValueAtTime(.001, t + .32); o.connect(g); g.connect(M.sfx); o.start(t); o.stop(t + .35); } },
  { n: 'RISER', k: '8', c: '#ff4d5e', f: t => { const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 4; f.frequency.setValueAtTime(300, t); f.frequency.exponentialRampToValueAtTime(9000, t + 2); const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(.55, t + 1.9); g.gain.linearRampToValueAtTime(0, t + 2.05); s.connect(f); f.connect(g); g.connect(M.sfx); s.start(t); s.stop(t + 2.1); } }
];
const padHold = {};
function padOn(i) {
  ensureAudio(); const p = PADS[i]; if (padHold[i]) return;
  const el = $('#pad' + i); el.classList.add('hit');
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  const rc = el.getBoundingClientRect(); bg.burst(rc.left + rc.width / 2, rc.top + rc.height / 2, p.c, 18);
  fxs.pulse = Math.max(fxs.pulse, .8);
  const r = p.f(ctx.currentTime); if (p.hold) padHold[i] = r;
  if (!p.hold) setTimeout(() => el.classList.remove('hit'), 140);
}
function padOff(i) {
  const p = PADS[i]; if (!p.hold) return;
  const r = padHold[i]; if (r) { r(); delete padHold[i]; } $('#pad' + i).classList.remove('hit');
}

/* ============ Perpustakaan lagu ============ */
const lib = []; let libId = 0;
async function decodeFile(file) {
  ensureAudio();
  const buf = await ctx.decodeAudioData(await file.arrayBuffer());
  const r = detectBpm(buf);
  const video = /^video\//.test(file.type) || /\.(mp4|mov|mkv|webm|m4v)$/i.test(file.name);
  const name = file.name.replace(/\.[^.]+$/, '');
  let art = null;
  try {
    if (video) art = await videoFrame(file);
    if (!art) { const blob = await extractCover(file); if (blob) art = await toThumb(blob); }
  } catch (e) { art = null; }
  return { id: ++libId, name, video, buf, bpm: r.bpm, anchor: r.anchor, art: art || makeFallbackArt(name), realArt: !!art };
}
async function libAdd(files, deck) {
  let first = true;
  for (const f of files) {
    try {
      toast('Membaca ' + f.name + '…');
      const t = await decodeFile(f); lib.push(t); renderLib();
      if (deck && first) { deck.loadTrack(t); first = false; }
      toast(`${t.name}: ${t.bpm} BPM`);
    } catch (e) { toast('Gagal membaca ' + f.name + '. Coba MP3, WAV, OGG, M4A, MP4 atau WebM.'); }
  }
}
function saveWav(t) {
  const url = URL.createObjectURL(wavBlob(t.buf)), a = document.createElement('a');
  a.href = url; a.download = t.name + '.wav'; document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
  toast('Menyimpan ' + t.name + '.wav. Jika tidak terunduh, buka file HTML langsung di browser.');
}
function renderLib() {
  const ul = $('#libList'); ul.textContent = '';
  if (!lib.length) { const li = document.createElement('li'); li.className = 'empty'; li.textContent = 'Belum ada lagu. Unggah file untuk mulai.'; ul.appendChild(li); return; }
  const mkBtn = (txt, title, fn, col) => { const b = document.createElement('button'); b.type = 'button'; b.className = 'btn small'; b.textContent = txt; b.title = title; if (col) b.style.setProperty('--c', col); b.addEventListener('click', fn); return b; };
  lib.forEach(t => {
    const li = document.createElement('li');
    const th = document.createElement('span'); th.className = 'lthumb'; th.style.backgroundImage = `url("${t.art}")`;
    const n = document.createElement('span'); n.className = 'lname'; n.textContent = t.name; n.title = t.name;
    const m = document.createElement('span'); m.className = 'meta'; m.textContent = `${fmtTime(t.buf.duration).replace(/\.\d/, '')} · ${t.bpm} BPM${t.video ? ' · dari video' : ''}`;
    const bt = document.createElement('div'); bt.className = 'lbtns';
    bt.append(
      mkBtn('→ A', 'Muat ke Deck A', () => decks.A.loadTrack(t), 'var(--a)'),
      mkBtn('→ B', 'Muat ke Deck B', () => decks.B.loadTrack(t), 'var(--b)'),
      mkBtn('SIMPAN WAV', 'Simpan audio sebagai file WAV', () => saveWav(t)),
      mkBtn('✕', 'Hapus dari daftar', () => { lib.splice(lib.indexOf(t), 1); renderLib(); }));
    li.append(th, n, m, bt); ul.appendChild(li);
  });
}

/* ============ Susunan halaman ============ */
function deckHTML(id) {
  return `<section class="deck" id="deck${id}" style="--c:var(--${id === 'A' ? 'a' : 'b'})" aria-label="Deck ${id}">
  <div class="d-head">
    <div class="d-badge">${id}</div>
    <div class="d-art" aria-hidden="true"></div>
    <div class="d-title"><div class="d-name">Membuat track demo…</div><div class="d-sub">&nbsp;</div></div>
    <div class="d-load">
      <select class="sel" aria-label="Track demo deck ${id}"></select>
      <label class="btn small" for="art${id}" title="Ganti gambar label platter">GAMBAR</label><input type="file" class="artfile" id="art${id}" accept="image/*" hidden>
      <label class="btn small openlbl" for="file${id}">BUKA FILE</label><input type="file" class="file" id="file${id}" accept="audio/*,video/*" multiple hidden>
    </div>
  </div>
  <div class="d-read">
    <div><small>WAKTU</small><div class="t t-el">0:00.0</div></div>
    <div class="mid"><small>BPM</small><div class="bpm">--</div><div class="leds" aria-hidden="true"><i></i><i></i><i></i><i></i></div></div>
    <div class="r"><small>SISA</small><div class="t t-rem">-0:00.0</div></div>
  </div>
  <canvas class="wave" aria-label="Gelombang deck ${id}"></canvas>
  <canvas class="ovw" aria-label="Ringkasan track, klik untuk pindah posisi"></canvas>
  <div class="d-mid">
    <div class="jog-wrap"><div class="jog" aria-label="Platter deck ${id}"><div class="plat" data-l="${id}"><div class="plabel"></div></div></div></div>
    <div class="tempo-col"><span class="lab">TEMPO</span><div class="fader v tempo" aria-label="Tempo deck ${id}"><div class="slot"></div><div class="fcap"></div></div><span class="lab pitch">+0.0%</span><button class="btn small range" type="button">±8%</button></div>
  </div>
  <div class="row">
    <button class="btn big cue" type="button">CUE</button>
    <button class="btn big play" type="button">PLAY</button>
    <button class="btn big sync" type="button">SYNC</button>
    <button class="btn big brake" type="button" title="Rem platter sampai berhenti (Z / M)">BRAKE</button>
  </div>
  <div class="row">
    <button class="btn nm" type="button" title="Percepat atau perlambat sementara">NUDGE −</button>
    <button class="btn np" type="button" title="Percepat atau perlambat sementara">NUDGE +</button>
    <button class="btn tap" type="button">TAP</button>
    <button class="btn grid" type="button" title="Pasang ketukan pertama di posisi sekarang">GRID</button>
    <input class="bpm-in" type="number" step="0.1" min="40" max="240" value="120.0" aria-label="BPM dasar track">
  </div>
  <div class="grp"><span class="lab">LOOP (ketukan)</span><div class="grid4">
    ${[1, 2, 4, 8].map(n => `<button class="btn lp" type="button" data-n="${n}">${n}</button>`).join('')}
  </div></div>
  <div class="grp"><span class="lab">HOT CUE · kosong = simpan, terisi = lompat</span><div class="grid5">
    ${[1, 2, 3, 4].map(n => `<button class="btn hc" type="button">${n}</button>`).join('')}
    <button class="btn del" type="button" title="Hapus hot cue berikutnya yang ditekan">HAPUS</button>
  </div></div>
</section>`;
}
function stripHTML(id) {
  const col = id === 'A' ? 'var(--a)' : 'var(--b)';
  return `<div class="strip" style="--c:${col}">
    <div class="s-title">CH ${id}</div>
    <div class="s-knobs2">${knobHTML(`k-${id}-trim`, 'TRIM')}${knobHTML(`k-${id}-filt`, 'FILTER')}</div>
    <div class="s-knobs3">${knobHTML(`k-${id}-hi`, 'HI')}${knobHTML(`k-${id}-mid`, 'MID')}${knobHTML(`k-${id}-low`, 'LOW')}</div>
    <div class="s-fader"><canvas class="vu" id="vu${id}"></canvas><div class="fader v" id="vol${id}" aria-label="Fader channel ${id}"><div class="slot"></div><div class="fcap"></div></div></div>
  </div>`;
}
$('#mountA').innerHTML = deckHTML('A');
$('#mountB').innerHTML = deckHTML('B');
$('#libMount').innerHTML = `<section class="card lib" id="lib" aria-label="Perpustakaan lagu">
    <div class="lib-head">
      <h2>Perpustakaan lagu</h2>
      <label class="btn" for="libFile" id="libBtn">UNGGAH LAGU / VIDEO</label>
      <input type="file" id="libFile" accept="audio/*,video/*" multiple hidden>
    </div>
    <div class="lib-drop" id="libDrop">Seret file audio atau video ke sini, bisa banyak sekaligus. Audio dari video (MP4, WebM, MOV) diekstrak otomatis.</div>
    <ul class="lib-list" id="libList"></ul>
  </section>`;
$('#mountM').innerHTML = `<section class="mixer" aria-label="Mixer">
  <canvas class="orb" id="orb" aria-hidden="true"></canvas>
  <div class="m-strips">${stripHTML('A')}${stripHTML('B')}</div>
  <div class="m-xf">
    <div class="lab"><b>A</b><span style="color:var(--dim);font:600 10px var(--mono);letter-spacing:.1em">CROSSFADER</span><b>B</b></div>
    <div class="fader h mid xf" id="xf" aria-label="Crossfader"><div class="slot"></div><div class="fcap" style="--c:var(--text)"></div></div>
    <div class="row"><button class="btn" id="curve" type="button">KURVA: MIX</button><button class="btn" id="auto" type="button">AUTO 8s</button></div>
    <div class="phase" id="phase" title="Penanda ke kanan: Deck B lebih dulu dari Deck A. Di tengah: ketukan sejajar."><span>FASE</span><div class="ph-bar"><i></i></div><span class="ph-v" id="phv">—</span></div>
  </div>
  <div class="m-master">
    ${knobHTML('k-master', 'MASTER')}${knobHTML('k-echo', 'ECHO')}${knobHTML('k-rev', 'REVERB')}
    <div class="kn"><canvas class="vu" id="vuM"></canvas><span>OUT</span></div>
  </div>
</section>`;
$('#pads').innerHTML = PADS.map((p, i) => `<div class="pad" id="pad${i}" style="--pc:${p.c};--i:${i}" role="button" tabindex="0" aria-label="Pad ${p.n}"><b>${p.n}</b><span>${p.k}</span></div>`).join('');

decks.A = new Deck('A'); decks.B = new Deck('B');
xfCtl = makeFader($('#xf'), { orient: 'h', min: -1, max: 1, def: 0, snap: v => Math.abs(v) < .02 ? 0 : v, onStart: () => cancelAnimationFrame(autoRaf), onInput: v => { xfVal = v; applyXf(); if (dkXf) dkXf.set(v, true); } });
$('#curve').addEventListener('click', e => { xfCurve = xfCurve === 'mix' ? 'cut' : 'mix'; e.target.textContent = 'KURVA: ' + (xfCurve === 'mix' ? 'MIX' : 'CUT'); applyXf(); });
$('#auto').addEventListener('click', autoFade);
masterKnob = makeKnob($('#k-master'), { min: 0, max: 1, def: .8, onInput: v => { masterVal = v; applyMaster(); } });
echoKnob = makeKnob($('#k-echo'), { min: 0, max: 1, def: 0, onInput: v => { echoVal = v; applyMaster(); } });
revKnob = makeKnob($('#k-rev'), { min: 0, max: 1, def: 0, onInput: v => { revVal = v; applyMaster(); } });
applyXf();
PADS.forEach((p, i) => {
  const el = $('#pad' + i);
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); padOn(i); });
  el.addEventListener('pointerup', () => padOff(i)); el.addEventListener('pointercancel', () => padOff(i));
});

/* ============ Alat tambahan: rekam, layar penuh, dock HP, meter fase ============ */
$('#toolsMount').innerHTML = `<button class="btn rec" id="rec" type="button" aria-pressed="false" title="Rekam output master (G)"><i class="dot"></i><span>REC</span></button><button class="btn" id="fs" type="button" title="Layar penuh">LAYAR PENUH</button>`;
$('#dockMount').innerHTML = `<div class="dock-in"><button class="btn big dkp" id="dkA" type="button" style="--c:var(--a)">PLAY A</button><div class="fader h mid xf" id="dkXf" aria-label="Crossfader mini"><div class="slot"></div><div class="fcap" style="--c:var(--text)"></div></div><button class="btn big dkp" id="dkB" type="button" style="--c:var(--b)">PLAY B</button></div>`;
dkXf = makeFader($('#dkXf'), { orient: 'h', min: -1, max: 1, def: 0, snap: v => Math.abs(v) < .02 ? 0 : v, onStart: () => cancelAnimationFrame(autoRaf), onInput: v => xfCtl.set(v) });
dkXf.set(0, true);
const dkA = $('#dkA'), dkB = $('#dkB');
dkA.addEventListener('click', () => decks.A.toggle()); dkB.addEventListener('click', () => decks.B.toggle());

let recorder = null, recChunks = [], recT0 = 0, recTick = 0;
const recBtn = $('#rec'), recLbl = recBtn.querySelector('span');
function recUi(on) { recBtn.classList.toggle('on', on); recBtn.setAttribute('aria-pressed', on ? 'true' : 'false'); recLbl.textContent = 'REC'; }
recBtn.addEventListener('click', () => {
  if (recorder) { recorder.stop(); return; }
  try { ensureAudio(); } catch (e) { return; }
  if (!M.rec || !window.MediaRecorder) { toast('Browser ini belum mendukung perekaman.'); return; }
  const mime = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  recChunks = [];
  const rc = recorder = new MediaRecorder(M.rec.stream, mime ? { mimeType: mime } : undefined);
  rc.ondataavailable = e => { if (e.data && e.data.size) recChunks.push(e.data); };
  rc.onstop = () => {
    clearInterval(recTick); recorder = null; recUi(false);
    if (!recChunks.length) return;
    const type = rc.mimeType || mime || 'audio/webm', ext = /mp4/.test(type) ? 'm4a' : /ogg/.test(type) ? 'ogg' : 'webm';
    const d = new Date(), z = n => String(n).padStart(2, '0');
    const name = `spinify-mix-${d.getFullYear()}${z(d.getMonth() + 1)}${z(d.getDate())}-${z(d.getHours())}${z(d.getMinutes())}.${ext}`;
    const url = URL.createObjectURL(new Blob(recChunks, { type })), a = document.createElement('a');
    a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10000);
    toast('Rekaman tersimpan: ' + name);
  };
  rc.start(1000); recT0 = performance.now(); recUi(true); recLbl.textContent = '0:00';
  recTick = setInterval(() => { recLbl.textContent = fmtTime((performance.now() - recT0) / 1000).replace(/\.\d/, ''); }, 500);
  toast('Merekam output master. Tekan REC lagi untuk menyimpan.');
});
const fsBtn = $('#fs');
if (!document.fullscreenEnabled) fsBtn.hidden = true;
fsBtn.addEventListener('click', () => { if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen().catch(() => {}); });

const phEl = $('#phase'), phBar = phEl.querySelector('.ph-bar'), phV = $('#phv'); let phLast = '';
function toolsFrame() {
  const A = decks.A, B = decks.B;
  dkA.classList.toggle('act', A.playing && !A.scratchOnly); dkB.classList.toggle('act', B.playing && !B.scratchOnly);
  const live = !!(ctx && A.buf && B.buf && A.playing && B.playing && !A.scratchOnly && !B.scratchOnly && !A.scr && !B.scr);
  let txt = '—', ph = 0, tight = false;
  if (live) {
    const f = d => { const x = ((d.getPos() - d.anchorT) / (60 / d.bpm)) % 1; return x < 0 ? x + 1 : x; };
    let d = f(B) - f(A); d -= Math.round(d);
    const ms = d * 60 / (A.bpm * A.rate) * 1000;
    txt = (ms > 0 ? '+' : '') + Math.round(ms) + ' ms'; ph = d * 2; tight = Math.abs(d) < .04;
  }
  const key = txt + live + tight;
  if (key !== phLast) { phLast = key; phV.textContent = txt; phEl.classList.toggle('live', live); phEl.classList.toggle('tight', live && tight); }
  phBar.style.setProperty('--ph', ph.toFixed(3));
}

renderLib();
$('#libBtn').addEventListener('click', () => { try { ensureAudio(); } catch (e) {} });
$('#libFile').addEventListener('change', e => { libAdd([...e.target.files], null); e.target.value = ''; });
['dragenter', 'dragover'].forEach(ev => $('#lib').addEventListener(ev, e => { e.preventDefault(); $('#libDrop').classList.add('over'); }));
['dragleave', 'drop'].forEach(ev => $('#lib').addEventListener(ev, e => { e.preventDefault(); $('#libDrop').classList.remove('over'); }));
$('#lib').addEventListener('drop', e => { const fs = e.dataTransfer ? [...e.dataTransfer.files] : []; if (fs.length) libAdd(fs, null); });

/* ============ Keyboard ============ */
const down = {
  KeyQ: () => decks.A.toggle(), KeyW: () => decks.A.cueDown(), KeyE: () => decks.A.sync(), KeyR: () => decks.A.setLoop(4),
  KeyZ: () => decks.A.brake(), KeyM: () => decks.B.brake(), KeyG: () => recBtn.click(),
  KeyP: () => decks.B.toggle(), KeyO: () => decks.B.cueDown(), KeyI: () => decks.B.sync(), KeyU: () => decks.B.setLoop(4)
};
const upk = { KeyW: () => decks.A.cueUp(), KeyO: () => decks.B.cueUp() };
const onKeyDown = e => {
  const t = e.target; if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (t && (t.tagName === 'INPUT' || t.tagName === 'SELECT' || t.tagName === 'TEXTAREA')) return;
  if (down[e.code]) { down[e.code](); e.preventDefault(); return; }
  const m = /^Digit([1-8])$/.exec(e.code); if (m) { padOn(+m[1] - 1); return; }
  if ((e.code === 'ArrowLeft' || e.code === 'ArrowRight') && !(t && t.getAttribute && t.getAttribute('role') === 'slider')) {
    xfCtl.set(xfCtl.get() + (e.code === 'ArrowLeft' ? -.08 : .08)); e.preventDefault();
  }
};
const onKeyUp = e => {
  if (upk[e.code]) upk[e.code]();
  const m = /^Digit([1-8])$/.exec(e.code); if (m) padOff(+m[1] - 1);
};
const onPtr = e => { const b = e.target.closest && e.target.closest('.btn'); if (!b) return; const r = b.getBoundingClientRect(); b.style.setProperty('--mx', (e.clientX - r.left) + 'px'); b.style.setProperty('--my', (e.clientY - r.top) + 'px'); };
document.addEventListener('pointermove', onPtr, { passive: true });
window.addEventListener('keydown', onKeyDown);
window.addEventListener('keyup', onKeyUp);

/* ============ Loop render utama ============ */
const appEl = $('.app');
const reduce = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);
const bg = createBackdrop($('#bg'), { a: C.a, b: C.b, reduce });
const orb = createOrb($('#orb'), { a: C.a, b: C.b, DPR, reduce });
const onResize = () => bg.resize();
window.addEventListener('resize', onResize);
const fxs = { pulse: 0, bass: 0, level: 0, lvlA: 0, lvlB: 0, xf: 0, playing: false, bands: specVals };
let avgBass = 0, lastKick = 0;
function fxFrame(dt, now) {
  let bass = 0;
  if (ctx && M.fbuf) { let sum = 0; for (let k = 1; k <= 7; k++) sum += M.fbuf[k]; bass = sum / 7 / 255; }
  avgBass = avgBass * .96 + bass * .04;
  if (bass > .42 && bass > avgBass * 1.15 && now - lastKick > 170) { fxs.pulse = 1; lastKick = now; }
  fxs.pulse *= Math.exp(-dt * 7);
  fxs.bass = bass; fxs.level = mvu; fxs.xf = xfVal;
  fxs.lvlA = decks.A.vu * decks.A.xfg; fxs.lvlB = decks.B.vu * decks.B.xfg;
  fxs.playing = (decks.A.playing && !decks.A.scratchOnly) || (decks.B.playing && !decks.B.scratchOnly);
  appEl.style.setProperty('--pulse', (reduce ? 0 : fxs.pulse).toFixed(3));
  appEl.classList.toggle('playing', fxs.playing);
  bg.frame(dt, fxs); orb.frame(dt, fxs);
}
let last = performance.now(), echoTick = 0, mvu = 0, mpk = 0, alive = true, raf = 0;
function frame(now) {
  if (!alive) return;
  const dt = Math.min(.1, (now - last) / 1000); last = now;
  decks.A.frame(dt); decks.B.frame(dt); drawSpec(dt); toolsFrame();
  if (ctx && M.an) {
    M.an.getFloatTimeDomainData(M.tbuf); let pk = 0; for (let i = 0; i < M.tbuf.length; i += 2) { const v = Math.abs(M.tbuf[i]); if (v > pk) pk = v; }
    mvu = Math.max(clamp((20 * Math.log10(pk + 1e-6) + 48) / 48, 0, 1), mvu - dt * 1.4);
    if (++echoTick % 20 === 0) { // waktu echo mengikuti deck yang sedang dominan
      const d = decks.A.xfg * (decks.A.playing ? 1 : .01) >= decks.B.xfg * (decks.B.playing ? 1 : .01) ? decks.A : decks.B;
      M.delay.delayTime.setTargetAtTime(clamp(60 / (d.bpm * d.rate) * .75, .05, 1.9), ctx.currentTime, .1);
    }
  } else mvu = 0;
  mpk = Math.max(mvu, mpk - dt * .35);
  drawVU($('#vuM'), mvu, mpk);
  fxFrame(dt, now);
  raf = requestAnimationFrame(frame);
}
raf = requestAnimationFrame(frame);

/* Track demo dibuat setelah halaman tampil, supaya tidak menahan render pertama. */
const timers = [];
timers.push(setTimeout(() => {
  decks.A.q('.sel').value = 'neon'; decks.A.loadDemo('neon');
  timers.push(setTimeout(() => { decks.B.q('.sel').value = 'concrete'; decks.B.loadDemo('concrete'); }, 20));
}, 40));

/* Pembersih untuk React: dipanggil saat komponen dilepas (termasuk Strict Mode di mode dev). */
return () => {
  alive = false;
  cancelAnimationFrame(raf); cancelAnimationFrame(autoRaf);
  timers.forEach(clearTimeout); clearTimeout(toastT);
  window.removeEventListener('keydown', onKeyDown);
  document.removeEventListener('pointermove', onPtr);
  window.removeEventListener('keyup', onKeyUp);
  window.removeEventListener('resize', onResize);
  appEl.style.removeProperty('--pulse'); appEl.classList.remove('playing');
  Object.values(decks).forEach(d => { d.stopSource(); clearTimeout(d.swT); });
  clearInterval(recTick); if (recorder) { try { recorder.onstop = null; recorder.stop(); } catch (e) {} recorder = null; }
  if (ctx) ctx.close().catch(() => {});
  ['#mountA', '#mountB', '#mountM', '#libMount', '#pads', '#toolsMount', '#dockMount'].forEach(s => { const el = $(s); if (el) el.textContent = ''; });
  statusEl.textContent = 'Tekan PLAY untuk mengaktifkan audio.'; statusEl.classList.remove('on');
};
}
