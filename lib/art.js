// Gambar musik untuk label platter: sampul tertanam (MP3/M4A/FLAC), frame video,
// gambar buatan untuk lagu demo, dan gambar cadangan untuk file tanpa sampul.
// Semua fungsi baru menyentuh browser saat dipanggil, jadi aman di-import dari komponen klien.

const SIZE = 256;
const cache = {};

function mkCanvas() {
  const c = document.createElement('canvas');
  c.width = c.height = SIZE;
  return [c, c.getContext('2d')];
}
const toUrl = c => c.toDataURL('image/jpeg', .88);

/* Not delapan: kepala, tangkai, dan bendera. */
function note(g, x, y, s, col) {
  g.save();
  g.fillStyle = col; g.strokeStyle = col; g.lineWidth = s * .12; g.lineCap = 'round';
  g.beginPath(); g.ellipse(x, y, s * .36, s * .26, -.4, 0, 6.283); g.fill();
  g.beginPath(); g.moveTo(x + s * .3, y - s * .05); g.lineTo(x + s * .3, y - s * 1.5); g.stroke();
  g.beginPath(); g.moveTo(x + s * .3, y - s * 1.5);
  g.bezierCurveTo(x + s * .9, y - s * 1.25, x + s * 1.0, y - s * .8, x + s * .7, y - s * .5); g.stroke();
  g.restore();
}

function drawNeon(g) {
  const S = SIZE;
  const sky = g.createLinearGradient(0, 0, 0, S);
  sky.addColorStop(0, '#1d0b33'); sky.addColorStop(.5, '#8a2a5b'); sky.addColorStop(.72, '#ff7a3c'); sky.addColorStop(1, '#ffd36b');
  g.fillStyle = sky; g.fillRect(0, 0, S, S);
  const cx = S / 2, cy = S * .5, R = S * .27;
  const sun = g.createLinearGradient(0, cy - R, 0, cy + R);
  sun.addColorStop(0, '#ffe27a'); sun.addColorStop(1, '#ff4f7b');
  g.fillStyle = sun; g.beginPath(); g.arc(cx, cy, R, 0, 6.283); g.fill();
  g.fillStyle = sky;
  for (let k = 0; k < 6; k++) g.fillRect(cx - R, cy + R * .1 + k * R * .17, R * 2, 1.5 + k * 1.6);
  const hz = S * .62;
  g.fillStyle = '#12061f'; g.fillRect(0, hz, S, S - hz);
  g.strokeStyle = 'rgba(255,122,60,.85)'; g.lineWidth = 1.2;
  for (let k = 0; k < 9; k++) { const y = hz + Math.pow(k / 8, 2) * (S - hz); g.beginPath(); g.moveTo(0, y); g.lineTo(S, y); g.stroke(); }
  for (let k = -8; k <= 8; k++) { g.beginPath(); g.moveTo(cx, hz); g.lineTo(cx + k * S * .22, S); g.stroke(); }
  note(g, S * .2, S * .24, S * .1, 'rgba(255,255,255,.9)');
}

function drawConcrete(g) {
  const S = SIZE;
  g.fillStyle = '#1b1612'; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 1600; i++) {
    g.fillStyle = `rgba(255,235,200,${Math.random() * .05})`;
    g.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 2, 1 + Math.random() * 2);
  }
  const cx = S / 2, cy = S * .46;
  for (let r = 100; r > 8; r -= 14) {
    g.strokeStyle = r % 28 === 2 || r % 28 === 16 ? 'rgba(242,184,58,.95)' : 'rgba(242,184,58,.28)';
    g.lineWidth = r > 50 ? 5 : 3; g.beginPath(); g.arc(cx, cy, r, 0, 6.283); g.stroke();
  }
  g.fillStyle = '#f2b83a'; g.beginPath(); g.arc(cx, cy, 9, 0, 6.283); g.fill();
  g.strokeStyle = 'rgba(242,184,58,.5)'; g.lineWidth = 1;
  for (let a = 0; a < 24; a++) { const an = a / 24 * 6.283; g.beginPath(); g.moveTo(cx + Math.cos(an) * 106, cy + Math.sin(an) * 106); g.lineTo(cx + Math.cos(an) * 118, cy + Math.sin(an) * 118); g.stroke(); }
  g.fillStyle = '#f4e8d0'; g.font = '700 30px system-ui, sans-serif'; g.textAlign = 'center';
  g.fillText('130', cx, S - 22);
  g.font = '600 10px ui-monospace, monospace'; g.fillStyle = 'rgba(244,232,208,.6)'; g.fillText('TECHNO', cx, S - 8);
}

