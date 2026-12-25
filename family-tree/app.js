// Renderer for family.json: a pannable, zoomable ancestor chart drawn three ways (fan, tree, timeline).
// Nothing about the family lives in this file.

const $ = id => document.getElementById(id);
const NS = 'http://www.w3.org/2000/svg';
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
const S = (tag, attrs, cls, text) => { const e = document.createElementNS(NS, tag); if (attrs) for (const k in attrs) e.setAttribute(k, attrs[k]); if (cls) e.setAttribute('class', cls); if (text != null) e.textContent = text; return e; };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const f1 = v => +v.toFixed(1);
const ord = n => n + (n % 10 === 1 && n !== 11 ? 'st' : n % 10 === 2 && n !== 12 ? 'nd' : n % 10 === 3 && n !== 13 ? 'rd' : 'th');
const GEN = ['Start', 'Parents', 'Grandparents', 'Great-grandparents'];
const genName = d => GEN[d] || ord(d - 2) + ' great-grandparents';
const genShort = d => (d < 4 ? GEN[d] : ord(d - 2) + ' great').toUpperCase();
// Photos: up to ten a person, oldest first, undated ones last. Each is { src, face?, date?, caption?, credit?, cover? }.
const MAX_PHOTOS = 10;
const photoYear = ph => { const m = /\d{4}/.exec(ph.date || ''); return m ? +m[0] : Infinity; };
function photosOf(p) {
  if (p._photos) return p._photos;
  const list = (p.photos || []).filter(ph => ph && ph.src).map((ph, i) => ({ ph, i }));
  list.sort((a, b) => (photoYear(a.ph) - photoYear(b.ph)) || (a.i - b.i));
  return p._photos = list.slice(0, MAX_PHOTOS).map(x => x.ph);
}
const coverOf = p => { const l = photosOf(p), c = l.find(ph => ph.cover) || l[0]; return c ? (c.face || c.src) : null; };
const initials = name => { const w = name.replace(/[^\p{L}\s.-]/gu, ' ').split(/\s+/).filter(t => t && !/^(rev|dr|capt|lt|hon|col|maj|gen|mr|mrs|miss|sir|jr|sr|ii|iii|iv|the)\.?$/i.test(t)); return ((w[0] || '')[0] || '').toUpperCase() + (w.length > 1 ? w[w.length - 1][0].toUpperCase() : ''); };
const surname = name => { const t = name.replace(/[,.]/g, '').split(/\s+/).filter(w => !/^(jr|sr|ii|iii|iv)$/i.test(w)); return t[t.length - 1] || name; };
const store = { get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch (e) { /* fine without it */ } } };
const ICONS = { minus: 'M3 8H13', plus: 'M3 8H13M8 3V13', close: 'M4 4L12 12M12 4L4 12' };
const icon = name => { const v = S('svg', { viewBox: '0 0 16 16', 'aria-hidden': 'true' }, 'ico'); v.append(S('path', { d: ICONS[name] })); return v; };

// Branch colours on the paper surface: three validated categorical slots (all pairs), then a neutral. Colour follows the branch, never its position.
const PAPER = '#f3eee1', HUES = ['#2a78d6', '#d9591b', '#00896f'], NEUTRAL = '#7d8475', ROOT_INK = '#1c2018';
const mix = (hex, t) => '#' + [1, 3, 5].map(i => Math.round(parseInt(PAPER.substr(i, 2), 16) * (1 - t) + parseInt(hex.substr(i, 2), 16) * t).toString(16).padStart(2, '0')).join('');
const SERIF = '"Newsreader","Iowan Old Style","Palatino Linotype",Georgia,serif', SANS = '"Public Sans","Segoe UI",system-ui,-apple-system,sans-serif';
const FONT = { name: '600 15px ' + SERIF, sub: '400 11px ' + SANS, pill: '600 14px ' + SERIF, wl: '500 13px ' + SERIF, ws: '400 10px ' + SANS, g: '500 11.5px ' + SANS, root: '600 16px ' + SERIF, mono: '600 11.5px ' + SANS, axis: '600 10px ' + SANS };
const ruler = document.createElement('canvas').getContext('2d');
const width = (text, font) => { ruler.font = font; return ruler.measureText(text).width; };

main().catch(err => { console.error(err); document.body.append(el('p', 'fatal', 'The chart could not load. ' + (err && err.message ? err.message : ''))); });

/* ------------------------------------------------------------------ config -> model */
function parseYears(y) {
  if (!y) return {};
  const nums = (y.match(/\d{4}/g) || []).map(Number);
  if (/^died/i.test(y)) return { death: nums[0] };
  return nums.length >= 2 ? { year: nums[0], death: nums[1] } : { year: nums[0] };
}
function buildModel(cfg, mode, maxDepth) {
  const byId = new Map(cfg.people.map(p => [p.id, p])), nodes = [];
  const famLabel = f => (((cfg.families && cfg.families.options) || []).find(o => o.id === f) || {}).label || f;
  function visit(id, depth, child, role, family, setLabel, trunk, branch, branchLabel) {
    const p = byId.get(id);
    if (!p || depth > 60) return null;
    if (depth === 2) { branch = family ? 'fam:' + family : 'line:' + id; branchLabel = family ? famLabel(family) : surname(p.name) + ' line'; }
    const n = Object.assign({ id, p, depth, child, role, family, setLabel, trunk, branch, branchLabel, parents: [], hidden: 0 }, parseYears(p.years));
    nodes.push(n);
    const sets = p.parentSets || (p.father || p.mother ? [{ father: p.father, mother: p.mother }] : []);
    sets.forEach((s, si) => {
      if (s.family && mode !== 'both' && s.family !== mode) return;
      for (const [r, pid] of [['father', s.father], ['mother', s.mother]]) {
        if (!pid || !byId.has(pid)) continue;
        if (depth + 1 > maxDepth) { n.hidden++; continue; }
        const m = visit(pid, depth + 1, n, r, s.family || family, s.label || null, r === 'father' && trunk && !s.family, branch, branchLabel);
        if (m) { m.set = si; n.parents.push(m); }
      }
    });
    return n;
  }
  const root = visit(cfg.root, 0, null, null, null, null, true, null, null);
  if (!root) throw new Error('family.json has no person with the id in "root".');
  (function count(n) { n.leaves = n.parents.length ? n.parents.reduce((s, q) => s + count(q), 0) : 1; return n.leaves; })(root);
  // timeline positions: people with no birth year are placed by generation and flagged
  (function post(n) { n.parents.forEach(post); if (n.year == null) { const ys = n.parents.map(q => q.year).filter(v => v != null); if (ys.length) { n.year = Math.max(...ys) + 28; n.est = true; } } })(root);
  if (root.year == null) { root.year = new Date().getFullYear() - 40; root.est = true; }
  (function pre(n) { n.parents.forEach(q => { if (q.year == null) { q.year = n.year - 30; q.est = true; } pre(q); }); })(root);
  // The starting person's own household: a partner beside them, and their children. They are not ancestors, so each layout places them by hand.
  const first = t => t.split(' ')[0], rp = root.p, pp = byId.get(rp.partner), kin = [];
  const addKin = (id, kind, rel) => { const n = Object.assign({ id, p: byId.get(id), depth: 0, kin: kind, kinRel: rel, child: null, parents: [], hidden: 0 }, parseYears(byId.get(id).years)); nodes.push(n); kin.push(n); return n; };
  const partner = pp ? addKin(rp.partner, 'partner', poss(first(rp.name)) + ' ' + (pp.sex === 'f' ? 'wife' : pp.sex === 'm' ? 'husband' : 'partner')) : null;
  const kids = (rp.children || []).filter(id => byId.has(id)).map(id => { const c = byId.get(id); return addKin(id, 'child', poss(first(rp.name) + (pp ? ' and ' + first(pp.name) : '')) + ' ' + (c.sex === 'f' ? 'daughter' : c.sex === 'm' ? 'son' : 'child')); });
  kin.forEach(n => { if (n.year == null) { n.year = n.kin === 'partner' ? root.year : new Date().getFullYear(); n.est = true; } });
  // Aunts, uncles and cousins: the brothers and sisters of the starting person's parents, and their children. Drawn beside the chart, never counted as ancestors.
  const side = [], addSide = (id, kind, via, set, label, what) => {
    const p = byId.get(id), n = Object.assign({ id, p, depth: 0, side: kind, via, set, kinRel: poss(first(rp.name)) + ' ' + label, rowRel: poss(kind === 'cousin' ? via.p.name : first(via.p.name)) + ' ' + what, child: null, parents: [], hidden: 0, sideKids: [] }, parseYears(p.years));
    if (n.year == null) { n.year = p.placedAt || via.year + (kind === 'cousin' ? 30 : 2); n.est = true; }
    nodes.push(n); side.push(n); return n;
  };
  root.parents.forEach(par => (par.p.parentSets || [{ siblings: par.p.siblings }]).forEach((s, si) => {
    if (s.family && mode !== 'both' && s.family !== mode) return;
    (s.siblings || []).filter(id => byId.has(id)).forEach(id => {
      const x = byId.get(id).sex, a = addSide(id, 'sibling', par, si, x === 'm' ? 'uncle' : x === 'f' ? 'aunt' : 'parent\u2019s sibling', x === 'm' ? 'brother' : x === 'f' ? 'sister' : 'sibling');
      if (s.family) { a.branch = 'fam:' + s.family; a.branchLabel = famLabel(s.family); }
      (a.p.children || []).filter(k => byId.has(k)).forEach(k => { const y = byId.get(k).sex, c = addSide(k, 'cousin', a, si, 'cousin', y === 'm' ? 'son' : y === 'f' ? 'daughter' : 'child'); c.branch = a.branch; c.branchLabel = a.branchLabel; a.sideKids.push(c); });
    });
  }));
  const known = nodes.filter(n => !n.est);
  nodes.forEach(n => { n.sub = [n.p.years, n.setLabel ? n.setLabel.toLowerCase() + ' ' + n.role : null, n.hidden ? '+' + n.hidden + ' more' : null, n.rowRel || n.kinRel || null].filter(Boolean).join(' \u00b7 '); });
  return { root, nodes, partner, kids, kin, side, sibs: n => side.filter(a => a.side === 'sibling' && a.via === n), depth: Math.max(...nodes.map(n => n.depth)), minYear: Math.min(...nodes.map(n => n.year)), earliest: known.length ? Math.min(...known.map(n => n.year)) : null };
}
// Where someone lived, in order. Uses the config's "journey" steps; without them, reads "Born X. Died Y." out of the place line.
function journeyOf(n) {
  const p = n.p; let steps = (p.journey || []).filter(s => s && s.place);
  if (!steps.length && p.place) steps = p.place.split(/\.\s+|\.$/).filter(Boolean).map(t => {
    const m = t.match(/^(Born|Died|Buried)\s+(?:in\s+|near\s+)?(.+)$/i);
    return m ? { year: /born/i.test(m[1]) ? (n.est ? null : n.year) : /died/i.test(m[1]) ? n.death : null, place: m[2].replace(/^the\s/, 'The '), what: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + (/near/i.test(t) ? ' nearby' : '') } : { place: t, what: 'Lived here' };
  });
  const stops = [];
  steps.forEach(s => { const last = stops[stops.length - 1], line = [s.year, s.what].filter(v => v != null && v !== '').join(' \u00b7 '); if (last && last.place === s.place) last.lines.push(line); else stops.push({ place: s.place, lines: [line] }); });
  return stops;
}
const poss = s => s + (/s$/i.test(s) ? '\u2019' : '\u2019s');
function relation(n, rootFirst) {
  if (n.kinRel) return n.kinRel;
  if (n.depth === 0) return 'Start of the chart';
  const base = n.role === 'father' ? 'father' : 'mother';
  let r = n.depth === 1 ? base : n.depth === 2 ? 'grand' + base : n.depth === 3 ? 'great-grand' + base : ord(n.depth - 2) + ' great-grand' + base;
  if (n.setLabel) r = n.setLabel.toLowerCase() + ' ' + r;
  return poss(rootFirst) + ' ' + r;
}

