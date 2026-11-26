// Efek visual: latar bercahaya (cahaya, sinar, partikel) dan orb spektrum radial.
// Semua fungsi baru menyentuh browser saat dipanggil, jadi aman di-import dari komponen klien.

const hexRgb = h => {
  h = h.replace('#', '');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  const n = parseInt(h, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
};
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgba = (c, a) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

export const hexA = (hex, a) => rgba(hexRgb(hex), a);
export const lerpColor = (a, b, t) => {
  const c = mix(hexRgb(a), hexRgb(b), t);
  return `rgb(${c[0]},${c[1]},${c[2]})`;
};

/* Latar layar penuh: cahaya deck, sinar lampu, partikel, dan percikan. */
export function createBackdrop(canvas, { a, b, reduce }) {
  const g = canvas.getContext('2d');
  const A = hexRgb(a), B = hexRgb(b);
  let W = 1, H = 1, t = 0;
  const parts = [], sparks = [];
  const spawn = fresh => ({ x: Math.random() * W, y: fresh ? Math.random() * H : H + 8, r: .5 + Math.random() * 1.8, v: .3 + Math.random() * .7, ph: Math.random() * 6.28 });
  const S = .5; // resolusi internal setengah layar: cahaya tetap halus, biaya gambar jauh lebih kecil
  function resize() { W = Math.max(1, innerWidth); H = Math.max(1, innerHeight); canvas.width = Math.round(W * S); canvas.height = Math.round(H * S); }
  resize();
  for (let i = 0; i < (reduce ? 20 : 70); i++) parts.push(spawn(true));

  const blob = (x, y, r, c, al) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, rgba(c, al)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  };
  const beam = (x0, ang, len, wd, c, al) => {
    g.save(); g.translate(x0, -10); g.rotate(ang);
    const gr = g.createLinearGradient(0, 0, 0, len);
    gr.addColorStop(0, rgba(c, al)); gr.addColorStop(1, rgba(c, 0));
    g.fillStyle = gr; g.beginPath(); g.moveTo(-2, 0); g.lineTo(2, 0); g.lineTo(wd, len); g.lineTo(-wd, len); g.closePath(); g.fill();
    g.restore();
  };

  return {
    resize,
    burst(x, y, col, n = 16) {
      if (reduce) return;
      const c = hexRgb(col);
      for (let i = 0; i < n; i++) {
        const an = Math.random() * 6.283, sp = 80 + Math.random() * 220;
        sparks.push({ x, y, vx: Math.cos(an) * sp, vy: Math.sin(an) * sp - 60, life: 1, c });
      }
      if (sparks.length > 240) sparks.splice(0, sparks.length - 240);
    },
    frame(dt, s) {
      t += dt;
      g.setTransform(S, 0, 0, S, 0, 0);
      g.clearRect(0, 0, W, H);
      g.globalCompositeOperation = 'lighter';
      const br = Math.sin(t * .6) * .5 + .5, big = Math.max(W, H);
      blob(W * .1, H * .32, big * (.30 + .10 * s.lvlA + .06 * s.pulse), A, .07 + .03 * br + .26 * s.lvlA + .07 * s.pulse);
      blob(W * .9, H * .42, big * (.30 + .10 * s.lvlB + .06 * s.pulse), B, .07 + .03 * (1 - br) + .26 * s.lvlB + .07 * s.pulse);
      blob(W * .5, H * 1.02, big * .35, mix(A, B, (s.xf + 1) / 2), .05 + .12 * s.pulse);
      if (!reduce) {
        const al = .025 + .16 * s.pulse + (s.playing ? .04 : 0);
        for (let k = 0; k < 3; k++) {
          beam(W * .18, .35 + Math.sin(t * .7 + k * 1.3) * .28 - k * .12, H * 1.4, 40 + k * 14, A, al);
          beam(W * .82, -.35 + Math.sin(t * .6 + k * 1.7) * .28 + k * .12, H * 1.4, 40 + k * 14, B, al);
        }
      }
      const sp = (18 + 70 * s.bass) * dt;
      for (const p of parts) {
        p.y -= p.v * sp * (1 + p.r * .4); p.x += Math.sin(t * .8 + p.ph) * .25;
        if (p.y < -8) Object.assign(p, spawn(false));
        const c = mix(A, B, p.x / W);
        const al = (.12 + .5 * (.5 + .5 * Math.sin(t * 2 + p.ph))) * (.35 + .65 * s.level + .35 * s.pulse);
        g.fillStyle = rgba(c, Math.min(.9, al));
        g.beginPath(); g.arc(p.x, p.y, p.r * (1 + s.pulse * .6), 0, 6.283); g.fill();
      }
      for (let i = sparks.length - 1; i >= 0; i--) {
        const p = sparks[i]; p.life -= dt * 1.4;
        if (p.life <= 0) { sparks.splice(i, 1); continue; }
        p.vy += 240 * dt; p.x += p.vx * dt; p.y += p.vy * dt;
        g.fillStyle = rgba(p.c, p.life * .85);
        g.beginPath(); g.arc(p.x, p.y, 1 + 2 * p.life, 0, 6.283); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
    },
  };
}

/* Orb di atas mixer: cincin spektrum yang berputar dan berdenyut mengikuti kick. */
export function createOrb(canvas, { a, b, DPR, reduce }) {
  const g = canvas.getContext('2d');
  const A = hexRgb(a), B = hexRgb(b);
  let t = 0, rot = 0;
  return {
    frame(dt, s) {
      const w = Math.max(1, Math.round(canvas.clientWidth * DPR)), h = Math.max(1, Math.round(canvas.clientHeight * DPR));
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      t += dt; rot += reduce ? 0 : dt * (.12 + (s.playing ? .3 : 0));
      g.clearRect(0, 0, w, h);
      const cx = w / 2, cy = h / 2, S = Math.min(w, h), r0 = S * .25 * (1 + s.pulse * .1);
      const mc = mix(A, B, (s.xf + 1) / 2);

      const core = g.createRadialGradient(cx, cy, 0, cx, cy, r0 * 1.15);
      core.addColorStop(0, rgba(mc, .5 + .4 * s.pulse)); core.addColorStop(.6, rgba(mc, .12)); core.addColorStop(1, rgba(mc, 0));
      g.fillStyle = core; g.beginPath(); g.arc(cx, cy, r0 * 1.15, 0, 6.283); g.fill();

      g.lineWidth = DPR * 1.5; g.strokeStyle = rgba(mc, .55);
      g.beginPath(); g.arc(cx, cy, r0, 0, 6.283); g.stroke();

      const n = s.bands.length, N = n * 2; g.lineCap = 'round';
      for (let i = 0; i < N; i++) {
        const idx = i < n ? i : N - 1 - i;
        const v = Math.max(s.bands[idx] || 0, .05 + .03 * Math.sin(t * 2 + i * .35));
        const ang = rot + i / N * 6.2832 - 1.5708, len = v * S * .3;
        const c = mix(A, B, Math.abs(i / N * 2 - 1));
        const ca = Math.cos(ang), sa = Math.sin(ang), r1 = r0 + 4 * DPR;
        g.strokeStyle = rgba(c, .18); g.lineWidth = DPR * 5;
        g.beginPath(); g.moveTo(cx + ca * r1, cy + sa * r1); g.lineTo(cx + ca * (r1 + len), cy + sa * (r1 + len)); g.stroke();
        g.strokeStyle = rgba(c, .95); g.lineWidth = DPR * 2;
        g.beginPath(); g.moveTo(cx + ca * r1, cy + sa * r1); g.lineTo(cx + ca * (r1 + len), cy + sa * (r1 + len)); g.stroke();
      }

      const ri = r0 * .72, ka = .15 + .9 * Math.min(1, s.lvlA), kb = .15 + .9 * Math.min(1, s.lvlB);
      g.lineWidth = DPR * 4;
      g.strokeStyle = rgba(A, .9); g.beginPath(); g.arc(cx, cy, ri, Math.PI - ka, Math.PI + ka); g.stroke();
      g.strokeStyle = rgba(B, .9); g.beginPath(); g.arc(cx, cy, ri, -kb, kb); g.stroke();
    },
  };
}