function drawTide(g) {
  const S = SIZE;
  const sky = g.createLinearGradient(0, 0, 0, S);
  sky.addColorStop(0, '#2a1a10'); sky.addColorStop(1, '#8a5428');
  g.fillStyle = sky; g.fillRect(0, 0, S, S);
  const mx = S * .7, my = S * .3;
  const halo = g.createRadialGradient(mx, my, 0, mx, my, S * .32);
  halo.addColorStop(0, 'rgba(255,230,170,.55)'); halo.addColorStop(1, 'rgba(255,230,170,0)');
  g.fillStyle = halo; g.fillRect(0, 0, S, S);
  g.fillStyle = '#f6e3b4'; g.beginPath(); g.arc(mx, my, S * .1, 0, 6.283); g.fill();
  const cols = ['#5a3418', '#7a4a22', '#a2672d', '#c98a48', '#e8b878'];
  cols.forEach((col, i) => {
    const base = S * (.52 + i * .1), amp = 8 + i * 2, ph = i * 1.3;
    g.fillStyle = col; g.beginPath(); g.moveTo(0, S);
    for (let x = 0; x <= S; x += 4) g.lineTo(x, base + Math.sin(x / 26 + ph) * amp + Math.sin(x / 11 + ph * 2) * 2);
    g.lineTo(S, S); g.closePath(); g.fill();
  });
  note(g, S * .22, S * .3, S * .1, 'rgba(255,240,210,.9)');
}

const DEMO_ART = { neon: drawNeon, concrete: drawConcrete, tide: drawTide };

export function makeDemoArt(id) {
  if (cache[id]) return cache[id];
  const [c, g] = mkCanvas();
  (DEMO_ART[id] || drawNeon)(g);
  return (cache[id] = toUrl(c));
}

/* Gambar cadangan: warna dari nama lagu, lingkaran, dan not besar. */
export function makeFallbackArt(name) {
  let h = 0; for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
  const hue = 25 + (h % 40);
  const [c, g] = mkCanvas(), S = SIZE;
  const bg = g.createLinearGradient(0, 0, S, S);
  bg.addColorStop(0, `hsl(${hue},55%,20%)`); bg.addColorStop(1, `hsl(${hue + 18},75%,46%)`);
  g.fillStyle = bg; g.fillRect(0, 0, S, S);
  g.strokeStyle = 'rgba(255,240,210,.12)'; g.lineWidth = 2;
  for (let r = 30; r < 190; r += 22) { g.beginPath(); g.arc(S * .5, S * .5, r, 0, 6.283); g.stroke(); }
  note(g, S * .42, S * .66, S * .2, 'rgba(255,244,222,.92)');
  return toUrl(c);
}

/* ---------- Sampul tertanam ---------- */
function sniff(d) {
  if (d.length > 4 && d[0] === 0xff && d[1] === 0xd8 && d[2] === 0xff) return 'image/jpeg';
  if (d.length > 4 && d[0] === 0x89 && d[1] === 0x50 && d[2] === 0x4e && d[3] === 0x47) return 'image/png';
  if (d.length > 12 && d[0] === 0x52 && d[1] === 0x49 && d[8] === 0x57 && d[9] === 0x45) return 'image/webp';
  if (d.length > 4 && d[0] === 0x47 && d[1] === 0x49 && d[2] === 0x46) return 'image/gif';
  return null;
}
const be32 = (d, p) => ((d[p] << 24) | (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3]) >>> 0;
const syncsafe = (d, p) => (d[p] << 21) | (d[p + 1] << 14) | (d[p + 2] << 7) | d[p + 3];
const ascii = (d, p, n) => String.fromCharCode(...d.subarray(p, p + n));

