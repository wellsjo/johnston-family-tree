// A globe that turns into a flat map as you get close. One look for the card, the life story and the family map, at every distance.
import * as d3 from 'https://cdn.jsdelivr.net/npm/d3-geo@3.1.1/+esm';
import { feature } from 'https://cdn.jsdelivr.net/npm/topojson-client@3.1.0/+esm';
import world from 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/countries-50m.json/+esm';
import us from 'https://cdn.jsdelivr.net/npm/us-atlas@3.0.1/states-10m.json/+esm';

const RAD = Math.PI / 180, DEG = 180 / Math.PI;
const vec = ([la, lo]) => [Math.cos(la * RAD) * Math.cos(lo * RAD), Math.cos(la * RAD) * Math.sin(lo * RAD), Math.sin(la * RAD)];
const geo = v => [Math.atan2(v[2], Math.hypot(v[0], v[1])) * DEG, Math.atan2(v[1], v[0]) * DEG];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const angle = (a, b) => Math.acos(Math.min(1, Math.max(-1, dot(vec(a), vec(b)))));
const slerp = (a, b, t) => { const w = Math.acos(Math.min(1, Math.max(-1, dot(a, b)))); if (w < 1e-6) return a; const s = Math.sin(w), p = Math.sin((1 - t) * w) / s, q = Math.sin(t * w) / s; return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q]; };

export const turn = lo => ((lo + 540) % 360 + 360) % 360 - 180; // any longitude as -180 to 180

const T = { ocean: ['#1d3330', '#0b1614'], land: '#3f5646', edge: 'rgba(233,226,205,.34)', state: 'rgba(233,226,205,.17)', grid: 'rgba(233,226,205,.06)', path: '#ffc94d', casing: 'rgba(6,11,9,.6)', tag: 'rgba(10,16,13,.88)', tagInk: '#f6f1e3', region: 'rgba(240,235,218,.42)', glow: 'rgba(150,200,175,.20)' };

// Each piece of land with a small circle around it, so that pieces out of sight cost nothing.
const pieces = (features, tag) => features.flatMap(f => (f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates).map(c => {
  const g = { type: 'Polygon', coordinates: c }, vs = c[0].map(([lo, la]) => vec([la, lo])), m = vs.reduce((a, v) => [a[0] + v[0], a[1] + v[1], a[2] + v[2]], [0, 0, 0]), l = Math.hypot(...m) || 1, mid = m.map(x => x / l);
  return { g, mid, r: Math.acos(Math.max(-1, Math.min(...vs.map(v => dot(v, mid))))), us: tag, size: c[0].length };
}));
const countries = feature(world, world.objects.countries).features, isUS = f => +f.id === 840;
const LAND = [...pieces(countries.filter(f => !isUS(f))), ...pieces(countries.filter(isUS), 'far')], stateFs = feature(us, us.objects.states).features, STATES = pieces(stateFs, 'near');
// The same land with fewer points, for when the whole globe is in view.
const rough = set => set.map(p => ({ ...p, g: { type: 'Polygon', coordinates: p.g.coordinates.map(r => { let l = r[0]; const o = r.filter((q, i) => { if (!i || i === r.length - 1 || Math.hypot((q[0] - l[0]) * Math.cos(q[1] * RAD), q[1] - l[1]) > .42) { l = q; return true; } }); return o.length > 3 ? o : r; }) } }));
const LAND_FAR = rough(LAND).map((p, i) => d3.geoArea(p.g) > 6 ? LAND[i] : p); // a tiny island thinned to a sliver can turn inside out and cover the globe
const NAMES = stateFs.filter(f => +f.id < 57).map(f => { const [lo, la] = d3.geoCentroid(f); return { name: f.properties.name, at: [la, lo], w: Math.sqrt(d3.geoArea(f)) }; });
const GRID = d3.geoGraticule().step([15, 15])();

