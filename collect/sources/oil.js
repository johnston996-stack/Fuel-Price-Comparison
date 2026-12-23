import { getJson } from '../http.js';
import { station } from '../normalize.js';

// Prices are only included when one fuel type is asked for at a time.
const TYPES = { '95E10': 'Blyfri 95 E10', DieselB7: 'Diesel B7', BIO100_Diesel: 'BIO100 Diesel' };

export function parse(byType) {
  const merged = new Map();
  for (const [type, rows] of Object.entries(byType)) {
    for (const r of rows) {
      if (!merged.has(r.station_id)) merged.set(r.station_id, { ...r, products: [] });
      if (r[type] != null) merged.get(r.station_id).products.push({ name: TYPES[type], price: r[type], updated: r.updated });
    }
  }
  return [...merged.values()].map((s) => {
    const [lat, lon] = String(s.gps ?? '').match(/\d+[.,]\d+/g) ?? [];
    const m = s.address.match(/^(.*?),?\s*(\d{4})\s+(.+)$/);
    return station({ id: s.station_id, brand: 'OIL!', name: s.station_name, street: m?.[1] ?? s.address, postcode: m?.[2], city: m?.[3], lat, lon, products: s.products });
  });
}

export default {
  id: 'oil', name: 'OIL! tank & go',
  async fetch() {
    const entries = await Promise.all(Object.keys(TYPES).map(async (t) => [t, await getJson(`https://apim-fuel-prices-prod.azure-api.net/Oil-FuelPrices/prices?fuelType=${t}`)]));
    return parse(Object.fromEntries(entries));
  },
};
