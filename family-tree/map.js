// The map, in three places: a small globe on a person's card, one life at full screen, and the whole family year by year.
// Loaded only when a card or the map is opened. Everything about the family is handed in by app.js.
import { Globe, angle } from './globe.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const town = place => place === 'New York' ? 'New York State' : place.split(',')[0].replace(/^(Hawfields|New Hope) .+/, '$1').replace('New York City', 'New York').replace(/\s*\([^)]*\)/g, '');
const small = () => innerWidth <= 820;
const ICON = { play: 'M5 2.5v15l12-7.5z', pause: 'M4 3h4v14H4zM12 3h4v14h-4z' };
function playButton() {
  const b = button('play'); b.set = on => { b.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${on ? ICON.pause : ICON.play}"/></svg>`; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); }; b.set(false); return b;
}

/* ---- on the card ---- */
export function cardGlobe(box, stops, onpick) {
  const g = new Globe(box, { pad: { t: 6, b: 6 }, scroll: true, onpick: s => onpick(s.ks[0]) }); g.stops = stops; g.whole(0); return g;
}

/* ---- one life, full screen ---- */
// It starts playing by itself. An event with no place gets its own moment while the globe stays where the person was.
export function journey({ person: p, stops: st, shots, yearOf, enlarge, closer }) {
  const box = el('div', 'trip'), back = document.activeElement, g = el('div', 'globe'), now = el('div', 'now glass'), rail = el('div', 'rail glass'), play = playButton(), track = el('div', 'track'), spots = st.filter(s => s.at), beat = j => st.indexOf(spots[j]); let k = -1, on = false, timer = 0;
  box.setAttribute('role', 'dialog'); box.setAttribute('aria-modal', 'true'); box.setAttribute('aria-label', p.name + ', a life story'); box.tabIndex = -1; now.setAttribute('aria-live', 'polite');
  const close = () => { halt(); globe.destroy(); box.remove(); document.body.classList.remove('story'); if (back && back.isConnected) back.focus(); };
  rail.append(play, track); box.append(g, now, rail, closer('Close the life story', close)); document.body.append(box); document.body.classList.add('story');
  st.forEach((s, i) => { const b = button('been', s.year || '\u00a0'); b.setAttribute('aria-label', [s.year, s.what, s.place].filter(Boolean).join(', ')); b.onclick = () => { halt(); go(i); }; track.append(b); });
  const pad = () => small() ? { l: 0, r: 0, t: 150, b: 100 } : { l: 330, t: 14, b: 104, r: 20 };
  const globe = new Globe(g, { pad: pad(), onpick: s => { halt(); const at = s.ks.map(beat); go(at.find(i => i > k) ?? at[0]); } }); globe.stops = spots; globe.ongrab = () => halt();
  // the last photo taken between arriving here and the next dated move
  const photo = i => { const a = st[i].y, b = (st.slice(i + 1).find(s => s.y) || {}).y || 9999; return a ? shots.filter(x => yearOf(x) >= a && yearOf(x) < b).pop() : null; };
  function words() {
    now.replaceChildren();
    if (k < 0) { const n = new Set(spots.map(s => s.at.join())).size, mi = spots.reduce((m, s, i) => m + (i ? angle(spots[i - 1].at, s.at) * 3959 : 0), 0), far = mi >= 100 ? Math.round(mi / 100) * 100 : Math.round(mi / 10) * 10; now.append(el('p', 'yr', p.years || ''), el('h2', '', p.name), el('p', 'sum', `${n} ${n === 1 ? 'place' : 'places'}` + (far ? `, about ${far.toLocaleString('en-US')} miles between them` : ''))); return; }
    const s = st[k]; now.append(el('p', 'nm', p.name)); if (s.year) now.append(el('p', 'yr', s.year)); now.append(el('h2', '', s.what || town(s.place))); if (s.place && s.what) now.append(el('p', '', s.place));
    const f = photo(k); if (f) { const q = el('figure'), b = button(), i = el('img'); i.src = f.src; i.alt = f.caption || ''; b.setAttribute('aria-label', 'Enlarge photo'); b.onclick = () => { halt(); enlarge(shots.indexOf(f)); }; b.append(i); q.append(b, el('figcaption', '', [f.date, f.caption].filter(Boolean).join(' \u00b7 '))); now.append(q); }
  }
  function mark() { [...track.children].forEach((b, j) => { b.classList.toggle('been', k < 0 || j < k); b.setAttribute('aria-current', String(j === k)); }); }
  function go(i, done) { k = i; words(); mark(); const b = track.children[i]; track.scrollLeft = b.offsetLeft - track.clientWidth / 2 + b.offsetWidth / 2;
    globe.quiet = !st[i].at; // no pin stands out for an event whose place is not known
    const j = spots.indexOf(st[i]), still = () => { globe.ask(); if (done) timer = setTimeout(done, 700); };
    if (j > 0 && !globe.all && !globe.anim && globe.i === j - 1 && angle(spots[j].at, spots[j - 1].at) < 1e-4) { globe.i = j; return still(); } // another step in the same town: stay put
    if (j >= 0) return globe.go(j, 1700, done);
    const was = st.slice(0, i).filter(s => s.at).length - 1; if (was < 0) globe.whole(900); else if (globe.all || globe.i !== was) globe.go(was, 900); still(); }
  function halt() { on = false; clearTimeout(timer); play.set(false); }
  function next(i) { go(i, () => { if (on) timer = setTimeout(() => { if (i < st.length - 1) next(i + 1); else { halt(); k = -1; words(); mark(); globe.whole(1800); } }, 1500 + Math.min(1500, now.textContent.length * 9)); }); }
  play.onclick = () => { if (on) return halt(); on = true; play.set(true); next(k < 0 || k >= st.length - 1 ? 0 : k + 1); };
  box.addEventListener('keydown', e => {
    e.stopPropagation(); const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Escape') close(); else if (d) { e.preventDefault(); halt(); go(Math.max(0, Math.min(st.length - 1, k + d))); }
    else if (e.key === 'Tab') { const f = [...box.querySelectorAll('button')], a = document.activeElement; if (e.shiftKey ? a === f[0] || a === box : a === f[f.length - 1]) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); } }
  });
  words(); globe.whole(0); box.focus(); on = true; play.set(true); timer = setTimeout(next, 1800, 0); return { globe, close, play: () => play.click() };
}