export class Globe {
  constructor(box, { pad = {}, tags = true, onpick, onmiss, overlay, scroll = false } = {}) {
    this.box = box; this.pad = { l: 0, r: 0, t: 0, b: 0, ...pad }; this.tags = tags; this.scroll = scroll; this.onpick = onpick; this.onmiss = onmiss; this.overlay = overlay;
    this.cv = document.createElement('canvas'); box.append(this.cv);
    this.x = this.cv.getContext('2d'); this.cam = { at: [38, -60], R: 200 }; this.stops = []; this.i = 0; this.t = 1; this.all = true; this.anim = null;
    this.proj = d3.geoOrthographic(); this.path = d3.geoPath(this.proj, this.x);
    this.ro = new ResizeObserver(() => this.size()); this.ro.observe(box); this.size(true); this.hands();
  }
  destroy() { this.ro.disconnect(); cancelAnimationFrame(this.raf); cancelAnimationFrame(this.anim); this.dead = true; this.cv.width = this.cv.height = 0; this.cv.remove(); }
  size() {
    const { width: w, height: h } = this.box.getBoundingClientRect(); if (!w || !h) return; const d = Math.min(2, devicePixelRatio || 1), keep = this.w ? Math.min(w, h) / Math.min(this.w, this.h) : 0;
    Object.assign(this, { w, h, d }); this.cv.width = w * d; this.cv.height = h * d;
    this.home = Math.max(60, Math.min(w - this.pad.l - this.pad.r, h - this.pad.t - this.pad.b) * .47);
    if (keep) this.cam.R *= keep; else this.cam.R = this.home; this.draw(true);
  }
  get mid() { return [this.pad.l + (this.w - this.pad.l - this.pad.r) / 2, this.pad.t + (this.h - this.pad.t - this.pad.b) / 2]; }
  ask() { if (!this.raf && !this.dead) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }

  /* camera */
  fit(pts, { min = pts.every(p => angle(p, pts[0]) < .002) ? 9 : 1.1, roomy = .78 } = {}) {
    const vs = pts.map(vec), m = vs.reduce((a, v) => a.map((x, i) => x + v[i]), [0, 0, 0]); let c = Math.hypot(...m) < 1e-6 ? vs[0] : m.map(x => x / Math.hypot(...m));
    for (let k = 0; k < 60; k++) { const far = vs.reduce((a, v) => dot(v, c) < dot(a, c) ? v : a); c = slerp(c, far, .5 / (k + 2)); } // the middle of the smallest circle around them
    // Never look down from the pole on a wide view: keep north up and turn the globe instead.
    if (geo(c)[0] > 30 && Math.max(...vs.map(v => Math.acos(Math.min(1, dot(v, c))))) > .55) { let best = 9; for (let lo = -180; lo < 180; lo += 2) { const q = vec([30, lo]), f = Math.max(...vs.map(v => Math.acos(Math.max(-1, Math.min(1, dot(v, q)))))); if (f < best) { best = f; c = q; } } }
    const r = Math.max(min * RAD, ...vs.map(v => Math.acos(Math.min(1, dot(v, c))))), half = Math.min(this.w - this.pad.l - this.pad.r, this.h - this.pad.t - this.pad.b) / 2;
    return { at: geo(c), R: r > 1.05 ? this.home : Math.max(this.home, half * roomy / Math.sin(r)) };
  }
  fly(to, ms = 1400, tick, done) {
    cancelAnimationFrame(this.anim); const a = vec(this.cam.at), b = vec(to.at), r0 = Math.log(this.cam.R), r1 = Math.log(to.R), gap = Math.acos(Math.min(1, dot(a, b)));
    const wide = Math.log(Math.max(this.home, Math.min(this.w, this.h) * .5 / Math.max(.004, Math.sin(Math.min(gap, 1.5))))), dip = Math.max(0, (r0 + r1) / 2 - wide);
    if (ms <= 0 || matchMedia('(prefers-reduced-motion:reduce)').matches) { this.cam = { ...to }; tick?.(1); this.ask(); done?.(); return; }
    const t0 = performance.now(), step = now => {
      const t = Math.max(0, Math.min(1, (now - t0) / ms)), e = t < .5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2; this.cam = { at: geo(slerp(a, b, e)), R: Math.exp(r0 + (r1 - r0) * e - dip * 4 * e * (1 - e)) };
      tick?.(e); this.draw(); if (t < 1) this.anim = requestAnimationFrame(step); else { this.anim = null; done?.(); }
    }; this.anim = requestAnimationFrame(step);
  }
  ease(to, e) { const c = this.cam; c.at = [c.at[0] + (to.at[0] - c.at[0]) * e, turn(c.at[1] + turn(to.at[1] - c.at[1]) * e)]; const R = Math.min(to.R, Math.max(this.home, Math.min(this.w, this.h) * .5 / Math.max(.004, angle(c.at, to.at)))); c.R *= (R / c.R) ** e; // pull back while there is far to go
    this.ask(); }
  hold() { cancelAnimationFrame(this.anim); this.anim = null; }
  whole(ms) { this.all = true; this.i = this.stops.length - 1; this.t = 1; if (this.stops.length) this.fly(this.fit(this.stops.map(s => s.at)), ms); }
  go(i, ms = 1500, done) {
    const from = this.stops[Math.max(0, i - 1)], to = this.stops[i]; this.all = false; this.i = i; this.t = i ? 0 : 1; const near = i && angle(from.at, to.at) > .0008;
    this.fly(this.fit(near ? [from.at, to.at] : [to.at], { min: near ? .35 : 1.6, roomy: .62 }), ms, e => { this.t = i ? e : 1; }, done);
  }

