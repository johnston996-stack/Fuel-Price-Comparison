// Shared helpers that turn each company's own format into one common shape.

export const FUELS = ['petrol95', 'petrolPremium', 'diesel', 'dieselPremium', 'hvo'];

/** Map a company's product name to one of FUELS, or null if it isn't pump fuel. */
export function classify(name) {
  const n = String(name ?? '').toLowerCase();
  if (!n || /adblue|ad blue|\bel\b|\bkwh\b|lyn|lad(ning|e)|charg|electric|vask|wash|gas\b|cng|lng|hydrogen|brint|fyring|farvet/.test(n)) return null;
  if (/hvo|biodiesel|bio100|xtl/.test(n)) return 'hvo';
  if (/diesel|\bdi\b/.test(n)) return /extra|v-?power|\+|plus|premium|ultimate/.test(n) ? 'dieselPremium' : 'diesel';
  if (/100|98|97|v-?power|upgrade|extra|\+|plus|premium|\be5\b/.test(n)) return 'petrolPremium';
  if (/95|e10|benzin|petrol|blyfri/.test(n)) return 'petrol95';
  return null;
}

/** Accepts 13.49, "13.49" or "13,49". Returns null for anything implausible as DKK per litre. */
export function toPrice(v) {
  if (v == null || v === '') return null;
  const n = typeof v === 'number' ? v : Number(String(v).trim().replace(',', '.'));
  return Number.isFinite(n) && n >= 4 && n <= 50 ? Math.round(n * 100) / 100 : null;
}

/** Returns [lat, lon] if the pair is inside Denmark (Bornholm included), else null. */
export function toPosition(lat, lon) {
  const a = Number(String(lat ?? '').replace(',', '.'));
  const b = Number(String(lon ?? '').replace(',', '.'));
  return a >= 54.4 && a <= 57.9 && b >= 7.9 && b <= 15.3 ? [a, b] : null;
}

/** ISO string or null. Times without a zone are read as `zone`: 'Europe/Copenhagen' or 'UTC'. */
export function toTime(v, zone = 'Europe/Copenhagen') {
  if (v == null || v === '') return null;
  if (typeof v === 'string' && !/(z|[+-]\d\d:?\d\d)$/i.test(v.trim())) {
    const utc = new Date(`${v.trim().replace(' ', 'T').replace(/(\.\d{3})\d+$/, '$1')}Z`);
    if (Number.isNaN(utc.getTime())) return null;
    if (zone === 'UTC') return utc.toISOString();
    const local = new Date(`${utc.toLocaleString('sv-SE', { timeZone: zone }).replace(' ', 'T')}Z`);
    return new Date(utc.getTime() - (local.getTime() - Math.floor(utc.getTime() / 1000) * 1000)).toISOString();
  }
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Build one station. `products` is [{ name, price, updated }].
 * If several products share a category, the cheapest is the headline price;
 * all of them are kept in `products` for the detail view.
 */
export function station({ id, brand, name, street, postcode, city, lat, lon, products }) {
  const prices = {};
  const kept = [];
  for (const p of products ?? []) {
    const fuel = classify(p.name);
    const price = toPrice(p.price);
    if (!fuel || price == null) continue;
    kept.push({ name: String(p.name).trim(), fuel, price, updated: toTime(p.updated) });
    if (prices[fuel] == null || price < prices[fuel]) prices[fuel] = price;
  }
  const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();
  return {
    id: String(id), brand, name: clean(name) || brand,
    street: clean(street), postcode: clean(postcode), city: clean(city),
    position: toPosition(lat, lon), prices, products: kept,
  };
}
