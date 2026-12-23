import { getJson } from '../http.js';
import { station } from '../normalize.js';

const titleCase = (s) => s.toLowerCase().replace(/(^|[\s\-/(.,])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

export const parse = (data) => data.sites.map((s) => {
  const ingo = /^ingo/i.test(s.name);
  return station({
    id: s.id, brand: ingo ? 'INGO' : 'Circle K',
    name: titleCase(s.name).replace(/^Ingo/, 'INGO').replace(/\s+,/g, ','),
    street: s.address?.street, postcode: s.address?.postalCode, city: s.address?.city,
    products: (s.fuelPrices ?? []).map((p) => ({ name: p.displayName, price: p.price, updated: p.lastUpdated })),
  });
});

export default {
  id: 'circlek', name: 'Circle K and INGO',
  fetch: async () => parse(await getJson('https://api.circlek.com/eu/prices/v1/fuel/countries/DK', { headers: { 'X-App-Name': 'PRICES' } })),
};