  /* fingers */
  hands() {
    const c = this.cv, P = new Map(); c.style.touchAction = this.scroll ? 'pan-y' : 'none'; let // inside a card, a swipe up or down scrolls the card and a swipe sideways turns the globe
      moved = 0, gap = 0;
    c.addEventListener('pointerdown', e => { c.setPointerCapture(e.pointerId); P.set(e.pointerId, [e.clientX, e.clientY]); moved = 0; gap = 0; });
    c.addEventListener('pointermove', e => {
      const p = P.get(e.pointerId); if (!p) return; const dx = e.clientX - p[0], dy = e.clientY - p[1]; moved += Math.abs(dx) + Math.abs(dy); if (moved < 5) return; if (this.anim) { this.hold(); this.t = 1; } this.touched = true; this.ongrab?.();
      P.set(e.pointerId, [e.clientX, e.clientY]);
      if (P.size > 1) { const [a, b] = [...P.values()], g = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.zoom(g / gap); gap = g; }
      const k = DEG / this.cam.R / P.size; this.cam.at = [Math.max(-80, Math.min(80, this.cam.at[0] + dy * k)), turn(this.cam.at[1] - dx * k / Math.max(.25, Math.cos(this.cam.at[0] * RAD)))]; this.ask();
    });
    const up = e => { if (P.delete(e.pointerId) && moved < 5) this.tap(e); gap = 0; }; c.addEventListener('pointerup', up); c.addEventListener('pointercancel', e => P.delete(e.pointerId));
    c.addEventListener('wheel', e => { if (this.scroll && !e.ctrlKey) return; e.preventDefault(); if (this.anim) { this.hold(); this.t = 1; } this.touched = true; this.ongrab?.(); this.zoom(Math.exp(-e.deltaY * (e.ctrlKey ? .01 : .0022))); }, { passive: false });
  }
  zoom(f) { this.cam.R = Math.max(this.home * .7, Math.min(260000, this.cam.R * f)); this.ask(); }
  tap(e) { const b = this.cv.getBoundingClientRect(), x = e.clientX - b.left, y = e.clientY - b.top, hit = (this.spots || []).map(s => [Math.hypot(s.x - x, s.y - y), s]).sort((a, b) => a[0] - b[0])[0]; if (hit && hit[0] < 26 + (hit[1].e || 0)) this.onpick?.(hit[1]); else this.onmiss?.(); }

