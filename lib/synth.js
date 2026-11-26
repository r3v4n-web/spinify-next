// Sintesis track demo (drum, bass, chord) langsung ke AudioBuffer.
// Aman dipanggil di server karena tidak menyentuh browser sampai renderTrack() dijalankan.
/* ============ Track demo sintetis ============ */
const SR = 44100;
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
const mkNoise = seed => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2147483648 - 1; }; };
const add = (a, i, v) => { a[i % a.length] += v; };

function vKick(a, i0) {
  const n = Math.floor(.4 * SR); let ph = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR; ph += 6.2832 * (42 + 125 * Math.exp(-t * 32)) / SR;
    let v = Math.sin(ph) * Math.exp(-t * 7.5); if (t < .003) v += (1 - t / .003) * .35;
    add(a, i0 + j, v);
  }
}
function vSnare(a, i0, nz) {
  const n = Math.floor(.22 * SR); let p = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR, x = nz(), hp = x - p; p = x;
    add(a, i0 + j, (hp * .6 * Math.exp(-t * 22) + Math.sin(6.2832 * 185 * t) * .5 * Math.exp(-t * 28)) * .8);
  }
}
function vClap(a, i0, nz) {
  const n = Math.floor(.25 * SR); let lp = 0, p = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR, x = nz(), hp = x - p; p = x; lp += (hp - lp) * .4;
    const e = t < .034 ? Math.exp(-(t % .011) * 300) : Math.exp(-t * 16);
    add(a, i0 + j, lp * e * .9);
  }
}
function vHat(a, i0, nz, open, amp) {
  const n = Math.floor((open ? .3 : .07) * SR); let p = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR, x = nz(), hp = x - p; p = x;
    add(a, i0 + j, hp * Math.exp(-t * (open ? 16 : 95)) * .28 * amp);
  }
}
function vBass(a, i0, f, dur, type) {
  const n = Math.floor((dur + .12) * SR); let ph = 0, lp = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR;
    const env = Math.min(1, t / .004) * (t < dur ? 1 : Math.exp(-(t - dur) * 40));
    let v;
    if (type === 'sub') {
      ph += f * (1 + .3 * Math.exp(-t * 20)) / SR;
      v = Math.tanh(2.2 * Math.sin(6.2832 * ph)) * .8 * env * Math.exp(-t * 1.2);
    } else {
      ph += f / SR;
      lp += ((2 * (ph % 1) - 1) - lp) * (.06 + .12 * Math.exp(-t * 12));
      v = (lp * .7 + Math.sin(6.2832 * ph) * .7) * env;
    }
    add(a, i0 + j, v);
  }
}
function vChord(a, i0, notes, dur, type) {
  const n = Math.floor((dur + .25) * SR);
  const fr = notes.map(mtof), ph = notes.map(() => 0); let lp = 0;
  for (let j = 0; j < n; j++) {
    const t = j / SR; let s = 0;
    for (let k = 0; k < fr.length; k++) {
      ph[k] += fr[k] / SR * (k % 2 ? 1.003 : .997);
      s += type === 'keys' ? Math.sin(6.2832 * ph[k]) + .35 * Math.sin(12.566 * ph[k]) * Math.exp(-t * 6) : 2 * (ph[k] % 1) - 1;
    }
    s /= fr.length;
    const env = type === 'keys' ? Math.min(1, t / .006) * Math.exp(-t * 3)
      : Math.min(1, t / .004) * (t < dur ? Math.exp(-t * 9) : Math.exp(-dur * 9 - (t - dur) * 30));
    lp += (s - lp) * (type === 'keys' ? .5 : (.1 + .25 * Math.exp(-t * 12)));
    add(a, i0 + j, lp * env * (type === 'keys' ? .55 : .5));
  }
}

