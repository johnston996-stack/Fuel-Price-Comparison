import { getJson } from '../http.js';
import { station } from '../normalize.js';

const titleCase = (s) => String(s ?? '').toLowerCase().replace(/(^|[\s\-/.])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());

export const parse = (data) => data.map((s) => station({
  id: s.stationId, brand: 'Shell', name: `Shell ${titleCase(s.city)}`,
  street: `${titleCase(s.street)} ${s.houseNumber ?? ''}`, postcode: s.postalCode, city: titleCase(s.city),
  lat: s.coordinates?.latitude, lon: s.coordinates?.longitude,
  products: s.prices.map((p) => ({ name: p.productName, price: p.price, updated: p.lastUpdated })),
}));

export default { id: 'shell', name: 'Shell', fetch: async () => parse(await getJson('https://shellpumpepriser.geoapp.me/v1/prices')) };