  /* drawing */
  at(p, up = 0) { // where a place falls on the screen, and whether it faces us
    const [la0, lo0] = this.cam.at, v = Array.isArray(p) && p.length === 3 ? p : vec(p), l0 = lo0 * RAD, f0 = la0 * RAD, a = v[0] * Math.cos(l0) + v[1] * Math.sin(l0), x = -v[0] * Math.sin(l0) + v[1] * Math.cos(l0), y = v[2] * Math.cos(f0) - a * Math.sin(f0), z = v[2] * Math.sin(f0) + a * Math.cos(f0), k = this.cam.R * (1 + up), [cx, cy] = this.mid;
    return { x: cx + x * k, y: cy - y * k, seen: z > 0 || Math.hypot(x, y) * (1 + up) > 1, z };
  }
  arc(a, b, t0 = 0, t1 = 1) { // a hop from a to b, bowed to its left so that there and back never overlap
    const va = vec(a), vb = vec(b), w = angle(a, b), p0 = this.at(va), p1 = this.at(vb), dx = p1.x - p0.x, dy = p1.y - p0.y, len = Math.hypot(dx, dy) || 1, far = w > .9, turn = ((b[1] - a[1] + 540) % 360) - 180, bow = Math.min(.2 * len, 120) * (far ? .35 : w > .5 ? .55 : 1), n = Math.max(10, Math.min(72, Math.round(len / 7))), out = [];
    for (let k = 0; k <= n; k++) { const t = t0 + (t1 - t0) * k / n, q = this.at(far ? vec([a[0] + (b[0] - a[0]) * t, a[1] + turn * t]) : slerp(va, vb, t), (far ? .05 : w * .16) * 4 * t * (1 - t)), s = 4 * t * (1 - t) * bow, side = dx >= 0 ? 1 : -1; out.push({ x: q.x + dy / len * s * side, y: q.y - dx / len * s * side, seen: q.seen }); }
    return out;
  }
  trace(pts) { const x = this.x; let pen = false; x.beginPath(); for (const p of pts) { if (!p.seen) { pen = false; continue; } pen ? x.lineTo(p.x, p.y) : x.moveTo(p.x, p.y); pen = true; } }
  land(set) {
    const x = this.x, c = vec(this.cam.at), R = this.cam.R, seen = Math.asin(Math.min(1, Math.hypot(this.w, this.h) * .62 / R)) || Math.PI / 2, lim = R < Math.hypot(this.w, this.h) * .62 ? Math.PI / 2 : seen; x.beginPath(); let any = 0;
    for (const p of set) { if (p.r * R < .7) continue; if (Math.acos(Math.max(-1, Math.min(1, dot(p.mid, c)))) > lim + p.r) continue; this.path(p.g); any++; }
    if (any) { x.fillStyle = T.land; x.fill(); }
  }
  draw() {
    if (!this.w) return; const x = this.x, { w, h, d } = this, [cx, cy] = this.mid, R = this.cam.R, big = R > Math.hypot(w, h);
    x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
    this.proj.rotate([-this.cam.at[1], -this.cam.at[0]]).scale(R).translate([cx, cy]).precision(big ? .8 : .5).clipAngle(big ? Math.min(90, Math.asin(Math.min(1, Math.hypot(w, h) * .75 / R)) * DEG) : 90).clipExtent([[-20, -20], [w + 20, h + 20]]);
    if (!big) { const g = x.createRadialGradient(cx, cy, R * .97, cx, cy, R * 1.16); g.addColorStop(0, T.glow); g.addColorStop(1, 'rgba(0,0,0,0)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    { const g = big ? T.ocean[0] : x.createRadialGradient(cx - R * .35, cy - R * .4, R * .1, cx, cy, R); if (!big) T.ocean.forEach((c, i) => g.addColorStop(i, c)); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, Math.min(R, 1e5), 0, 7); x.fill(); }
    x.beginPath(); this.path(GRID); x.strokeStyle = T.grid; x.lineWidth = 1; x.stroke();
    const close = R > 620; x.lineJoin = 'round';
    this.land(close ? LAND.filter(p => p.us !== 'far') : LAND_FAR); x.strokeStyle = T.edge; x.lineWidth = .8; x.stroke();
    if (close) { this.land(STATES); x.strokeStyle = R > 2400 ? T.edge : T.state; x.lineWidth = .8; x.stroke(); }
    if (!big) { const g = x.createRadialGradient(cx - R * .4, cy - R * .5, R * .2, cx, cy, R); g.addColorStop(0, 'rgba(255,250,230,.10)'); g.addColorStop(.6, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,.5)'); x.fillStyle = g; x.beginPath(); x.arc(cx, cy, R, 0, 7); x.fill(); }
    if (big) { const g = x.createRadialGradient(cx, cy, Math.min(w, h) * .3, cx, cy, Math.hypot(w, h) * .62); g.addColorStop(0, 'rgba(190,205,150,.10)'); g.addColorStop(1, 'rgba(4,9,7,.6)'); x.fillStyle = g; x.fillRect(0, 0, w, h); }
    if (R > 1700) { x.font = '600 11px "Public Sans",sans-serif'; x.textAlign = 'center'; x.fillStyle = T.region; for (const s of NAMES) { if (s.w * R < 90) continue; const p = this.at(s.at); if (p.z > 0 && p.x > 30 && p.x < w - 30 && p.y > 20 && p.y < h - 20) x.fillText(s.name, p.x, p.y); } }
    this.spots = []; this.taken = []; if (this.stops.length) this.journey(); this.overlay?.(this, x, T);
  }
  journey() {
    const x = this.x, S = this.stops, now = this.i, busy = this.all && S.length > 11; x.lineCap = 'round';
    for (let k = 1; k < S.length; k++) {
      if (angle(S[k - 1].at, S[k].at) < 1e-4) continue; const done = this.all || k < now || (k === now && this.t >= 1), live = !this.all && k === now, pts = this.arc(S[k - 1].at, S[k].at);
      if (!done && !live) { this.trace(pts); x.setLineDash([1, 7]); x.strokeStyle = T.path; x.globalAlpha = .5; x.lineWidth = 1.6; x.stroke(); x.setLineDash([]); x.globalAlpha = 1; continue; }
      const on = live && this.t < 1 ? this.arc(S[k - 1].at, S[k].at, 0, Math.max(.001, this.t)) : pts; this.trace(on); x.strokeStyle = T.casing; x.lineWidth = live ? 6.5 : busy ? 3.5 : 4.5; x.stroke(); this.trace(on); x.strokeStyle = T.path; x.globalAlpha = busy ? .7 : live || this.all ? 1 : .55; x.lineWidth = live ? 3 : busy ? 1.4 : 2; x.stroke(); x.globalAlpha = 1;
      if (this.all && !busy && Math.hypot(pts[0].x - pts.at(-1).x, pts[0].y - pts.at(-1).y) > 60) { const m = pts.length >> 1, a = pts[m - 1], b = pts[m + 1]; if (a.seen && b.seen) { const r = Math.atan2(b.y - a.y, b.x - a.x); x.save(); x.translate(pts[m].x, pts[m].y); x.rotate(r); x.beginPath(); x.moveTo(6, 0); x.lineTo(-4, -5); x.lineTo(-4, 5); x.closePath(); x.fillStyle = T.path; x.strokeStyle = T.casing; x.lineWidth = 2; x.stroke(); x.fill(); x.restore(); } }
      if (live && this.t < 1) { const p = on.at(-1); if (p.seen) { x.beginPath(); x.arc(p.x, p.y, 5, 0, 7); x.fillStyle = T.path; x.fill(); } }
    }
    const spots = new Map(); S.forEach((s, k) => { const id = s.at.join(); if (!spots.has(id)) spots.set(id, { at: s.at, name: s.place.split(',')[0], ks: [] }); spots.get(id).ks.push(k); });
    const list = [...spots.values()].map(s => ({ ...s, ...this.at(s.at), on: !this.all && !this.quiet && s.ks.includes(now), been: this.all || s.ks[0] <= now })).filter(s => s.z > 0).sort((a, b) => b.on - a.on || a.ks[0] - b.ks[0]); this.spots = list;
    for (const s of [...list].reverse()) {
      if (s.on) { x.beginPath(); x.arc(s.x, s.y, 17, 0, 7); x.fillStyle = T.path; x.globalAlpha = .26; x.fill(); x.globalAlpha = 1; }
      x.beginPath(); x.arc(s.x, s.y, s.on ? 8 : s.been ? 5.5 : 4, 0, 7); x.fillStyle = s.been ? T.path : T.tag; x.fill(); x.lineWidth = 2; x.strokeStyle = s.been ? T.tag : T.path; x.stroke();
    }
    list.forEach(s => this.taken.push([s.x - 7, s.y - 7, 14, 14, s])); if (this.tags) for (const s of list) if (s.on || s.been) this.tag(s, s.name, s.on);
  }
  tag(s, text, on, force = on) {
    const x = this.x; x.font = on ? '600 17px Newsreader,serif' : '500 12.5px "Public Sans",sans-serif'; const tw = Math.ceil(x.measureText(text).width) + (on ? 22 : 14), th = on ? 32 : 22, g = Math.max(on ? 14 : 10, (s.e || 0) + 3), inside = Math.max(this.pad.l + 5, Math.min(this.w - this.pad.r - tw - 5, s.x - tw / 2));
    for (const [px, py] of [[s.x + g, s.y - th / 2], [s.x - g - tw, s.y - th / 2], [s.x - tw / 2, s.y - g - th], [s.x - tw / 2, s.y + g], [s.x + g, s.y - th - 4], [s.x + g, s.y + 4], [s.x - g - tw, s.y - th - 4], [s.x - g - tw, s.y + 4], [inside, s.y - g - th], [inside, s.y + g]]) {
      if (px < this.pad.l + 4 || py < (this.pad.clear || this.pad.t * .5) + 4 || px + tw > this.w - this.pad.r - 4 || py + th > this.h - this.pad.b - 4) continue;
      if (this.taken.some(([a, b, c, d, o]) => o !== s && px < a + c + 2 && px + tw + 2 > a && py < b + d + 2 && py + th + 2 > b)) continue;
      this.chip(px, py, tw, th, text, on, s); return true;
    }
    if (!force) return false; this.chip(Math.max(4, Math.min(this.w - tw - 4, s.x - tw / 2)), Math.max(this.pad.clear || 0, s.y - g - th), tw, th, text, on, s); return true;
  }
  chip(px, py, tw, th, text, on, s) { const x = this.x; this.taken.push([px, py, tw, th, s]); x.beginPath(); x.roundRect(px, py, tw, th, on ? 9 : 6); x.fillStyle = on ? T.path : T.tag; x.fill(); x.fillStyle = on ? '#1c2018' : T.tagInk; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(text, px + tw / 2, py + th / 2 + 1); x.textBaseline = 'alphabetic'; }
}
