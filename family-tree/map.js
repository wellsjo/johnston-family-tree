// The map: a small globe on a person's card, and the Map page, which shows either where everyone was in one year or one person's life story.
// Loaded only when a card or the map is opened. Everything about the family is handed in by app.js.
import { Globe, angle } from './globe.js';

const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const button = (cls, text) => { const b = el('button', cls, text); b.type = 'button'; return b; };
const town = place => place === 'New York' ? 'New York State' : place.split(',')[0].replace(/^(Hawfields|New Hope) .+/, '$1').replace('New York City', 'New York').replace(/^Near 59th .+/, 'New York').replace(/\s*\([^)]*\)/g, '');
const state = place => place.split(',').pop().trim().replace(/^Manhattan$/, 'New York');
const small = () => innerWidth <= 820;
const ICON = { play: 'M5 2.5v15l12-7.5z', pause: 'M4 3h4v14H4zM12 3h4v14h-4z' };
function playButton() {
  const b = button('play'); b.set = on => { b.innerHTML = `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${on ? ICON.pause : ICON.play}"/></svg>`; b.setAttribute('aria-label', on ? 'Pause' : 'Play'); }; b.set(false); return b;
}

/* ---- on the card ---- */
export function cardGlobe(box, stops, onpick) {
  const g = new Globe(box, { pad: { t: 6, b: 6 }, scroll: true, onpick: s => onpick(s.ks[0]) }); g.stops = stops; g.whole(0); return g;
}

// The switch at the top of the map page's panel.
function modes(one, everyone, person) { const t = el('div', 'modes'), a = button('', 'Everyone'), b = button('', 'One person'); t.setAttribute('role', 'group'); t.setAttribute('aria-label', 'What the map shows'); a.setAttribute('aria-pressed', String(!one)); b.setAttribute('aria-pressed', String(one)); a.onclick = everyone; b.onclick = person; t.append(a, b); return t; }

