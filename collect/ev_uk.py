"""UK charging: joins operators' open data (from fetch_ev_uk.py) with the OpenStreetMap list.
Usage: python3 collect/ev_uk.py RAWDIR > writes site/uk/ev.json. Prices are pence per kWh including VAT."""
import sys, os, json, math, re
from collections import Counter, defaultdict
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

RAW = sys.argv[1]
NAMES = {'chargy': 'char.gy', 'cps': 'ChargePlace Scotland', 'evolt': 'eVolt', 'pogo': 'PoGo Charge', 'urbanfox': 'Urban Fox', 'geniepoint': 'GeniePoint'}
feeds = {k: json.load(open(f'{RAW}/{k}.raw')) for k in NAMES if os.path.exists(f'{RAW}/{k}.raw')}
base = json.load(open('collect/chargers_uk.json'))
now = datetime.now(ZoneInfo('Europe/London'))
taken = min(os.path.getmtime(f'{RAW}/{k}.raw') for k in feeds)
STALE = (datetime.now(timezone.utc) - timedelta(days=60)).isoformat()[:19]
# ChargePlace Scotland, eVolt and PoGo share one system, and PoGo's prices are in the others' lists.
tariffs = {(k if k in ('chargy', 'urbanfox', 'geniepoint') else 'shared', t['id']): t for k, f in feeds.items() for t in f['tariffs']}

def dist(a, b): return math.hypot((a[0] - b[0]) * 111320, (a[1] - b[1]) * 111320 * math.cos(math.radians(a[0])))
def gross(c): return c['price'] * (1 + (20 if c.get('vat') is None else c['vat']) / 100)  # the feeds list prices before VAT
def money(x): return f'£{x:.2f}'.replace('.00', '')
def hours(s): return f'{s // 3600} hour{"s" * (s >= 7200)}' if s % 3600 == 0 else f'{s // 60} minutes'

def applies(r):
    if not r: return True
    if r.get('day_of_week') and now.strftime('%A').upper() not in r['day_of_week']: return False
    a, b, t = r.get('start_time'), r.get('end_time'), now.strftime('%H:%M')
    return not a or not b or a == b or (a <= t < b if a < b else t >= a or t < b)

def read(t):
    """Pence per kWh now, the lowest and highest in the week, and any other fees in words."""
    rates, live, notes = [], None, []
    if t['currency'] != 'GBP': return None, None, []
    for e in t['elements']:
        r = e.get('restrictions') or {}
        after = r.get('min_duration') or 0
        for c in e['price_components']:
            v = gross(c)
            if not v: continue
            if c['type'] == 'ENERGY':
                rates.append(v * 100)
                if live is None and applies(r) and not after: live = v * 100
            elif c['type'] == 'FLAT': notes.append(f'{money(v)} extra after {hours(after)}.' if after else f'Plus {money(v)} per charge.')
            elif c['type'] in ('TIME', 'PARKING_TIME'):
                what = 'while charging' if c['type'] == 'TIME' else 'while parked and not charging'
                notes.append(f'Plus {money(v)} an hour {what}{f" after {hours(after)}" if after else ""}.')
    return live, (min(rates), max(rates)) if rates else None, notes

PLUG = {'IEC_62196_T2': 'Type 2', 'IEC_62196_T1': 'Type 1', 'IEC_62196_T2_COMBO': 'CCS', 'CHADEMO': 'CHAdeMO', 'DOMESTIC_G': '3-pin'}
def kw(c):
    p = c.get('max_electric_power')
    if p: return p / 1000
    return (c.get('max_voltage') or 0) * (c.get('max_amperage') or 0) * (3 if c.get('power_type') == 'AC_3_PHASE' and (c.get('max_voltage') or 0) < 300 else 1.73 if c.get('power_type') == 'AC_3_PHASE' else 1) / 1000

places = [t for t in json.load(open('site/uk/towns.json'))]
for f in os.listdir('site/uk/roads'): places += json.load(open(f'site/uk/roads/{f}'))['t']
near = defaultdict(list)
for p in places: near[math.floor(p[1] * 5), math.floor(p[2] * 5)].append(p)
named = defaultdict(list)
for p in places: named[p[0].lower()].append(p[1:3])
def around(at):
    a, b = math.floor(at[0] * 5), math.floor(at[1] * 5)
    c = [(dist(at, p[1:3]), p[0]) for i in (-1, 0, 1) for j in (-1, 0, 1) for p in near[a + i, b + j]]
    return min(c)[1] if c and min(c)[0] < 12000 else None

