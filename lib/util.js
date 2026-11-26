export const $ = (s, r = document) => r.querySelector(s);
export const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
export const fmtTime = s => {
  s = Math.max(0, s);
  const m = Math.floor(s / 60);
  const r = Math.min(59.9, s - m * 60);
  return m + ':' + r.toFixed(1).padStart(4, '0');
};
