import { getJson } from '../http.js';
import { station, toTime } from '../normalize.js';

// The docs show a bare array in the text and a "Data" wrapper in the field table.
export const parse = (data) => (Array.isArray(data) ? data : data.Data ?? data.data).map((s) => station({
  id: s.stationId, brand: 'Uno-X', name: `Uno-X ${s.stationName}`,
  street: s.address?.addressHouseNumber, postcode: s.address?.postalCode, city: s.address?.city,
  lat: s.address?.coordinates?.latitude, lon: s.address?.coordinates?.longitude,
  products: (s.products ?? []).map((p) => ({ name: p.productName, price: p.price, updated: toTime(p.lastUpdated, 'UTC') })),
}));

export default {
  id: 'unox', name: 'Uno-X', needs: ['UNOX_CLIENT_ID', 'UNOX_CLIENT_SECRET'],
  async fetch() {
    const basic = Buffer.from(`${process.env.UNOX_CLIENT_ID}:${process.env.UNOX_CLIENT_SECRET}`).toString('base64');
    const { access_token: token } = await getJson('https://auth.unoxmobility.net/realms/production-api-gateway/protocol/openid-connect/token', {
      method: 'POST', body: new URLSearchParams({ grant_type: 'client_credentials' }), headers: { authorization: `Basic ${basic}` },
    });
    return parse(await getJson('https://api.unoxmobility.net/gasstations/v1/getStationsAndPrices', { headers: { authorization: `Bearer ${token}` } }));
  },
};
