# Fuel and EV prices in Denmark

A map of petrol, diesel and public charging prices. GitHub collects the prices every hour and publishes the page, with no server.

**Set up once:** Settings → Pages → Source: *GitHub Actions*. Then Actions → *Update prices* → *Run workflow*.

- `site/` is the web page
- `collect/fuel.js` gets fuel prices, `collect/ev.py` gets charging prices
- `collect/chargers.json` holds charger locations from OpenStreetMap (© OpenStreetMap contributors, ODbL), via Overture Maps
- `collect/locations.json` holds positions for stations whose company publishes only an address

Prices belong to the companies that publish them. Check the price at the station.