/* ------------------------------------------------------------------ layouts (world coordinates) */
const CARD_H = 66, SIDE_H = 46, PILL_H = 26, ROW = 36, PXY = 5, R0 = 76, RING = 54, FAN_SPAN = Math.PI * 170 / 180, FAN_START = -FAN_SPAN / 2, CURVED_RINGS = 0;
// The fan opens to the right and every name runs along its spoke, so all of them read outward from the centre, left to right.
function elbow(x0, y0, bx, x1, y1) {
  const dy = y1 - y0; if (Math.abs(dy) < 1) return `M${f1(x0)} ${f1(y0)}H${f1(x1)}`;
  const s = Math.sign(dy), a = Math.sign(bx - x0) || 1, b = Math.sign(x1 - bx) || 1, r = Math.min(12, Math.abs(dy) / 2, Math.abs(bx - x0), Math.abs(x1 - bx));
  return `M${f1(x0)} ${f1(y0)}H${f1(bx - a * r)}Q${f1(bx)} ${f1(y0)} ${f1(bx)} ${f1(y0 + s * r)}V${f1(y1 - s * r)}Q${f1(bx)} ${f1(y1)} ${f1(bx + b * r)} ${f1(y1)}H${f1(x1)}`;
}
// The starting person's parents, and which way their brothers and sisters run: the first parent's upward, the last one's downward.
const root0Parents = model => model.root.parents.map((par, i, all) => ({ par, up: i === 0 && all.length > 1 }));
// Brothers and sisters share one trunk at x = bx that ends at (ex, ey), or on the trunk itself when ex is null. Each draws only its own stretch, so the trunk
// keeps an even weight; the whole way back to the parent is a second, unseen line that lights up when that person is chosen.
const stub = (x, y, bx, y1) => { const s = Math.sign(y1 - y), t = Math.sign(bx - x) || 1, r = Math.min(8, Math.abs(y1 - y), Math.abs(bx - x)); return `M${f1(x)} ${f1(y)}H${f1(bx - t * r)}Q${f1(bx)} ${f1(y)} ${f1(bx)} ${f1(y + s * r)}V${f1(y1)}`; };
function trunk(items, bx, ex, ey) {
  const out = [];
  [items.filter(i => i.y <= ey).sort((p, q) => q.y - p.y), items.filter(i => i.y > ey).sort((p, q) => p.y - q.y)].forEach(run => run.forEach((i, k) => {
    const full = ex == null ? stub(i.x, i.y, bx, ey) : elbow(i.x, i.y, bx, ex, ey);
    out.push({ n: i.n, d: k ? stub(i.x, i.y, bx, run[k - 1].y) : full }); if (k) out.push({ n: i.n, d: full, ghost: true });
  }));
  return out;
}
// Left-to-right tree of cards. Subtrees are packed against each other's outline, so a deep line never pushes a short one away.
function layoutTree(model) {
  const W = clamp(Math.max(...model.nodes.map(n => Math.max(width(n.p.name, FONT.name), width(n.sub, FONT.sub), width(n.p.tagline || '', FONT.sub)))) + 72, 200, 330), PITCH = W + 72;
  (function tidy(n) {
    if (!n.parents.length) return n.con = { top: [-CARD_H / 2], bot: [CARD_H / 2] };
    const top = [], bot = [], offs = [];
    n.parents.forEach((q, i) => {
      const c = tidy(q); let off = 0;
      if (i) { off = -Infinity; const gap = q.set !== n.parents[i - 1].set ? 34 : 12; for (let d = 0; d < c.top.length && d < bot.length; d++) off = Math.max(off, bot[d] - c.top[d] + gap); }
      offs.push(off);
      c.top.forEach((v, d) => { top[d] = top[d] == null ? v + off : Math.min(top[d], v + off); bot[d] = bot[d] == null ? c.bot[d] + off : Math.max(bot[d], c.bot[d] + off); });
    });
    const mid = (offs[0] + offs[offs.length - 1]) / 2;
    n.parents.forEach((q, i) => { q.rel = offs[i] - mid; });
    return n.con = { top: [-CARD_H / 2, ...top.map(v => v - mid)], bot: [CARD_H / 2, ...bot.map(v => v - mid)] };
  })(model.root);
  model.root.y = 0;
  (function place(n) { n.x = n.depth * PITCH; n.w = W; n.h = CARD_H; n.cx = n.x + W / 2; n.cy = n.y; n.parents.forEach(q => { q.y = n.y + q.rel; place(q); }); })(model.root);
  const links = model.nodes.filter(n => n.child).map(n => ({ n, d: elbow(n.child.x + W, n.child.y, n.child.x + W + 36, n.x, n.y) }));
  // the household: partner under the starting person, children one column to the left, joined to both parents
  const r0 = model.root, q = model.partner, put = (n, x, y) => { n.x = x; n.y = y; n.w = W; n.h = CARD_H; n.cx = x + W / 2; n.cy = y; };
  if (q) { put(q, r0.x, r0.y + CARD_H + 14); links.push({ n: q, d: `M${f1(r0.x + 31)} ${f1(r0.y + CARD_H / 2)}V${f1(q.y - CARD_H / 2)}` }); }
  model.kids.forEach((k, i) => {
    put(k, r0.x - PITCH, (q ? (r0.y + q.y) / 2 : r0.y) + (i - (model.kids.length - 1) / 2) * (CARD_H + 12));
    links.push({ n: k, d: elbow(k.x + W, k.y, k.x + W + 36, r0.x, r0.y) }); if (q) links.push({ n: q, d: elbow(k.x + W, k.y, k.x + W + 36, q.x, q.y) });
  });
  // aunts and uncles continue the parents' column, away from the starting person; each one's children sit beside them in the first column
  root0Parents(model).forEach(({ par, up }) => {
    const sibs = model.sibs(par), G = 8, GAP = 18, tall = a => Math.max(1, a.sideKids.length) * (SIDE_H + G) - G;
    let y = up ? par.y - CARD_H / 2 - 26 - sibs.reduce((t, a) => t + tall(a) + GAP, -GAP) : Math.max(par.y, q ? q.y : par.y) + CARD_H / 2 + 26;
    sibs.forEach(a => {
      const h = tall(a); put(a, par.x, y + h / 2); a.h = SIDE_H;
      a.sideKids.forEach((c, i) => { put(c, r0.x, y + SIDE_H / 2 + i * (SIDE_H + G)); c.h = SIDE_H; });
      links.push(...trunk(a.sideKids.map(c => ({ n: c, x: c.x + W, y: c.y })), r0.x + W + 36, a.x, a.y)); y += h + GAP;
    });
    links.push(...trunk(sibs.map(a => ({ n: a, x: a.x + W, y: a.y })), par.x + W + 36, par.x + W, par.y));
  });
  const ys = model.nodes.map(n => n.y), y0 = Math.min(...ys) - CARD_H / 2, y1 = Math.max(...ys) + CARD_H / 2;
  return { links, spans: [], W, PITCH, bounds: { x0: model.kids.length ? -PITCH : 0, y0: y0 - 46, x1: model.depth * PITCH + W, y1 } };
}
// One row per person, placed by birth year, with a line for the lifespan. Each person sits between their father's and mother's rows.
function layoutTimeline(model) {
  let row = 0;
  (function inorder(n) { const h = Math.ceil(n.parents.length / 2); n.parents.slice(0, h).forEach(inorder); const up = model.root.parents.length > 1 && n === model.root.parents[0], beside = () => model.sibs(n).forEach(a => { a.row = row++; a.sideKids.forEach(c => { c.row = row++; }); }); if (up) beside(); n.row = row++; if (!up) beside(); if (n === model.root) { if (model.partner && !model.partner.est) model.partner.row = row++; model.kids.forEach(k => { k.row = row++; }); } n.parents.slice(h).forEach(inorder); })(model.root);
  if (model.partner && model.partner.est) model.partner.row = model.root.row;
  const spans = [];
  model.nodes.forEach(n => {
    n.nameW = width(n.p.name, FONT.pill); n.yrs = n.est ? '' : (n.p.years || '');
    n.x = (n.year - model.minYear) * PXY; n.y = n.row * ROW; n.h = PILL_H; n.w = 30 + n.nameW + (n.yrs ? 9 + width(n.yrs, FONT.sub) : 0) + 13; n.cx = n.x + n.w / 2; n.cy = n.y;
    if (!n.est && n.death) spans.push({ n, x: (n.death - model.minYear) * PXY, y: n.y, d: `M${f1(n.x + n.w)} ${f1(n.y)}H${f1((n.death - model.minYear) * PXY)}`, short: (n.death - model.minYear) * PXY <= n.x + n.w + 4 });
  });
  // the household: a partner with a known birth year sits on the line below the starting person, at that year; one without sits just after them on the same line. Children go on the lines below, hung from the join.
  const r0 = model.root, q = model.partner, own = q && !q.est, jx = own ? q.x + 14 : r0.x + r0.w + (q ? 9 : -14), kinLinks = [];
  if (own) kinLinks.push({ n: q, d: `M${f1(q.x + 14)} ${f1(r0.y)}V${f1(q.y)}` });
  else if (q) { q.x = r0.x + r0.w + 18; q.cx = q.x + q.w / 2; kinLinks.push({ n: q, d: `M${f1(r0.x + r0.w)} ${f1(r0.y)}H${f1(q.x)}` }); }
  model.kids.forEach(k => { k.x = jx - 14; k.cx = k.x + k.w / 2; kinLinks.push({ n: k, d: `M${f1(jx)} ${f1(r0.y)}V${f1(k.y)}` }); });
  // brothers and sisters hang from one trunk to their left, joined to the parents they share; two sets of parents get two trunks
  const sideLinks = [], trunks = new Map();
  model.root.parents.forEach(par => {
    const sibs = model.sibs(par); [...new Set(sibs.map(a => a.set))].forEach((set, i) => {
      const own = sibs.filter(a => a.set === set), vx = Math.min(par.x, ...sibs.map(a => a.x)) - 12 - 12 * i; trunks.set(par.id + set, vx);
      sideLinks.push(...trunk(own.map(a => ({ n: a, x: a.x, y: a.y })), vx, null, par.y));
    });
    sibs.forEach(a => sideLinks.push(...trunk(a.sideKids.map(c => ({ n: c, x: c.x, y: c.y })), a.x + 14, null, a.y + PILL_H / 2)));
  });
  const joined = (n, c, vx, from) => from < vx - 14 ? elbow(from, n.y, vx, c.x, c.y) : stub(c.x, c.y, vx, n.y);
  const links = model.nodes.filter(n => n.child).map(n => { const c = n.child, tv = trunks.get(c.id + n.set), vx = c.x + 14, from = n.x + n.w - 4; if (tv != null) return { n, d: joined(n, c, tv, from) }; return { n, d: from < vx ? elbow(from, n.y, vx, vx, c.y).replace(/H[\d.-]+$/, '') : `M${f1(vx)} ${f1(n.y)}V${f1(c.y)}` }; }).concat(kinLinks, sideLinks);
  return { links, spans, bounds: { x0: 0, y0: -PILL_H, x1: Math.max(...model.nodes.map(n => n.x + n.w)), y1: (row - 1) * ROW + PILL_H } };
}
// Fan: the starting person in the middle, one ring per generation. A wedge's share of the circle follows how many ancestors sit behind it.
function layoutFan(model) {
  const byDepth = [];
  (function walk(n) { (byDepth[n.depth] = byDepth[n.depth] || []).push(n); n.parents.forEach(walk); })(model.root);
  model.nodes.forEach(n => {
    const words = n.p.name.split(' '); n.nameW = width(n.p.name, FONT.wl); n.yrs = n.p.years || ''; n.yrsW = width(n.yrs, FONT.ws);
    n.split = [n.p.name]; n.splitW = n.nameW;
    if (words.length > 1) {
      const w = k => Math.max(width(words.slice(0, k).join(' '), FONT.wl), width(words.slice(k).join(' '), FONT.wl));
      let best = 1; for (let k = 2; k < words.length; k++) if (w(k) < w(best)) best = k;
      n.split = [words.slice(0, best).join(' '), words.slice(best).join(' ')]; n.splitW = w(best);
    }
  });
  // One text direction per ring. The first K rings carry names along the curve; every ring beyond runs them
  // along the spoke. Each wedge is as wide as its own label needs, or as its ancestors need, whichever is more,
  // and K is the deepest ring for which that still fits inside the fan.
  const mid = d => R0 + (d - 1) * 60 + 30;
  const want = (n, K) => n.depth <= K ? Math.max(n.splitW, n.yrsW) + 18 : n.split.length * 15 + (n.yrs ? 15 : 0) + 8;
  const req = (n, K) => (n.req = Math.max(n.depth ? want(n, K) / mid(n.depth) : 0, n.parents.reduce((t, q) => t + req(q, K), 0)));
  let K = Math.min(CURVED_RINGS, byDepth.length - 1); while (K > 0 && req(model.root, K) > FAN_SPAN) K--;
  req(model.root, K);
  model.root.a0 = FAN_START; model.root.a1 = FAN_START + FAN_SPAN;
  (function split(n) {
    const total = n.parents.reduce((t, q) => t + q.req, 0); let a = n.a0;
    n.parents.forEach(q => { q.a0 = a; a += (n.a1 - n.a0) * q.req / total; q.a1 = a; split(q); });
  })(model.root);
  const rings = []; let r = R0; model.root.ri = 0; model.root.ro = R0; model.root.cx = 0; model.root.cy = 0; model.root.mode = 'centre';
  for (let d = 1; d < byDepth.length; d++) {
    const ring = byDepth[d], curved = d <= K; let w = RING;
    ring.forEach(n => {
      const arc = (n.a1 - n.a0) * (r + RING / 2);
      if (curved) {
        n.mode = 'arc'; n.lines = arc >= n.nameW + 18 ? [n.p.name] : n.split;
        w = Math.max(w, 16 + n.lines.length * 15 + (n.yrs ? 13 : 0));
      } else {
        n.mode = arc >= 15 ? 'spoke' : 'none'; n.lines = arc >= 32 ? n.split.slice() : [n.p.name];
        if (n.mode === 'spoke' && n.yrs && arc >= n.lines.length * 15 + 16) n.lines.push(n.yrs); else n.yrs = '';
        n.len = Math.max(...n.lines.map((t, i) => width(t, n.yrs && i === n.lines.length - 1 ? FONT.ws : FONT.wl)));
        if (n.mode === 'spoke') w = Math.max(w, n.len + 22);
      }
    });
    ring.forEach(n => { n.ri = r; n.ro = r + w; n.rm = r + w / 2; n.am = (n.a0 + n.a1) / 2; n.cx = Math.cos(n.am) * n.rm; n.cy = Math.sin(n.am) * n.rm; });
    rings.push({ d, ri: r, ro: r + w }); r += w;
  }
  const b = { x0: -R0, y0: -R0, x1: R0, y1: R0 };
  // the household sits in the open side of the fan: partner touching the centre, a child tucked against them both
  const q = model.partner, RP = 62, RK = 46, GAP = 5;
  if (q) { q.r = RP; q.cx = -(R0 + RP + GAP); q.cy = 0; }
  model.kids.forEach((k, i) => {
    k.r = RK; const d1 = R0 + RK + GAP, D = R0 + RP + GAP, d2 = RP + RK + GAP, x = q ? (d2 * d2 - d1 * d1 - D * D) / (2 * D) : -d1, y = q ? Math.sqrt(d1 * d1 - x * x) : 0;
    k.cx = x - (i >> 1) * (2 * RK + GAP); k.cy = i % 2 ? -y : y;
  });
  model.kin.forEach(n => { b.x0 = Math.min(b.x0, n.cx - n.r); b.x1 = Math.max(b.x1, n.cx + n.r); b.y0 = Math.min(b.y0, n.cy - n.r); b.y1 = Math.max(b.y1, n.cy + n.r); });
  // aunts, uncles and cousins: two lists on the open side, level names all reading left to right, each list tied to its parent's wedge
  b.home = b.x0; const links = [];
  root0Parents(model).forEach(({ par, up }) => {
    const sibs = model.sibs(par), dir = up ? -1 : 1, X = -(R0 + 2 * RP + GAP + 30), H = 22, STEP = 25, GAPY = 9; if (!sibs.length) return;
    let y = up ? -(16 + sibs.reduce((t, a) => t + (1 + a.sideKids.length) * STEP + GAPY, -GAPY)) : 16;
    const put = (n, right) => { n.w = 36 + n.nameW; n.h = H; n.x = right - n.w; n.y = y + STEP / 2; n.cx = n.x + n.w / 2; n.cy = n.y; y += STEP; b.x0 = Math.min(b.x0, n.x); b.y0 = Math.min(b.y0, n.y - H); b.y1 = Math.max(b.y1, n.y + H); };
    const ay = dir * 92, edge = Math.cos(up ? par.a0 : par.a1) * 92;
    sibs.forEach(a => {
      put(a, X);
      a.sideKids.forEach(c => put(c, X - 24)); y += GAPY;
      links.push(...trunk(a.sideKids.map(c => ({ n: c, x: c.x + c.w, y: c.y })), X - 12, null, a.y + H / 2));
    });
    links.push(...trunk(sibs.map(a => ({ n: a, x: X, y: a.y })), X + 14, edge, ay));
  });
  model.nodes.forEach(n => { if (!n.depth) return; for (let i = 0; i <= 8; i++) { const a = n.a0 + (n.a1 - n.a0) * i / 8, x = Math.cos(a) * n.ro, y = Math.sin(a) * n.ro; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); } });
  return { links, spans: [], rings, bounds: b };
}
const polar = (r, a) => `${f1(Math.cos(a) * r)} ${f1(Math.sin(a) * r)}`;
function wedgePath(n) {
  const g = 0.7, ri = n.ri + g, ro = n.ro - g, span = Math.min(n.a1 - n.a0, Math.PI * 2 - 0.002), a0 = n.a0, a1 = n.a0 + span, pi = Math.min(g / ri, span / 3), po = Math.min(g / ro, span / 3), big = span > Math.PI ? 1 : 0;
  return `M${polar(ri, a0 + pi)}L${polar(ro, a0 + po)}A${f1(ro)} ${f1(ro)} 0 ${big} 1 ${polar(ro, a1 - po)}L${polar(ri, a1 - pi)}A${f1(ri)} ${f1(ri)} 0 ${big} 0 ${polar(ri, a0 + pi)}Z`;
}

