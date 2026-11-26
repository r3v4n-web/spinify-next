import { clamp } from './util.js';

// Knob dan fader buatan sendiri (pointer, roda mouse, keyboard).
/* ============ UI kecil: knob dan fader ============ */
export function knobHTML(id, label, color) {
  return `<div class="kn"><div class="knob" id="${id}" tabindex="0" role="slider" aria-label="${label}" ${color ? `style="--c:${color}"` : ''}><i></i></div><span>${label}</span></div>`;
}
export function makeKnob(el, o) {
  let v = o.def;
  const set = (nv, silent) => {
    v = clamp(nv, o.min, o.max);
    el.style.setProperty('--p', (v - o.min) / (o.max - o.min));
    el.setAttribute('aria-valuemin', o.min); el.setAttribute('aria-valuemax', o.max); el.setAttribute('aria-valuenow', v.toFixed(2));
    if (!silent && o.onInput) o.onInput(v);
  };
  let sy = 0, sv = 0;
  el.addEventListener('pointerdown', e => { el.setPointerCapture(e.pointerId); sy = e.clientY; sv = v; el.classList.add('drag'); });
  el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) set(sv + (sy - e.clientY) / (e.shiftKey ? 600 : 150) * (o.max - o.min)); });
  const up = e => { el.classList.remove('drag'); if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); set(v - Math.sign(e.deltaY) * (o.max - o.min) * .04); }, { passive: false });
  el.addEventListener('dblclick', () => set(o.def));
  el.addEventListener('keydown', e => {
    const st = (o.max - o.min) * .05;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { set(v + st); e.preventDefault(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { set(v - st); e.preventDefault(); }
    else if (e.key === 'Home') { set(o.def); e.preventDefault(); }
  });
  set(o.def, true);
  return { set, get: () => v };
}
export function makeFader(el, o) {
  let v = o.def, min = o.min, max = o.max;
  const vert = o.orient === 'v', cap = vert ? 26 : 34;
  const set = (nv, silent) => {
    if (o.snap) nv = o.snap(nv, min, max);
    v = clamp(nv, min, max);
    el.style.setProperty('--p', (v - min) / (max - min));
    el.setAttribute('aria-valuenow', v.toFixed(2));
    if (!silent && o.onInput) o.onInput(v);
  };
  const fromPointer = e => {
    const r = el.getBoundingClientRect();
    const p = vert ? 1 - (e.clientY - r.top - cap / 2) / (r.height - cap) : (e.clientX - r.left - cap / 2) / (r.width - cap);
    set(min + clamp(p, 0, 1) * (max - min));
  };
  el.addEventListener('pointerdown', e => { if (o.onStart) o.onStart(); el.setPointerCapture(e.pointerId); fromPointer(e); });
  el.addEventListener('pointermove', e => { if (el.hasPointerCapture(e.pointerId)) fromPointer(e); });
  const up = e => { if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId); };
  el.addEventListener('pointerup', up); el.addEventListener('pointercancel', up);
  el.addEventListener('wheel', e => { e.preventDefault(); set(v - Math.sign(e.deltaY) * (max - min) * .03); }, { passive: false });
  el.addEventListener('dblclick', () => set(o.def));
  el.tabIndex = 0; el.setAttribute('role', 'slider');
  el.addEventListener('keydown', e => {
    const st = (max - min) * .04;
    if (e.key === 'ArrowUp' || e.key === 'ArrowRight') { set(v + st); e.preventDefault(); }
    else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') { set(v - st); e.preventDefault(); }
    else if (e.key === 'Home') { set(o.def); e.preventDefault(); }
  });
  set(o.def, true);
  return { set, get: () => v, setRange(a, b) { min = a; max = b; set(clamp(v, a, b), true); } };
}