/* ---- one life ---- */
// It starts playing by itself. An event with no place gets its own moment while the globe stays where the person was.
function journey(host, { person: p, stops: st, shots, yearOf, enlarge, card, cam, everyone, choose }) {
  const box = el('div', 'trip'), g = el('div', 'globe'), now = el('div', 'now glass'), text = el('div', 'words'), rail = el('div', 'rail glass'), play = playButton(), track = el('div', 'track'), spots = st.filter(s => s.at), beat = j => st.indexOf(spots[j]); let k = -1, on = false, timer = 0;
  box.setAttribute('role', 'region'); box.setAttribute('aria-label', p.name + ', a life story'); box.tabIndex = -1; text.setAttribute('aria-live', 'polite');
  const close = () => { halt(); globe.destroy(); box.remove(); };
  rail.append(play, track); now.append(modes(true, everyone, choose), text); box.append(g, now, rail); host.append(box);
  st.forEach((s, i) => { const b = button('been', s.year || '\u00a0'); b.setAttribute('aria-label', [s.year, s.what, s.place].filter(Boolean).join(', ')); b.onclick = () => { halt(); go(i); }; track.append(b); });
  const globe = new Globe(g, { onpick: s => { halt(); const at = s.ks.map(beat); go(at.find(i => i > k) ?? at[0]); } }); globe.stops = spots; globe.ongrab = () => halt(); if (cam) globe.cam = { ...cam };
  // the last photo taken between arriving here and the next dated move
  const photo = i => { const a = st[i].y, b = (st.slice(i + 1).find(s => s.y) || {}).y || 9999; return a ? shots.filter(x => yearOf(x) >= a && yearOf(x) < b).pop() : null; };
  function words() {
    text.replaceChildren();
    if (k < 0) { const n = new Set(spots.map(s => s.at.join())).size, mi = spots.reduce((m, s, i) => m + (i ? angle(spots[i - 1].at, s.at) * 3959 : 0), 0), far = mi >= 100 ? Math.round(mi / 100) * 100 : Math.round(mi / 10) * 10; text.append(el('p', 'yr', p.years || ''), el('h2', '', p.name), el('p', 'sum', `${n} ${n === 1 ? 'place' : 'places'}` + (far ? `, about ${far.toLocaleString('en-US')} miles between them` : ''))); const c = button('more', 'Open ' + p.name.replace(/ \u201c.*\u201d/, '') + (/s$/.test(p.name) ? '\u2019' : '\u2019s') + ' card'); c.onclick = () => { halt(); card(); }; text.append(c); return; }
    const s = st[k]; text.append(el('p', 'nm', p.name)); if (s.year) text.append(el('p', 'yr', s.year)); text.append(el('h2', '', s.what || town(s.place))); if (s.place && s.what) text.append(el('p', '', s.place));
    const f = photo(k); if (f) { const q = el('figure'), b = button(), i = el('img'); i.src = f.src; i.alt = f.caption || ''; b.setAttribute('aria-label', 'Enlarge photo'); b.onclick = () => { halt(); enlarge(shots.indexOf(f)); }; b.append(i); q.append(b, el('figcaption', '', [f.date, f.caption].filter(Boolean).join(' \u00b7 '))); text.append(q); }
  }
  function mark() { [...track.children].forEach((b, j) => { b.classList.toggle('been', k < 0 || j < k); b.setAttribute('aria-current', String(j === k)); }); }
  function go(i, done) { k = i; words(); mark(); const b = track.children[i]; track.scrollLeft = b.offsetLeft - track.clientWidth / 2 + b.offsetWidth / 2;
    globe.quiet = !st[i].at; // no pin stands out for an event whose place is not known
    const j = spots.indexOf(st[i]), still = () => { globe.ask(); if (done) timer = setTimeout(done, 700); };
    if (j > 0 && !globe.all && !globe.anim && globe.i === j - 1 && angle(spots[j].at, spots[j - 1].at) < 1e-4) { globe.i = j; return still(); } // another step in the same town: stay put
    if (j >= 0) return globe.go(j, 1700, done);
    const was = st.slice(0, i).filter(s => s.at).length - 1; if (was < 0) globe.whole(900); else if (globe.all || globe.i !== was) globe.go(was, 900); still(); }
  function halt() { on = false; clearTimeout(timer); play.set(false); }
  function next(i) { go(i, () => { if (on) timer = setTimeout(() => { if (i < st.length - 1) next(i + 1); else { halt(); k = -1; words(); mark(); globe.whole(1800); } }, 1500 + Math.min(1500, text.textContent.length * 9)); }); }
  play.onclick = () => { if (on) return halt(); on = true; play.set(true); next(k < 0 || k >= st.length - 1 ? 0 : k + 1); };
  box.addEventListener('keydown', e => {
    e.stopPropagation(); const d = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (e.key === 'Escape') everyone(); else if (d) { e.preventDefault(); halt(); go(Math.max(0, Math.min(st.length - 1, k + d))); }
  });
  words(); box.focus({ preventScroll: true }); on = true; play.set(true); timer = setTimeout(next, 2200, 0); return { globe, now, rail, close, halt, id: p.id, start: () => globe.whole(cam ? 1200 : 0), play: () => play.click() };
}

