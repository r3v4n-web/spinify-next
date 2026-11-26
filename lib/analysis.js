// Analisis audio: puncak gelombang dan deteksi BPM.
/* ============ Analisis ============ */
export function makePeaks(buf) {
  const ch = buf.getChannelData(0), n = Math.ceil(ch.length / 256), pk = new Float32Array(n);
  for (let b = 0; b < n; b++) { let m = 0; const e = Math.min(ch.length, b * 256 + 256); for (let i = b * 256; i < e; i++) { const v = Math.abs(ch[i]); if (v > m) m = v; } pk[b] = m; }
  return pk;
}
export function makeOverview(pk, N = 700) {
  const ov = new Float32Array(N), per = pk.length / N;
  for (let i = 0; i < N; i++) { let m = 0; const a = Math.floor(i * per), e = Math.min(pk.length, Math.ceil((i + 1) * per)); for (let k = a; k < e; k++) if (pk[k] > m) m = pk[k]; ov[i] = m; }
  return ov;
}
export function detectBpm(buf) {
  const sr = buf.sampleRate, ch = buf.getChannelData(0), hop = 512;
  const F = Math.min(Math.floor(ch.length / hop), Math.floor(90 * sr / hop));
  if (F < 200) return { bpm: 120, anchor: 0 };
  const env = new Float32Array(F); let lp = 0;
  for (let f = 0; f < F; f++) { let s = 0; for (let i = f * hop; i < f * hop + hop; i++) { lp += (ch[i] - lp) * .05; s += lp * lp; } env[f] = Math.sqrt(s / hop); }
  const flux = new Float32Array(F); let mx = 0;
  for (let f = 1; f < F; f++) { flux[f] = Math.max(0, env[f] - env[f - 1]); if (flux[f] > mx) mx = flux[f]; }
  const fps = sr / hop;
  const ac = lag => { let s = 0; const L = Math.floor(lag), fr = lag - L; for (let f = 0; f + L + 1 < F; f++) s += flux[f] * (flux[f + L] * (1 - fr) + flux[f + L + 1] * fr); return s; };
  const score = b => { const lag = fps * 60 / b; return ac(lag) + .5 * ac(lag * 2) + .25 * ac(lag * 4); };
  let best = 120, bs = -1;
  for (let b = 70; b <= 180; b += .5) { const s = score(b); if (s > bs) { bs = s; best = b; } }
  let b2 = best; bs = -1;
  for (let b = best - 1; b <= best + 1; b += .1) { const s = score(b); if (s > bs) { bs = s; b2 = b; } }
  while (b2 > 165) b2 /= 2; while (b2 < 75) b2 *= 2;
  let anchor = 0; const lim = Math.min(F, Math.floor(8 * fps));
  for (let f = 1; f < lim; f++) if (flux[f] > .5 * mx) { anchor = Math.max(0, (f * hop - hop / 2) / sr); break; }
  return { bpm: Math.round(b2 * 10) / 10, anchor };
}