/* ------------------------------------------------------------------ main */
async function main() {
  const res = await fetch('family.json', { cache: 'no-cache' });
  if (!res.ok) throw new Error('family.json did not load (' + res.status + ').');
  const cfg = await res.json();
  const LAYOUTS = { fan: layoutFan, tree: layoutTree, timeline: layoutTimeline };
  const chartCfg = Object.assign({ layout: 'fan', layouts: [{ id: 'fan', label: 'Fan' }, { id: 'tree', label: 'Tree' }, { id: 'timeline', label: 'Timeline' }] }, cfg.chart || {});
  chartCfg.layouts = chartCfg.layouts.filter(o => LAYOUTS[o.id]);
  const rootPerson = cfg.people.find(p => p.id === cfg.root), rootFirst = rootPerson ? rootPerson.name.split(' ')[0] : 'Root', rootLast = rootPerson ? surname(rootPerson.name) : '';
  document.title = cfg.title || document.title;
  $('title').textContent = cfg.title || 'Family tree';
  $('dedication').textContent = cfg.dedication || '';
  $('gen-less').append(icon('minus')); $('gen-more').append(icon('plus')); $('z-out').append(icon('minus')); $('z-in').append(icon('plus'));

  const famOpts = cfg.families && cfg.families.options ? cfg.families.options : null;
  const full = buildModel(cfg, 'both', 99);
  const branches = []; full.nodes.forEach(n => { if (n.branch && !branches.some(b => b.key === n.branch)) branches.push({ key: n.branch, label: n.branchLabel }); });
  branches.forEach((b, i) => { b.color = HUES[i] || NEUTRAL; b.strength = HUES[i] ? 0.5 : 0.36; b.tint = mix(b.color, b.strength * 0.8); b.soft = mix(b.color, 0.6); });
  const branchOf = n => branches.find(b => b.key === n.branch);
  const colorOf = n => (branchOf(n) || {}).color || ROOT_INK, softOf = n => (branchOf(n) || {}).soft || '#cfc8b5';
  // A branch is strongest next to the centre and fades to paper with each generation back, like ink thinning with age.
  const tintOf = n => { const b = branchOf(n); if (!b) return PAPER; const u = state.maxGens > 2 ? (n.depth - 2) / (state.maxGens - 2) : 0; return mix(b.color, b.strength * (1 - 0.64 * Math.pow(u, 0.8))); };
  const genYears = (m, d) => { const ys = m.nodes.filter(n => n.depth === d && !n.est && n.year).map(n => n.year); if (!ys.length) return ''; const a = Math.min(...ys), z = Math.max(...ys); return a === z ? 'born ' + a : 'born ' + a + '\u2013' + z; };

  const state = { mode: 'both', layout: LAYOUTS[chartCfg.layout] ? chartCfg.layout : chartCfg.layouts[0].id, gens: full.depth, maxGens: full.depth, model: null, geo: null, sel: null };
  if (famOpts) { state.mode = cfg.families.default || famOpts[0].id; const s = store.get('tree-family'); if (s && famOpts.some(o => o.id === s)) state.mode = s; }
  { const s = store.get('tree-view'); if (s && chartCfg.layouts.some(o => o.id === s)) state.layout = s; }

  const chart = $('chart'), world = $('world'), linksG = $('links'), nodesG = $('nodes'), guidesG = $('guides'), tip = $('tip');
  const view = { k: 1, tx: 0, ty: 0 };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pending = false, animToken = 0;
  const invalidate = () => { if (!pending) { pending = true; requestAnimationFrame(draw); } };

  /* ---- model, then marks ---- */
  function rebuild(home) {
    const keep = state.sel && state.sel.id;
    const model = state.model = buildModel(cfg, state.mode, state.gens);
    $('stats').textContent = (model.nodes.length - 1 - model.kin.length - model.side.length) + ' ancestors \u00b7 ' + (model.depth + 1) + ' generations' + (model.earliest ? ' \u00b7 earliest ' + model.earliest : '');
    $('gen-val').textContent = state.gens; $('gen-less').disabled = state.gens <= 1; $('gen-more').disabled = state.gens >= state.maxGens;
    state.sel = keep ? model.nodes.find(n => n.id === keep) || null : null;
    render(home); buildPeople(); renderPerson();
  }
  function marker(n, cx, cy, size, color) {
    const c = color || colorOf(n), h = size / 2;
    if (!n.p.sex) return S('path', { d: `M${f1(cx)} ${f1(cy - h - 1)}L${f1(cx + h + 1)} ${f1(cy)}L${f1(cx)} ${f1(cy + h + 1)}L${f1(cx - h - 1)} ${f1(cy)}Z`, fill: c });
    return n.p.sex === 'm' ? S('rect', { x: cx - h, y: cy - h, width: size, height: size, rx: size * 0.22, fill: c }) : S('circle', { cx, cy, r: h + 0.5, fill: c });
  }
  // A portrait slot: the photo when there is one, otherwise initials on a wash of the branch colour. Squares are men, circles women.
  function face(n, defs, key, x, y, size) {
    const shape = extra => !n.p.sex ? S('path', Object.assign({ d: `M${x + size / 2} ${y - 2}L${x + size + 2} ${y + size / 2}L${x + size / 2} ${y + size + 2}L${x - 2} ${y + size / 2}Z`, 'stroke-linejoin': 'round' }, extra)) : n.p.sex === 'm' ? S('rect', Object.assign({ x, y, width: size, height: size, rx: size * 0.26 }, extra)) : S('circle', Object.assign({ cx: x + size / 2, cy: y + size / 2, r: size / 2 }, extra));
    const g = S('g');
    const cover = coverOf(n.p);
    if (cover) {
      const id = 'ph' + key, clip = S('clipPath', { id }); clip.append(shape()); defs.append(clip);
      g.append(S('image', { href: cover, x, y, width: size, height: size, preserveAspectRatio: 'xMidYMid slice', 'clip-path': `url(#${id})` }));
    } else {
      const b = branchOf(n);
      g.append(shape({ fill: b ? mix(b.color, b.strength * 0.9) : '#ddd6c3' }), S('text', { x: x + size / 2, y: y + size / 2 + 4, 'text-anchor': 'middle' }, 'mono', initials(n.p.name)));
    }
    return g;
  }
  let introTimer = 0;
  function render(home, intro) {
    const m = state.model, kind = state.layout, geo = state.geo = LAYOUTS[kind](m);
    chart.dataset.kind = kind;
    linksG.textContent = ''; nodesG.textContent = '';
    if (kind === 'fan') geo.rings.forEach(r => linksG.append(S('path', { d: `M${polar(r.ro, FAN_START)}A${f1(r.ro)} ${f1(r.ro)} 0 0 1 ${polar(r.ro, FAN_START + FAN_SPAN)}` }, 'ring')));
    geo.spans.forEach(s => {
      s.el = S('path', { d: s.d, stroke: softOf(s.n) }, 'span'); s.cap = S('circle', { cx: f1(s.x), cy: f1(s.y), r: 3, fill: softOf(s.n) }, 'cap');
      if (!s.short) linksG.append(s.el, s.cap);
    });
    geo.links.forEach(l => { if (!l.ghost) linksG.append(S('path', { d: l.d }, 'case')); });
    geo.links.forEach(l => { l.el = S('path', { d: l.d }, 'link' + (l.n.trunk && kind === 'tree' ? ' trunk' : '') + (l.n.p.link === 'lead' ? ' lead' : '') + (l.ghost ? ' ghost' : '')); linksG.append(l.el); });
    if (kind === 'tree') for (let d = 0; d <= m.depth; d++) {
      const g = S('g', { transform: `translate(${f1(d * geo.PITCH)} ${f1(geo.bounds.y0)})` }, 'colhead'), yrs = d ? genYears(m, d) : '';
      g.append(S('text', { x: 1, y: 11 }, 'axis', !m.side.length || d > 1 ? genShort(d) : d ? 'PARENTS, AUNTS, UNCLES' : m.side.some(n => n.side === 'cousin') ? rootFirst.toUpperCase() + ' AND COUSINS' : genShort(d)), S('line', { x1: 0, y1: 20, x2: f1(geo.W), y2: 20 }, 'rule'));
      if (yrs) g.append(S('text', { x: f1(geo.W - 1), y: 11, 'text-anchor': 'end' }, 'axis dim', yrs));
      nodesG.append(g);
    }
    if (kind === 'tree' && m.kids.length) {
      const g = S('g', { transform: `translate(${f1(-geo.PITCH)} ${f1(geo.bounds.y0)})` }, 'colhead');
      g.append(S('text', { x: 1, y: 11 }, 'axis', m.kids.length > 1 ? 'CHILDREN' : 'CHILD'), S('line', { x1: 0, y1: 20, x2: f1(geo.W), y2: 20 }, 'rule')); nodesG.append(g);
    }
    const defs = S('defs'), hatch = S('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    hatch.append(S('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: ROOT_INK, 'stroke-opacity': 0.2, 'stroke-width': 1.3 })); defs.append(hatch); nodesG.append(defs);
    m.nodes.forEach((n, i) => {
      const lead = n.p.link === 'lead'; let g;
      if (kind === 'fan') {
        g = S('g', null, n.side ? 'n card' : 'n');
        if (n.side) {
          n.shape = S('rect', { x: f1(n.x), y: f1(n.y - n.h / 2), width: f1(n.w), height: n.h, rx: n.h / 2 }, 'bg');
          g.append(n.shape, marker(n, n.x + 14, n.y, 8), S('text', { x: f1(n.x + 25), y: f1(n.y + 4.5) }, n.side === 'sibling' ? 'wl aunt' : 'wl', n.p.name));
        } else if (n.kin) {
          const lines = width(n.p.name, FONT.root) > 2 * n.r - 30 ? n.split : [n.p.name], rows = n.kin === 'child' && n.p.tagline ? lines.concat(n.p.tagline) : lines, T = rows.length;
          n.shape = S('circle', { cx: f1(n.cx), cy: f1(n.cy), r: n.r - 0.7, fill: PAPER }, 'wedge'); g.append(n.shape, S('circle', { cx: f1(n.cx), cy: f1(n.cy), r: n.r - 6 }, 'core' + (n.p.expected ? ' soon' : '')));
          rows.forEach((t, j) => g.append(S('text', { 'text-anchor': 'middle', x: f1(n.cx), y: f1(n.cy + 5 + (j - (T - 1) / 2) * 16) }, j >= lines.length ? 'wl sm' : n.kin === 'partner' ? 'wl kin' : 'wl', t)));
        } else if (n.mode === 'centre') {
          const lines = width(n.p.name, FONT.root) > 2 * R0 - 30 ? n.split : [n.p.name];
          n.shape = S('circle', { r: R0 - 0.7, fill: PAPER }, 'wedge'); g.append(n.shape, S('circle', { r: R0 - 7 }, 'core'));
          lines.forEach((t, j) => g.append(S('text', { 'text-anchor': 'middle', y: f1(5.5 + (j - (lines.length - 1) / 2) * 19) }, 'wl root', t)));
        } else {
          const d = wedgePath(n);
          n.shape = S('path', { d, fill: tintOf(n) }, 'wedge'); g.append(n.shape);
          if (lead) g.append(S('path', { d, fill: 'url(#hatch)' }, 'hatch'));
          if (n.mode === 'arc') {
            // Curved names all run clockwise with their feet toward the centre, so none reads backwards.
            const h = Math.min((n.a1 - n.a0) / 2 - 0.01, 1.25), rows = n.yrs ? n.lines.concat(n.yrs) : n.lines, T = rows.length;
            rows.forEach((text, j) => {
              const id = 'a' + i + '-' + j, rr = n.rm - 4.5 + ((T - 1) / 2 - j) * 14.5;
              defs.append(S('path', { id, d: `M${polar(rr, n.am - h)}A${f1(rr)} ${f1(rr)} 0 0 1 ${polar(rr, n.am + h)}` }));
              const t = S('text', { 'text-anchor': 'middle' }, n.yrs && j === T - 1 ? 'wl sm' : 'wl'); t.append(S('textPath', { href: '#' + id, startOffset: '50%' }, null, text)); g.append(t);
            });
          } else if (n.mode !== 'none') {
            const flip = Math.cos(n.am) < 0, deg = n.am * 180 / Math.PI + (flip ? 180 : 0), tr = `rotate(${f1(deg)}) translate(${f1(flip ? -n.rm : n.rm)} 0)`, L = n.lines.length;
            n.lines.forEach((t, j) => g.append(S('text', { transform: tr, 'text-anchor': 'middle', y: f1(4.5 + (j - (L - 1) / 2) * 15) }, n.yrs && j === L - 1 ? 'wl sm' : 'wl', t)));
          }
        }
      } else if (kind === 'tree') {
        g = S('g', { transform: `translate(${f1(n.x)} ${f1(n.y - n.h / 2)})` }, 'n card');
        n.shape = S('rect', { width: f1(n.w), height: n.h, rx: 12 }, 'bg'); g.append(n.shape);
        if (lead) g.append(S('rect', { x: 3.5, y: 3.5, width: f1(n.w - 7), height: n.h - 7, rx: 9 }, 'dash'));
        const small = (n.side ? [n.sub] : [n.p.tagline, n.sub]).filter(Boolean), y0 = (n.h - 12 - small.length * 15) / 2 + 12;
        const fs = n.side ? 30 : 40, tx = n.side ? 52 : 62;
        g.append(face(n, defs, i, 11, (n.h - fs) / 2, fs), S('text', { x: tx, y: f1(y0) }, 'nm', n.p.name));
        small.forEach((t, j) => g.append(S('text', { x: tx, y: f1(y0 + 16 + j * 15) }, j || !n.p.tagline || n.side ? 'sb' : 'sb tag', t)));
      } else {
        g = S('g', { transform: `translate(${f1(n.x)} ${f1(n.y - n.h / 2)})` }, 'n card' + (n.est && !n.kin ? ' est' : ''));
        n.shape = S('rect', { width: f1(n.w), height: n.h, rx: n.h / 2 }, 'bg'); g.append(n.shape);
        if (lead) g.append(S('rect', { x: 2.5, y: 2.5, width: f1(n.w - 5), height: n.h - 5, rx: (n.h - 5) / 2 }, 'dash'));
        const name = S('text', { x: 30, y: 17.5 }, 'nm', n.p.name); name.style.fontSize = '14px';
        g.append(coverOf(n.p) ? face(n, defs, i, 4, 3, 20) : marker(n, 16, n.h / 2, 10, n.est && !n.kin ? softOf(n) : null), name);
        if (n.yrs) g.append(S('text', { x: f1(39 + n.nameW), y: 17.5 }, 'sb', n.yrs));
      }
      g.style.setProperty('--d', n.depth); n.g = g; nodesG.append(g);
    });
    paintSelection(); buildKey();
    if (intro && !reduce) { chart.classList.add('intro'); clearTimeout(introTimer); introTimer = setTimeout(() => chart.classList.remove('intro'), 520 + m.depth * 38 + 900); }
    if (home) glide(homeView(), 0); else invalidate();
  }

  /* ---- view: fit, zoom, glide ---- */
  function insets() {
    const b = q => document.querySelector(q).getBoundingClientRect(), small = innerWidth <= 820;
    return { top: Math.max(b('header').bottom, b('.bar.top').bottom) + (state.layout === 'timeline' ? 40 : 14), bottom: innerHeight - Math.min(b('.bar.bl').top, b('.bar.br').top) + 14, side: small ? 12 : 28 };
  }
  function fitView() {
    const { x0, y0, x1, y1 } = state.geo.bounds, W = innerWidth, H = innerHeight, p = insets();
    const k = clamp(Math.min((W - 2 * p.side) / (x1 - x0), (H - p.top - p.bottom) / (y1 - y0)), 0.04, 1.2);
    return { k, tx: p.side + (W - 2 * p.side - (x1 - x0) * k) / 2 - x0 * k, ty: p.top + (H - p.top - p.bottom - (y1 - y0) * k) / 2 - y0 * k };
  }
  // The opening view: the whole fan, or the start of the tree and timeline at a size you can read.
  function homeView() {
    const fit = fitView(), root = state.model.root, W = innerWidth, H = innerHeight, p = insets();
    if (fit.k >= 0.7) return fit;
    const k = W <= 820 ? 0.7 : 0.9, cy = p.top + (H - p.top - p.bottom) / 2;
    if (state.layout === 'fan') { const k = W <= 820 ? 0.62 : 0.8; return { k, tx: Math.max(-(W <= 820 ? state.geo.bounds.home : state.geo.bounds.x0) * k + 24, W * 0.14), ty: p.top + (H - p.top - p.bottom) / 2 }; }
    return state.layout === 'tree' ? { k, tx: p.side + 8 - (W <= 820 ? root.x : state.geo.bounds.x0) * k, ty: cy - root.y * k } : { k, tx: W - p.side - 20 - state.geo.bounds.x1 * k, ty: cy - root.y * k };
  }
  function glide(to, ms) {
    const token = ++animToken;
    if (reduce || !ms) { Object.assign(view, to); invalidate(); return; }
    const from = Object.assign({}, view), t0 = performance.now();
    (function step(t) {
      if (token !== animToken) return;
      const u = clamp((t - t0) / ms, 0, 1), e = 1 - Math.pow(1 - u, 4);
      view.k = from.k * Math.pow(to.k / from.k, e); view.tx = from.tx + (to.tx - from.tx) * e; view.ty = from.ty + (to.ty - from.ty) * e;
      draw(); if (u < 1) requestAnimationFrame(step);
    })(t0);
  }
  function zoomAt(px, py, factor, ms) {
    const k = clamp(view.k * factor, 0.04, 6), r = k / view.k, to = { k, tx: px - (px - view.tx) * r, ty: py - (py - view.ty) * r };
    if (ms) glide(to, ms); else { animToken++; Object.assign(view, to); invalidate(); }
  }
  function reveal(n, force) {
    const W = innerWidth, H = innerHeight, p = insets(), panel = W > 820 ? 380 : 0, sx = n.cx * view.k + view.tx, sy = n.cy * view.k + view.ty;
    const lowest = W > 820 ? H - p.bottom : H * 0.5, readable = view.k >= 0.6;
    if (!force && readable && sx > 90 && sx < W - panel - 90 && sy > p.top + 20 && sy < lowest - 20) return;
    const k = readable ? view.k : 0.95;
    glide({ k, tx: (W - panel) / 2 - n.cx * k, ty: (p.top + lowest) / 2 - n.cy * k }, 420);
  }

  /* ---- draw: one transform for the whole chart; text drops out when it would be too small to read ---- */
  function draw() {
    pending = false;
    const { k, tx, ty } = view;
    world.setAttribute('transform', `translate(${tx.toFixed(2)} ${ty.toFixed(2)}) scale(${k.toFixed(5)})`);
    chart.classList.toggle('mid', k < 0.62 && k >= 0.44); chart.classList.toggle('far', k < 0.44);
    guidesG.textContent = '';
    const W = innerWidth, H = innerHeight, m = state.model;
    if (state.layout === 'timeline') {
      // a ruler across the top: labelled years, finer ticks between them, and heavier lines on the centuries
      const top = insets().top - 34, px = PXY * k, step = [1, 2, 5, 10, 25, 50, 100, 200, 500].find(s => s * px >= 84) || 500, minor = step >= 5 ? step / 5 : step;
      const X = y => f1((y - m.minYear) * px + tx), yr0 = Math.ceil((m.minYear - tx / px) / step) * step, yr1 = m.minYear + (W - tx) / px;
      for (let y = yr0; y <= yr1; y += step) guidesG.append(S('line', { x1: X(y), y1: top + 24, x2: X(y), y2: H }, 'guide' + (y % 100 === 0 ? ' major' : '')));
      guidesG.append(S('rect', { x: 0, y: 0, width: W, height: top + 24 }, 'band solid'), S('line', { x1: 0, y1: top + 24, x2: W, y2: top + 24 }, 'tick minor'));
      for (let y = yr0 - step; y <= yr1; y += minor) guidesG.append(S('line', { x1: X(y), y1: top + (y % step === 0 ? 17 : 20), x2: X(y), y2: top + 24 }, y % step === 0 ? 'tick' : 'tick minor'));
      for (let y = yr0; y <= yr1; y += step) guidesG.append(S('text', { x: X(y), y: top + 11, 'text-anchor': 'middle' }, 'gtext' + (y % 100 === 0 ? ' c' : ''), String(y)));
    } else if (state.layout === 'fan' && W > 820) {
      // generations named along the fan's upper edge, like the scale on an instrument
      const c = Math.cos(FAN_START), s = Math.sin(FAN_START);
      // zoomed out, the lists of aunts, uncles and cousins move in under these labels, so the ones that would touch step aside
      const sideTop = Math.min(0, ...m.side.map(n => n.y - n.h)), crowded = m.side.length && 235 * k < 165;
      state.geo.rings.forEach(r => {
        const h = (r.ro - r.ri) * k; if (h < 13) return;
        const rm = (r.ri + r.ro) / 2, x = tx + c * rm * k, y = ty + s * rm * k; if (crowded && y > ty + sideTop * k - 18) return;
        const yrs = h >= 27 ? genYears(m, r.d) : '';
        guidesG.append(S('line', { x1: f1(x - 5), y1: f1(y), x2: f1(x - 13), y2: f1(y) }, 'tick'), S('text', { x: f1(x - 19), y: f1(y + (yrs ? -1.5 : 3.5)), 'text-anchor': 'end' }, 'axis', genShort(r.d)));
        if (yrs) guidesG.append(S('text', { x: f1(x - 19), y: f1(y + 11), 'text-anchor': 'end' }, 'axis dim', yrs));
      });
    }
    if (state.layout === 'fan' && k < 0.44 && m.side.length) {
      const text = m.side.some(n => n.side === 'cousin') ? 'Aunts, uncles and cousins' : 'Aunts and uncles', w = width(text, FONT.g) + 22, right = Math.max(...m.side.map(n => n.x + n.w)), low = Math.max(...m.side.map(n => n.y + n.h / 2));
      const g = S('g', { transform: `translate(${f1(clamp(tx + right * k - w, 6, W - w - 6))} ${f1(ty + low * k + 10)})` }); g.append(S('rect', { width: f1(w), height: 24, rx: 12 }, 'band'), S('text', { x: 11, y: 16 }, 'gtext', text)); guidesG.append(g);
    }
    if (state.layout === 'fan' && k < 0.62) {
      // from far away the names are gone, so each branch is named where it ends
      branches.forEach(b => {
        const ns = m.nodes.filter(n => n.branch === b.key); if (!ns.length) return;
        const head = ns.find(n => n.depth === 2), ro = Math.max(...ns.filter(n => Math.abs(n.am - head.am) < 0.5 || n === head).map(n => n.ro)), years = ns.filter(n => !n.est && n.year).map(n => n.year);
        const label = b.label + (years.length ? ' \u00b7 back to ' + Math.min(...years) : ''), w = width(label, FONT.g) + 34, c = Math.cos(head.am), s = Math.sin(head.am);
        const x = clamp(tx + c * (ro * k + 12) + (c < -0.3 ? -w : c > 0.3 ? 0 : -w / 2), 6, W - w - 6), ins = insets(), y = clamp(ty + s * (ro * k + 12) + (s < -0.3 ? -24 : s > 0.3 ? 0 : -12), ins.top + 4, H - ins.bottom - 28);
        const g = S('g', { transform: `translate(${f1(x)} ${f1(y)})` });
        g.append(S('rect', { width: f1(w), height: 24, rx: 12 }, 'band'), S('rect', { x: 9, y: 8, width: 8, height: 8, rx: 2, fill: b.color }), S('text', { x: 22, y: 16 }, 'gtext', label)); guidesG.append(g);
      });
    }
  }

  /* ---- selection ---- */
  function paintSelection() {
    const m = state.model, path = new Set(); for (let n = state.sel; n; n = n.child || n.via) path.add(n);
    chart.classList.toggle('focus', !!state.sel);
    m.nodes.forEach(n => { n.g.classList.toggle('sel', n === state.sel); n.g.classList.toggle('on', path.has(n) && n !== state.sel); });
    state.geo.links.forEach(l => { l.el.classList.toggle('on', path.has(l.n)); if (path.has(l.n)) linksG.append(l.el); });
    state.geo.spans.forEach(s => { s.el.classList.toggle('on', path.has(s.n)); s.cap.classList.toggle('on', path.has(s.n)); });
    if (state.layout === 'fan') { path.forEach(n => nodesG.append(n.g)); if (state.sel) nodesG.append(state.sel.g); }
    invalidate();
  }
  function select(n, quiet) { state.sel = n; paintSelection(); renderPerson(); if (n && !quiet) reveal(n, false); }
  function chip(text, cls, color) { const c = el('span', 'chip' + (cls ? ' ' + cls : '')); if (color) { const i = el('i'); i.style.background = color; c.append(i); } c.append(text); return c; }
  function closer(label, fn) { const x = el('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', label); x.append(icon('close')); x.onclick = fn; return x; }
  // One photo enlarged over everything, with its date, caption and credit; arrows step through the person's photos.
  let lb = null;
  function lightbox(p, shots, i) {
    if (!lb) {
      lb = el('div', 'lightbox'); lb.setAttribute('role', 'dialog'); lb.setAttribute('aria-modal', 'true'); lb.tabIndex = -1;
      lb.addEventListener('click', e => { if (!e.target.closest('button, figcaption')) lb.close(); });
      lb.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') lb.close(); else if (e.key === 'ArrowLeft') lb.step(-1); else if (e.key === 'ArrowRight') lb.step(1); });
      document.body.append(lb);
    }
    const back = document.activeElement;
    lb.close = () => { lb.hidden = true; if (back && back.focus) back.focus(); };
    lb.step = d => { if (shots.length > 1) show((i + d + shots.length) % shots.length); };
    function show(k) {
      i = k; const ph = shots[i]; lb.textContent = '';
      const fig = el('figure'), im = el('img'), cap = el('figcaption'); im.src = ph.src; im.alt = ph.caption || 'Photo of ' + p.name;
      cap.append(el('b', '', [p.name, ph.date].filter(Boolean).join(' \u00b7 '))); if (ph.caption) cap.append(el('span', '', ph.caption)); if (ph.unconfirmed) cap.append(el('em', '', 'Not yet confirmed. ' + ph.unconfirmed)); if (ph.credit) cap.append(el('small', '', ph.credit));
      fig.append(im, cap); lb.append(closer('Close photo', () => lb.close()));
      if (shots.length > 1) { const pv = el('button', 'nav prev', '\u2039'), nx = el('button', 'nav next', '\u203a'); pv.type = nx.type = 'button'; pv.setAttribute('aria-label', 'Previous photo'); nx.setAttribute('aria-label', 'Next photo'); pv.onclick = () => lb.step(-1); nx.onclick = () => lb.step(1); lb.append(pv, nx); cap.append(el('small', 'count', (i + 1) + ' of ' + shots.length)); }
      lb.append(fig);
    }
    show(i); lb.hidden = false; lb.focus();
  }
  function renderPerson() {
    const box = $('person'), n = state.sel; box.classList.toggle('open', !!n); if (!n) return;
    box.textContent = ''; const p = n.p;
    const who = el('div', 'who'), head = el('div'), stops = journeyOf(n);
    const shots = photosOf(p), cover = coverOf(p);
    if (cover) { const im = el('img'); im.src = cover; im.alt = 'Photo of ' + p.name; who.append(im); }
    head.append(el('p', 'rel', relation(n, rootFirst)), el('h2', '', p.name)); if (p.years || p.tagline) { const y = el('p', 'yrs', p.years || ''); if (p.tagline) y.append(el('span', '', (p.years ? ' \u00b7 ' : '') + p.tagline)); head.append(y); }
    who.append(head); box.append(closer('Close', () => select(null)), who);
    if (shots.length > 1 || (shots[0] && shots[0].face)) {
      const strip = el('div', 'gallery'); strip.setAttribute('role', 'list'); strip.setAttribute('aria-label', 'Photos of ' + p.name);
      shots.forEach((ph, i) => {
        const fig = el('figure'), b = el('button'), im = el('img'), cap = el('figcaption'); fig.setAttribute('role', 'listitem');
        b.type = 'button'; b.setAttribute('aria-label', 'Enlarge photo' + (ph.caption ? ': ' + ph.caption : '')); b.onclick = () => lightbox(p, shots, i);
        im.src = ph.src; im.alt = ph.caption || 'Photo of ' + p.name; im.loading = 'lazy'; b.append(im);
        if (ph.date) cap.append(el('b', '', ph.date)); if (ph.caption) cap.append(el('span', '', ph.caption)); if (ph.unconfirmed) { const u = el('em', '', 'Not yet confirmed'); u.title = ph.unconfirmed; cap.append(u); }
        fig.append(b); if (cap.childNodes.length) fig.append(cap); strip.append(fig);
      });
      box.append(strip);
    } else if (shots[0]) { const t = [[shots[0].caption, shots[0].date].filter(Boolean).join(', '), shots[0].credit].filter(Boolean).join(' \u00b7 '); if (t) box.append(el('p', 'credit', 'Photo: ' + t)); }
    (p.bio || '').split(/\n\s*\n/).filter(Boolean).forEach(t => box.append(el('p', 'body', t)));
    if (p.note) box.append(el('p', '', p.note));
    if (p.unconfirmed) box.append(el('p', 'unsure', 'Not yet confirmed. ' + p.unconfirmed));
    if (p.relatives && p.relatives.length) {
      box.append(el('h3', '', 'Family')); const ul = el('ul', 'kin');
      p.relatives.forEach(r => {
        const li = el('li'), k = r.id && state.model.nodes.find(m => m.id === r.id); li.append(el('span', 'rel', r.label));
        if (k) { const b = el('button', '', r.name); b.type = 'button'; b.onclick = () => { select(k, true); reveal(k, true); }; li.append(b); } else li.append(el('b', '', r.name));
        if (r.note) li.append(el('span', '', r.note)); ul.append(li);
      });
      box.append(ul);
    }
    if (stops.length > 1 || (stops.length && p.journey)) {
      box.append(el('h3', '', 'Where ' + (p.living ? (p.sex === 'm' ? 'he has' : 'she has') : p.sex === 'm' ? 'he' : 'she') + ' lived'));
      const ol = el('ol', 'life'); stops.forEach((s, i) => { const li = el('li', i === stops.length - 1 && /died|buried/i.test(s.lines.join(' ')) ? 'end' : ''); li.append(el('b', '', s.place)); s.lines.filter(Boolean).forEach(t => li.append(el('span', '', t))); ol.append(li); }); box.append(ol);
    } else if (p.place) box.append(el('p', 'body', p.place));
    if (p.sources && p.sources.length) { const s = el('p', 'srcs', 'Sources: '); p.sources.forEach((x, i) => { if (i) s.append(', '); s.append(srcLink(x)); }); box.append(s); }
    const chips = el('div', 'chips');
    if (p.living) chips.append(chip('Living'));
    if (p.link) chips.append(chip(p.link === 'lead' ? 'Lead still to check' : 'From a record, book or family account', p.link === 'lead' ? 'lead' : ''));
    if (n.branch) chips.append(chip(n.branchLabel, '', colorOf(n)));
    if (n.trunk) chips.append(chip(rootLast + ' name line'));
    if (chips.children.length) box.append(chips);
    const nav = el('div', 'nav'), go = (m, role) => { const b = el('button'); b.type = 'button'; b.append(el('span', '', m.p.name), el('small', '', role)); b.onclick = () => select(m); nav.append(b); };
    n.parents.forEach(m => go(m, (m.setLabel ? m.setLabel + ' ' : '') + m.role));
    if (n.child) go(n.child, n.child.depth === 0 ? 'child' : 'child, toward ' + rootFirst);
    if (n.via) go(n.via, n.side === 'cousin' ? 'parent' : n.via.p.sex === 'm' ? 'brother' : 'sister');
    (n.sideKids || []).forEach(k => go(k, k.p.sex === 'm' ? 'son' : k.p.sex === 'f' ? 'daughter' : 'child'));
    if (nav.children.length) box.append(nav);
    box.scrollTop = 0;
  }
  function nodeAt(sx, sy) {
    const x = (sx - view.tx) / view.k, y = (sy - view.ty) / view.k, pad = 5 / view.k, ns = state.model.nodes;
    if (state.layout === 'fan') {
      const beside = ns.find(n => n.side && x >= n.x - pad / 2 && x <= n.x + n.w + pad / 2 && Math.abs(y - n.y) <= n.h / 2 + 1.5); if (beside) return beside;
      const kin = ns.find(n => n.kin && Math.hypot(x - n.cx, y - n.cy) < n.r); if (kin) return kin;
      const r = Math.hypot(x, y); let a = Math.atan2(y, x); while (a < FAN_START) a += Math.PI * 2;
      return ns.find(n => r >= n.ri && r < n.ro && (n.depth === 0 || (a >= n.a0 && a < n.a1))) || null;
    }
    return ns.find(n => x >= n.x - pad && x <= n.x + n.w + pad && y >= n.y - n.h / 2 - pad && y <= n.y + n.h / 2 + pad) || null;
  }

  /* ---- pointer, wheel and keyboard ---- */
  const ptrs = new Map(); let tap = null, pinch = null, lastTap = null;
  let hot = null;
  function heat(n) { if (hot === n) return; if (hot && hot.g) hot.g.classList.remove('hov'); hot = n; if (n) n.g.classList.add('hov'); chart.classList.toggle('over', !!n); }
  function hover(x, y) {
    const n = nodeAt(x, y); heat(n);
    if (!n) { tip.hidden = true; return; }
    tip.textContent = ''; tip.append(el('b', '', n.p.name), el('span', '', relation(n, rootFirst)));
    if (n.p.years) tip.append(el('span', '', n.p.years));
    if (n.p.tagline || n.p.place) tip.append(el('span', '', n.p.tagline || n.p.place));
    if (state.layout === 'timeline' && n.est && !n.kin) tip.append(el('span', '', 'Birth year not known. Placed by generation.'));
    tip.hidden = false;
    const w = tip.offsetWidth, h = tip.offsetHeight;
    tip.style.transform = `translate(${clamp(x + 16, 8, innerWidth - w - 8)}px,${clamp(y + 18, 8, innerHeight - h - 8)}px)`;
  }
  chart.addEventListener('pointerdown', e => {
    chart.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY }); animToken++; tip.hidden = true; heat(null);
    tap = ptrs.size === 1 ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null; pinch = null;
  });
  chart.addEventListener('pointermove', e => {
    const p = ptrs.get(e.pointerId);
    if (!p) { if (e.pointerType === 'mouse') hover(e.clientX, e.clientY); return; }
    const dx = e.clientX - p.x, dy = e.clientY - p.y; p.x = e.clientX; p.y = e.clientY;
    if (tap && Math.hypot(e.clientX - tap.x, e.clientY - tap.y) > 8) tap = null;
    if (tap) return;
    if (ptrs.size === 1) { view.tx += dx; view.ty += dy; }
    else if (ptrs.size === 2) {
      const [a, b] = [...ptrs.values()], dist = Math.hypot(a.x - b.x, a.y - b.y), mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
      if (pinch) { zoomAt(mx, my, dist / Math.max(1, pinch.dist)); view.tx += mx - pinch.mx; view.ty += my - pinch.my; }
      pinch = { dist, mx, my };
    }
    invalidate();
  });
  const up = e => {
    if (!ptrs.has(e.pointerId)) return; ptrs.delete(e.pointerId); pinch = null;
    if (tap && e.type === 'pointerup' && e.timeStamp - tap.t < 500) {
      const n = nodeAt(e.clientX, e.clientY);
      if (n) { select(n); lastTap = null; }
      else if (lastTap && e.timeStamp - lastTap.t < 320 && Math.hypot(e.clientX - lastTap.x, e.clientY - lastTap.y) < 30) { zoomAt(e.clientX, e.clientY, 1.8, 260); lastTap = null; }
      else { lastTap = { x: e.clientX, y: e.clientY, t: e.timeStamp }; if (state.sel) select(null); }
    }
    tap = null;
  };
  chart.addEventListener('pointerup', up); chart.addEventListener('pointercancel', up);
  chart.addEventListener('pointerleave', () => { tip.hidden = true; heat(null); });
  chart.addEventListener('wheel', e => { e.preventDefault(); tip.hidden = true; zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0016))); }, { passive: false });
  chart.addEventListener('contextmenu', e => e.preventDefault());
  chart.addEventListener('keydown', e => {
    const pan = { ArrowLeft: [80, 0], ArrowRight: [-80, 0], ArrowUp: [0, 80], ArrowDown: [0, -80] }[e.key];
    if (pan) { e.preventDefault(); animToken++; view.tx += pan[0]; view.ty += pan[1]; invalidate(); }
    else if (e.key === '+' || e.key === '=') zoomAt(innerWidth / 2, innerHeight / 2, 1.3, 180);
    else if (e.key === '-') zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.3, 180);
    else if (e.key === '0') glide(fitView(), 420);
    else if (e.key === 'Escape') select(null);
  });
  $('z-in').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 1.5, 240);
  $('z-out').onclick = () => zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.5, 240);
  $('z-fit').onclick = () => glide(fitView(), 420);

  /* ---- controls ---- */
  function segment(host, options, current, onPick) {
    options.forEach(o => { const b = el('button', '', o.label); b.type = 'button'; b.setAttribute('aria-pressed', String(o.id === current)); b.onclick = () => {
      if (b.getAttribute('aria-pressed') === 'true') return;
      host.querySelectorAll('button').forEach(k => k.setAttribute('aria-pressed', String(k === b))); onPick(o.id);
    }; host.append(b); });
  }
  segment($('layouts'), chartCfg.layouts, state.layout, id => { state.layout = id; store.set('tree-view', id); render(true, true); });
  if (famOpts) {
    $('families').hidden = false; $('families').setAttribute('aria-label', cfg.families.label || 'Family'); $('families-label').textContent = cfg.families.label || 'Family';
    segment($('families'), famOpts, state.mode, id => { state.mode = id; store.set('tree-family', id); rebuild(true); });
  }
  $('gen-less').onclick = () => { if (state.gens > 1) { state.gens--; rebuild(true); } };
  $('gen-more').onclick = () => { if (state.gens < state.maxGens) { state.gens++; rebuild(true); } };
  const PANELS = ['people', 'sources', 'about', 'key'];
  function toggle(id, open) {
    const box = $(id), on = open == null ? !box.classList.contains('open') : open; box.classList.toggle('open', on);
    $('btn-' + id).setAttribute('aria-expanded', String(on));
    if (on) PANELS.filter(p => p !== id && !(id === 'key' && p === 'people') && !(id === 'people' && p === 'key')).forEach(p => toggle(p, false));
  }
  PANELS.forEach(id => { $('btn-' + id).onclick = () => toggle(id); });

  function buildPeople() {
    const list = $('people'), m = state.model; list.textContent = '';
    const q = el('input'); q.type = 'search'; q.placeholder = 'Find a person'; q.setAttribute('aria-label', 'Find a person');
    const body = el('div'); list.append(closer('Close people list', () => toggle('people', false)), q, body);
    const fill = () => {
      body.textContent = ''; const term = q.value.trim().toLowerCase();
      const groups = []; for (let d = 0; d <= m.depth; d++) { groups.push([genName(d), n => n.depth === d && !n.kin && !n.side]); if (d === 1) groups.push(['Aunts and uncles', n => n.side === 'sibling'], ['Cousins', n => n.side === 'cousin']); if (!d) groups.push([poss(rootFirst) + ' family', n => n.kin]); }
      for (const [title, pick] of groups) {
        const row = m.nodes.filter(n => pick(n) && (!term || n.p.name.toLowerCase().includes(term))); if (!row.length) continue;
        body.append(el('h3', '', title)); const ul = el('ul');
        row.forEach(n => { const li = el('li'), b = el('button'); b.type = 'button'; b.append(el('b', '', n.p.name)); b.firstChild.style.fontWeight = n.trunk ? 600 : 400; b.append(el('span', '', n.p.years || '')); b.onclick = () => { select(n, true); reveal(n, true); if (innerWidth <= 820) toggle('people', false); }; li.append(b); ul.append(li); });
        body.append(ul);
      }
      if (!body.children.length) body.append(el('p', '', 'No one by that name on the chart.'));
    };
    q.oninput = fill; fill();
  }
  function buildKey() {
    const box = $('key'), kind = state.layout; box.textContent = '';
    const item = (inner, text) => { const s = el('div'); const v = S('svg', { width: 26, height: 16, viewBox: '0 0 26 16' }); v.innerHTML = inner; s.append(v, text); box.append(s); };
    box.append(closer('Close key', () => toggle('key', false)));
    const seen = new Set(state.model.nodes.map(n => n.branch));
    branches.filter(b => seen.has(b.key)).forEach(b => item(`<rect x="2" y="1" width="22" height="14" rx="3" fill="${b.tint}"/>`, b.label));
    if (kind !== 'fan') { item('<rect x="6" y="1" width="14" height="14" rx="3.5" fill="#cfc8b5"/>', 'Square: man'); item('<circle cx="13" cy="8" r="7" fill="#cfc8b5"/>', 'Circle: woman'); if (state.model.nodes.some(n => !n.p.sex)) item('<path d="M13 0L21 8L13 16L5 8Z" fill="#cfc8b5"/>', 'Diamond: not recorded'); }
    item(kind === 'fan' ? '<defs><pattern id="kh" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="#1c2018" stroke-opacity=".3" stroke-width="1.2"/></pattern></defs><rect x="2" y="1" width="22" height="14" rx="3" fill="#ddd6c3"/><rect x="2" y="1" width="22" height="14" rx="3" fill="url(#kh)"/>' : '<rect x="2.5" y="2.5" width="21" height="11" rx="4" fill="none" stroke="#1c2018" stroke-opacity=".6" stroke-dasharray="3 3"/>', (kind === 'fan' ? 'Hatched' : 'Dashed') + ': a lead still to check');
    if (kind === 'fan') item('<rect x="2" y="1" width="7" height="14" rx="2" fill="#8fb0dc"/><rect x="10" y="1" width="7" height="14" rx="2" fill="#bccfe3"/><rect x="18" y="1" width="6" height="14" rx="2" fill="#dde2e0"/>', 'Paler: further back in time');
    if (kind === 'tree') item('<path d="M1 8H25" stroke="#1c2018" stroke-width="3"/>', 'Thick line: the ' + rootLast + ' name');
    if (kind === 'timeline') { item('<path d="M2 8H21" stroke="#7fa6dc" stroke-width="3" stroke-linecap="round"/><circle cx="22" cy="8" r="3" fill="#7fa6dc"/>', 'Line: lifespan, ending at the year of death'); item('<rect x="2.5" y="2.5" width="21" height="11" rx="5.5" fill="#b9b4a6" stroke="#6f7465" stroke-dasharray="3 3"/>', 'Faint: birth year unknown, placed by generation'); }
  }
  { // about
    const a = cfg.about || {}, box = $('about');
    box.append(closer('Close', () => toggle('about', false)), el('h2', '', 'About this chart'));
    if (a.howToRead) box.append(el('p', 'body', a.howToRead));
    if (a.gentleJohnstons) box.append(el('h3', '', 'The Gentle Johnstons'), el('p', '', a.gentleJohnstons));
    if (a.stillToFind) { box.append(el('h3', '', 'Still to find')); const ul = el('ul'); a.stillToFind.forEach(t => ul.append(el('li', '', t))); box.append(ul); }
    if (a.openQuestions && a.openQuestions.url) { const q = el('p', 'body'), k = el('a', '', a.openQuestions.label || 'Open questions'); k.href = a.openQuestions.url; k.target = '_blank'; k.rel = 'noopener'; q.append('Know an answer? Add it here: ', k, '.'); box.append(q); }
    { const b = el('button', 'more', 'See every source'); b.type = 'button'; b.onclick = () => toggle('sources', true); box.append(el('h3', '', 'Where this comes from'), b); }
  }

  /* ---- sources: every record behind the chart, and the family papers that can be read here ---- */
  // A document is { id, title, by?, date?, about?, text?: file, pages?: [image files] }; a person's source points at one with { label, doc: id }.
  const docs = new Map((cfg.documents || []).map(d => [d.id, d])), texts = new Map();
  function srcLink(x) {
    const d = x.doc && docs.get(x.doc);
    if (d) { const b = el('button', 'doclink', x.label || d.title); b.type = 'button'; b.onclick = () => reader(d); return b; }
    if (x.url) { const k = el('a', '', x.label); k.href = x.url; k.target = '_blank'; k.rel = 'noopener'; return k; }
    return el('span', '', x.label);
  }
  const loadText = d => { if (!texts.has(d.id)) texts.set(d.id, fetch(d.text).then(r => { if (!r.ok) throw new Error(r.status); return r.text(); }).catch(e => { texts.delete(d.id); throw e; })); return texts.get(d.id); };
  // Transcripts are plain text: a blank line between paragraphs, "# " for a heading, [[n]] where page n of the original begins.
  function fillProse(body, text) {
    body.textContent = '';
    text.trim().split(/\n\s*\n/).forEach(block => {
      if (block.startsWith('# ')) { body.append(el('h3', '', block.slice(2))); return; }
      const p = el('p');
      block.split(/\[\[(\d+)\]\]/).forEach((part, i) => { if (i % 2) p.append(el('span', 'pg', 'page ' + part)); else part.split('\n').forEach((line, k) => { if (k) p.append(el('br')); if (line) p.append(line); }); });
      body.append(p);
    });
  }
  let rd = null;
  function reader(d) {
    if (!rd) {
      rd = el('div', 'reader'); rd.setAttribute('role', 'dialog'); rd.setAttribute('aria-modal', 'true'); rd.tabIndex = -1; rd.hidden = true;
      rd.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Escape') rd.close(); }); document.body.append(rd);
    }
    const back = document.activeElement; rd.close = () => { rd.hidden = true; if (back && back.focus) back.focus(); };
    rd.textContent = ''; rd.setAttribute('aria-label', d.title);
    const bar = el('div', 'rbar'), seg = el('div', 'seg'), page = el('article'), modes = [];
    if (d.text) modes.push({ id: 'text', label: 'Transcript' }); if (d.pages && d.pages.length) modes.push({ id: 'scan', label: 'Scanned pages' });
    const show = mode => {
      page.textContent = ''; page.className = mode;
      const head = el('div', 'rhead'); head.append(el('h2', '', d.title)); const by = [d.by, d.date].filter(Boolean).join(' \u00b7 '); if (by) head.append(el('p', 'by', by)); if (d.about) head.append(el('p', '', d.about)); page.append(head);
      if (mode === 'scan') d.pages.forEach((src, i) => { const im = el('img'); im.src = src; im.alt = d.title + ', page ' + (i + 1); im.loading = 'lazy'; page.append(im); });
      else { const body = el('div', 'prose'); body.append(el('p', 'wait', 'Loading\u2026')); page.append(body); loadText(d).then(t => fillProse(body, t), () => { body.textContent = ''; body.append(el('p', 'wait', 'The transcript did not load. The scanned pages are still here.')); }); }
      rd.scrollTop = 0;
    };
    bar.append(el('b', '', d.title)); if (modes.length > 1) { seg.setAttribute('role', 'group'); seg.setAttribute('aria-label', 'Show'); segment(seg, modes, modes[0].id, show); bar.append(seg); }
    bar.append(closer('Close', () => rd.close())); rd.append(bar, page);
    if (modes.length) show(modes[0].id); rd.hidden = false; rd.focus();
  }
  {
    const box = $('sources'), groups = new Map(), PAPERS = 'Family papers', GENERAL = 'General';
    const near = full.nodes.filter(n => n.depth < 2 && !n.side).map(n => n.p.name.split(' ')[0]), nearLabel = near.length > 1 ? near.slice(0, -1).join(', ') + ' and ' + near[near.length - 1] : near[0] || 'Start of the chart';
    const put = (g, x, n) => { const m = groups.get(g) || groups.set(g, new Map()).get(g), key = (x.doc || '') + '|' + (x.url || '') + '|' + x.label; if (!m.has(key)) m.set(key, { key, x, who: [] }); if (n && !m.get(key).who.some(k => k.id === n.id)) m.get(key).who.push(n); };
    [PAPERS, nearLabel, ...branches.map(b => b.label)].forEach(g => groups.set(g, new Map()));
    full.nodes.forEach(n => (n.p.sources || []).forEach(x => put(x.url ? (n.branchLabel || nearLabel) : PAPERS, x, n)));
    const cited = new Set(); groups.forEach(m => m.forEach(e => { if (e.x.url) cited.add(e.x.url); }));
    ((cfg.about || {}).sources || []).forEach(x => { if (x.group) put(x.group, x, null); else if (!x.url) put(PAPERS, x, null); else if (!cited.has(x.url)) put(GENERAL, x, null); });
    const all = new Set(); groups.forEach(m => m.forEach(e => all.add(e.key)));
    const q = el('input'), body = el('div'); q.type = 'search'; q.placeholder = 'Find a source or a person'; q.setAttribute('aria-label', 'Find a source or a person');
    box.append(closer('Close sources', () => toggle('sources', false)), el('h2', '', 'Sources'), el('p', 'body', all.size + ' records, books and family papers stand behind this chart, listed by family line. Linked ones open where they are kept. Family papers can be read here.'), q, body);
    const go = n => { const k = state.model.nodes.find(m => m.id === n.id); if (!k) return; toggle('sources', false); select(k, true); reveal(k, true); };
    const fill = () => {
      body.textContent = ''; const term = q.value.trim().toLowerCase();
      groups.forEach((m, g) => {
        const rows = [...m.values()].filter(e => !term || e.x.label.toLowerCase().includes(term) || (e.x.note || '').toLowerCase().includes(term) || e.who.some(n => n.p.name.toLowerCase().includes(term))).sort((a, b) => (b.x.doc ? 1 : 0) - (a.x.doc ? 1 : 0) || (a.x.group ? 0 : a.x.label.localeCompare(b.x.label)));
        if (!rows.length) return;
        body.append(el('h3', '', g)); const ul = el('ul', 'srclist');
        rows.forEach(e => {
          const li = el('li'), d = e.x.doc && docs.get(e.x.doc);
          if (d) { li.className = 'doc'; li.append(el('b', '', d.title)); const by = [d.by, d.date].filter(Boolean).join(' \u00b7 '); if (by) li.append(el('span', '', by)); if (d.about) li.append(el('span', '', d.about)); const b = el('button', 'read', 'Read it'); b.type = 'button'; b.onclick = () => reader(d); li.append(b); }
          else { li.append(srcLink(e.x)); if (e.x.note) li.append(el('span', 'srcnote', e.x.note)); }
          if (e.who.length) { const w = el('div', 'cited', 'For '); e.who.slice().sort((a, b) => a.depth - b.depth).forEach((n, i) => { if (i) w.append(', '); const b = el('button', '', n.p.name); b.type = 'button'; b.onclick = () => go(n); w.append(b); }); li.append(w); }
          ul.append(li);
        });
        body.append(ul);
      });
      if (!body.children.length) body.append(el('p', '', 'Nothing matches that.'));
    };
    q.oninput = fill; fill();
  }

  rebuild(true);
  addEventListener('resize', () => glide(homeView(), 0));
  // Text is measured to size every mark, so the chart stays hidden until the real fonts are in, then opens ring by ring.
  let shown = false; const show = () => { if (shown) return; shown = true; render(true, true); chart.classList.add('ready'); };
  if (document.fonts && document.fonts.load) Promise.all(Object.values(FONT).map(f => document.fonts.load(f))).then(show, show); setTimeout(show, 1500);
  window.familyChart = { state, view, select: who => select(typeof who === 'string' ? state.model.nodes.find(n => n.id === who) || null : who), fit: () => glide(fitView(), 0) };

  /* ---- backdrop: a still image named in the config ---- */
  const bd = cfg.backdrop || {};
  if (bd.image && bd.show !== false) { const im = new Image(); im.onload = () => { $('backdrop').firstElementChild.style.backgroundImage = `url(${bd.image})`; $('backdrop').classList.add('on'); }; im.onerror = () => console.warn('Backdrop skipped: ' + bd.image + ' did not load'); im.src = bd.image; }
}
