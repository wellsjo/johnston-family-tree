// Renderer for family.json: a pannable, zoomable ancestor chart drawn as a fan, a tree or a timeline, with a map of where everyone lived (map.js).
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
// Who is whose parent, child, partner, brother or sister, read once from the config, so the chart can start from anyone in it.
// "siblings" and "children" lists are shorthand: a listed sibling shares those parents, a listed child belongs to that person and their partner.
function kinship(cfg) {
  const byId = new Map(cfg.people.map(p => [p.id, p])), sets = new Map(), kidMap = new Map(), mateMap = new Map(), has = id => id && byId.has(id);
  const add = (map, k, v) => { const l = map.get(k) || map.set(k, []).get(k); if (!l.includes(v)) l.push(v); };
  const pair = (a, b) => { if (has(a) && has(b)) { add(mateMap, a, b); add(mateMap, b, a); } };
  const year = id => { const p = byId.get(id), y = parseYears(p.years).year; return y != null ? y : p.placedAt != null ? p.placedAt : null; };
  const byAge = ids => ids.slice().sort((a, b) => (year(a) == null ? 9999 : year(a)) - (year(b) == null ? 9999 : year(b)));
  const give = (id, father, mother) => { if (has(id) && !sets.has(id)) sets.set(id, [{ father, mother }]); };
  cfg.people.forEach(p => { pair(p.id, p.partner); if (p.parentSets) sets.set(p.id, p.parentSets); else if (p.father || p.mother) sets.set(p.id, [{ father: p.father, mother: p.mother }]); });
  cfg.people.forEach(p => (sets.get(p.id) || []).forEach(s => (s.siblings || p.siblings || []).forEach(id => give(id, s.father, s.mother))));
  cfg.people.forEach(p => (p.children || []).forEach(id => { const m = (mateMap.get(p.id) || [])[0]; if (p.sex === 'f') give(id, m, p.id); else give(id, p.id, m); }));
  sets.forEach((list, id) => list.forEach(s => { pair(s.father, s.mother); [s.father, s.mother].filter(has).forEach(q => add(kidMap, q, id)); }));
  const kids = id => byAge(kidMap.get(id) || []);
  // a year to place someone at when none is recorded: a generation of 28 years from the nearest child or parent who has one
  const about = id => {
    if (year(id) != null) return year(id);
    for (const [next, step] of [[kids, -28], [i => (sets.get(i) || []).flatMap(s => [s.father, s.mother]).filter(has), 28]])
      for (let ids = next(id), g = 1; ids.length && g < 20; ids = ids.flatMap(next), g++) { const ys = ids.map(year).filter(v => v != null); if (ys.length) return (step < 0 ? Math.min(...ys) : Math.max(...ys)) + step * g; }
    const m = (mateMap.get(id) || []).map(year).find(v => v != null); return m == null ? null : m;
  };
  return { byId, about, kids, sets: id => sets.get(id) || [], mates: id => mateMap.get(id) || [], siblings: (id, s) => byAge([...new Set([s.father, s.mother].filter(has).flatMap(kids))].filter(k => k !== id)) };
}
const firstName = p => p.name.replace(/^(Rev|Dr|Capt|Lt|Hon|Col)\.\s+/, '').split(' ')[0];
const greats = (l, word) => l < 2 ? word : l === 2 ? 'grand' + word : l === 3 ? 'great-grand' + word : ord(l - 2) + ' great-grand' + word;
// Every surname in the direct line that a father brings in, youngest first. A family is that father and his wife, drawn from the child who carries the line on.
// The youngest couple is the exception: their household is where both sides meet, so it goes by their first names, and the father's surname goes to the family he grew up in.
function familiesOf(K, rootId) {
  const out = [], seen = new Set(), top = K.sets(rootId).find(s => s.father && K.byId.has(s.father)), above = top && K.sets(top.father).find(s => s.father && K.byId.has(s.father));
  const all = !!above && surname(K.byId.get(above.father).name) === surname(K.byId.get(top.father).name);
  const pair = all && [top.father, top.mother].filter(q => q && K.byId.has(q)).map(q => firstName(K.byId.get(q)));
  if (all) out.push({ id: pair.join('-and-').toLowerCase() + '-family', name: pair.join(' & '), words: pair[1] ? [pair[0] + ' &', pair[1]] : [pair[0] + '\u2019s', 'family'], root: rootId, set: K.sets(rootId).indexOf(top) });
  for (let ids = [rootId], g = 0; ids.length && g < 60; g++) {
    const next = [];
    ids.forEach(id => K.sets(id).forEach((s, set) => {
      const p = s.father && K.byId.get(s.father), name = p && surname(p.name), slug = name && name.toLowerCase().replace(/[^\p{L}\d]+/gu, '') + '-family';
      if (p && !(all && !g) && !seen.has(slug) && !K.byId.has(slug)) { seen.add(slug); out.push({ id: slug, name, root: id, set }); }
      next.push(...[s.father, s.mother].filter(q => q && K.byId.has(q)));
    }));
    ids = next;
  }
  return out;
}
// "only" keeps just one of the starting person's sets of parents, for a chart of that family.
function buildModel(cfg, K, rootId, mode, maxDepth, only) {
  const byId = K.byId, nodes = [], setsOf = id => id === rootId && only != null ? [Object.assign({}, K.sets(id)[only], { family: null, label: null })] : K.sets(id);
  const famLabel = f => (((cfg.families && cfg.families.options) || []).find(o => o.id === f) || {}).label || f;
  const shown = s => !(s.family && mode !== 'both' && s.family !== mode);
  function visit(id, depth, child, role, family, setLabel, trunk, branch, branchLabel) {
    const p = byId.get(id);
    if (!p || depth > 60) return null;
    if (depth === 2) { branch = family ? 'fam:' + family : 'line:' + id; branchLabel = family ? famLabel(family) : surname(p.name) + ' line'; }
    const n = Object.assign({ id, p, depth, child, role, family, setLabel, trunk, branch, branchLabel, parents: [], hidden: 0 }, parseYears(p.years));
    nodes.push(n);
    setsOf(id).forEach((s, si) => {
      if (!shown(s)) return;
      for (const [r, pid] of [['father', s.father], ['mother', s.mother]]) {
        if (!pid || !byId.has(pid)) continue;
        if (depth + 1 > maxDepth) { n.hidden++; continue; }
        const m = visit(pid, depth + 1, n, r, s.family || family, s.label || null, r === 'father' && trunk && !s.family, branch, branchLabel);
        if (m) { m.set = si; n.parents.push(m); }
      }
    });
    return n;
  }
  const root = visit(rootId, 0, null, null, null, null, true, null, null);
  if (!root) throw new Error('family.json has no person with the id "' + rootId + '".');
  (function count(n) { n.leaves = n.parents.length ? n.parents.reduce((s, q) => s + count(q), 0) : 1; return n.leaves; })(root);
  // timeline positions: people with no birth year are placed by generation and flagged
  (function post(n) { n.parents.forEach(post); if (n.year == null) { const ys = n.parents.map(q => q.year).filter(v => v != null); if (ys.length) { n.year = Math.max(...ys) + 28; n.est = true; } } })(root);
  if (root.year == null) { const y = K.about(rootId); root.year = y == null ? new Date().getFullYear() - 40 : y; root.est = true; }
  (function pre(n) { n.parents.forEach(q => { if (q.year == null) { q.year = n.year - 30; q.est = true; } pre(q); }); })(root);
  // Everyone beside the direct line: a partner, descendants, brothers and sisters, and the parents' brothers and sisters, each with their own partner and descendants.
  // They are not ancestors, so they are never counted as such. Groups run from the centre outward; "host" is the person whose family the group belongs to.
  const taken = new Set(nodes.map(n => n.id)), side = [], groups = [], me = poss(firstName(root.p));
  const word = (id, m, f, x) => { const s = byId.get(id).sex; return s === 'm' ? m : s === 'f' ? f : x; };
  const make = (id, more) => {
    const p = byId.get(id), n = Object.assign({ id, p, depth: 0, child: null, parents: [], hidden: 0, sideKids: [], mate: null }, more, parseYears(p.years)); taken.add(id);
    if (n.year == null) { const y = K.about(id); n.year = y == null ? n.via.year : y; n.est = true; }
    nodes.push(n); return n;
  };
  const spouse = id => word(id, 'husband', 'wife', 'partner'), mateOf = id => K.mates(id).find(m => !taken.has(m));
  const pm = mateOf(rootId), partner = pm ? make(pm, { kin: 'partner', via: root, kinRel: me + ' ' + spouse(pm) }) : null;
  const LABEL = {
    desc: (l, id) => greats(l + 1, word(id, 'son', 'daughter', 'child')),
    sib: (l, id) => l === 0 ? word(id, 'brother', 'sister', 'sibling') : l === 1 ? word(id, 'nephew', 'niece', 'niece or nephew') : greats(l, word(id, 'nephew', 'niece', 'niece or nephew')),
    aunt: (l, id) => l === 0 ? word(id, 'uncle', 'aunt', 'parent\u2019s sibling') : l === 1 ? 'cousin' : l === 2 ? 'cousin\u2019s child' : 'cousin\u2019s descendant'
  };
  function grow(id, group, via, level, set, family, what) {
    const label = LABEL[group](level, id), of = via === root || via.depth === 1 ? firstName(via.p) : via.p.name;
    const n = make(id, { side: group, level, via, set, kinRel: me + ' ' + label, rowRel: poss(of) + ' ' + what, branch: family ? 'fam:' + family : null, branchLabel: family ? famLabel(family) : null }); side.push(n);
    const m = mateOf(id); if (m) { n.mate = make(m, { side: group, level, isMate: true, via: n, set, kinRel: me + ' ' + (level === 0 && group !== 'aunt' && byId.get(m).sex ? group === 'desc' ? word(m, 'son-in-law', 'daughter-in-law') : word(m, 'brother-in-law', 'sister-in-law') : poss(label) + ' ' + spouse(m)), rowRel: poss(n.p.name) + ' ' + spouse(m) }); side.push(n.mate); }
    K.kids(id).forEach(k => { if (!taken.has(k)) n.sideKids.push(grow(k, group, n, level + 1, set, family, word(k, 'son', 'daughter', 'child'))); });
    return n;
  }
  const collect = (group, host, up, family, set, ids, what) => { const items = []; ids.forEach(id => { if (!taken.has(id)) items.push(grow(id, group, host, 0, set, family, what(id))); }); if (items.length) groups.push({ group, host, up, family, set, items, both: group === 'desc' && !!partner && items.every(a => K.sets(a.id).some(s => s.father === partner.id || s.mother === partner.id)) }); };
  const sibling = id => word(id, 'brother', 'sister', 'sibling');
  collect('desc', root, false, null, 0, K.kids(rootId), id => word(id, 'son', 'daughter', 'child'));
  setsOf(rootId).forEach((s, si) => { if (shown(s)) collect('sib', root, true, s.family, si, K.siblings(rootId, s), sibling); });
  root.parents.forEach((par, i) => K.sets(par.id).forEach((s, si) => { if (shown(s)) collect('aunt', par, i === 0 && root.parents.length > 1, s.family, si, K.siblings(par.id, s), sibling); }));
  const known = nodes.filter(n => !n.est);
  nodes.forEach(n => { n.sub = [n.p.years, n.setLabel ? n.setLabel.toLowerCase() + ' ' + n.role : null, n.hidden ? '+' + n.hidden + ' more' : null, n.rowRel || n.kinRel || null].filter(Boolean).join(' \u00b7 '); });
  const descendants = side.filter(n => n.side === 'desc' && !n.isMate);
  return { root, nodes, partner, side, groups, descendants, ancestors: nodes.length - 1 - (partner ? 1 : 0) - side.length, depth: Math.max(...nodes.map(n => n.depth)), minYear: Math.min(...nodes.map(n => n.year)), earliest: known.length ? Math.min(...known.map(n => n.year)) : null };
}
// A life in order: homes, schools, work and the big events. Uses the config's "journey" steps; without them, reads "Born X. Died Y." out of the place line.
// "places" says where each one is; a stop at a place it does not list, or an event with no place, stays in the list and off the map.
function journeyOf(n, places = {}) {
  const p = n.p; let steps = (p.journey || []).filter(s => s && (s.place || s.what));
  if (!steps.length && p.place) steps = p.place.split(/\.\s+|\.$/).filter(Boolean).map(t => {
    const m = t.match(/^(Born|Died|Buried)\s+(?:in\s+|near\s+)?(.+)$/i);
    return m ? { year: /born/i.test(m[1]) ? (n.est ? null : n.year) : /died/i.test(m[1]) ? n.death : null, place: m[2].replace(/^the\s/, 'The '), what: m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() + (/near/i.test(t) ? ' nearby' : '') } : { place: t, what: 'Lived here' };
  });
  return steps.map(s => ({ place: s.place, what: s.what, year: s.year, y: +(/\d{4}/.exec(s.year || '') || [])[0] || null, at: places[s.place], home: !!p.living && /^home\b/i.test(s.what || ''), near: s.placedAt, visit: !!s.visit, until: s.until }));
}
// With nobody at the center, the child who carries the line on has no more weight than their brothers and sisters: all are named by the parents they share.
function evenOut(m) {
  const of = m.root.parents.length ? poss(m.root.parents.map(q => firstName(q.p)).join(' and ')) : null; if (!of) return;
  m.side.forEach(n => { if (n.side === 'sib' && !n.level && !n.isMate) { n.rowRel = of + ' ' + (n.p.sex === 'm' ? 'son' : n.p.sex === 'f' ? 'daughter' : 'child'); n.sub = n.p.years || (n.p.tagline ? '' : n.rowRel); } });
}
const poss = s => s + (/s$/i.test(s) ? '\u2019' : '\u2019s');
function relation(n, rootFirst, whole) {
  if (whole) { // nobody is at the center, so each person is named by their nearest relative instead
    const near = m => m.depth < 2 && !m.side ? firstName(m.p) : m.p.name, as = (m, f, x) => n.p.sex === 'm' ? m : n.p.sex === 'f' ? f : x;
    if (n.rowRel || n.kinRel) return n.rowRel || n.kinRel;
    if (!n.child) return n.parents.length ? poss(n.parents.map(q => firstName(q.p)).join(' and ')) + ' ' + as('son', 'daughter', 'child') : 'Start of the chart';
    const other = n.depth === 1 && n.child.parents.find(q => q !== n && q.set === n.set);
    return other ? poss(near(other)) + ' ' + as('husband', 'wife', 'partner') : poss(near(n.child)) + ' ' + (n.setLabel ? n.setLabel.toLowerCase() + ' ' : '') + n.role;
  }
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
  // Everyone else: partner under the starting person, descendants in columns to the left, brothers and sisters above. The parents' brothers and sisters continue
  // the parents' column away from the starting person. In every group a person's children sit one column to their left.
  const r0 = model.root, q = model.partner, G = 8, GAP = 18, put = (n, x, y, h) => { n.x = x; n.y = y; n.w = W; n.h = h; n.cx = x + W / 2; n.cy = y; };
  if (q) { put(q, r0.x, r0.y + CARD_H + 14, CARD_H); links.push({ n: q, d: `M${f1(r0.x + 31)} ${f1(r0.y + CARD_H / 2)}V${f1(q.y - CARD_H / 2)}` }); }
  const cardOf = n => n.side === 'desc' || (model.whole && n.side === 'sib') ? CARD_H : SIDE_H, TIE = 12, own = n => cardOf(n) * (n.mate ? 2 : 1) + (n.mate ? TIE : 0), stack = (ns, gap) => ns.reduce((t, n) => t + tall(n) + gap, -gap), tall = n => Math.max(own(n), n.sideKids.length ? stack(n.sideKids, G) : 0);
  let left = 0;
  function grove(n, x, top) {
    const h = cardOf(n), t = tall(n), y0 = top + (t - own(n)) / 2; left = Math.min(left, x); put(n, x, y0 + h / 2, h);
    if (n.mate) { put(n.mate, x, n.y + h + TIE, h); links.push({ n: n.mate, d: `M${f1(x + 26)} ${f1(n.y + h / 2)}V${f1(n.mate.y - h / 2)}` }); }
    if (!n.sideKids.length) return;
    let y = top + (t - stack(n.sideKids, G)) / 2; n.sideKids.forEach(k => { grove(k, x - PITCH, y); y += tall(k) + G; });
    links.push(...trunk(n.sideKids.map(k => ({ n: k, x: k.x + W, y: k.y })), x - 36, n.mate ? x + 26 : x, n.mate ? n.y + (h + TIE) / 2 : n.y));
  }
  let upper = r0.y - CARD_H / 2, lower = (q || r0).y + CARD_H / 2;
  // brothers and sisters go above the starting person; with nobody at the center they keep their order of birth, so the younger ones go below
  const rows = !model.whole ? model.groups : model.groups.flatMap(g => g.group !== 'sib' ? [g] : [{ ...g, items: g.items.filter(a => a.year <= r0.year) }, { ...g, below: true, items: g.items.filter(a => a.year > r0.year) }].filter(h => h.items.length));
  rows.forEach(({ group, host, up, set, items, both, below }) => {
    const tie = both ? r0.y + CARD_H / 2 + 7 : r0.y, H = stack(items, GAP), col = group === 'desc' ? -1 : host === r0 ? 0 : 1; let y;
    if (group === 'desc') { y = items.length > 1 ? (upper + lower) / 2 - H / 2 : tie - cardOf(items[0]) / 2 - (H - own(items[0])) / 2; upper = Math.min(upper, y); lower = Math.max(lower, y + H); }
    else if (below) { y = lower + 26; lower = y + H; }
    else if (host === r0) { y = upper - 26 - H; upper = y; }
    else if (up) { y = Math.min(upper, host.y - CARD_H / 2) - 26 - H; upper = y; }
    else { y = Math.max(lower, host.y + CARD_H / 2) + 26; lower = y + H; }
    items.forEach(a => { grove(a, col * PITCH, y); y += tall(a) + GAP; });
    const to = group === 'desc' ? r0 : host === r0 ? r0.parents.find(p => p.set === set) : null, bx = col * PITCH + W + 36;
    links.push(...trunk(items.map(a => ({ n: a, x: a.x + W, y: a.y })), bx, both ? r0.x + 31 : to ? to.x : host.x + W, both ? tie : to ? to.y : host.y));
  });
  const ys = model.nodes.map(n => n.y), y0 = Math.min(...ys) - CARD_H / 2, y1 = Math.max(...ys) + CARD_H / 2;
  return { links, spans: [], W, PITCH, bounds: { x0: left, y0: y0 - 46, x1: model.depth * PITCH + W, y1 } };
}
// One row per person, placed by birth year, with a line for the lifespan. Each person sits between their father's and mother's rows.
function layoutTimeline(model) {
  let row = 0; const r0 = model.root, q = model.partner;
  const family = n => { n.row = row++; if (n.mate) n.mate.row = row++; n.sideKids.forEach(family); }, elder = a => !!model.whole && a.side === 'sib' && a.year <= r0.year, beside = (n, early) => model.groups.filter(g => g.host === n).forEach(g => g.items.filter(a => elder(a) === !!early).forEach(family));
  (function inorder(n) {
    const h = Math.ceil(n.parents.length / 2), up = r0.parents.length > 1 && n === r0.parents[0];
    n.parents.slice(0, h).forEach(inorder); if (up) beside(n); if (n === r0) beside(n, true); n.row = row++; if (n === r0 && q) q.row = row++; if (!up) beside(n); n.parents.slice(h).forEach(inorder);
  })(r0);
  const spans = [];
  model.nodes.forEach(n => {
    n.nameW = width(n.p.name, FONT.pill); n.yrs = n.est ? '' : (n.p.years || '');
    n.x = (n.year - model.minYear) * PXY; n.y = n.row * ROW; n.h = PILL_H; n.w = 30 + n.nameW + (n.yrs ? 9 + width(n.yrs, FONT.sub) : 0) + 13; n.cx = n.x + n.w / 2; n.cy = n.y;
    if (!n.est && n.death) spans.push({ n, x: (n.death - model.minYear) * PXY, y: n.y, d: `M${f1(n.x + n.w)} ${f1(n.y)}H${f1((n.death - model.minYear) * PXY)}`, short: (n.death - model.minYear) * PXY <= n.x + n.w + 4 });
  });
  // partners sit on the next line, tied where the two overlap; children hang from their parent's left end
  const sideLinks = [], trunks = new Map(), lane = (n, m) => Math.min(n.x, m.x) - 12;
  const hung = (ns, n, m) => { const at = ns.map(k => ({ n: k, x: k.x, y: k.y })); return m ? trunk(at, lane(n, m), tieX(n, m), n.y + ROW / 2) : trunk(at, n.x + 14, null, n.y + PILL_H / 2); };
  const tieX = (n, m) => Math.min(Math.max(n.x, m.x) + 22, n.x + n.w - 10), leftOf = a => a.mate && a.sideKids.length ? lane(a, a.mate) : a.x;
  const wed = (n, m) => { const x = tieX(n, m); sideLinks.push({ n: m, d: x >= m.x + 6 ? `M${f1(x)} ${f1(n.y + PILL_H / 2)}V${f1(m.y - PILL_H / 2)}` : `M${f1(x)} ${f1(n.y + PILL_H / 2)}V${f1(m.y)}H${f1(m.x)}` }); };
  if (q) wed(r0, q);
  model.side.forEach(n => { if (n.mate) wed(n, n.mate); if (n.sideKids.length) sideLinks.push(...hung(n.sideKids, n, n.mate)); });
  // brothers and sisters hang from one trunk to their left, joined to the parents they share; two sets of parents get two trunks
  const kidsOfBoth = model.groups.some(g => g.both);
  model.groups.forEach(({ group, host, set, items, both }) => {
    if (group === 'desc') { sideLinks.push(...hung(items, r0, both ? q : null)); return; }
    const nth = [...trunks.keys()].filter(k => k.startsWith(host.id + '|')).length, vx = Math.min(host === r0 && kidsOfBoth ? lane(r0, q) : host.x, ...items.map(leftOf)) - 12 - 12 * nth; trunks.set(host.id + '|' + set, vx);
    sideLinks.push(...trunk(items.map(a => ({ n: a, x: a.x, y: a.y })), vx, null, host.y));
  });
  const links = model.nodes.filter(n => n.child).map(n => {
    const c = n.child, tv = trunks.get(c.id + '|' + n.set), vx = c.x + 14, from = n.x + n.w - 4;
    if (tv != null) return { n, d: from < tv - 14 ? elbow(from, n.y, tv, c.x, c.y) : stub(c.x, c.y, tv, n.y) };
    return { n, d: from < vx ? elbow(from, n.y, vx, vx, c.y).replace(/H[\d.-]+$/, '') : `M${f1(vx)} ${f1(n.y)}V${f1(c.y)}` };
  }).concat(sideLinks);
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
  const b = { x0: -R0, y0: -R0, x1: R0, y1: R0 }, q = model.partner, RP = 62, GAP = 5, r0 = model.root, whole = model.whole;
  if (q && !whole) { q.r = RP; q.cx = -(R0 + RP + GAP); q.cy = 0; b.x0 = q.cx - RP; }
  // Everyone beside the direct line goes in lists on the open side, level names all reading left to right: descendants level with the centre, brothers and sisters
  // above them, then the first parent's brothers and sisters; the other parent's go below. Each step left is one generation down, and a bracket joins children to
  // their own parent. Each list is tied back to the person it belongs to by its own lane.
  b.home = b.x0; const links = [], heads = [], H = 22, STEP = 25, PAIR = 28, HEAD = 22, FAMILY = 13;
  // With nobody at the center, the starting person joins their brothers and sisters in one list, and their descendants follow a column further out.
  const desc = model.groups.filter(g => g.group === 'desc').flatMap(g => g.items), listed = whole ? [r0, q, ...model.side].filter(Boolean) : model.side;
  const groups = whole ? [{ group: 'whole', host: r0, items: [r0, ...model.groups.filter(g => g.group === 'sib').flatMap(g => g.items)].sort((a, b) => a.year - b.year) }, ...model.groups.filter(g => g.group === 'aunt')] : model.groups;
  const level = n => n === r0 || n === q ? 0 : n.level + (whole && n.side === 'desc' ? 1 : 0), mateOf = n => n === r0 ? q : n.mate, kidsOf = n => n === r0 ? desc : n.sideKids;
  model.nodes.forEach(n => { n.pill = false; }); listed.forEach(n => { n.pill = true; }); if (whole) r0.ri = r0.ro = 0;
  const kinds = ['whole', 'desc', 'sib', 'aunt'].filter(k => groups.some(g => g.group === k)), X = b.x0 - 16 - 14 - 10 * Math.max(0, kinds.length - 1);
  const wide = []; listed.forEach(n => { n.w = 36 + n.nameW; n.h = H; wide[level(n)] = Math.max(wide[level(n)] || 0, n.w); });
  const col = [X]; wide.forEach((w, i) => { col[i + 1] = col[i] - w - 30; });
  const own = n => STEP + (mateOf(n) ? PAIR : 0), stack = (ns, gap) => ns.reduce((t, n) => t + tall(n) + gap, -gap), tall = n => Math.max(own(n), kidsOf(n).length ? stack(kidsOf(n), 0) : 0);
  const kin = items => { const men = items.every(a => a.p.sex === 'm'), women = items.every(a => a.p.sex === 'f'), s = items.length > 1 ? 's' : ''; return men ? 'brother' + s : women ? 'sister' + s : items.length > 1 ? 'brothers and sisters' : 'sibling'; };
  const title = g => g.group === 'desc' || g.group === 'whole' ? (g.items.length > 1 ? 'Children' : ({ m: 'Son', f: 'Daughter' })[g.items[0].p.sex] || 'Child') : (g.group === 'aunt' ? poss(firstName(g.host.p)) + ' ' : '') + kin(g.items) + (g.family ? ' \u00b7 ' + g.items[0].branchLabel : '');
  const below = { desc: 'Grandchildren', sib: 'Their children', aunt: whole ? 'Their children' : 'Cousins', whole: 'Grandchildren' }, headW = t => width(t.toUpperCase(), FONT.g) * 1.05;
  const DROP = 74, join = -(R0 + GAP / 2); if (q && !whole) links.push({ n: q, d: `M${f1(-(R0 + GAP + 2))} 0H${f1(-R0 + 2)}` });
  let upper = -16, lower = 16;
  groups.forEach(g => {
    const T = stack(g.items, FAMILY) + HEAD, lane = X + 14 + 10 * kinds.indexOf(g.group), par = g.host; let y;
    if (g.group === 'whole') { y = -(T - HEAD) / 2 - HEAD; upper = Math.min(upper, y - 14); lower = Math.max(lower, y + T + 14); }
    else if (g.group === 'desc') { y = g.both ? DROP - HEAD - (T - HEAD) / 2 + (g.items.length === 1 && g.items[0].mate ? PAIR / 2 : 0) : -T / 2; upper = Math.min(upper, y - 14); lower = y + T + 14; }
    else if (g.group === 'sib' || g.up) { if (g.group === 'aunt') upper = Math.min(upper, -98); y = upper - T; upper = y - 14; }
    else { lower = Math.max(lower, 98 - HEAD); y = lower; lower = y + T + 14; }
    const t0 = title(g); heads.push({ x: X, y: y + 13, text: t0 }); if (g.items.some(a => kidsOf(a).length) && X - headW(t0) - 18 > col[1]) heads.push({ x: col[1], y: y + 13, text: below[g.group] });
    b.y0 = Math.min(b.y0, y); b.x0 = Math.min(b.x0, X - headW(t0)); y += HEAD;
    const put = (n, right, at) => { n.x = right - n.w; n.y = at; n.cx = n.x + n.w / 2; n.cy = at; b.x0 = Math.min(b.x0, n.x); b.y0 = Math.min(b.y0, at - H); b.y1 = Math.max(b.y1, at + H); };
    const place = (n, top) => {
      const mate = mateOf(n), kids = kidsOf(n), right = col[level(n)], mid = top + tall(n) / 2, tie = right - 20; put(n, right, mate ? mid - PAIR / 2 : mid);
      if (mate) { put(mate, right, mid + PAIR / 2); links.push({ n: mate, d: `M${f1(tie)} ${f1(n.y + H / 2)}V${f1(mate.y - H / 2)}` }); }
      if (!kids.length) return;
      let at = top + (tall(n) - stack(kids, 0)) / 2; kids.forEach(k => { place(k, at); at += tall(k); });
      links.push(...trunk(kids.map(k => ({ n: k, x: k.x + k.w, y: k.y })), col[level(n) + 1] + 13, mate ? tie : n.x, mid));
    };
    g.items.forEach(a => { place(a, y); y += tall(a) + FAMILY; });
    if (g.both) { // along under the partner's circle, then up to the point between the two
      const ex = f1(join - 10); links.push(...trunk(g.items.map(a => ({ n: a, x: X, y: a.y })), lane, ex, DROP).map(l => l.d.endsWith('H' + ex) ? { ...l, d: l.d + `Q${f1(join)} ${DROP} ${f1(join)} ${DROP - 10}V0` } : l)); return;
    }
    const ty = g.group === 'desc' || g.group === 'whole' ? 0 : g.group === 'sib' ? -70 : (g.up ? -92 : 92), ex = g.group === 'desc' || g.group === 'whole' ? b.home : g.group === 'sib' ? -Math.sqrt(R0 * R0 - 4900) : Math.cos(g.up ? par.a0 : par.a1) * 92;
    links.push(...trunk(g.items.map(a => ({ n: a, x: X, y: a.y })), lane, ex, ty));
  });
  model.nodes.forEach(n => { if (!n.depth) return; for (let i = 0; i <= 8; i++) { const a = n.a0 + (n.a1 - n.a0) * i / 8, x = Math.cos(a) * n.ro, y = Math.sin(a) * n.ro; b.x0 = Math.min(b.x0, x); b.x1 = Math.max(b.x1, x); b.y0 = Math.min(b.y0, y); b.y1 = Math.max(b.y1, y); } });
  return { links, spans: [], rings, heads, listRight: X, bounds: b };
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
  const LAYOUTS = { fan: layoutFan, tree: layoutTree, timeline: layoutTimeline, map: layoutFan }; // the map lies over a hidden fan
  const chartCfg = Object.assign({ layout: 'fan', layouts: [{ id: 'fan', label: 'Fan' }, { id: 'tree', label: 'Tree' }, { id: 'timeline', label: 'Timeline' }] }, cfg.chart || {});
  chartCfg.layouts = chartCfg.layouts.filter(o => LAYOUTS[o.id]);
  const K = kinship(cfg), places = cfg.places || {}; let rootFirst = '', rootLast = '';
  document.title = cfg.title || document.title;
  $('title').textContent = cfg.title || 'Family tree';
  $('dedication').textContent = cfg.dedication || '';
  $('gen-less').append(icon('minus')); $('gen-more').append(icon('plus')); $('z-out').append(icon('minus')); $('z-in').append(icon('plus'));

  // The chart is of a family, with nobody at its center, until someone asks for the tree of one person. ALL is the family everyone belongs to.
  const FAMS = new Map(familiesOf(K, cfg.root).map(f => [f.id, f])), ALL = ([...FAMS.values()].find(f => f.root === cfg.root) || { id: cfg.root }).id;
  const build = (id, mode, gens) => { const f = FAMS.get(id), m = f ? buildModel(cfg, K, f.root, mode, gens, f.set) : buildModel(cfg, K, id, mode, gens); m.whole = !!f; if (f) evenOut(m); return m; };
  FAMS.forEach(f => { f.size = build(f.id, 'both', 99).nodes.length; });
  const famOpts = cfg.families && cfg.families.options && cfg.families.toggle !== false ? cfg.families.options : null; // with "toggle": false, both sets always show
  let full, branches;
  // Everything that depends on who the chart starts from: the branches and their colours, how many generations there are, and whether the family toggle has anything to do.
  function start(id) {
    full = build(id, 'both', 99); rootFirst = firstName(full.root.p); rootLast = full.whole ? FAMS.get(id).name : surname(full.root.p.name);
    branches = []; full.nodes.forEach(n => { if (n.branch && !branches.some(b => b.key === n.branch)) branches.push({ key: n.branch, label: n.branchLabel }); });
    branches.forEach((b, i) => { b.color = HUES[i] || NEUTRAL; b.strength = HUES[i] ? 0.5 : 0.36; b.tint = mix(b.color, b.strength * 0.8); b.soft = mix(b.color, 0.6); });
  }
  start(ALL); const home = full, homeBranches = branches;
  const branchOf = n => branches.find(b => b.key === n.branch);
  const colorOf = n => (branchOf(n) || {}).color || ROOT_INK, softOf = n => (branchOf(n) || {}).soft || '#cfc8b5';
  // A branch is strongest next to the centre and fades to paper with each generation back, like ink thinning with age.
  const tintOf = n => { const b = branchOf(n); if (!b) return PAPER; const u = state.maxGens > 2 ? (n.depth - 2) / (state.maxGens - 2) : 0; return mix(b.color, b.strength * (1 - 0.64 * Math.pow(u, 0.8))); };
  const genYears = (m, d) => { const ys = m.nodes.filter(n => n.depth === d && !n.est && n.year).map(n => n.year); if (!ys.length) return ''; const a = Math.min(...ys), z = Math.max(...ys); return a === z ? 'born ' + a : 'born ' + a + '\u2013' + z; };

  const state = { mode: 'both', layout: LAYOUTS[chartCfg.layout] ? chartCfg.layout : chartCfg.layouts[0].id, root: ALL, gens: full.depth, maxGens: full.depth, model: null, geo: null, sel: null };
  if (famOpts) { state.mode = cfg.families.default || famOpts[0].id; const s = store.get('tree-family'); if (s && famOpts.some(o => o.id === s)) state.mode = s; }
  { const s = store.get('tree-view'); if (s && chartCfg.layouts.some(o => o.id === s)) state.layout = s; }

  const chart = $('chart'), world = $('world'), linksG = $('links'), nodesG = $('nodes'), guidesG = $('guides'), tip = $('tip');
  const view = { k: 1, tx: 0, ty: 0 };
  const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
  let pending = false, animToken = 0;
  const invalidate = () => { if (!pending) { pending = true; requestAnimationFrame(draw); } };

  /* ---- model, then marks ---- */
  function rebuild(home, intro) {
    const keep = state.sel && state.sel.id;
    const model = state.model = build(state.root, state.mode, state.gens);
    const many = (n, one, more) => n + ' ' + (n === 1 ? one : more);
    $('stats').textContent = (model.whole ? [many(model.nodes.length, 'person', 'people'), many(model.depth + 1, 'generation', 'generations'), model.earliest ? 'earliest ' + model.earliest : null] : [model.ancestors || model.root.p.id === cfg.root ? many(model.ancestors, 'ancestor', 'ancestors') : null, state.root !== cfg.root && model.descendants.length ? many(model.descendants.length, 'descendant', 'descendants') : null, model.depth && (state.root === cfg.root || !model.descendants.length) ? (model.depth + 1) + ' generations' : null, model.earliest && model.depth ? 'earliest ' + model.earliest : null]).filter(Boolean).join(' \u00b7 ') || 'No parents recorded yet';
    $('gen-val').textContent = state.gens; $('gen-less').disabled = state.gens <= 1; $('gen-more').disabled = state.gens >= state.maxGens;
    state.sel = keep ? model.nodes.find(n => n.id === keep) || null : null;
    render(home, intro); buildPeople(); renderPerson();
  }
  // Redraw the whole chart as someone else's: their ancestors in the fan, with their own partner, descendants, brothers and sisters, aunts, uncles and cousins beside it.
  function centreOn(id, keepHash) {
    if (!FAMS.has(id) && !K.byId.has(id)) return;
    if (id !== state.root) {
      state.root = id; start(id); state.maxGens = Math.max(1, full.depth); state.gens = state.maxGens; state.sel = null; tip.hidden = true;
      if (!keepHash) try { history.pushState(null, '', id === ALL ? location.pathname + location.search : '#' + encodeURIComponent(id)); } catch (e) { /* the link is a convenience */ }
      rebuild(true, true);
    } else { select(null); glide(homeView(), 420); }
    centreUi();
  }
  function centreUi() {
    const away = state.root !== ALL; $('centre-name').textContent = full.whole ? rootLast : full.root.p.name; $('centre-cap').textContent = full.whole ? 'Family' : 'Tree of';
    if (!famOpts) return;
    const both = full.nodes.find(n => n.setLabel); $('families').hidden = !both && !full.groups.some(g => g.family);
    $('families-label').textContent = !away || !both ? cfg.families.label || 'Family' : poss(firstName(both.child.p)) + ' parents'; $('families').setAttribute('aria-label', $('families-label').textContent);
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
    showMap(); const m = state.model, kind = state.layout === 'map' ? 'fan' : state.layout, geo = state.geo = LAYOUTS[kind](m);
    chart.dataset.kind = kind;
    linksG.textContent = ''; nodesG.textContent = '';
    if (kind === 'fan') geo.rings.forEach(r => linksG.append(S('path', { d: `M${polar(r.ro, FAN_START)}A${f1(r.ro)} ${f1(r.ro)} 0 0 1 ${polar(r.ro, FAN_START + FAN_SPAN)}` }, 'ring')));
    geo.spans.forEach(s => {
      s.el = S('path', { d: s.d, stroke: softOf(s.n) }, 'span'); s.cap = S('circle', { cx: f1(s.x), cy: f1(s.y), r: 3, fill: softOf(s.n) }, 'cap');
      if (!s.short) linksG.append(s.el, s.cap);
    });
    geo.links.forEach(l => { if (!l.ghost) linksG.append(S('path', { d: l.d }, 'case')); });
    geo.links.forEach(l => { l.el = S('path', { d: l.d }, 'link' + (l.n.trunk && kind === 'tree' ? ' trunk' : '') + (l.n.p.link === 'lead' ? ' lead' : '') + (l.ghost ? ' ghost' : '')); linksG.append(l.el); });
    const colYears = d => { const ys = m.nodes.filter(n => Math.abs(n.x - d * geo.PITCH) < 1 && !n.est && n.year).map(n => n.year), a = Math.min(...ys), z = Math.max(...ys); return (ys.length ? 'born ' + a + (a === z ? '' : '\u2013' + z) : 'dates not known').toUpperCase(); };
    if (kind === 'tree') for (let d = 0; d <= m.depth; d++) {
      const g = S('g', { transform: `translate(${f1(d * geo.PITCH)} ${f1(geo.bounds.y0)})` }, 'colhead'), yrs = d && !m.whole ? genYears(m, d) : '';
      g.append(S('text', { x: 1, y: 11 }, 'axis', m.whole ? colYears(d) : d > 1 ? genShort(d) : d ? (m.groups.some(g => g.group === 'aunt') ? 'PARENTS, AUNTS, UNCLES' : genShort(d)) : [rootFirst, m.groups.some(g => g.group === 'sib') ? 'siblings' : null, m.side.some(n => n.side === 'aunt' && n.level === 1) ? 'cousins' : null].filter(Boolean).join(', ').toUpperCase()), S('line', { x1: 0, y1: 20, x2: f1(geo.W), y2: 20 }, 'rule'));
      if (yrs) g.append(S('text', { x: f1(geo.W - 1), y: 11, 'text-anchor': 'end' }, 'axis dim', yrs));
      nodesG.append(g);
    }
    if (kind === 'tree') for (let d = 1; -d * geo.PITCH >= geo.bounds.x0 - 1; d++) {
      const own = m.side.some(n => n.side === 'desc' && n.level === d - 1), other = m.side.some(n => (n.side === 'sib' && n.level === d) || (n.side === 'aunt' && n.level === d + 1));
      const text = own ? greats(d, 'children') + (other && d === 1 ? ', nieces, nephews' : '') : d === 1 ? 'nieces, nephews' : 'later generations';
      const g = S('g', { transform: `translate(${f1(-d * geo.PITCH)} ${f1(geo.bounds.y0)})` }, 'colhead'); g.append(S('text', { x: 1, y: 11 }, 'axis', m.whole ? colYears(-d) : text.toUpperCase()), S('line', { x1: 0, y1: 20, x2: f1(geo.W), y2: 20 }, 'rule')); nodesG.append(g);
    }
    (geo.heads || []).forEach(h => nodesG.append(S('text', { x: f1(h.x - 4), y: f1(h.y), 'text-anchor': 'end' }, 'axis listhead', h.text.toUpperCase())));
    const defs = S('defs'), hatch = S('pattern', { id: 'hatch', width: 6, height: 6, patternUnits: 'userSpaceOnUse', patternTransform: 'rotate(45)' });
    hatch.append(S('line', { x1: 0, y1: 0, x2: 0, y2: 6, stroke: ROOT_INK, 'stroke-opacity': 0.2, 'stroke-width': 1.3 })); defs.append(hatch); nodesG.append(defs);
    geo.hub = null;
    if (kind === 'fan' && m.whole) {
      const words = FAMS.get(state.root).words || [rootLast, 'family'], hub = geo.hub = S('g', null, 'n hub'); hub.append(S('circle', { r: R0 - 0.7, fill: PAPER }, 'wedge'), S('circle', { r: R0 - 7 }, 'core'));
      words.forEach((t, j) => hub.append(S('text', { 'text-anchor': 'middle', y: f1(5.5 + (j - 0.5) * 19) }, 'wl root', t))); nodesG.append(hub);
    }
    m.nodes.forEach((n, i) => {
      const lead = n.p.link === 'lead'; let g;
      if (kind === 'fan') {
        g = S('g', null, n.pill ? 'n card' : 'n');
        if (n.pill) {
          n.shape = S('rect', { x: f1(n.x), y: f1(n.y - n.h / 2), width: f1(n.w), height: n.h, rx: n.h / 2 }, 'bg');
          g.append(n.shape, marker(n, n.x + 14, n.y, 8), S('text', { x: f1(n.x + 25), y: f1(n.y + 4.5) }, n === m.root || (n.level === 0 && !n.isMate && !(m.whole && n.side === 'desc')) ? 'wl aunt' : 'wl', n.p.name));
        } else if (n.kin) {
          const lines = width(n.p.name, FONT.root) > 2 * n.r - 30 ? n.split : [n.p.name], T = lines.length;
          n.shape = S('circle', { cx: f1(n.cx), cy: f1(n.cy), r: n.r - 0.7, fill: PAPER }, 'wedge'); g.append(n.shape, S('circle', { cx: f1(n.cx), cy: f1(n.cy), r: n.r - 6 }, 'core'));
          lines.forEach((t, j) => g.append(S('text', { 'text-anchor': 'middle', x: f1(n.cx), y: f1(n.cy + 5 + (j - (T - 1) / 2) * 16) }, 'wl kin', t)));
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
        const slim = n.h < CARD_H, small = (slim ? [n.sub] : [n.p.tagline, n.sub]).filter(Boolean), y0 = (n.h - 12 - small.length * 15) / 2 + 12;
        const fs = slim ? 30 : 40, tx = slim ? 52 : 62;
        g.append(face(n, defs, i, 11, (n.h - fs) / 2, fs), S('text', { x: tx, y: f1(y0) }, 'nm', n.p.name));
        small.forEach((t, j) => g.append(S('text', { x: tx, y: f1(y0 + 16 + j * 15) }, j || !n.p.tagline || slim ? 'sb' : 'sb tag', t)));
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
    if (state.layout === 'map') return fitView();
    const fit = fitView(), root = state.model.root, W = innerWidth, H = innerHeight, p = insets();
    if (fit.k >= 0.7) return fit;
    const k = W <= 820 ? 0.7 : 0.9, cy = p.top + (H - p.top - p.bottom) / 2;
    if (state.layout === 'fan') {
      if (state.model.whole) return fit;
      // on a wide screen the lists beside the centre are sized to fit between the title and the bottom controls
      const list = state.model.side, lo = Math.min(0, ...list.map(n => n.y - 40)), hi = Math.max(0, ...list.map(n => n.y + 14)), room = H - p.top - p.bottom;
      const k = W <= 820 ? 0.62 : clamp(Math.min(room / (hi - lo || 1), (W * 0.5 - 24) / -state.geo.bounds.x0), 0.6, 0.8), mid = p.top + room / 2, ty = W <= 820 ? mid : room >= (hi - lo) * k - 1 ? clamp(mid, p.top - lo * k, H - p.bottom - hi * k) : p.top - lo * k;
      return { k, tx: Math.max(Math.min(-(W <= 820 ? state.geo.bounds.home : state.geo.bounds.x0) * k + 24, W * (W <= 820 ? 1 : 0.5)), W * 0.14), ty };
    }
    if (state.layout === 'tree') return { k, tx: p.side + 8 - (W <= 820 ? root.x : Math.max(state.geo.bounds.x0, -state.geo.PITCH)) * k, ty: cy - root.y * k };
    const tx = W - p.side - 20 - state.geo.bounds.x1 * k; return { k, tx: root.x * k + tx < p.side + 20 ? W * 0.3 - root.x * k : tx, ty: cy - root.y * k };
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
    if (state.layout === 'map') return;
    const W = innerWidth, H = innerHeight, p = insets(), panel = W > 820 ? 380 : 0, sx = n.cx * view.k + view.tx, sy = n.cy * view.k + view.ty;
    const lowest = W > 820 ? H - p.bottom : H * 0.5, readable = view.k >= 0.6;
    if (!force && readable && sx > 90 && sx < W - panel - 90 && sy > p.top + 20 && sy < lowest - 20) return;
    const k = readable ? view.k : 0.95;
    glide({ k, tx: (W - panel) / 2 - n.cx * k, ty: (p.top + lowest) / 2 - n.cy * k }, 420);
  }

  /* ---- draw: one transform for the whole chart; text drops out when it would be too small to read ---- */
  function draw() {
    pending = false; if (state.layout === 'map') return;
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
      const sideTop = Math.min(0, ...m.side.map(n => n.y - n.h)), crowded = m.side.length && -state.geo.listRight * k < 165, box = document.querySelector('header').getBoundingClientRect();
      state.geo.rings.forEach(r => {
        const h = (r.ro - r.ri) * k; if (h < 13) return;
        const rm = (r.ri + r.ro) / 2, x = tx + c * rm * k, y = ty + s * rm * k; if (crowded && y > ty + sideTop * k - 18) return;
        const years = genYears(m, r.d), name = m.whole ? years.toUpperCase() : genShort(r.d), yrs = h >= 27 && !m.whole ? years : '', wide = Math.max(width(name, FONT.g) * 1.12, yrs ? width(yrs, FONT.g) * 1.05 : 0);
        if (!name) return;
        if (y - 14 < box.bottom && x - 19 - wide < box.right + 4) return; // it would be cut off behind the title
        guidesG.append(S('line', { x1: f1(x - 5), y1: f1(y), x2: f1(x - 13), y2: f1(y) }, 'tick'), S('text', { x: f1(x - 19), y: f1(y + (yrs ? -1.5 : 3.5)), 'text-anchor': 'end' }, 'axis', name));
        if (yrs) guidesG.append(S('text', { x: f1(x - 19), y: f1(y + 11), 'text-anchor': 'end' }, 'axis dim', yrs));
      });
    }
    if (state.layout === 'fan' && k < 0.44 && m.side.length) {
      const ks = new Set(m.groups.map(g => g.group)), text = ks.size > 1 || m.whole ? 'Close family' : ks.has('desc') ? 'Descendants' : ks.has('sib') ? 'Brothers and sisters' : 'Aunts, uncles and cousins', w = width(text, FONT.g) + 22, right = Math.max(...m.side.map(n => n.x + n.w)), low = Math.max(...m.side.map(n => n.y + n.h / 2));
      const g = S('g', { transform: `translate(${f1(clamp(tx + right * k - w, 6, W - w - 6))} ${f1(ty + low * k + 10)})` }); g.append(S('rect', { width: f1(w), height: 24, rx: 12 }, 'band'), S('text', { x: 11, y: 16 }, 'gtext', text)); guidesG.append(g);
    }
    if (state.layout === 'fan' && k < 0.62) {
      // from far away the names are gone, so the family at the center is named at a size that stays readable, and each branch where it ends
      if (m.whole && k < 0.44) { const size = Math.min(13, 13 * (2 * (R0 - 9) * k) / width(rootLast, '600 13px ' + SERIF)); if (size >= 8) { const t = S('text', { x: f1(tx), y: f1(ty + size * 0.33), 'text-anchor': 'middle' }, null, rootLast); t.style.cssText = `font:600 ${f1(size)}px ${SERIF};fill:${ROOT_INK}`; guidesG.append(t); } }
      const spots = [];
      branches.forEach(b => {
        const ns = m.nodes.filter(n => n.branch === b.key); if (!ns.length) return;
        const head = ns.find(n => n.depth === 2), ro = Math.max(...ns.filter(n => Math.abs(n.am - head.am) < 0.5 || n === head).map(n => n.ro)), years = ns.filter(n => !n.est && n.year).map(n => n.year);
        const label = b.label + (years.length ? ' \u00b7 back to ' + Math.min(...years) : ''), w = width(label, FONT.g) + 34, c = Math.cos(head.am), s = Math.sin(head.am);
        const x = clamp(tx + c * (ro * k + 12) + (c < -0.3 ? -w : c > 0.3 ? 0 : -w / 2), 6, W - w - 6), ins = insets(), y0 = clamp(ty + s * (ro * k + 12) + (s < -0.3 ? -24 : s > 0.3 ? 0 : -12), ins.top + 4, H - ins.bottom - 28);
        const free = v => v >= ins.top && v <= H - ins.bottom - 24 && !spots.some(q => x < q.x + q.w + 4 && q.x < x + w + 4 && Math.abs(v - q.y) < 27), y = [0, -28, 28, -56, 56, -84, 84].map(o => y0 + o).find(free) || y0; spots.push({ x, y, w });
        const g = S('g', { transform: `translate(${f1(x)} ${f1(y)})` });
        g.append(S('rect', { width: f1(w), height: 24, rx: 12 }, 'band'), S('rect', { x: 9, y: 8, width: 8, height: 8, rx: 2, fill: b.color }), S('text', { x: 22, y: 16 }, 'gtext', label)); guidesG.append(g);
      });
    }
  }

  /* ---- selection ---- */
  function paintSelection() {
    const m = state.model, path = new Set(); for (let n = state.sel; n; n = n.child || n.via) {
      path.add(n); // a child's other parent lights up too
      if (n.side && !n.isMate && (n.level > 0 || n.side === 'desc')) { const other = n.via === m.root ? (m.groups.some(g => g.both) ? m.partner : null) : n.via.mate; if (other) path.add(other); }
    }
    if (m.whole && state.sel && !state.sel.child && state.sel.side !== 'aunt') m.root.parents.forEach(q => path.add(q)); // nobody at the center: a child's line runs to both parents
    if (state.geo.hub) state.geo.hub.classList.toggle('on', path.has(m.root));
    const aside = m.whole && [...path].some(n => n.side === 'sib'); if (aside) path.delete(m.root); // and does not pass through their brother or sister
    chart.classList.toggle('focus', !!state.sel);
    m.nodes.forEach(n => { n.g.classList.toggle('sel', n === state.sel); n.g.classList.toggle('on', path.has(n) && n !== state.sel); });
    state.geo.links.forEach(l => { const on = path.has(l.n) && !(aside && l.n.child === m.root); l.el.classList.toggle('on', on); if (on) linksG.append(l.el); });
    state.geo.spans.forEach(s => { s.el.classList.toggle('on', path.has(s.n)); s.cap.classList.toggle('on', path.has(s.n)); });
    if (state.layout === 'fan') { path.forEach(n => nodesG.append(n.g)); if (state.sel) nodesG.append(state.sel.g); }
    invalidate();
  }
  function select(n, quiet) { state.sel = n; paintSelection(); renderPerson(); if (mapView && state.layout === 'map') mapView.select(n && n.id, !!n); if (n && !quiet) reveal(n, false); }
  function chip(text, cls, color) { const c = el('span', 'chip' + (cls ? ' ' + cls : '')); if (color) { const i = el('i'); i.style.background = color; c.append(i); } c.append(text); return c; }
  function closer(label, fn) { const x = el('button', 'x'); x.type = 'button'; x.setAttribute('aria-label', label); x.append(icon('close')); x.onclick = fn; return x; }
  // Where to send changes, in plain text. The address is put together here so that it is not lying in the file for spam robots.
  const keeper = cfg.edits && cfg.edits.mailbox ? cfg.edits.mailbox + '@' + cfg.edits.at : '';
  function suggest(ask) { const t = el('p', 'suggest', ask + ' Email '); t.append(el('b', '', keeper)); return t; }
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
      cap.append(el('b', '', [p.name, ph.date].filter(Boolean).join(' \u00b7 '))); if (ph.caption) cap.append(el('span', '', ph.caption)); if (ph.unconfirmed) { cap.append(el('em', '', 'Not yet confirmed. ' + ph.unconfirmed)); if (keeper) cap.append(suggest('Know the answer?')); } if (ph.credit) cap.append(el('small', '', ph.credit));
      fig.append(im, cap); lb.append(closer('Close photo', () => lb.close()));
      if (shots.length > 1) { const pv = el('button', 'nav prev', '\u2039'), nx = el('button', 'nav next', '\u203a'); pv.type = nx.type = 'button'; pv.setAttribute('aria-label', 'Previous photo'); nx.setAttribute('aria-label', 'Next photo'); pv.onclick = () => lb.step(-1); nx.onclick = () => lb.step(1); lb.append(pv, nx); cap.append(el('small', 'count', (i + 1) + ' of ' + shots.length)); }
      lb.append(fig);
    }
    show(i); lb.hidden = false; lb.focus();
  }
  // A woman is on the chart under one name; the card gives the other. Ancestors go by the name they were born with, living people by the one they use.
  const husbands = new Map(); cfg.people.forEach(p => { (p.parentSets || [p]).forEach(s => { if (s.mother && s.father) husbands.set(s.mother, s.father); }); if (p.partner && p.sex === 'm') husbands.set(p.partner, p.id); });
  function otherName(p) {
    if (p.sex !== 'f') return ''; const h = K.byId.get(husbands.get(p.id)), own = surname(p.name), wed = p.married || (!p.living && h ? surname(h.name) : '');
    if (p.maiden === 'unknown') return 'Married name' + (p.married ? 's ' + p.married : '') + '. Maiden name not known';
    return p.maiden ? 'Born ' + firstName(p) + ' ' + p.maiden : wed && wed !== own ? 'Married name ' + wed : '';
  }

  /* ---- the map: its code and coastlines load the first time a card or the map needs them ---- */
  let mapCode = null, pinned = null, mapView = null, mapWait = null;
  const maps = () => mapCode || (mapCode = import('./map.js').catch(e => { console.warn('The map did not load', e); mapCode = null; throw e; }));
  const MAP_HUES = ['#79b4f2', '#f58e63', '#6fd3a6'];
  function mapData() {
    // an aunt, uncle or cousin with no line of their own takes the line of the parent they are related through, and of that parent's father
    const lineOf = n => { let t = n; if (n.side && n.side !== 'desc') while (!branchOf(t) && t.via) t = t.via; if (n.side && n.side !== 'desc' && t.depth === 1 && !branchOf(t)) t = t.parents.find(q => q.role === 'father') || t; return branchOf(t); };
    const raisedBy = id => { const l = K.sets(id), s = l.find(s => s.family === 'adoptive') || l[0]; return s ? [s.mother, s.father].filter(Boolean) : []; };
    const seen = new Set(), hue = b => MAP_HUES[HUES.indexOf(b.color)] || '#ffc94d';
    return { people: full.nodes.filter(n => !seen.has(n.id) && seen.add(n.id)).map(n => { const b = lineOf(n), y = parseYears(n.p.years); const stops = journeyOf(n, places); return { id: n.id, name: n.p.name, years: n.p.years, told: stops.some(s => s.at), living: n.p.living, birth: y.year, born: K.about(n.id), death: y.death, mates: K.mates(n.id), parents: raisedBy(n.id), group: b ? b.key : '', color: b ? hue(b) : '#f3eee1', stops }; }),
      counties: new Map(Object.entries(cfg.counties || {}).flatMap(([k, l]) => l.map(p => [p, k]))),
      groups: [{ key: '', label: full.whole ? rootLast : 'Closest family', color: '#f3eee1' }, ...branches.map(b => ({ key: b.key, label: b.label, color: hue(b) }))] };
  }
  // One person's life story, for the map page. Null when no place in it is known.
  function storyOf(id) {
    const n = full.nodes.find(n => n.id === id) || state.model.nodes.find(n => n.id === id); if (!n) return null;
    const stops = journeyOf(n, places).filter(s => s.at || !s.place), shots = photosOf(n.p); return stops.some(s => s.at) ? { person: n.p, stops, shots, yearOf: photoYear, enlarge: i => lightbox(n.p, shots, i) } : null;
  }
  let telling = null;
  function tellLife(id) { // "View Life Story" on a card opens it on the map page
    telling = id; select(null); if (state.layout !== 'map') $('layouts').children[chartCfg.layouts.findIndex(o => o.id === 'map')].click();
    if (mapView) { telling = null; mapView.tell(id); }
  }
  function pick(id) { // the map shows every generation, so someone may be on it whom the chart is not showing
    if (!state.model.nodes.some(n => n.id === id)) { state.gens = state.maxGens; rebuild(true); }
    select(state.model.nodes.find(n => n.id === id) || null);
  }
  let opening = true; // the map opens on everyone, this year, however it was left
  function showMap() {
    const host = $('map'), on = state.layout === 'map'; document.body.dataset.view = state.layout; host.hidden = !on; $('btn-key').parentElement.hidden = on;
    if (!on) { opening = true; if (mapView) mapView.halt(); return; }
    toggle('key', false); if (mapView) { if (mapView.root !== full) { mapView.root = full; mapView.show(mapData()); } if (opening) { opening = false; mapView.today(); mapView.select(state.sel && state.sel.id, !!state.sel, true); } else mapView.select(state.sel && state.sel.id, !!state.sel); return; }
    if (mapWait) return; host.textContent = ''; host.append(mapWait = el('p', 'wait', 'Drawing the globe\u2026'));
    maps().then(m => { host.textContent = ''; mapView = m.familyMap(host, { pick, clear: () => { if (state.sel) select(null); }, story: storyOf }); if (state.layout === 'map') showMap(); if (telling) tellLife(telling); }, () => { mapWait.textContent = 'The map did not load. It needs an internet connection.'; }).finally(() => { mapWait = null; });
  }
  function renderPerson() {
    const box = $('person'), n = state.sel; box.classList.toggle('open', !!n); if (!n) return;
    if (pinned) { pinned.destroy(); pinned = null; }
    box.textContent = ''; const p = n.p;
    const who = el('div', 'who'), head = el('div'), stops = journeyOf(n, places);
    const shots = photosOf(p), cover = coverOf(p);
    if (cover) { const im = el('img'); im.src = cover; im.alt = 'Photo of ' + p.name; who.append(im); }
    head.append(el('p', 'rel', relation(n, rootFirst, state.model.whole)), el('h2', '', p.name)); if (p.years || p.tagline) { const y = el('p', 'yrs', p.years || ''); if (p.tagline) y.append(el('span', '', (p.years ? ' \u00b7 ' : '') + p.tagline)); head.append(y); }
    const other = otherName(p); if (other) head.append(el('p', 'aka', other));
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
    if (n.id !== state.root) { const b = el('button', 'centre', 'See ' + poss(firstName(p)) + ' whole tree'); b.type = 'button'; b.onclick = () => centreOn(n.id); box.append(b); }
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
      box.append(el('h3', '', p.sex === 'm' ? 'His life' : p.sex === 'f' ? 'Her life' : 'Life'));
      const ol = el('ol', 'life'), onMap = stops.filter(s => s.at), go = i => { ol.querySelectorAll('button').forEach((b, k) => b.setAttribute('aria-current', String(k === i))); if (pinned) pinned.go(i, 1300); };
      stops.forEach((s, i) => {
        const li = el('li', i === stops.length - 1 && /died|buried/i.test(s.what || '') ? 'end' : ''), at = onMap.indexOf(s), b = at < 0 ? li : el('button'); if (b !== li) { b.type = 'button'; b.onclick = () => go(at); li.append(b); }
        b.append(el('b', '', s.what || s.place)); const sub = [s.year, s.what && s.place].filter(Boolean).join(' \u00b7 '); if (sub) b.append(el('span', '', sub)); ol.append(li);
      });
      if (onMap.length) {
        const pin = el('div', 'pin'), globe = el('div', 'globe'); pin.append(globe); box.append(pin);
        { const full = el('button', 'full'); full.type = 'button'; full.innerHTML = '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 2.5v15l12-7.5z"/></svg>View Life Story'; full.onclick = () => tellLife(n.id); pin.append(full); }
        maps().then(m => { if (pin.isConnected && state.sel === n) pinned = m.cardGlobe(globe, onMap, i => { go(i); ol.querySelectorAll('button')[i].scrollIntoView({ block: 'nearest', behavior: reduce ? 'auto' : 'smooth' }); }); }).catch(() => pin.remove());
      }
      box.append(ol);
    } else if (p.place) box.append(el('p', 'body', p.place));
    if (p.sources && p.sources.length) { const s = el('p', 'srcs', 'Sources: '); p.sources.forEach((x, i) => { if (i) s.append(', '); s.append(srcLink(x)); }); box.append(s); }
    const chips = el('div', 'chips');
    if (p.living) chips.append(chip('Living'));
    if (p.link) chips.append(chip(p.link === 'lead' ? 'Lead still to check' : 'From a record, book or family account', p.link === 'lead' ? 'lead' : ''));
    if (n.branch) chips.append(chip(n.branchLabel, '', colorOf(n)));
    if (n.trunk) chips.append(chip(rootLast + ' name line'));
    if (chips.children.length) box.append(chips);
    const as = (k, m, f, x) => k.p.sex === 'm' ? m : k.p.sex === 'f' ? f : x;
    const nav = el('div', 'nav'), go = (m, role) => { const b = el('button'); b.type = 'button'; b.append(el('span', '', m.p.name), el('small', '', role)); b.onclick = () => select(m); nav.append(b); };
    n.parents.forEach(m => go(m, (m.setLabel ? m.setLabel + ' ' : '') + m.role));
    if (n.child) go(n.child, n.child.depth === 0 || state.model.whole ? as(n.child, 'son', 'daughter', 'child') : 'child, toward ' + rootFirst);
    if (n.via) go(n.via, n.isMate || n.kin ? as(n.via, 'husband', 'wife', 'partner') : n.level === 0 && n.side !== 'desc' ? as(n.via, 'brother', 'sister', 'sibling') : as(n.via, 'father', 'mother', 'parent'));
    if (n.mate) go(n.mate, as(n.mate, 'husband', 'wife', 'partner'));
    if (n.depth === 0 && !n.side && !n.kin) { if (state.model.partner) go(state.model.partner, as(state.model.partner, 'husband', 'wife', 'partner')); state.model.groups.filter(g => g.group === 'desc').forEach(g => g.items.forEach(k => go(k, as(k, 'son', 'daughter', 'child')))); }
    (n.sideKids || []).forEach(k => go(k, as(k, 'son', 'daughter', 'child')));
    if (nav.children.length) box.append(nav);
    if (keeper) box.append(suggest('Something to add or fix?'));
    box.scrollTop = 0;
  }
  function nodeAt(sx, sy) {
    const x = (sx - view.tx) / view.k, y = (sy - view.ty) / view.k, pad = 5 / view.k, ns = state.model.nodes;
    if (state.layout === 'fan') {
      const beside = ns.find(n => n.pill && x >= n.x - pad / 2 && x <= n.x + n.w + pad / 2 && Math.abs(y - n.y) <= n.h / 2 + 1.5); if (beside) return beside;
      const kin = ns.find(n => n.kin && !n.pill && Math.hypot(x - n.cx, y - n.cy) < n.r); if (kin) return kin;
      const r = Math.hypot(x, y); let a = Math.atan2(y, x); while (a < FAN_START) a += Math.PI * 2;
      return ns.find(n => r >= n.ri && r < n.ro && !n.pill && (n.depth === 0 || (a >= n.a0 && a < n.a1))) || null;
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
    tip.textContent = ''; tip.append(el('b', '', n.p.name), el('span', '', relation(n, rootFirst, state.model.whole)));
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
  $('z-in').onclick = () => state.layout === 'map' ? mapView && mapView.zoom(1.5) : zoomAt(innerWidth / 2, innerHeight / 2, 1.5, 240);
  $('z-out').onclick = () => state.layout === 'map' ? mapView && mapView.zoom(1 / 1.5) : zoomAt(innerWidth / 2, innerHeight / 2, 1 / 1.5, 240);
  // Back to the whole picture: the fan with every generation, nothing selected or open, everyone in view, with the main family at the center.
  $('z-fit').onclick = () => {
    if (state.layout === 'map' && mapView) { select(null); if (state.root !== ALL) centreOn(ALL); mapView.everyone(); return; } // on the map: the whole family on the map
    PANELS.forEach(id => toggle(id, false)); state.sel = null;
    const fan = $('layouts').children[chartCfg.layouts.findIndex(o => o.id === 'fan')], moved = fan && state.layout !== 'fan';
    const away = state.root !== ALL; if (away) centreOn(ALL);
    if (moved) fan.click();
    if (state.gens !== state.maxGens) { state.gens = state.maxGens; rebuild(true); glide(fitView(), 0); } else { select(null); glide(fitView(), moved || away ? 0 : 420); }
  };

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
  const PANELS = ['people', 'sources', 'key'];
  function toggle(id, open) {
    const box = $(id), on = open == null ? !box.classList.contains('open') : open; box.classList.toggle('open', on);
    $('btn-' + id).setAttribute('aria-expanded', String(on));
    if (on) PANELS.filter(p => p !== id && !(id === 'key' && p === 'people') && !(id === 'people' && p === 'key')).forEach(p => toggle(p, false));
  }
  PANELS.forEach(id => { $('btn-' + id).onclick = () => toggle(id); });

  // The directory: everyone in the family by last name. Choosing someone redraws the chart as theirs.
  let dirTerm = '';
  function buildPeople() {
    const list = $('people'), top = list.scrollTop; list.textContent = '';
    const q = el('input'); q.type = 'search'; q.placeholder = 'Find a person'; q.value = dirTerm; q.setAttribute('aria-label', 'Find a person');
    const body = el('div'); list.append(closer('Close the list', () => toggle('people', false)), q, el('p', 'dirhint', 'Choose a family, or anyone in it to see the tree as theirs.'), body);
    const near = [home.root, home.partner, ...home.root.parents].filter(Boolean).map(n => n.p), last = p => surname(p.name).replace(/^[^\p{L}]+/u, '');
    const born = p => parseYears(p.years).year || 9999, all = cfg.people.slice().sort((a, b) => last(a).localeCompare(last(b)) || born(b) % 9999 - born(a) % 9999 || a.name.localeCompare(b.name));
    const row = p => { const li = el('li'), b = el('button'); b.type = 'button'; b.append(el('b', '', p.name), el('span', '', p.years || '')); b.firstChild.style.fontWeight = 400; if (p.id === state.root) { b.classList.add('here'); b.setAttribute('aria-current', 'true'); } b.onclick = () => { toggle('people', false); centreOn(p.id); }; li.append(b); return li; };
    const fill = () => {
      body.textContent = ''; const term = dirTerm = q.value.trim().toLowerCase(), hits = all.filter(p => !term || p.name.toLowerCase().includes(term)), put = (title, ps) => { if (!ps.length) return; const ul = el('ul'); ps.forEach(p => ul.append(row(p))); body.append(el('h3', '', title), ul); };
      put('Families', [...FAMS.values()].filter(f => !term || f.name.toLowerCase().includes(term)).map(f => ({ id: f.id, name: f.name, years: f.size + ' people' })));
      if (!term) put('Closest relatives', near);
      const letters = new Map(); hits.forEach(p => { const k = last(p)[0].toUpperCase(); (letters.get(k) || letters.set(k, []).get(k)).push(p); }); letters.forEach((ps, k) => put(k, ps));
      if (!hits.length) body.append(el('p', '', 'No one by that name in the family.'));
    };
    q.oninput = fill; fill(); list.scrollTop = top;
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
    if (kind === 'tree') item('<path d="M1 8H25" stroke="#1c2018" stroke-width="3"/>', 'Thick line: the ' + surname(full.root.p.name) + ' name');
    if (kind === 'timeline') { item('<path d="M2 8H21" stroke="#7fa6dc" stroke-width="3" stroke-linecap="round"/><circle cx="22" cy="8" r="3" fill="#7fa6dc"/>', 'Line: lifespan, ending at the year of death'); item('<rect x="2.5" y="2.5" width="21" height="11" rx="5.5" fill="#b9b4a6" stroke="#6f7465" stroke-dasharray="3 3"/>', 'Faint: birth year unknown, placed by generation'); }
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
    const near = home.nodes.filter(n => n.depth < 2 && !n.side).map(n => n.p.name.split(' ')[0]), nearLabel = near.length > 1 ? near.slice(0, -1).join(', ') + ' and ' + near[near.length - 1] : near[0] || 'Start of the chart';
    const put = (g, x, n) => { const m = groups.get(g) || groups.set(g, new Map()).get(g), key = (x.doc || '') + '|' + (x.url || '') + '|' + x.label; if (!m.has(key)) m.set(key, { key, x, who: [] }); if (n && !m.get(key).who.some(k => k.id === n.id)) m.get(key).who.push(n); };
    [PAPERS, nearLabel, ...homeBranches.map(b => b.label)].forEach(g => groups.set(g, new Map()));
    home.nodes.forEach(n => (n.p.sources || []).forEach(x => put(x.url ? (n.branchLabel || nearLabel) : PAPERS, x, n)));
    const cited = new Set(); groups.forEach(m => m.forEach(e => { if (e.x.url) cited.add(e.x.url); }));
    ((cfg.about || {}).sources || []).forEach(x => { if (x.group) put(x.group, x, null); else if (!x.url) put(PAPERS, x, null); else if (!cited.has(x.url)) put(GENERAL, x, null); });
    const all = new Set(); groups.forEach(m => m.forEach(e => all.add(e.key)));
    const q = el('input'), body = el('div'); q.type = 'search'; q.placeholder = 'Find a source or a person'; q.setAttribute('aria-label', 'Find a source or a person');
    box.append(closer('Close sources', () => toggle('sources', false)), el('h2', '', 'Sources'), el('p', 'body', all.size + ' records, books and family papers stand behind this chart, listed by family line. Linked ones open where they are kept. Family papers can be read here.'), q, body);
    if (keeper) q.before(suggest('Something to add or fix?'));
    const go = n => { const k = state.model.nodes.find(m => m.id === n.id); toggle('sources', false); if (k) { select(k, true); reveal(k, true); return; } centreOn(ALL); const h = state.model.nodes.find(m => m.id === n.id); if (h) { select(h, true); reveal(h, true); } };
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

  const linked = () => { let id = ''; try { id = decodeURIComponent(location.hash.slice(1)); } catch (e) { /* not one of ours */ } return K.byId.has(id) || FAMS.has(id) ? id : ALL; };
  rebuild(true); centreUi(); if (linked() !== ALL) centreOn(linked(), true);
  const follow = () => { if (linked() !== state.root) centreOn(linked(), true); }; addEventListener('popstate', follow); addEventListener('hashchange', follow);
  addEventListener('resize', () => glide(homeView(), 0));
  // Text is measured to size every mark, so the chart stays hidden until the real fonts are in, then opens ring by ring.
  let shown = false; const show = () => { if (shown) return; shown = true; render(true, true); chart.classList.add('ready'); };
  if (document.fonts && document.fonts.load) Promise.all(Object.values(FONT).map(f => document.fonts.load(f))).then(show, show); setTimeout(show, 1500);
  window.familyChart = { get map() { return mapView; }, get pinned() { return pinned; }, state, view, centreOn, select: who => select(typeof who === 'string' ? state.model.nodes.find(n => n.id === who) || null : who), fit: () => glide(fitView(), 0) };

  /* ---- backdrop: a still image named in the config ---- */
  const bd = cfg.backdrop || {};
  if (bd.image && bd.show !== false) { const im = new Image(); im.onload = () => { $('backdrop').firstElementChild.style.backgroundImage = `url(${bd.image})`; $('backdrop').classList.add('on'); }; im.onerror = () => console.warn('Backdrop skipped: ' + bd.image + ' did not load'); im.src = bd.image; }
}