out, stats = [], Counter()
grid = defaultdict(list)
def cell(at): return math.floor(at[0] * 200), math.floor(at[1] * 100)
def close(at, m, ok): 
    a, b = cell(at)
    return next((x for i in (-1, 0, 1) for j in (-1, 0, 1) for x in grid[a + i, b + j] if ok(x) and dist(x['at'], at) < m), None)

for k, f in feeds.items():
    for l in f['locations']:
        at = [round(float(l['coordinates'][x]), 5) for x in ('latitude', 'longitude')]
        ev = [e for e in l['evses'] if e['status'] != 'REMOVED']
        if l.get('publish') is False or l.get('country') != 'GBR' or not (49.8 < at[0] < 60.95 and -8.7 < at[1] < 1.9): stats[k, 'outside UK or hidden'] += 1; continue
        if not ev or (k in ('cps', 'evolt', 'pogo') and all(e['status'] == 'UNKNOWN' and e['last_updated'] < STALE for e in ev)): stats[k, 'silent for 60 days'] += 1; continue
        if re.search(r'private use|not public|\btest\b|swarco uk', l.get('name') or '', re.I): stats[k, 'private or test'] += 1; continue
        rows, fees, varies = Counter(), [], None
        for e in ev:
            for c in e['connectors']:
                t = [tariffs[key] for i in c.get('tariff_ids') or [] if (key := (k if k in ('chargy', 'urbanfox', 'geniepoint') else 'shared', i)) in tariffs]
                found = [x for x in map(read, t) if x[0]]
                live, span, notes = min(found, key=lambda x: x[0]) if found else (None, None, [])
                w = kw(c)
                rows[PLUG.get(c['standard'], 'Charger') + (f' {round(w)} kW' if w else ''), 0 if w <= 22.5 else 1 if w < 100 else 2, live and round(live, 1)] += 1
                fees += [n for n in notes if n not in fees]
                if span and span[1] - span[0] > .5: varies = span
        if varies: fees.insert(0, f'Between {varies[0]:.0f}p and {varies[1]:.0f}p depending on the time and day.')
        s = dict(b=NAMES[k], n=(l.get('name') or l.get('address') or NAMES[k]).strip(), s=(l.get('address') or '').strip(), z=(l.get('postal_code') or '').strip().upper(), c=(l.get('city') or '').strip(), at=at, rows=rows)
        if fees: s['f'] = fees
        if varies: s['v'] = 1
        # Lamp-post chargers along one street become one place.
        x = close(at, 60, lambda x: x['b'] == s['b'] and x.get('f') == s.get('f'))
        if x: x['rows'] += rows; stats[k, 'joined'] += 1; continue
        # Some feeds give a city that is far away; searching for it should not lead here.
        same = named.get(s['c'].lower())
        if same and min(dist(at, x) for x in same) > 25000: s['c'] = ''; stats[k, 'wrong city'] += 1
        w = around(at)
        if w: s['w'] = w
        m = [n for n, (a, b, r) in base['cities'].items() if dist(at, (a, b)) < r and n not in (w, s['c'])]
        if m: s['m'] = m
        grid[cell(at)].append(s); out.append(s); stats[k, 'places'] += 1
for s in out:
    s['p'] = [[n + (f' × {q}' if q > 1 else ''), i, p] for (n, i, p), q in sorted(s.pop('rows').items(), key=lambda r: (r[0][2] is None, r[0][2] or 0, r[0][0]))]
own = {NAMES[k] for k in feeds}
for s in base['s']:
    known = {'Pogo Charge': 'PoGo Charge', 'PoGo': 'PoGo Charge', 'UrbanFox': 'Urban Fox'}.get(s['b'], s['b'])
    if close(s['at'], 100, lambda x: x['b'] == known) or close(s['at'], 40, lambda x: s['b'] == 'Unknown operator'): stats['osm', 'already listed'] += 1; continue
    # The operator no longer lists it: some Scottish councils, for one, have changed company.
    if known in own:
        stats['osm', 'operator unsure'] += 1
        s = {**s, 'b': 'Unknown operator', 'n': 'Unknown operator' if s['n'] == s['b'] else s['n']}
    out.append(s); stats['osm', 'kept'] += 1
priced = sum(any(p[2] for p in s['p']) for s in out)
if priced < 1000: sys.exit(f'only {priced} places have a price')
json.dump({'t': datetime.fromtimestamp(taken, timezone.utc).isoformat(timespec='seconds'), 'who': sorted(own), 's': out}, open('site/uk/ev.json', 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(out), 'places,', priced, 'with a price'); print(dict(stats))
print(Counter(s['b'] for s in out if any(p[2] for p in s['p'])))
