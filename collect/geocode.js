// Circle K, INGO, Q8 and F24 publish addresses without coordinates. The known ones
// ship in locations.json; new ones are looked up once in OpenStreetMap's Nominatim
// (under one request a second, as its usage policy asks) and then remembered.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getJson } from './http.js';
import { toPosition } from './normalize.js';
import { readJson, writeJson } from './store.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const shipped = path.join(here, 'locations.json');
const learned = path.join(here, '..', 'data', 'locations.json');
const known = { ...(await readJson(shipped, {})), ...(await readJson(learned, {})) };
const RETRY_MS = 7 * 86_400_000;

export const key = (s) => `${s.street}|${s.postcode}`.toLowerCase();
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const queue = new Map();
let running = null;

async function search(params) {
  await sleep(1500);
  const q = new URLSearchParams({ format: 'jsonv2', countrycodes: 'dk', limit: '10', addressdetails: '1', ...params });
  return getJson(`https://nominatim.openstreetmap.org/search?${q}`);
}

const SHORT = { nr: 'Nørre', ndr: 'Nordre', sdr: 'Søndre', gl: 'Gammel', ll: 'Lille', st: 'Store', chr: 'Christian' };
const expand = (s) => String(s ?? '').replace(/(^|\s)(nr|ndr|sdr|gl|ll|st|chr)\.\s*/gi, (_, a, b) => `${a}${SHORT[b.toLowerCase()]} `);
const norm = (s) => expand(s).toLowerCase().replace(/å/g, 'aa').replace(/é/g, 'e').replace(/[^a-z0-9æøö]/g, '');

/** "Jegstrupvej 18-20, Lind" -> { road: "Jegstrupvej", number: "18" } */
export function splitStreet(street) {
  const s = expand(street.split(',')[0].trim());
  const m = s.match(/^(.*?)\s+(\d+)\s?([a-z](?![a-z]))?/i);
  return m ? { road: m[1].split('/')[0].trim(), number: `${m[2]}${m[3] ?? ''}` } : { road: s.split('/')[0].trim(), number: '' };
}

/**
 * Pick a position from search hits: [lat, lon] when it is the exact address or the
 * brand's own station on that road, [lat, lon, 1] when only the road is known.
 * Hits in another postcode or on another road are never used.
 */
export function pick(hits, s) {
  const { road, number } = splitStreet(s.street);
  const here = hits.filter((h) => h.address?.postcode === s.postcode && toPosition(h.lat, h.lon));
  const onRoad = here.filter((h) => norm(h.address.road) === norm(road));
  const fuel = onRoad.filter((h) => h.type === 'fuel' && norm(h.display_name).startsWith(norm(s.brand)));
  const house = onRoad.find((h) => number && norm(h.address.house_number) === norm(number));
  const exact = house ?? (fuel.length === 1 ? fuel[0] : null);
  if (exact) return toPosition(exact.lat, exact.lon);
  return onRoad.length ? [...toPosition(onRoad[0].lat, onRoad[0].lon), 1] : null;
}

async function lookup(s) {
  const { road, number } = splitStreet(s.street);
  const swapped = /å/i.test(road) ? road.replace(/Å/g, 'Aa').replace(/å/g, 'aa') : road.replace(/Aa/g, 'Å').replace(/aa/g, 'å');
  const tries = [{ street: `${road} ${number}`.trim(), postalcode: s.postcode }];
  if (swapped !== road) tries.push({ street: `${swapped} ${number}`.trim(), postalcode: s.postcode });
  tries.push({ q: `${s.brand}, ${s.city.split(',')[0]}` });
  tries.push({ q: `${road}, ${s.postcode}` });
  let rough = null;
  for (const t of tries) {
    const pos = pick(await search(t), s);
    if (pos?.length === 2) return pos;
    rough ??= pos;
  }
  return rough;
}

async function drain() {
  let n = 0;
  for (const [k, s] of queue) {
    try {
      const pos = await lookup(s);
      known[k] = pos ?? { missed: Date.now() };
    } catch (err) {
      console.error(`Address lookup paused: ${err.message}`);
      break; // The next refresh tries again.
    }
    queue.delete(k);
    if (++n % 20 === 0) await writeJson(learned, known);
  }
  queue.clear();
  if (n) { await writeJson(learned, known); console.log(`Looked up ${n} new addresses`); }
}

/** Fill in known positions; queue the rest in the background for the next refresh. */
export function addPositions(stations) {
  for (const s of stations) {
    if (s.position) continue;
    const hit = known[key(s)];
    if (Array.isArray(hit)) { s.position = hit.slice(0, 2); if (hit[2]) s.approximate = true; }
    else if (!process.env.NO_LOOKUP && s.street && s.postcode && !(hit?.missed > Date.now() - RETRY_MS)) queue.set(key(s), s);
  }
  if (queue.size && !running) running = drain().finally(() => { running = null; });
}