/* ---- the whole family, one year at a time ---- */
// Where everyone was in a given year. "sure" is false when the place or the date is worked out rather than recorded, and those are drawn as rings.
export function whereabouts(people, now) {
  const by = new Map(people.map(p => [p.id, p])), first = p => p.name.replace(/^(Rev|Dr|Capt|Lt|Hon|Col)\.\s+/, '').split(' ')[0], kids = new Map();
  people.forEach(p => p.parents.forEach(q => kids.has(q) ? kids.get(q).push(p) : kids.set(q, [p])));
  const L = new Map(people.map(p => {
    const born = p.birth ?? p.born, st = p.stops.filter(s => s.at && !s.visit).map((s, i) => ({ s, y: s.near ?? s.y ?? (born != null && (!i || /^(grew up|born|hometown)/i.test(s.what || '')) ? born : null) }));
    st.forEach((o, i) => { if (o.y != null) return; const a = i ? st[i - 1].y : born, n = st.slice(i).findIndex(q => q.y != null), b = n < 0 ? (p.living ? now : p.death ?? a + 20) : st[i + n].y; o.y = Math.round(a + (b - a) / ((n < 0 ? st.length - i : n) + 1)); }); // no date: spread between the ones around it
    st.sort((a, b) => a.y - b.y); const from = born ?? st[0]?.y, last = st.length ? st[st.length - 1].y : from;
    return [p.id, { p, st, from, to: p.death ?? (p.living ? 9999 : Math.max(last, from + 75)) }];
  }));
  const alive = (o, y) => o && o.from != null && y >= o.from && y <= o.to, age = (o, y) => y - o.from;
  function own(o, y) { // from this person's own timeline
    let i = -1; while (i + 1 < o.st.length && o.st[i + 1].y <= y) i++; if (i < 0) return null; const { s, y: from } = o.st[i], next = o.st[i + 1];
    const end = s.until ?? (!next && /^grew up/i.test(s.what || '') ? o.from + 22 : null); if (end != null && y > end) return null;
    const span = /(\d{4})\s*\u2013\s*(\d{4})/.exec(s.year || ''), to = /^to (\d{4})/.exec(s.year || ''), known = s.y != null && y >= (to ? from : s.y);
    return { s, from, sure: known && (y <= +(span ? span[2] : to ? to[1] : s.y + 10) || s.home || !!(next && next.s.y != null && next.s.place === s.place)) || (s.home && y >= now) };
  }
  const wed = new Map(), wedding = (a, b) => { // the year two people married, or a year before their first child, or in their late twenties
    const key = [a.p.id, b.p.id].sort().join(), said = (x, z) => x.p.stops.find(s => s.y && /^(married|wedding)/i.test(s.what || '') && s.what.includes(first(z.p)))?.y;
    if (!wed.has(key)) { const c = (kids.get(a.p.id) || []).filter(k => k.parents.includes(b.p.id)).map(k => L.get(k.id).from).filter(v => v != null); wed.set(key, said(a, b) ?? said(b, a) ?? (c.length ? Math.min(...c) - 1 : Math.max(a.from, b.from) + 27)); } return wed.get(key);
  };
  function where(id, y) { // null when they were not alive; { s: null } when nobody knows
    const o = L.get(id); if (!alive(o, y)) return null; const me = own(o, y); if (me && me.sure) return me; let best = me; const newer = q => { if (q && (!best || q.from > best.from)) best = { ...q, sure: false }; };
    if (age(o, y) >= 18) {
      o.p.mates.map(q => L.get(q)).filter(q => alive(q, y) && y >= wedding(o, q)).forEach(q => newer(own(q, y)));
      (kids.get(id) || []).map(k => L.get(k.id)).filter(k => alive(k, y) && age(k, y) < 18).forEach(k => { const q = own(k, y); if (q && q.from - k.from < 13) newer(q); }); // where a child was growing up, but not their boarding school
    } else if (!best) best = o.p.parents.map(q => where(q, y)).find(q => q && q.s) || null;
    if (!best && o.st[0] && o.st[0].y > y && age(o, y) >= 18 && o.st[0].y - y <= 8) best = o.st[0];
    return best ? { s: best.s, from: best.from, sure: false } : { s: null };
  }
  return { where, spans: [...L.values()].filter(o => o.from != null) };
}

