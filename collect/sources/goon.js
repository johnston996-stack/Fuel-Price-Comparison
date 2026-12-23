import { getJson } from '../http.js';
import { station } from '../normalize.js';

export const parse = (data) => data.stations.map((s) => station({
  id: s.stationId, brand: "Go'on", name: `Go'on ${s.city ?? ''}`,
  street: `${s.street ?? ''} ${s.houseNumber ?? ''}`, postcode: s.postalCode, city: s.city,
  lat: s.coordinates?.latitude, lon: s.coordinates?.longitude,
  products: (s.prices ?? []).map((p) => ({ name: p.productName, price: p.price, updated: p.lastUpdated })),
}));

export default {
  id: 'goon', name: "Go'on", needs: ['GOON_API_KEY'],
  fetch: async () => parse(await getJson('https://goon.nu/wp-json/goon/v1/pump-prices', { headers: { authorization: `Bearer ${process.env.GOON_API_KEY}` } })),
};
