import { getJson } from '../http.js';
import { station } from '../normalize.js';

/** "Vejlevej 145 Horsens 8700 Danmark" -> its parts. */
export function splitAddress(address) {
  const a = address.replace(/\s+/g, ' ').trim();
  const m = a.match(/^(.*?)\s*(\d{4})(?:\s+Danmark)?$/i);
  if (!m) return { street: a, postcode: '', city: '' };
  const s = m[1].match(/^(.*?\s\d+(?:\s?[a-z](?=\s|$))?(?:\s?-\s?\d+)?),?\s+(.+)$/i);
  return s ? { street: s[1], postcode: m[2], city: s[2] } : { street: m[1], postcode: m[2], city: '' };
}

export const parse = (rows) => rows.map((s) => {
  const brand = /f24/i.test(s.stationName) ? 'F24' : 'Q8';
  const at = splitAddress(s.address);
  return station({
    id: s.stationId, brand, name: `${brand} ${at.city}`, ...at,
    products: s.products.map((p) => ({ name: p.productName, price: p.price, updated: p.priceChangeDate })),
  });
});

export default {
  id: 'q8', name: 'Q8 and F24',
  async fetch() {
    const rows = [];
    for (let page = 1, pages = 1; page <= pages && page <= 20; page++) {
      const { data } = await getJson(`https://beta.q8.dk/Station/GetStationPrices?page=${page}&pageSize=2000`);
      rows.push(...data.stationsPrices);
      pages = data.totalPages;
    }
    return parse(rows);
  },
};