const CHEVRON = { back: 'M12.5 3.5 6 10l6.5 6.5', on: 'M7.5 3.5 14 10l-6.5 6.5' }, chevron = k => `<svg viewBox="0 0 20 20" aria-hidden="true"><path d="${CHEVRON[k]}"/></svg>`;
// people: [{ id, name, color, group, birth, born, death, living, mates, parents, stops: [{ at, place, year, y, home, near, visit, until }] }]; groups: [{ key, label, color }]
export function familyMap(host, { pick, clear, story }) {
  const g = el('div', 'globe'), panel = el('div', 'year glass'), step = el('div', 'step'), back = button(), big = el('input'), on1 = button(), count = el('p'), news = el('div', 'news'), legend = el('div', 'legend glass'), rail = el('div', 'rail glass'), play = playButton(), scrub = el('div', 'scrub'), line = el('canvas'), range = el('input'), off = new Set();
  back.innerHTML = chevron('back'); back.setAttribute('aria-label', 'One year earlier'); on1.innerHTML = chevron('on'); on1.setAttribute('aria-label', 'One year later'); big.type = 'text'; big.inputMode = 'numeric'; big.maxLength = 4; big.setAttribute('aria-label', 'Year. Type one to go to it.');
  range.type = 'range'; range.step = 1; range.setAttribute('aria-label', 'Year'); legend.setAttribute('role', 'group'); legend.setAttribute('aria-label', 'Show or hide a family line');
  const find1 = el('input', 'find'); find1.type = 'search'; find1.placeholder = 'Find a person'; find1.setAttribute('aria-label', 'Find a person'); let tale = null, choosing = false;
  const everyone = () => { leave(); choosing = false; write(); }, choose = () => { leave(); halt(); crowd = null; choosing = true; find1.value = ''; write(); news.scrollTop = 0; };
  let tabs = modes(false, everyone, choose); step.append(back, big, on1); panel.append(tabs, step, count, find1, news); scrub.append(line, range); rail.append(play, scrub); host.append(g, panel, legend, rail);
  const END = new Date().getFullYear(); let counties = new Map(), Y0 = END - 1, y = END, shown = null, on = false, raf = 0, last = 0, follow = true, people = [], find = null, memo = new Map(), sel = null, crowd = null, aside = false;
  const all = n => { if (!memo.has(n)) memo.set(n, people.map(q => ({ q, ...(find.where(q.id, n) || { out: true }) })).filter(h => !h.out)); return memo.get(n); };
  const seen = h => !off.has(h.q.group), here = n => all(n).filter(h => h.s && seen(h)), lost = n => all(n).filter(h => !h.s && seen(h));
  const moved = (h, n) => { const was = n > Y0 && all(n - 1).find(o => o.q === h.q); return was && was.s && angle(was.s.at, h.s.at) > .003 ? was.s : null; };
  const globe = new Globe(g, { overlay, onmiss: () => { if (crowd) { crowd = null; write(); } else clear(); }, onpick: p => { halt(); if (p.hs.length === 1) tell(p.hs[0].q.id); else open(p.title, p.hs); } });
  globe.ongrab = () => { follow = false; };
  const open = (title, hs) => { crowd = { title, hs }; write(); news.scrollTop = 0; };

  function overlay(G, x) {
    const n = Math.floor(y), part = y - n, everyone = here(n), L = []; // people a few pixels apart gather into one group; while it plays, someone who has just moved is on the way
    for (const h of everyone) {
      const from = on && moved(h, n), p = from ? G.arc(from.at, h.s.at, 0, Math.max(.02, part)).pop() : G.at(h.s.at); if (from ? !p.seen : p.z <= 0) continue;
      const o = !from && L.find(o => !o.move && Math.hypot(o.x - p.x, o.y - p.y) < 20); o ? o.hs.push(h) : L.push({ hs: [h], x: p.x, y: p.y, move: !!from });
    }
    const wide = p => 7 + (p.hs.length > 1 ? 7.13 * Math.sqrt(p.hs.length) : 0); // groups that would overlap become one
    for (let again = true; again;) { again = false; L.sort((a, b) => b.hs.length - a.hs.length); for (let i = 0; i < L.length && !again; i++) for (let j = i + 1; j < L.length; j++) if (!L[i].move && !L[j].move && Math.hypot(L[i].x - L[j].x, L[i].y - L[j].y) < (wide(L[i]) + wide(L[j])) * .85) { L[i].hs.push(...L.splice(j, 1)[0].hs); again = true; break; } }
    G.spots = [];
    for (const p of L) {
      const sp = 11.5, n = p.hs.length; p.hs.sort((a, b) => (b.q.id === sel) - (a.q.id === sel) || b.sure - a.sure);
      p.hs.forEach((h, i) => { const mine = h.q.id === sel, a = i * 2.39996, d = i ? sp * .62 * Math.sqrt(i + .6) : 0; x.beginPath(); x.arc(p.x + Math.cos(a) * d, p.y + Math.sin(a) * d, mine ? 7 : h.sure ? 5.5 : 4.6, 0, 7); x.fillStyle = h.sure ? h.q.color : '#141c17'; x.fill(); x.lineWidth = mine ? 2.6 : h.sure ? 1.6 : 2; x.strokeStyle = mine ? '#fff' : h.sure ? 'rgba(8,13,10,.85)' : h.q.color; x.stroke(); });
      const e = p.e = wide(p); G.taken.push([p.x - e, p.y - e, 2 * e, 2 * e, p]); G.spots.push(p);
      const at = new Map(), c = new Map(), add = (o, k, v) => o.has(k) ? o.get(k).push(v) : o.set(k, [v]); // towns of one county count together under its name; a number only ever counts the people in the place it follows
      p.hs.forEach(h => add(at, counties.get(h.s.place) || h.s.place, h)); at.forEach((l, k) => l.forEach(h => add(c, counties.has(h.s.place) && new Set(l.map(o => town(o.s.place))).size > 1 ? k : town(h.s.place), h)));
      const t = [...c].map(([k, l]) => [k, l.length]).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])), [top, k] = t[0], near = `${top}  ${k}  + ${n - k} nearby`, st = state(p.hs[0].s.place), whole = t.length > 1 && p.hs.every(h => state(h.s.place) === st) && everyone.filter(h => state(h.s.place) === st).length === n && (st === 'New York' ? 'New York State' : st);
      p.title = t.length === 1 ? top : t.length === 2 ? `${top} and ${t[1][0]}` : whole || `${top} and nearby`; const broad = whole && c.has(st); if (broad) p.title = whole; p.tags = t.length === 1 ? [n > 1 ? `${top}  ${n}` : top] : broad ? [`${whole}  ${n}`] : [...(t.length === 2 ? [t.map(([a, b]) => `${a}  ${b}`).join(',  ')] : []), ...(whole ? [`${whole}  ${n}`] : []), near];
    }
    const mine = L.find(p => p.hs[0].q.id === sel); if (mine) G.tag(mine, mine.hs[0].q.name.replace(/ \u201c.*\u201d/, ''), true);
    for (const p of L) if (p !== mine) (p.move ? [p.hs[0].q.name.replace(/ \u201c.*\u201d/, '')] : p.tags).some(t => G.tag(p, t, false));
  }
  const goal = () => { const n = Math.floor(y), pts = here(n).flatMap(h => { const from = on && moved(h, n); return from ? [from.at, h.s.at] : [h.s.at]; }); return pts.length ? globe.fit(pts, { min: 3, roomy: .8 }) : null; };
  // follow the family, but hold still while everyone is already in view
  const settle = (ms, calm) => { const to = goal(); if (!to) return; if (calm && globe.cam.R > to.R * .55 && here(Math.floor(y)).every(h => { const p = globe.at(h.s.at), d = globe.pad; return p.z > 0 && p.x > d.l + 10 && p.x < globe.w - d.r - 10 && p.y > d.t && p.y < globe.h - d.b; })) return; globe.fly(to, ms); };
  function picture() {
    const w = line.clientWidth, h = line.clientHeight; if (!w) return; const d = Math.min(2, devicePixelRatio || 1), W = Math.round(w * d), H = Math.round(h * d); if (line.width !== W || line.height !== H) { line.width = W; line.height = H; }
    const x = line.getContext('2d'), half = 30, X = v => half + (v - Y0) / (END - Y0) * (w - 2 * half), mid = 16; x.setTransform(d, 0, 0, d, 0, 0); x.clearRect(0, 0, w, h); x.lineCap = 'round'; x.lineWidth = 4;
    x.strokeStyle = 'rgba(241,236,223,.24)'; x.beginPath(); x.moveTo(X(Y0), mid); x.lineTo(X(END), mid); x.stroke(); x.strokeStyle = '#ffc94d'; x.beginPath(); x.moveTo(X(Y0), mid); x.lineTo(X(y), mid); x.stroke();
    x.fillStyle = '#aeb2a3'; x.font = '500 11.5px "Public Sans",sans-serif'; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; const gap = [5, 10, 25, 50, 100, 200].find(s => s * (w - 2 * half) / (END - Y0) > 52) || 200; for (let c = Math.ceil(Y0 / gap) * gap; c <= END; c += gap) x.fillText(c, X(c), h - 4);
    x.fillStyle = '#ffc94d'; x.strokeStyle = '#0d120f'; x.lineWidth = 3; x.beginPath(); x.roundRect(X(y) - 27, mid - 14, 54, 28, 14); x.stroke(); x.fill(); x.fillStyle = '#1c2018'; x.font = '600 14px "Public Sans",sans-serif'; x.textBaseline = 'middle'; x.fillText(Math.floor(y), X(y), mid + 1);
  }
  const person = h => { const li = el('li'), b = button('', h.q.name), i = el('i', h.s && !h.sure ? 'guess' : ''); i.style.setProperty('--c', h.q.color); b.prepend(i); b.onclick = () => tell(h.q.id); li.append(b); return [li, b]; };
  function write() {
    const n = Math.floor(y), hs = here(n), gone = lost(n), at = new Map(); if (document.activeElement !== big) big.value = n; back.disabled = n <= Y0; on1.disabled = n >= END; news.replaceChildren(); news.classList.toggle('open', !!crowd || choosing); [...tabs.children].forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === choosing))); step.hidden = count.hidden = choosing; find1.hidden = !choosing; rail.style.visibility = choosing ? 'hidden' : '';
    if (choosing) { const ul = el('ul', 'crowd'), want = find1.value.trim().toLowerCase().split(/\s+/); people.filter(q => q.told && want.every(w => q.name.toLowerCase().includes(w))).sort((a, b) => a.name.localeCompare(b.name)).forEach(q => { const [li, b] = person({ q }); if (q.years) b.append(el('span', '', q.years)); ul.append(li); }); if (!ul.children.length) news.append(el('p', '', 'No life story under that name')); news.append(ul); return; }
    hs.forEach(h => { const k = h.s.place; at.has(k) ? at.get(k).push(h) : at.set(k, [h]); });
    count.textContent = !hs.length ? 'Nobody here with a known home' : `Where ${hs.length === 1 ? 'the one person we can place' : `${hs.length} people`} ${n === END ? (hs.length === 1 ? 'is' : 'are') : hs.length === 1 ? 'was' : 'were'} living`;
    if (crowd) {
      const ul = el('ul', 'crowd'), b = button('back', crowd.title), one = new Set(crowd.hs.map(h => h.s && h.s.place)).size === 1; b.insertAdjacentHTML('afterbegin', chevron('back')); b.setAttribute('aria-label', crowd.title + '. Back to all places'); b.onclick = () => { crowd = null; write(); };
      crowd.hs.slice().sort((a, b) => a.q.name.localeCompare(b.q.name)).forEach(h => { const [li, b] = person(h), sub = [!one && h.s && town(h.s.place), h.s && !h.sure && 'Best guess'].filter(Boolean).join(' \u00b7 '); if (sub) b.append(el('span', '', sub)); ul.append(li); }); news.append(b, ul); return;
    }
    const ul = el('ul'), row = (title, l, go) => { const li = el('li'), b = button('', title), names = l.map(h => h.q.name.replace(/ \u201c.*\u201d/, '')); b.append(el('b', '', l.length), el('span', '', names.length > 3 ? names.slice(0, 2).join(', ') + ` and ${names.length - 2} more` : names.join(', '))); b.onclick = go; li.append(b); ul.append(li); };
    [...at].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0])).forEach(([k, l]) => row(town(k), l, () => { halt(); if (l.length === 1) return tell(l[0].q.id); open(town(k), l); follow = false; globe.fly(globe.fit([l[0].s.at], { min: 5 }), 900); }));
    if (gone.length) row('Not known', gone, () => { halt(); open('Not known', gone); }); news.append(ul);
  }
  function set(v) { y = Math.max(Y0, Math.min(END, v)); const n = Math.floor(y); if (n !== shown) { if (shown !== null) { crowd = null; choosing = false; } shown = n; range.value = n; range.setAttribute('aria-valuetext', String(n)); write(); } picture(); globe.ask(); }
  function halt() { if (on) y = Math.floor(y); on = false; cancelAnimationFrame(raf); play.set(false); picture(); globe.ask(); }
  const to = v => { halt(); follow = true; set(v); settle(600, true); };
  function tick(t) {
    if (!on) return; const dt = Math.min(60, Math.max(0, t - last)), n = Math.floor(y); last = t; const busy = here(n).some(h => moved(h, n)) || (n < END && here(n + 1).some(h => moved(h, n + 1))); set(y + dt / 1000 * (busy ? 3 : 14));
    if (follow) { const to = goal(); if (to) globe.ease(to, 1 - Math.exp(-dt / 700)); } if (y >= END) return halt(); raf = requestAnimationFrame(tick);
  }
  play.onclick = () => { if (on) return halt(); if (!people.length) return; const again = y >= END; if (again) set(Y0); crowd = null; choosing = false; write(); follow = true; on = true; play.set(true); const go = () => { if (on) { last = performance.now(); raf = requestAnimationFrame(tick); } }, to = goal(); again && to ? globe.fly(to, 1600, null, go) : (globe.hold(), go()); };
  find1.oninput = write; find1.onkeydown = e => e.stopPropagation();
  // one person's life story takes the place of the year
  function tell(id) { const d = story(id); if (!d) return pick(id); halt(); const cam = tale ? tale.globe.cam : globe.cam; if (tale) tale.close(); clear(); sel = id; aside = false; host.classList.add('telling'); tale = journey(host, { ...d, cam, everyone, choose, card: () => pick(id) }); arrange(); tale.start(); }
  function leave() { if (!tale) return; tale.close(); tale = null; sel = null; host.classList.remove('telling'); clear(); arrange(); follow = true; settle(0); }
  range.oninput = () => to(+range.value); back.onclick = () => to(Math.floor(y) - 1); on1.onclick = () => to(Math.floor(y) + 1);
  big.onfocus = () => { halt(); big.select(); }; big.onkeydown = e => { e.stopPropagation(); if (e.key === 'Enter') big.blur(); else if (e.key === 'Escape') { big.value = Math.floor(y); big.blur(); } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') { e.preventDefault(); to(Math.floor(y) + (e.key === 'ArrowUp' ? 1 : -1)); big.value = Math.floor(y); } };
  big.onblur = () => { const v = parseInt(big.value, 10); if (v && v !== Math.floor(y)) to(v); big.value = Math.floor(y); };
  const ro = new ResizeObserver(() => { arrange(); picture(); if (!on && follow) settle(0); }); ro.observe(host);
  // keep clear of the title, the buttons and an open card
  function arrange() {
    const side = tale ? tale.now : panel, foot = tale ? tale.rail : rail, map = tale ? tale.globe : globe;
    const q = s => document.querySelector(s).getBoundingClientRect(), tight = small(), br = q('.bar.br'), top = q('.bar.top'), head = q('header'), from = (tight ? Math.max(top.bottom, head.bottom) : head.bottom) + 10;
    side.style.top = from + 'px'; side.style.width = tight ? '' : head.width + 'px'; legend.style.visibility = aside && !tight ? 'hidden' : ''; legend.style.top = top.bottom + 10 + 'px'; foot.style.right = tight ? '' : innerWidth - br.left + 10 + 'px';
    const floor = foot.getBoundingClientRect().top; side.style.maxHeight = Math.max(110, (tight ? Math.min(floor, from + innerHeight * .45) : floor) - from - 10) + 'px'; side.style.visibility = aside && innerWidth <= 560 ? 'hidden' : '';
    Object.assign(map.pad, innerWidth <= 560 ? { l: 0, r: 0, t: top.bottom + (tale ? 200 : 150), clear: top.bottom + (tale ? 200 : 150), b: aside ? innerHeight * .44 + 120 : 130 } : tight ? { clear: 0, l: 250, r: 0, t: top.bottom + 10, b: aside ? innerHeight * .44 + 120 : 130 } : { clear: 0, l: 330, r: aside ? 410 : tale || legend.hidden ? 60 : 180, t: 40, b: 90 }); map.size();
  }
  return {
    globe, tell, everyone: () => { everyone(); crowd = null; write(); follow = true; settle(700); }, halt: () => { halt(); if (tale) tale.halt(); }, get tale() { return tale; }, set: v => { everyone(); to(v); }, people: n => all(n), play: () => play.click(), get year() { return Math.floor(y); }, zoom: f => { if (tale) { tale.halt(); return tale.globe.zoom(f); } follow = false; globe.zoom(f); },
    show(data) {
      leave(); halt(); crowd = null; choosing = false; shown = null; memo = new Map(); people = data.people; counties = data.counties; find = whereabouts(people, END);
      Y0 = Math.min(END - 1, ...find.spans.map(o => o.from)); while (Y0 < END - 1 && !all(Y0).some(h => h.s)) Y0++; range.min = Y0; range.max = END; play.disabled = !people.length;
      off.clear(); legend.replaceChildren(); data.groups.filter(o => people.some(q => q.group === o.key)).forEach(o => { const b = button('', o.label), i = el('i'); i.style.setProperty('--c', o.color); b.prepend(i); b.setAttribute('aria-pressed', 'true'); b.onclick = () => { off.has(o.key) ? off.delete(o.key) : off.add(o.key); b.setAttribute('aria-pressed', String(!off.has(o.key))); crowd = null; write(); globe.ask(); }; legend.append(b); });
      const key = el('p', '', 'Best guess'), ring = el('i', 'guess'); ring.style.setProperty('--c', '#f3eee1'); key.prepend(ring); legend.append(key);
      arrange(); set(Math.max(Y0, Math.min(END, y))); follow = true; settle(0);
    },
    // choosing someone who was not alive in this year goes to the nearest year they were
    today() { if (tale) { tale.close(); tale = null; host.classList.remove('telling'); } halt(); crowd = null; choosing = false; sel = null; arrange(); set(END); write(); follow = true; settle(0); },
    select(id, open, stay) { if (tale) { if (aside !== open) { aside = open; arrange(); if (open) tale.halt(); if (tale.globe.all) tale.globe.whole(700); } return; } const fresh = sel !== id || aside !== open; sel = id; if (aside !== open) { aside = open; arrange(); } if (fresh && id && !on && !stay) { const o = find.spans.find(o => o.p.id === id), n = Math.floor(y); if (o && (n < o.from || n > o.to)) set(n < o.from ? o.from : Math.min(END, o.to)); } if (fresh && !on) { follow = true; settle(700, true); } else globe.ask(); },
  };
}
