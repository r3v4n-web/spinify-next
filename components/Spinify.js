'use client';

import { useEffect } from 'react';
import { initSpinify } from '../lib/engine';

// Kerangka halaman. Deck, mixer, dan perpustakaan lagu dibangun oleh lib/engine.js
// setelah komponen tampil di browser, karena Web Audio hanya ada di sisi klien.
export default function Spinify() {
  useEffect(() => {
    const dispose = initSpinify();
    return dispose;
  }, []);

  return (
    <>
    <canvas id="bg" className="bg" aria-hidden="true" />
    <div className="app">
      <header className="top">
        <div className="brand">
          <span className="eq" aria-hidden="true"><i /><i /><i /><i /><i /></span>
          <div className="bt">
            <span className="logo">SPIN<i>I</i>F<b>Y</b></span>
            <span className="tag">by Revan. M</span>
          </div>
        </div>
        <canvas id="spec" aria-label="Spektrum master" />
        <div className="tools" id="toolsMount" />
        <div className="status" id="status" role="status">Tekan PLAY untuk mengaktifkan audio.</div>
      </header>

      <main className="rig">
        <div id="mountA" />
        <div id="mountM" />
        <div id="mountB" />
      </main>

      <div id="libMount" />

      <section className="bottom">
        <div className="card">
          <h2>Sample pad</h2>
          <div className="pads" id="pads" />
          <div className="keys" style={{ marginTop: 12 }}>
            <span>Tahan untuk</span>
            <span>HORN dan SIREN bunyi selama ditekan</span>
          </div>
        </div>
        <div className="card">
          <h2>Cara pakai</h2>
          <ol className="help">
            <li>Pilih track demo di tiap deck, atau buka file audio sendiri (bisa juga seret file ke deck).</li>
            <li>Putar Deck A, lalu putar Deck B dan tekan <b>SYNC</b> agar tempo dan ketukannya menyatu.</li>
            <li>Turunkan <b>LOW</b> pada deck yang masuk, geser crossfader atau tekan <b>AUTO</b>, lalu naikkan LOW saat bagian drop.</li>
            <li>Seret platter untuk scratch. Platter hanya bisa memutar maju.</li>
            <li>Pantau meter <b>FASE</b> di mixer: penanda hijau di tengah berarti ketukan kedua deck sejajar. Tekan <b>BRAKE</b> untuk berhenti ala turntable, dan <b>REC</b> untuk merekam mix.</li>
          </ol>
          <div className="keys">
            <span><kbd>Q</kbd> <kbd>W</kbd> <kbd>E</kbd> <kbd>R</kbd></span><span>Deck A: play, cue, sync, loop 4</span>
            <span><kbd>P</kbd> <kbd>O</kbd> <kbd>I</kbd> <kbd>U</kbd></span><span>Deck B: play, cue, sync, loop 4</span>
            <span><kbd>Z</kbd> <kbd>M</kbd></span><span>Brake deck A / B</span>
            <span><kbd>G</kbd></span><span>Mulai / simpan rekaman master</span>
            <span><kbd>←</kbd> <kbd>→</kbd></span><span>Crossfader</span>
            <span><kbd>1</kbd>–<kbd>8</kbd></span><span>Sample pad</span>
          </div>
        </div>
      </section>
      <div className="dock" id="dockMount" />
    </div>
    </>
  );
}
