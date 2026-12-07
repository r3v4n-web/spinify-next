# Spinify

Mixer DJ dua deck berbasis Next.js (App Router) dan Web Audio API. By Revan. M.

## Menjalankan

```bash
npm install
npm run dev      # http://localhost:3000
```

Build produksi:

```bash
npm run build
npm start
```

Perlu Node.js 18.17 atau lebih baru.

## Struktur

```
app/
  layout.js        font, judul, viewport
  page.js          halaman utama
  globals.css      seluruh tampilan (tema Fluent ala Windows 11)
components/
  Spinify.js       komponen klien: kerangka halaman + memanggil mesin
lib/
  engine.js        deck, mixer, efek, sample pad, perpustakaan lagu
  synth.js         pembuat track demo (sintesis)
  analysis.js      puncak gelombang dan deteksi BPM
  controls.js      knob dan fader
  visuals.js       latar bercahaya dan orb spektrum
  art.js           gambar musik: sampul tertanam, frame video, gambar buatan
  wav.js           ekspor WAV
  util.js          fungsi kecil bersama
```

## Catatan

- Fitur: REC master (tombol REC atau G), BRAKE per deck (Z / M), meter FASE antar deck, layar penuh, dan dock mini (PLAY A, crossfader, PLAY B) di layar HP.
- Audio baru aktif setelah pengguna menekan PLAY atau tombol lain (aturan browser).
- Unggah lagu atau video: audio dari MP4/WebM/MOV diekstrak otomatis. Tombol SIMPAN WAV mengunduh hasilnya.
- Semua Web Audio berjalan di sisi klien, jadi tidak ada API route atau server khusus.
