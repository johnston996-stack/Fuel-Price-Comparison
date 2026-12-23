import { getJson } from '../http.js';
import { station } from '../normalize.js';

export const parse = (data) => data.items.map((s) => station({
  id: s.facility_number, brand: 'OK', name: `OK ${s.city}`,
  street: `${s.street} ${s.house_number ?? ''}`, postcode: s.postal_code, city: s.city,
  lat: s.coordinates?.latitude, lon: s.coordinates?.longitude,
  // last_updated_time is only the time of the request, so it is not shown as the price's age.
  products: s.prices.map((p) => ({ name: p.product_name, price: p.price })),
}));

export default { id: 'ok', name: 'OK', fetch: async () => parse(await getJson('https://mobility-prices.ok.dk/api/v1/fuel-prices')) };
