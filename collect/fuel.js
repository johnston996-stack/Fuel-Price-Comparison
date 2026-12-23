// Collects fuel prices into site/data/stations.json. If one company's feed fails, its
// last prices (from the live site, up to a day old) are kept and named on the page.
import { mkdir, writeFile } from 'node:fs/promises';
import { addPositions } from './geocode.js';
import { FUELS } from './normalize.js';
import { sources } from './sources/index.js';

const DAY = 86_400_000;
const before = await fetch(`${process.env.SITE_URL?.replace(/\/$/, '')}/data/stations.json`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
const now = new Date().toISOString(), rows = [], times = {}, late = [];
let fresh = 0;
for (const src of sources) {
  if (src.needs?.some((k) => !process.env[k])) continue;
  try {
    const got = (await src.fetch()).filter((s) => s.products.length);
    if (!got.length) throw new Error('no usable prices');
    addPositions(got);
    const placed = got.filter((s) => s.position);
    rows.push(...placed.map((s) => ({ i: src.id, b: s.brand, n: s.name, s: s.street, z: s.postcode, c: s.city, at: s.position.map((x) => +x.toFixed(5)), r: s.approximate ? 1 : 0, p: s.products.map((p) => [p.name, FUELS.indexOf(p.fuel), p.price]) })));
    times[src.id] = now; fresh++;
    console.log(`${src.name}: ${placed.length} stations, ${got.length - placed.length} without a known position`);
  } catch (err) {
    console.log(`::warning::${src.name}: ${err.message}`);
    const t = before?.times?.[src.id];
    if (t && Date.now() - new Date(t) < DAY) { rows.push(...before.s.filter((s) => s.i === src.id)); times[src.id] = t; late.push(src.name); }
  }
}
if (!fresh) { console.error('No fuel feed answered; the site keeps its last good copy'); process.exit(1); }
const dir = new URL('../site/data/', import.meta.url);
await mkdir(dir, { recursive: true });
await writeFile(new URL('stations.json', dir), JSON.stringify({ t: now, times, late, s: rows }));
