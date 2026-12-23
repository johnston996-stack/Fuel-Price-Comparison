{
const $ = (i) => document.getElementById(i);
const COLORS = ['#1f5eff', '#0b7a75', '#8a6100', '#c2410c', '#c0143c'];
// The address says which country: plain is Denmark, ?uk is the United Kingdom.
const UK = new URLSearchParams(location.search).has('uk');
const kr = (n) => (UK ? n.toFixed(1) : n.toFixed(2).replace('.', ','));
const withUnit = (n) => (UK ? `${kr(n)}p` : `${kr(n)} kr`);
const el = (t, x, c) => { const e = document.createElement(t); if (x != null) e.textContent = x; if (c) e.className = c; return e; };
// So "arhus", "århus" and "aarhus" all match, and so do the English names.
const norm = (s) => s.toLowerCase().replace(/å|aa/g, 'a').replace(/ø|oe/g, 'o').replace(/æ/g, 'ae').replace(/copenhagen/g, 'kobenhavn').replace(/elsinore/g, 'helsingor')
  .replace(/\b(denmark|danmark)\b/g, ' ').replace(/[\s,]+/g, ' ').trim();
const TOWNS = UK ? [] : [['København', 55.676, 12.568, 0], ['Aarhus', 56.157, 10.21, 0], ['Odense', 55.396, 10.388, 0], ['Aalborg', 57.048, 9.919, 0], ['Esbjerg', 55.467, 8.452, 0], ['Rønne', 55.101, 14.706, 0],
  ['Randers', 56.46, 10.036, 8], ['Kolding', 55.49, 9.472, 8], ['Horsens', 55.861, 9.85, 8], ['Vejle', 55.709, 9.536, 9], ['Roskilde', 55.641, 12.08, 8], ['Herning', 56.139, 8.974, 8], ['Silkeborg', 56.17, 9.545, 8], ['Næstved', 55.23, 11.761, 8], ['Viborg', 56.453, 9.402, 8], ['Sønderborg', 54.914, 9.792, 8], ['Hjørring', 57.464, 9.982, 8], ['Helsingør', 56.036, 12.614, 8], ['Svendborg', 55.06, 10.607, 8], ['Nykøbing F', 54.769, 11.874, 8], ['Skagen', 57.721, 10.584, 8], ['Thisted', 56.955, 8.694, 8], ['Slagelse', 55.403, 11.355, 9], ['Køge', 55.458, 12.182, 9], ['Haderslev', 55.254, 9.49, 9]];

// The two pages. A station is { b: company, n: name, s: street, z: postcode, c: town, at, p: [[label, kind, price]] };
// kind is the position in `kinds` below, and price is null where the company publishes none.
const PAGES = {
  fuel: { kinds: ['Petrol 95', 'Premium petrol', 'Diesel', 'Premium diesel', 'HVO'], kind: 0, steps: [0.1, 0.3, 0.6, 1], unit: 'kr/l', who: 'brands', off: new Set(), all: [] },
  ev: { kinds: ['Up to 22 kW', '23–99 kW', '100+ kW'], any: 'Any speed', kind: -1, steps: [0.5, 1, 1.5, 2], unit: 'kr/kWh', who: 'operators', off: new Set(), all: [], priced: false },
};
const BADGE = { 'Circle K': 'K', INGO: 'INGO', Clever: 'CL', Norlys: 'NO', Spirii: 'SP', 'Shell Recharge': 'SH', 'Unknown operator': '?' };
const badge = (b) => BADGE[b] ?? (b.length < 6 ? b : (b.match(/[A-ZÆØÅ]/g) ?? [b[0]]).slice(0, 2).join(''));
if (UK) {
  Object.assign(PAGES.fuel, { kinds: ['Petrol E10', 'Super E5', 'Diesel B7', 'Premium diesel', 'HVO'], steps: [2, 4, 7, 11], unit: 'p/l' });
  Object.assign(PAGES.ev, { steps: [10, 20, 30, 40], unit: 'p/kWh' });
}
let page = PAGES.fuel;

// The panel floats over the map, so "on the map" means the part it leaves uncovered.
const phone = matchMedia('(max-width:720px)');
// On a phone the panel is a sheet over the lower 56%, or whatever height it was dragged to. While someone types it covers
// the screen, but the map is still arranged for the sheet it goes back to.
const sheetTop = () => map ? map.getSize().y - fold() : innerHeight * 0.44;
let height = null; // in pixels, once dragged
const fold = () => ($('panel').classList.contains('small') ? 112 : height ?? map.getSize().y * 0.56);
let map;
const pads = () => {
  const r = $('panel').getBoundingClientRect();
  return phone.matches ? { paddingTopLeft: [16, 60], paddingBottomRight: [16, innerHeight - sheetTop() + 16] } : { paddingTopLeft: [r.right + 16, 24], paddingBottomRight: [24, 24] };
};
map = L.map('map', { preferCanvas: true, minZoom: UK ? 4 : 6, maxZoom: 16, zoomControl: false }).fitBounds(UK ? [[50, -7.6], [58.7, 1.7]] : [[54.6, 8.1], [57.75, 12.9]], pads());
L.control.zoom({ position: 'topright' }).addTo(map);
const clear = () => {
  const r = $('panel').getBoundingClientRect(), { x, y } = map.getSize();
  const [a, b] = phone.matches ? [[0, 0], [x, sheetTop()]] : [[r.right, 0], [x, y]];
  return { a, b, box: L.latLngBounds(map.containerPointToLatLng(a), map.containerPointToLatLng(b)) };
};
function go(at, z) {
  const { a, b } = clear(), size = map.getSize();
  const shift = L.point(size.x / 2 - (a[0] + b[0]) / 2, size.y / 2 - (a[1] + b[1]) / 2);
  map.setView(map.unproject(map.project(at, z).add(shift), z), z, { animate: false });
}
map.attributionControl.setPrefix(false).addAttribution('© OpenStreetMap contributors, Overture Maps, Natural Earth' + (UK ? '' : '. Prices: OK, Circle K, Q8, Shell, OIL!, Spirii'));
map.createPane('land').style.zIndex = 250;
for (const [n, z] of [['casing', 300], ['roads', 310]]) { const p = map.createPane(n); p.style.zIndex = z; p.style.pointerEvents = 'none'; }
const pins = L.layerGroup().addTo(map);
const towns = L.layerGroup().addTo(map);
const dots = L.canvas({ padding: 0.3, tolerance: 6 });

const fits = (s) => page.kind < 0 || s.p.some((x) => x[1] === page.kind);
const price = (s) => { const p = s.p.filter((x) => x[2] != null && (page.kind < 0 || x[1] === page.kind)).map((x) => x[2]); return p.length ? Math.min(...p) : null; };
const place = (s) => [s.s, `${s.z} ${s.c}`.trim() || (s.w && `Near ${s.w}`)].filter(Boolean).join(', ');

// On a phone the sheet folds away while a station's details are open.
let folded = false;
function sheet(small) {
  $('panel').classList.toggle('small', small);
  $('grip').setAttribute('aria-expanded', !small);
}
map.on('popupclose', () => { if (folded) { folded = false; sheet(false); } });
const foldForPopup = () => { if (phone.matches && !$('panel').classList.contains('small')) { $('panel').scrollTop = 0; sheet(true); return true; } return folded; };

function show(s) {
  const fold = foldForPopup(); folded = false;
  const box = el('div', null, 'pop'), t = el('table');
  box.append(el('h3', s.n), el('p', [page === PAGES.ev && s.n !== s.b && s.b, place(s)].filter(Boolean).join(' · ')));
  for (const p of s.p) t.insertRow().append(el('td', p[0]), el('td', p[2] == null ? 'No price' : withUnit(p[2])));
  box.append(t);
  const priced = s.p.some((p) => p[2] != null);
  for (const f of s.f ?? []) box.append(el('p', f));
  if (s.v && !UK) box.append(el('p', 'The price changes through the day.'));
  if (page === PAGES.ev && s.p.some((p) => p[2] != null && p[2] < (UK ? 15 : 2.5))) box.append(el('p', 'Unusually low price. This may be a company or residents\' charger, so check that you can use it.'));
  if (s.o && s.b === 'OK' && priced) box.append(el('p', "OK's guide price. Some sites differ."));
  if ((s.o || UK) && !priced) box.append(el('p', `Check the price in ${s.b === 'Unknown operator' ? "the operator's" : `the ${s.b}`} app or at the charger.`));
  if (s.r) box.append(el('p', 'Approximate location: only the road is known.'));
  const a = el('a', 'Open in Google Maps');
  a.href = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(page === PAGES.ev ? s.at.join(',') : `${s.b} ${s.s}, ${s.z} ${s.c}`)}`;
  box.append(a);
  L.popup({ minWidth: 240, maxWidth: 280, autoPanPaddingTopLeft: pads().paddingTopLeft, autoPanPaddingBottomRight: pads().paddingBottomRight }).setLatLng(s.at).setContent(box).openOn(map);
  folded = fold;
}

const query = () => norm($('find').value);
function matches() {
  const q = query();
  const pool = page.all.filter((s) => !page.off.has(s.g) && fits(s) && (price(s) != null || page.priced === false));
  if (!q) return pool;
  const exact = UK ? pool.filter((s) => s.towns.includes(q)) : []; // London, not Londonderry
  if (exact.length) return exact;
  const town = pool.filter((s) => s.towns.some((t) => t.startsWith(q))); // a town beats streets named after it
  if (town.length) return town;
  const words = q.split(' ');
  return pool.filter((s) => words.every((w) => s.key.includes(w)));
}

// Smaller towns come from the stations' own addresses, for closer zooms.
function addTowns(all) {
  const have = new Set(TOWNS.map((t) => norm(t[0]))), groups = new Map();
  for (const s of all) if (s.b === 'OK') {
    const n = s.c.replace(/\s+([NSVØCK]|NV|NØ|SV|SØ)\.?$/i, '');
    if (!have.has(norm(n))) groups.set(n, [...(groups.get(n) ?? []), s.at]);
  }
  for (const [n, at] of [...groups].sort((a, b) => b[1].length - a[1].length)) {
    const mid = L.latLngBounds(at).getCenter();
    if (at.every((p) => map.distance(p, mid) < 4000)) TOWNS.push([n, mid.lat, mid.lng, at.length > 1 ? 9 : 10]);
  }
}

// Biggest towns first; a name that would touch one already placed is left out.
function names(z, prices) {
  const pins = prices.map((r) => map.latLngToContainerPoint(r.s.at));
  const placed = [], view = map.getBounds().pad(0.05);
  for (const [n, a, b, min] of TOWNS) {
    if (z < min || !view.contains([a, b])) continue;
    const big = min === 0, size = big ? 19 : min < 9 ? 17 : 15;
    const at = map.latLngToContainerPoint([a, b]), w = n.length * size * 0.31 + 5;
    // Close in, slide the name up or down until it covers no price.
    const free = (o) => !placed.some((p) => Math.abs(p.x - at.x) < p.w + w && Math.abs(p.y - at.y - o) < 21)
      && !pins.some((p) => Math.abs(p.x - at.x) < w + 24 && Math.abs(p.y - at.y - o) < 22);
    const steps = pins.length ? [-15, 20, -40, 45, -65, 70, -90, 95, -120, 125, -150, 155] : [-15];
    const dy = steps.slice(0, big ? 12 : 8).find(free);
    if (dy == null) continue;
    placed.push({ x: at.x, y: at.y + dy, w });
    L.tooltip({ permanent: true, direction: 'center', offset: [0, dy], className: big ? 'town big' : min < 9 ? 'town mid' : 'town', opacity: 1, interactive: false }).setLatLng([a, b]).setContent(el('span', n)).addTo(towns);
  }
}

function draw() {
  const base = page.all.map(price).filter((p) => p != null).sort((a, b) => a - b);
  $('key').hidden = $('stats').firstElementChild.hidden = !base.length;
  if (!page.all.length) return;
  const low = base[Math.floor(base.length * 0.05)] ?? 0, top = low + page.steps[3];
  const color = (p) => COLORS[page.steps.filter((d) => p > low + d + 0.001).length];
  $('low').textContent = kr(low); $('high').textContent = `over ${kr(top)} ${page.unit}`;
  const z = map.getZoom(), rows = matches().map((s) => ({ s, p: price(s) })), { box } = clear();
  const inView = rows.filter((r) => box.contains(r.s.at));
  // A search lists everything it found; otherwise the list follows the map.
  const seen = query() ? [...rows] : inView, known = seen.filter((r) => r.p != null);
  pins.clearLayers(); towns.clearLayers();
  names(z, z >= 11 ? inView.filter((r) => r.p != null) : []);
  const dot = (s, r, fill, edge = '#fff') => L.circleMarker(s.at, { renderer: dots, radius: r, weight: fill === '#fff' || fill === '#24282e' ? 1.5 : 1, color: edge, fillColor: fill, fillOpacity: 1 }).on('click', () => show(s)).addTo(pins);
  // Stations without a price go underneath, small and hollow; then dearest to cheapest.
  for (const { s, p } of rows) if (p == null) dot(s, z < 9 ? 2.5 : z < 11 ? 4 : 6, dark ? '#24282e' : '#fff', dark ? '#8b939d' : '#6b7078');
  if (z >= 11) {
    for (const { s, p } of inView) if (p != null) {
      const t = el('span', kr(p)); t.style.background = color(p);
      L.marker(s.at, { title: `${s.n}: ${kr(p)} ${page.unit}`, icon: L.divIcon({ className: 'pin', html: t, iconSize: [0, 0] }), zIndexOffset: Math.round(-p * 1000) }).on('click', () => show(s)).addTo(pins);
    }
  } else {
    for (const { s, p } of rows.filter((r) => r.p != null).sort((a, b) => b.p - a.p)) dot(s, z < 9 ? 4 : 6, color(p));
  }
  const n = known.length, least = n ? Math.min(...known.map((r) => r.p)) : 0, num = (x) => el('b', x.toLocaleString('en-GB'));
  $('low1').textContent = n ? kr(least) : '–';
  const lines = [];
  if (page === PAGES.ev) lines.push(num(n), ' with a price', el('br'), num(seen.length - n), ' without');
  else if (n) lines.push(num(n), n === 1 ? ' station' : ' stations');
  if (n) lines.push(el('br'), 'Average ', el('b', kr(known.reduce((t, r) => t + r.p, 0) / n)));
  if (n && page === PAGES.fuel) lines.push(el('br'), 'Highest ', el('b', kr(Math.max(...known.map((r) => r.p)))));
  $('more').replaceChildren(...lines);
  $('list').replaceChildren(...seen.sort((a, b) => (a.p ?? 1e9) - (b.p ?? 1e9) || a.s.n.localeCompare(b.s.n, 'da')).slice(0, 100).map(({ s, p }) => {
    const li = el('li'), b = el('button'), mid = el('span'), cost = el('em', p == null ? '–' : kr(p)); b.type = 'button';
    mid.append(el('strong', s.n), el('small', place(s) || s.b));
    if (p != null && p - least > 0.004) cost.append(el('small', `+${kr(p - least)}`));
    b.append(el('i', badge(s.b)), mid, cost);
    b.onclick = () => { $('find').blur(); folded = foldForPopup(); go(s.at, Math.max(map.getZoom(), 13)); show(s); };
    li.append(b); return li;
  }));
  if (!seen.length) $('list').append(el('p', query() ? `Nothing found for "${$('find').value.trim()}". Check the spelling${UK ? '' : ', or try a postcode'}.` : 'No stations here. Zoom out, or change the filters.'));
}

let timer;
$('find').oninput = () => { clearTimeout(timer); timer = setTimeout(() => {
  map.closePopup();
  const m = matches();
  if ($('find').value.trim() && m.length) map.fitBounds(L.latLngBounds(m.map((s) => s.at)), { ...pads(), maxZoom: 13, animate: false });
  $('panel').scrollTop = 0; $('list').scrollTop = 0;
  draw();
}, 300); };
$('form').onsubmit = (e) => { e.preventDefault(); $('find').blur(); };
$('done').onclick = () => $('find').blur();
$('find').onfocus = () => { document.body.classList.add('typing'); folded = false; sheet(false); $('panel').scrollTop = 0; };
$('find').onblur = () => {
  document.body.classList.remove('typing');
  if (phone.matches) $('panel').scrollTop = query() ? $('form').offsetTop : 0; // keep the results in sight
};
// A tap on a result must reach it before the sheet moves.
for (const id of ['list', 'done']) $(id).onmousedown = (e) => e.preventDefault();
const chip = (box, type, id, label, on, change) => {
  const l = el('label', null, 'chip'), c = el('input'); c.type = type; c.name = box; c.id = id; c.checked = on;
  c.onchange = () => { change(c); map.closePopup(); draw(); };
  l.append(c, el('span', label)); $(box).append(l);
};
function open(name) {
  page = PAGES[name];
  for (const n of Object.keys(PAGES)) $(`tab-${n}`).setAttribute('aria-pressed', PAGES[n] === page);
  $('when').textContent = page.note;
  $('unit').textContent = `Cheapest here, ${page.unit}`;
  for (const box of ['fuels', 'brands']) $(box).replaceChildren(el('legend', box === 'fuels' ? (page.any ? 'Speed' : 'Fuel') : 'Companies'));
  if (page.any) chip('fuels', 'radio', 'kind-any', page.any, page.kind < 0, () => { page.kind = -1; });
  page.kinds.forEach((k, i) => chip('fuels', 'radio', `kind-${i}`, k, page.kind === i, () => { page.kind = i; }));
  if (page.any) chip('fuels', 'checkbox', 'priced', 'Only with a price', page.priced, (c) => { page.priced = c.checked; });
  const { off, who, groups } = page;
  const sum = () => { $('brandsum').textContent = off.size ? `${groups.length - off.size} of ${groups.length} ${who}` : `All ${who}`; };
  for (const b of groups) chip('brands', 'checkbox', `brand-${b.replace(/\W/g, '')}`, b, !off.has(b), (c) => { c.checked ? off.delete(b) : off.add(b); sum(); });
  sum(); map.closePopup(); draw();
}
// No address, or #home, is the home screen; #fuel and #ev go straight to a page.
const fromHash = () => { const n = location.hash.slice(1); return PAGES[n]?.all.length ? n : 'home'; };
function visit(name, focus) {
  const home = name === 'home';
  document.body.classList.toggle('at-home', home);
  $('home').inert = !home;
  for (const n of ['map', 'panel', 'key']) $(n).inert = home;
  if (!home && (PAGES[name] !== page || !$('fuels').querySelector('input'))) open(name);
  if (focus) $(home ? 'home-fuel' : `tab-${name}`).focus({ preventScroll: true });
}
const link = (id, name, focus) => { $(id).onclick = () => { visit(name, focus); try { location.hash = name; } catch { /* a bookmarkable address is optional */ } }; };
for (const n of Object.keys(PAGES)) { link(`tab-${n}`, n); link(`home-${n}`, n, true); }
link('to-home', 'home', true);
addEventListener('hashchange', () => { if (page.groups) visit(fromHash()); });
// Dragging the sheet. It stays where it is let go; a quick swipe folds it or opens it further.
const FOLDED = 112, tallest = () => map.getSize().y - 120;
function resize(px) {
  height = px;
  px == null ? document.body.style.removeProperty('--sheet') : document.body.style.setProperty('--sheet', `${px}px`);
}
function settle(small) { folded = false; sheet(small); if (small) $('panel').scrollTop = 0; setTimeout(draw, 300); }
let drag = null, dragged = false;
function dragStart(target, x, y, t) {
  dragged = false;
  if (!phone.matches || document.body.classList.contains('typing') || target.closest('#brands')) return;
  drag = { x, y, from: fold(), on: false, grip: !!target.closest('#grip'), top: !!target.closest('.top') };
  drag.path = [[y, t]];
}
/** True while the finger moves the sheet; false leaves the movement to normal scrolling. */
function dragMove(x, y, t) {
  if (!drag) return false;
  const dy = y - drag.y, p = $('panel');
  if (!drag.on) {
    if (Math.hypot(x - drag.x, dy) < 5) return false;
    const down = dy > 0, scrolled = p.scrollTop > 0;
    const mine = drag.grip || p.classList.contains('small') || (down ? !scrolled : drag.top && drag.from < tallest() - 1);
    if (!mine || Math.abs(x - drag.x) > Math.abs(dy)) { drag = null; return false; }
    drag.on = dragged = true; p.classList.add('drag');
    sheet(false);
  }
  drag.path = [...drag.path.filter((q, i, all) => t - q[1] < 100 || i === all.length - 1), [y, t]];
  resize(Math.max(FOLDED, Math.min(tallest(), drag.from - dy)));
  return true;
}
function dragEnd(t) {
  const d = drag; drag = null;
  if (!d?.on) return;
  $('panel').classList.remove('drag');
  const half = map.getSize().y * 0.56, [a, z] = [d.path[0], d.path.at(-1)];
  // Pixels per millisecond over the last tenth of a second; a pause before letting go is no swipe.
  const speed = t - z[1] > 80 || z[1] === a[1] ? 0 : (z[0] - a[0]) / (z[1] - a[1]);
  if (speed > 0.6 || height < FOLDED + 30) { resize(null); return settle(true); }
  if (speed < -0.6) resize(height < half ? null : tallest());
  settle(false);
}
$('panel').addEventListener('touchstart', (e) => { e.touches.length === 1 ? dragStart(e.target, e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) : dragEnd(e.timeStamp); }, { passive: true });
$('panel').addEventListener('touchmove', (e) => { if (dragMove(e.touches[0].clientX, e.touches[0].clientY, e.timeStamp) && e.cancelable) e.preventDefault(); }, { passive: false });
for (const n of ['touchend', 'touchcancel']) $('panel').addEventListener(n, (e) => dragEnd(e.timeStamp));
$('grip').onmousedown = (e) => {
  dragStart(e.target, e.clientX, e.clientY, e.timeStamp);
  const move = (m) => dragMove(m.clientX, m.clientY, m.timeStamp);
  addEventListener('mousemove', move);
  addEventListener('mouseup', (m) => { removeEventListener('mousemove', move); dragEnd(m.timeStamp); }, { once: true });
};
$('grip').onclick = () => { if (dragged) { dragged = false; return; } settle(!$('panel').classList.contains('small')); };
map.on('resize', () => { if (height != null) resize(Math.max(FOLDED, Math.min(tallest(), height))); });
map.on('moveend', draw);
new ResizeObserver(() => map.invalidateSize()).observe($('map'));

// Lines are stored as text: each point is the step from the last, in units of 0.00005 degrees.
function decode(t) {
  const out = []; let i = 0, a = 0, b = 0;
  const next = () => { let r = 0, sh = 0, c; do { c = t.charCodeAt(i++) - 63; r |= (c & 31) << sh; sh += 5; } while (c >= 32); return r & 1 ? ~(r >> 1) : r >> 1; };
  while (i < t.length) { a += next(); b += next(); out.push([a / 20000, b / 20000]); }
  return out;
}

// Motorway, trunk, primary, secondary, tertiary: the zoom each appears at, and its width there and closer in.
const ROADS = [{ from: 6, w: 1.6 }, { from: 6, w: 1.4 }, { from: 8, w: 1.1 }, { from: 9, w: 0.8 }, { from: 11, w: 0.8 }];
let land;
const width = (r) => r.w + Math.max(0, map.getZoom() - 7) * (r.from < 8 ? 0.6 : 0.4);
function paint() {
  if (!land) return;
  const probe = el('i'); document.body.append(probe);
  const get = (v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; };
  const [a, b, c, major, main, minor, edge] = ['--land', '--other', '--coast', '--motorway', '--main', '--minor', '--edge'].map(get); probe.remove();
  land.den.setStyle({ fillColor: a, color: c }); land.oth.setStyle({ fillColor: b, color: b });
  const z = map.getZoom();
  land.roads.forEach((r, i) => {
    const show = z >= ROADS[i].from, w = width(ROADS[i]);
    r.line.setStyle({ color: i < 2 ? major : i === 2 ? main : minor, weight: w });
    show ? r.line.addTo(map) : r.line.remove();
    if (r.casing) { r.casing.setStyle({ color: edge, weight: w + 2 }); show && z >= 10 ? r.casing.addTo(map) : r.casing.remove(); }
  });
  for (const i of [4, 3, 2, 1, 0]) if (map.hasLayer(land.roads[i].line)) land.roads[i].line.bringToFront();
}
map.on('zoomend', paint);

if (UK) {
  document.title = 'Fuel and EV prices UK';
  $('find').placeholder = 'Town or street';
  $('find').setAttribute('aria-label', 'Town or street');
  $('home-title').textContent = 'Find fuel or charging in the United Kingdom';
}
$(UK ? 'to-uk' : 'to-dk').setAttribute('aria-current', 'page');

// Always opens in light mode; the button switches until the page is closed.
let dark = false;
const mode = () => {
  document.body.classList.toggle('dark', dark);
  $('mode').dataset.now = dark ? 'dark' : 'light';
  $('mode').title = dark ? 'Switch to light mode' : 'Switch to dark mode';
  $('mode').setAttribute('aria-label', $('mode').title);
  paint();
};
$('mode').onclick = () => { dark = !dark; mode(); draw(); };
mode();

// An app icon reopens the same page, so fetch newer prices after half an hour away.
const opened = Date.now();
document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - opened > 18e5) location.reload(); });

// The UK's smaller roads and villages come in squares, half a degree by one, once the map is close enough.
const squares = new Map();
let wanted;
function nearby() {
  if (!wanted || map.getZoom() < 9) return;
  const b = map.getBounds();
  for (let y = Math.floor(b.getSouth() * 2); y <= Math.floor(b.getNorth() * 2); y++) for (let x = Math.floor(b.getWest()); x <= Math.floor(b.getEast()); x++) {
    const id = `${y}_${x}`;
    if (!wanted.has(id) || squares.has(id)) continue;
    squares.set(id, fetch(`uk/roads/${id}.json`).then((r) => { if (!r.ok) throw Error(r.status); return r.json(); }).then(({ r, t }) => {
      r.forEach((lines, i) => { const l = land.roads[3 + i].line; l.setLatLngs([...l.getLatLngs(), ...lines.map(decode)]); });
      TOWNS.push(...t);
      clearTimeout(nearby.timer); nearby.timer = setTimeout(draw, 100);
    }).catch(() => squares.delete(id))); // tried again at the next move
  }
}
map.on('moveend', nearby);

Promise.all((UK ? ['uk/map.json', 'uk/ev.json', 'uk/towns.json', 'uk/tiles.json'] : ['map.json', 'data/ev.json', 'data/stations.json']).map((f) => fetch(f, { cache: 'no-cache' }).then((r) => { if (!r.ok) throw Error(r.status); return r.json(); }))).then(([geo, ev, third, tiles]) => {
  const { t: taken, late = [], s: st } = UK ? { s: [] } : third;
  if (UK) { TOWNS.push(...third); wanted = new Set(tiles); }
  const flip = (ps) => ps.map((p) => p.map((r) => r.map(([x, y]) => [y, x])));
  const opt = { pane: 'land', renderer: L.svg({ pane: 'land', padding: 0.5 }), interactive: false, fillOpacity: 1, weight: 1 };
  land = { oth: L.polygon(UK ? geo.others.map((p) => p.map(decode)) : flip(geo.others), opt).addTo(map), den: L.polygon(geo.denmark.map((p) => p.map(decode)), opt).addTo(map) };
  const top = L.canvas({ pane: 'roads', padding: 0.3 }), under = L.canvas({ pane: 'casing', padding: 0.3 });
  land.roads = (UK ? [...geo.roads, [], []] : geo.roads).map((r, i) => {
    const lines = r.map(decode), o = { interactive: false, opacity: 1, smoothFactor: 1.2 };
    return { line: L.polyline(lines, { ...o, renderer: top }), casing: i < 3 ? L.polyline(lines, { ...o, renderer: under }) : null };
  });
  paint();
  PAGES.fuel.all = st; PAGES.ev.all = ev.s;
  const time = (t) => new Date(t).toLocaleString('en-GB', { timeZone: UK ? 'Europe/London' : 'Europe/Copenhagen', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  const old = (t) => (Date.now() - new Date(t) > 4 * 3600e3 ? 'These may be out of date.' : 'Updated about once an hour.');
  if (!UK) PAGES.fuel.note = `Prices from ${time(taken)}. ${old(taken)}${late.length ? ` Older prices for ${late.join(', ')}.` : ''} Without Go'on, Uno-X and independents.`;
  if (!UK) PAGES.ev.note = `Pay-as-you-go prices from ${time(ev.t)}. ${old(ev.t)} Many change every 15 minutes.`;
  for (const p of Object.values(PAGES)) {
    const count = new Map();
    for (const s of p.all) { s.key = norm(`${s.n} ${s.b} ${s.s} ${s.z || s.wz || ''} ${s.c}`); s.towns = [s.c || s.w || '', ...(UK ? [s.w ?? '', ...(s.m ?? [])] : [])].filter(Boolean).map(norm); count.set(s.b, (count.get(s.b) ?? 0) + 1); }
    // Companies with only a few stations share one filter button.
    for (const s of p.all) s.g = count.get(s.b) >= 25 ? s.b : 'Others';
    p.groups = [...new Set(p.all.map((s) => s.g))].sort((a, b) => (a === 'Others') - (b === 'Others') || a.localeCompare(b, 'da'));
  }
  if (!UK) addTowns(st);
  $('n-ev').textContent = `Compare ${ev.s.length.toLocaleString('en-GB')} charging locations`;
  if (UK) {
    const priced = ev.s.filter((s) => s.p.some((p) => p[2] != null)).length;
    PAGES.ev.note = `Pay-as-you-go prices from ${time(ev.t)}, including VAT. ${old(ev.t)} Only some companies' prices are included so far.`;
    map.attributionControl.addAttribution('Prices: the charging companies’ open data');
    $('n-ev').textContent = `Compare ${ev.s.length.toLocaleString('en-GB')} charging locations`;
    $('n-fuel').textContent = 'Coming soon';
    $('home-when').textContent = `Charging prices from ${time(ev.t)}. ${priced.toLocaleString('en-GB')} of the charging locations have a price.`;
    for (const id of ['home-fuel', 'tab-fuel']) $(id).disabled = true;
  } else {
    $('n-fuel').textContent = `Compare ${st.length.toLocaleString('en-GB')} fuel stations`;
    $('home-when').textContent = `Prices from ${time(taken)}. ${old(taken)} About half of the charging locations have no price.`;
  }
  open(UK ? 'ev' : 'fuel');
  visit(fromHash());
}).catch(() => { $('when').textContent = $('home-when').textContent = 'The prices could not be loaded. Reload the page to try again.'; });
}