function id3Cover(d) {
  if (d.length < 10 || ascii(d, 0, 3) !== 'ID3') return null;
  const ver = d[3], flags = d[5], total = Math.min(d.length, 10 + syncsafe(d, 6));
  let p = 10;
  if (flags & 0x40) p += ver === 4 ? syncsafe(d, p) : 4 + be32(d, p);
  while (p + 10 <= total) {
    let id, size, hdr;
    if (ver === 2) { id = ascii(d, p, 3); size = (d[p + 3] << 16) | (d[p + 4] << 8) | d[p + 5]; hdr = 6; }
    else { id = ascii(d, p, 4); size = ver === 4 ? syncsafe(d, p + 4) : be32(d, p + 4); hdr = 10; }
    if (!id.trim() || id.charCodeAt(0) === 0 || size <= 0) break;
    const s = p + hdr, e = s + size;
    if (e > d.length) break;
    if (id === 'APIC' || id === 'PIC') {
      const enc = d[s]; let q = s + 1;
      if (id === 'APIC') { while (q < e && d[q] !== 0) q++; q++; } else q += 3;
      q++; // jenis gambar
      if (enc === 1 || enc === 2) { while (q + 1 < e && !(d[q] === 0 && d[q + 1] === 0)) q += 2; q += 2; }
      else { while (q < e && d[q] !== 0) q++; q++; }
      const data = d.subarray(q, e), mime = sniff(data);
      if (mime) return { data, mime };
    }
    p = e;
  }
  return null;
}

function flacCover(d) {
  if (d.length < 8 || ascii(d, 0, 4) !== 'fLaC') return null;
  let p = 4;
  while (p + 4 <= d.length) {
    const hdr = d[p], last = hdr & 0x80, type = hdr & 0x7f, len = (d[p + 1] << 16) | (d[p + 2] << 8) | d[p + 3];
    p += 4;
    if (p + len > d.length) break;
    if (type === 6) {
      let q = p + 4; const ml = be32(d, q); q += 4 + ml;
      const dl = be32(d, q); q += 4 + dl + 16;
      const n = be32(d, q); q += 4;
      const data = d.subarray(q, q + n), mime = sniff(data);
      if (mime) return { data, mime };
    }
    p += len; if (last) break;
  }
  return null;
}

function mp4Cover(d) {
  for (let i = 4; i + 24 < d.length; i++) {
    if (d[i] === 0x63 && d[i + 1] === 0x6f && d[i + 2] === 0x76 && d[i + 3] === 0x72 && ascii(d, i + 8, 4) === 'data') {
      const size = be32(d, i + 4), s = i + 4 + 16;
      const data = d.subarray(s, Math.min(d.length, i + 4 + size)), mime = sniff(data);
      if (mime) return { data, mime };
    }
  }
  return null;
}

export async function extractCover(file) {
  const N = 6 * 1024 * 1024;
  const head = new Uint8Array(await file.slice(0, N).arrayBuffer());
  let img = id3Cover(head) || flacCover(head) || mp4Cover(head);
  if (!img && file.size > N && /\.(m4a|mp4|m4v|mov|aac)$/i.test(file.name)) {
    img = mp4Cover(new Uint8Array(await file.slice(Math.max(0, file.size - N)).arrayBuffer()));
  }
  return img ? new Blob([img.data], { type: img.mime }) : null;
}

/* Kecilkan dan potong menjadi persegi supaya ringan disimpan di memori. */
export async function toThumb(blob, size = SIZE) {
  try {
    const bmp = await createImageBitmap(blob);
    const c = document.createElement('canvas'); c.width = c.height = size;
    const g = c.getContext('2d'), s = Math.min(bmp.width, bmp.height);
    g.drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, size, size);
    bmp.close && bmp.close();
    return toUrl(c);
  } catch (e) { return null; }
}

/* Satu frame dari video untuk gambar lagu. */
export function videoFrame(file, size = SIZE) {
  return new Promise(resolve => {
    const v = document.createElement('video'), url = URL.createObjectURL(file);
    v.muted = true; v.preload = 'auto'; v.playsInline = true;
    let done = false, timer = 0;
    const fin = r => {
      if (done) return; done = true; clearTimeout(timer);
      URL.revokeObjectURL(url); v.removeAttribute('src'); v.load(); resolve(r);
    };
    timer = setTimeout(() => fin(null), 5000);
    v.onloadeddata = () => { v.currentTime = Math.min(1, (v.duration || 2) / 3); };
    v.onseeked = () => {
      try {
        const c = document.createElement('canvas'); c.width = c.height = size;
        const s = Math.min(v.videoWidth, v.videoHeight);
        c.getContext('2d').drawImage(v, (v.videoWidth - s) / 2, (v.videoHeight - s) / 2, s, s, 0, 0, size, size);
        fin(toUrl(c));
      } catch (e) { fin(null); }
    };
    v.onerror = () => fin(null);
    v.src = url;
  });
}