/* ---- the whole family, year by year ---- */
// people: [{ id, name, color, group, birth, death, living, stops: [{ at, place, year, y, home }] }]; groups: [{ key, label, color }]
export function familyMap(host, { pick, clear }) {
  const g = el('div', 'globe'), panel = el('div', 'year glass'), big = el('strong'), count = el('p'), news = el('div', 'news'), legend = el('div', 'legend glass'), rail = el('div', 'rail glass'), play = playButton(), scrub = el('div', 'scrub'), hist = el('canvas'), range = el('input'), off = new Set();
  range.type = 'range'; range.step = 1; range.setAttribute('aria-label', 'Year'); legend.setAttribute('role', 'group'); legend.setAttribute('aria-label', 'Show or hide a family line');
  panel.append(big, count, news); scrub.append(hist, range); rail.append(play, scrub); host.append(g, panel, legend, rail);
  const END = new Date().getFullYear(); let Y0 = END - 1, y = END, shown = null, on = false, raf = 0, last = 0, follow = true, dated = [], moves = [], undated = 0, sel = null, crowd = null, aside = false;
  const seen = q => !off.has(q.group), alone = (a, b) => b && angle(a.at, b.at) > .003 && b.y - a.y > 40; // forty years with nothing known, then somewhere else: better to leave them off than to guess
  const here = Y => dated.filter(q => seen(q) && Y >= q.from && Y <= q.to).map(q => { const i = q.st.filter(s => s.y <= Y).length - 1; return { q, s: q.st[i], next: q.st[i + 1] }; }).filter(h => !(alone(h.s, h.next) && Y > h.s.y + 25));
  const globe = new Globe(g, { overlay, onmiss: () => { if (crowd) { crowd = null; write(); } else clear(); }, onpick: p => { if (p.hs.length === 1) { crowd = null; write(); pick(p.hs[0].q.id); } else { halt(); crowd = { title: p.title, hs: p.hs }; write(); } } });
  globe.ongrab = () => { follow = false; };

  function overlay(G, x, T) {
    for (const v of moves) {
      if (v.b.y > y || !seen(v.q)) continue; const mine = sel === v.q.id, age = y - v.b.y, t = on ? Math.min(1, age / 3) : 1; if (sel && !mine && age > 60) continue;
      G.trace(G.arc(v.a.at, v.b.at, 0, Math.max(.02, t))); x.lineCap = 'round'; x.globalAlpha = mine ? 1 : Math.max(.1, 1 - age / 45) * (sel ? .3 : 1);
      if (age < 12 || mine) { x.strokeStyle = T.casing; x.lineWidth = 5; x.stroke(); } x.strokeStyle = v.q.color; x.lineWidth = age < 12 || mine ? 2.6 : 1.3; x.stroke(); x.globalAlpha = 1;
    }
    const L = []; // people a few pixels apart gather into one group; someone on the move rides the tip of their line
    for (const h of here(y)) {
      const v = on && moves.find(v => v.q === h.q && v.b === h.s && y - v.b.y < 3), p = v ? G.arc(v.a.at, v.b.at, 0, Math.max(.02, (y - v.b.y) / 3)).pop() : G.at(h.s.at); if (v ? !p.seen : p.z <= 0) continue;
      const o = !v && L.find(o => !o.move && Math.hypot(o.x - p.x, o.y - p.y) < 20); o ? o.hs.push(h) : L.push({ hs: [h], x: p.x, y: p.y, move: !!v });
    }
    L.sort((a, b) => b.hs.length - a.hs.length); G.spots = [];
    for (const p of L) {
      const sp = 11.5, n = p.hs.length; if (sel) p.hs.sort((a, b) => (b.q.id === sel) - (a.q.id === sel));
      p.hs.forEach((h, i) => { const mine = h.q.id === sel, a = i * 2.39996, d = i ? sp * .62 * Math.sqrt(i + .6) : 0; x.beginPath(); x.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, mine ? 7 : 5.5, 0, 7); x.globalAlpha = sel && !mine ? .55 : 1; x.fillStyle = h.q.color; x.fill(); x.lineWidth = mine ? 2.6 : 1.6; x.strokeStyle = mine ? '#fff' : 'rgba(8,13,10,.85)'; x.stroke(); x.globalAlpha = 1; });
      const e = p.e = 7 + (n > 1 ? sp * .62 * Math.sqrt(n) : 0); G.taken.push([p.x - e, p.y - e, 2 * e, 2 * e, p]); G.spots.push(p);
      const c = {}; p.hs.forEach(h => { const k = town(h.s.place); c[k] = (c[k] || 0) + 1; }); p.title = Object.entries(c).sort((a, b) => b[1] - a[1])[0][0];
    }
    for (const p of L) G.tag(p, p.move ? p.hs[0].q.name.replace(/ \u201c.*\u201d/, '') : p.hs.length > 1 ? `${p.title}  ${p.hs.length}` : p.title, false);
  }
  // the view that takes in everyone alive that year, and anyone who has just moved
  function goal() {
    const now = here(y), mine = sel && dated.find(q => q.id === sel), pts = mine ? mine.st.filter(s => s.y <= Math.max(y, mine.from)).map(s => s.at) : now.map(o => o.s.at).concat(moves.filter(v => seen(v.q) && y >= v.b.y && y - v.b.y < 8).flatMap(v => [v.a.at, v.b.at]));
    return pts.length ? globe.fit(pts, { min: 3, roomy: .8 }) : null;
  }
  const settle = ms => { const to = goal(); if (to) globe.fly(to, ms); };
  function picture() {
    const w = hist.clientWidth, h = hist.clientHeight; if (!w) return; const d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d); if (hist.width !== W || hist.height !== H) { hist.width = W; hist.height = H; }
    const x = hist.getContext('2d'), base = h - 18, X = v => 10 + (v - Y0) / (END - Y0) * (w - 20), n = Math.max(12, Math.min(72, Math.round(w / 11))), bins = Array(n).fill(0); x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h);
    moves.forEach(v => bins[Math.min(n - 1, Math.floor((v.b.y - Y0) / (END - Y0) * n))]++); const most = Math.max(1, ...bins);
    bins.forEach((b, i) => { if (!b) return; const from = Y0 + (END - Y0) * i / n, tall = 4 + (base - 8) * b / most; x.fillStyle = from <= y ? '#ffc94d' : 'rgba(241,236,223,.3)'; x.beginPath(); x.roundRect(X(from), base - tall, (w - 20) / n - 2, tall, 2); x.fill(); });
    x.fillStyle = '#aeb2a3'; x.font = '500 11.5px "Public Sans",sans-serif'; x.textAlign = 'center'; const step = [5, 10, 25, 50, 100, 200].find(s => s * (w - 20) / (END - Y0) > 52) || 200; for (let c = Math.ceil(Y0 / step) * step; c <= END; c += step) if (X(c) > 16 && X(c) < w - 14) x.fillText(c, X(c), h - 4);
    x.fillStyle = '#f3eee1'; x.beginPath(); x.roundRect(X(y) - 1.5, 1, 3, base, 2); x.fill();
  }
  function write() {
    const n = Math.floor(y), h = here(n); big.textContent = n; news.replaceChildren();
    count.textContent = !dated.length ? 'No dated places here yet' : `${h.length} ${h.length === 1 ? 'person' : 'people'} on the map`;
    if (crowd) {
      const ul = el('ul', 'crowd'); crowd.hs.slice().sort((a, b) => town(a.s.place).localeCompare(town(b.s.place)) || a.q.name.localeCompare(b.q.name)).forEach(o => { const li = el('li'), b = button('', o.q.name), i = el('i'); i.style.background = o.q.color; b.prepend(i); b.append(el('span', '', town(o.s.place))); b.onclick = () => pick(o.q.id); li.append(b); ul.append(li); });
      news.append(el('h3', '', crowd.hs.every(h => town(h.s.place) === crowd.title) ? crowd.title : 'Around ' + crowd.title), ul); return;
    }
    const recent = moves.filter(o => o.b.y <= n && n - o.b.y < 14 && seen(o.q) && !o.b.home), ul = el('ul'); recent.filter((o, i) => !recent.slice(i + 1).some(v => v.q === o.q)).slice(-3).reverse().forEach(o => { const li = el('li'), b = button('', o.q.name); b.onclick = () => pick(o.q.id); b.append(el('span', '', `${town(o.a.place)} to ${town(o.b.place)}, ${o.b.year}`)); li.append(b); ul.append(li); });
    if (ul.children.length) news.append(ul); if (n === END && undated) news.append(el('p', 'more', `${undated} more have no dated places yet.`));
  }
  function set(v) { y = Math.max(Y0, Math.min(END, v)); const n = Math.floor(y); if (n !== shown) { if (shown !== null) crowd = null; shown = n; range.value = n; range.setAttribute('aria-valuetext', String(n)); write(); } picture(); globe.ask(); }
  function halt() { on = false; cancelAnimationFrame(raf); play.set(false); }
  function tick(t) {
    if (!on) return; const dt = Math.min(60, Math.max(0, t - last)); last = t; const busy = moves.some(v => seen(v.q) && v.b.y - y < 4 && v.b.y + 5 > y); set(y + dt / 1000 * (busy ? 5 : 16));
    if (follow) { const to = goal(); if (to) globe.ease(to, 1 - Math.exp(-dt / 700)); } if (y >= END) return halt(); raf = requestAnimationFrame(tick);
  }
  play.onclick = () => { if (on) return halt(); if (!dated.length) return; const back = y >= END; if (back) set(Y0); crowd = null; write(); follow = true; on = true; play.set(true); const go = () => { if (on) { last = performance.now(); raf = requestAnimationFrame(tick); } }, to = goal(); back && to ? globe.fly(to, 1600, null, go) : (globe.hold(), go()); };
  range.oninput = () => { halt(); set(+range.value); follow = true; settle(500); };
  const ro = new ResizeObserver(() => { arrange(); picture(); if (!on && follow) settle(0); }); ro.observe(host);
  // keep clear of the title, the buttons and an open card
  function arrange() {
    const q = s => document.querySelector(s).getBoundingClientRect(), tight = small(), br = q('.bar.br'), top = q('.bar.top'), head = q('header');
    panel.style.top = (tight ? Math.max(top.bottom, head.bottom) : head.bottom) + 10 + 'px'; panel.style.width = tight ? '' : head.width + 'px'; legend.style.visibility = aside && !tight ? 'hidden' : ''; legend.style.top = top.bottom + 10 + 'px'; rail.style.right = tight ? '' : innerWidth - br.left + 10 + 'px';
    Object.assign(globe.pad, tight ? { l: 0, r: 0, t: top.bottom + 60, b: aside ? innerHeight * .44 + 120 : 130 } : { l: 330, r: aside ? 410 : legend.hidden ? 60 : 180, t: 40, b: 90 }); globe.size();
  }
  return {
    globe, halt, set, play: () => play.click(), get year() { return Math.floor(y); }, zoom: f => { follow = false; globe.zoom(f); },
    show(data) {
      halt(); crowd = null; shown = null; undated = 0; dated = [];
      for (const p of data.people) { const st = p.stops.filter(s => s.at && (s.y || s.home)).map(s => s.y ? s : { ...s, y: END }).sort((a, b) => a.y - b.y); if (!st.length) { undated++; continue; } dated.push({ ...p, st, from: st[0].y, to: p.death || (p.living ? 9999 : st[st.length - 1].y + (p.birth ? Math.max(0, Math.min(25, p.birth + 75 - st[st.length - 1].y)) : 10)) }); }
      moves = dated.flatMap(q => q.st.slice(1).map((s, i) => ({ q, a: q.st[i], b: s })).filter(m => angle(m.a.at, m.b.at) > .003)).sort((a, b) => a.b.y - b.b.y);
      Y0 = Math.min(END - 1, ...dated.map(q => q.from)); range.min = Y0; range.max = END; play.disabled = !dated.length;
      off.clear(); legend.replaceChildren(); data.groups.filter(o => dated.some(q => q.group === o.key)).forEach(o => { const b = button('', o.label), i = el('i'); i.style.background = o.color; b.prepend(i); b.setAttribute('aria-pressed', 'true'); b.onclick = () => { off.has(o.key) ? off.delete(o.key) : off.add(o.key); b.setAttribute('aria-pressed', String(!off.has(o.key))); crowd = null; write(); globe.ask(); }; legend.append(b); });
      legend.hidden = legend.children.length < 2; arrange(); set(Math.max(Y0, Math.min(END, y))); follow = true; settle(0);
    },
    select(id, open) { const moved = sel !== id || aside !== open; sel = id; if (aside !== open) { aside = open; arrange(); } if (moved && !on) { follow = true; settle(700); } else globe.ask(); },
  };
}
