import test from 'node:test';
import assert from 'node:assert/strict';
import { classify, toPosition, toPrice, toTime } from '../collect/normalize.js';
import { pick, splitStreet } from '../collect/geocode.js';
import { parse as circlek } from '../collect/sources/circlek.js';
import { parse as goon } from '../collect/sources/goon.js';
import { parse as oil } from '../collect/sources/oil.js';
import { splitAddress } from '../collect/sources/q8.js';
import { parse as unox } from '../collect/sources/unox.js';

test('every product name seen in the feeds lands in the right category', () => {
  const expected = {
    petrol95: ['Blyfri 95', 'Benzin 95', 'miles 95', 'MILES 95', 'GoEasy 95 E10', 'Blyfri 95 E10'],
    petrolPremium: ['Oktan 100', 'V-Power', 'UPGRADE 95', 'miles+ 95', 'milesPLUS95', 'GoEasy 95 Extra E5', 'Blyfri 100 E5'],
    diesel: ['Diesel', 'Svovlfri Diesel', 'FuelSave Diesel', 'Miles Diesel', 'GoEasy Diesel', 'Diesel B7'],
    dieselPremium: ['V-Power Diesel', 'miles+ diesel', 'milesPLUS Di', 'GoEasy Diesel Extra'],
    hvo: ['Neste MY (HVO100)', 'BIO100 Diesel'],
    null: ['AdBlue', 'HPC', '', null],
  };
  for (const [fuel, names] of Object.entries(expected)) for (const n of names) assert.equal(String(classify(n)), fuel, String(n));
});

test('prices and positions outside plausible ranges are dropped', () => {
  assert.equal(toPrice('13,49'), 13.49);
  for (const bad of [0, null, '', 'x', 1349]) assert.equal(toPrice(bad), null);
  assert.deepEqual(toPosition('55,568', '9,707'), [55.568, 9.707]);
  assert.equal(toPosition(0, 0), null);
  assert.equal(toPosition(null, null), null);
});

test('times without a zone are Danish, summer and winter', () => {
  assert.equal(toTime('2026-12-23 11:00:00'), '2026-12-23T10:00:00.000Z');
  assert.equal(toTime('2026-07-01T11:00:00.000'), '2026-07-01T09:00:00.000Z');
  assert.equal(toTime('2026-07-01 11:00:00.123456', 'UTC'), '2026-07-01T11:00:00.123Z');
  assert.equal(toTime('2026-12-23T11:00:00Z'), '2026-12-23T11:00:00.000Z');
  assert.equal(toTime('nonsense'), null);
});

test('Q8 addresses split', () => {
  assert.deepEqual(splitAddress('Vejlevej 145 Horsens 8700 Danmark'), { street: 'Vejlevej 145', postcode: '8700', city: 'Horsens' });
  assert.deepEqual(splitAddress('Ørestads boulevard 4 København s 2300 Danmark'), { street: 'Ørestads boulevard 4', postcode: '2300', city: 'København s' });
});

test('Circle K feed separates INGO', () => {
  const [a, b] = circlek({ sites: [{ id: '1', name: 'INGO TINGLEV', address: {}, fuelPrices: [] }, { id: '2', name: 'CIRCLE K SØNDERBRO,  AALBORG', address: {} }] });
  assert.deepEqual([a.brand, a.name, b.brand, b.name], ['INGO', 'INGO Tinglev', 'Circle K', 'Circle K Sønderbro, Aalborg']);
});

test('OIL! merges its per-fuel responses, including GPS without a comma', () => {
  const row = { station_id: 1, station_name: 'OIL!', address: 'Vandmandens Kvarter 2, 6710 Esbjerg', gps: '55.5189 N 8.4132 E', updated: '2026-12-23 11:00:00' };
  const [s] = oil({ '95E10': [{ ...row, '95E10': 13.49 }], DieselB7: [{ ...row, DieselB7: 14.69 }] });
  assert.deepEqual(s.prices, { petrol95: 13.49, diesel: 14.69 });
  assert.deepEqual(s.position, [55.5189, 8.4132]);
});

test("Go'on and Uno-X match the examples in their documentation", () => {
  const [g] = goon({ stations: [{ stationId: '17', street: 'Sorøvej', houseNumber: '13', postalCode: '4200', city: 'Slagelse', coordinates: { latitude: 55.4098933937, longitude: 11.3756998761 }, prices: [{ productName: 'Blyfri 95', price: 13.39, lastUpdated: '2025-12-10T09:20:10+00:00' }] }] });
  assert.equal(g.prices.petrol95, 13.39);
  const u = [{ stationId: 2, stationName: 'Fredericia Vejlevej', address: { addressHouseNumber: 'Vejlevej 141', postalCode: '7000', city: 'Fredericia', coordinates: { latitude: '55,568269773969', longitude: '9,707150459289' } }, products: [{ productName: 'Blyfri 100 E5', price: 15.29, lastUpdated: '2025-11-26 11:21:13.210000' }] }];
  for (const shape of [u, { Data: u }]) {
    const [s] = unox(shape);
    assert.equal(s.prices.petrolPremium, 15.29);
    assert.equal(s.position[0], 55.568269773969);
    assert.equal(s.products[0].updated, '2025-11-26T11:21:13.210Z');
  }
});

test('address lookups accept only the right road and postcode', () => {
  const s = { brand: 'INGO', street: 'Åbenråvej 1', postcode: '6400' };
  const hit = (road, extra = {}, more = {}) => ({ lat: '54.91', lon: '9.79', display_name: 'x', address: { postcode: '6400', road, ...extra }, ...more });
  assert.deepEqual(pick([hit('Gammel Aabenraavej', { house_number: '1' })], s), null);
  assert.deepEqual(pick([hit('Aabenraavej', { house_number: '1' })], s), [54.91, 9.79]);
  assert.deepEqual(pick([hit('Aabenraavej', { house_number: '9' })], s), [54.91, 9.79, 1]);
  assert.deepEqual(pick([hit('Aabenraavej', {}, { type: 'fuel', display_name: 'Ingo, Aabenraavej' })], s), [54.91, 9.79]);
  assert.equal(pick([hit('Aabenraavej', { postcode: '8000', house_number: '1' })], s), null);
  assert.deepEqual(splitStreet('Hovedgaden 2 A, Lind'), { road: 'Hovedgaden', number: '2A' });
  assert.deepEqual(splitStreet('Sdr. Boulevard 4 a'), { road: 'Søndre Boulevard', number: '4a' });
  assert.deepEqual(splitStreet('Jegstrupvej 18-20'), { road: 'Jegstrupvej', number: '18' });
  assert.deepEqual(splitStreet('Tårnvej 300/tæbyvej'), { road: 'Tårnvej', number: '300' });
});