export function renderTrack(cfg) {
  const spb = 60 / cfg.bpm, step = spb / 4, steps = cfg.bars * 16;
  const len = Math.round(cfg.bars * 4 * spb * SR);
  const dr = new Float32Array(len), mu = new Float32Array(len), nz = mkNoise(cfg.seed);
  const on = (n, bar) => (cfg.arr[n] || []).some(([a, b]) => bar >= a && bar < b);
  for (let s = 0; s < steps; s++) {
    const bar = Math.floor(s / 16), k = s % 16, i0 = Math.round(s * step * SR);
    const hit = n => cfg.p[n] && cfg.p[n][k] === 'x' && on(n, bar);
    const [root, ints] = cfg.prog[bar % cfg.prog.length];
    if (hit('kick')) vKick(dr, i0);
    if (hit('snare')) vSnare(dr, i0, nz);
    if (hit('clap')) vClap(dr, i0, nz);
    if (hit('hat')) vHat(dr, i0, nz, false, k % 4 === 2 ? 1 : .6);
    if (hit('ohat')) vHat(dr, i0, nz, true, .8);
    if (hit('bass')) vBass(mu, i0, mtof(root + 12), step * (cfg.bassLen || 1.6), cfg.bassType);
    if (hit('stab')) vChord(mu, i0, ints.map(i => root + 24 + i), step * (cfg.stabLen || 1.5), cfg.stabType);
    if (hit('arp')) vChord(mu, i0, [root + 36 + ints[k % ints.length] + (k % 8 < 4 ? 0 : 12)], step * 1.2, 'stab');
  }
  const out = new Float32Array(len); let peak = 0;
  for (let i = 0; i < len; i++) {
    let duck = 1;
    if (cfg.side && on('kick', Math.floor(i / SR / (spb * 4)))) duck = 1 - .8 * Math.exp(-((i / SR) % spb) * 10);
    const v = Math.tanh((dr[i] * .9 + mu[i] * .55 * duck) * 1.1); out[i] = v; if (Math.abs(v) > peak) peak = Math.abs(v);
  }
  const g = .9 / (peak || 1);
  for (let i = 0; i < len; i++) out[i] *= g;
  const buf = new AudioBuffer({ length: len, sampleRate: SR, numberOfChannels: 2 });
  buf.copyToChannel(out, 0); buf.copyToChannel(out, 1);
  return buf;
}

export const DEMOS = [
  { id: 'neon', name: 'Neon Drive', sub: 'Demo · House · Am', bpm: 124, bars: 32, seed: 3, side: true, stabType: 'stab',
    prog: [[33, [0, 3, 7]], [29, [0, 4, 7]], [36, [0, 4, 7]], [31, [0, 4, 7]]],
    p: { kick: 'x...x...x...x...', clap: '....x.......x...', hat: '.x.x.x.x.x.x.x.x', ohat: '..x...x...x...x.', bass: '..x...x...x...x.', stab: '..x....x..x..x..' },
    arr: { hat: [[0, 32]], kick: [[2, 16], [20, 32]], clap: [[8, 16], [20, 32]], ohat: [[4, 16], [20, 32]], bass: [[8, 16], [22, 32]], stab: [[12, 16], [24, 32]] } },
  { id: 'concrete', name: 'Concrete', sub: 'Demo · Techno · Em', bpm: 130, bars: 32, seed: 7, side: true, bassLen: .8, stabType: 'stab',
    prog: [[28, [0, 3, 7]], [28, [0, 3, 7]], [31, [0, 4, 7]], [26, [0, 4, 7]]],
    p: { kick: 'x...x...x...x...', clap: '....x.......x...', hat: 'xxxxxxxxxxxxxxxx', ohat: '..x...x...x...x.', bass: '.xxx.xxx.xxx.xxx', arp: 'x.xx.x.xx.xx.x.x' },
    arr: { kick: [[0, 16], [20, 32]], hat: [[2, 32]], ohat: [[4, 16], [20, 32]], clap: [[8, 16], [20, 32]], bass: [[4, 16], [20, 32]], arp: [[8, 14], [24, 32]] } },
  { id: 'tide', name: 'Slow Tide', sub: 'Demo · Hip-hop · Dm', bpm: 92, bars: 32, seed: 11, bassType: 'sub', bassLen: 6, stabType: 'keys', stabLen: 6,
    prog: [[38, [0, 3, 7, 10]], [34, [0, 4, 7, 11]], [36, [0, 4, 7, 11]], [33, [0, 4, 7, 10]]],
    p: { kick: 'x.......x.x.....', snare: '....x.......x...', hat: 'x.x.x.x.x.x.x.x.', ohat: '......x.......x.', bass: 'x.......x.x.....', stab: 'x.......x.....x.' },
    arr: { hat: [[0, 32]], stab: [[0, 32]], kick: [[4, 16], [20, 32]], snare: [[4, 16], [20, 32]], bass: [[8, 16], [22, 32]], ohat: [[12, 16], [24, 32]] } }
];
const demoBufs = {};
export const getDemo = id => demoBufs[id] || (demoBufs[id] = renderTrack(DEMOS.find(d => d.id === id)));

