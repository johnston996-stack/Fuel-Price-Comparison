import sys,re,json,math,pyarrow.parquet as pq,shapely
from collections import Counter,defaultdict
T,W=sys.argv[1:3]
land=[shapely.from_wkb(a['geometry']) for a in pq.read_table(T+'/uk/land.parquet').to_pylist() if a['country']=='GB'][0].simplify(.001).buffer(.003);shapely.prepare(land)
dist=lambda a,b:math.hypot((a[0]-b[0])*111320,(a[1]-b[1])*111320*math.cos(math.radians(a[0])))
towns=json.load(open(W+'/towns.json')); vill=[v for f in json.load(open(W+'/tiles.json')) for v in json.load(open(f'{W}/roads/{f}.json'))['t']]
tg=defaultdict(list)
for x in towns+vill: tg[(math.floor(x[1]*5),math.floor(x[2]*5))].append(x)
pops={}
for r in pq.read_table(T+'/uk/places.parquet').to_pylist():
    if r['class']=='city' and (r['population'] or 0)>1.4e5: q=shapely.from_wkb(r['geometry']); pops[r['names']['primary'].replace(' City District','')]=(q.y,q.x,min(25000,2300*math.sqrt(r['population']/1e4)**.75))
ALIAS=[('pod point','Pod Point'),('podpoint','Pod Point'),('bp pulse','bp pulse'),('bp','bp pulse'),('polar','bp pulse'),('chargemaster','bp pulse'),('chargeplace','ChargePlace Scotland'),('source london','Source London'),('instavolt','InstaVolt'),('tesla','Tesla'),('gridserve','GRIDSERVE'),('connected kerb','Connected Kerb'),('osprey','Osprey'),('geniepoint','GeniePoint'),('believ','Believ'),('ecarni','ecarNI'),('ubitricity','ubitricity'),('evolt','eVolt'),('swarco','eVolt'),('mer','Mer'),('shell','Shell Recharge'),('esb','ESB Energy'),('char.gy','char.gy'),('be ev','Be.EV'),('be.ev','Be.EV'),('rolec','Rolec'),('motor fuel','MFG'),('mfg','MFG'),('ionity','IONITY'),('allego','Allego'),('fastned','Fastned'),('totalenergies','TotalEnergies'),('zest','Zest'),('evc','EVC')]
def opn(g):
    v=(g.get('operator') or g.get('brand') or g.get('network') or '').strip(); l=v.lower()
    if l in('private','yes','no','unknown','various'): return ''
    return next((n for k,n in ALIAS if l==k or l.startswith(k+' ') or l.startswith(k+',') or (len(k)>4 and l.startswith(k))),v)
cls=lambda w:0 if w<=22.5 else 1 if w<100 else 2
def kw(s):
    v=[float(a.replace(',','.'))/(1000 if u=='w' or (not u and float(a.replace(',','.'))>1000) else 1) for a,u in re.findall(r'(\d+(?:[.,]\d+)?)\s*(kw|kva|w)?',(s or '').lower())]; v=[x for x in v if 1<x<=1000]; return max(v) if v else 0
out=[];grid=defaultdict(list);S=Counter()
cell=lambda p:(int(p[0]*200),int(p[1]*100))
for r in pq.read_table(T+'/uk/ev.parquet').to_pylist():
    g=dict(r['source_tags']); p=shapely.from_wkb(r['geometry']).centroid
    if not land.contains(p): S['not UK']+=1; continue
    if g.get('access') in('private','no','employees','residents','permit','staff','delivery','taxi') or (g.get('operator') or '').lower()=='private' or g.get('motorcar')=='no' or (g.get('bicycle') in('yes','designated') and g.get('motorcar')!='yes' and 'socket:type2_combo' not in g and 'socket:type2' not in g): S['not public']+=1; continue
    at=[round(p.y,5),round(p.x,5)]; b=opn(g) or 'Unknown operator'; a,o=cell(at)
    if any(y['b']==b and dist(y['at'],at)<40 for i in(-1,0,1) for j in(-1,0,1) for y in grid[a+i,o+j]): S['same site']+=1; continue
    ps=[]
    for k,l in(('type2','Type 2'),('type2_cable','Type 2'),('type1','Type 1'),('type2_combo','CCS'),('chademo','CHAdeMO'),('tesla_supercharger_ccs','CCS'),('tesla_supercharger','Tesla')):
        n=g.get('socket:'+k)
        if n and n!='no':
            w=kw(g.get(f'socket:{k}:output')); q=int(n) if n.isdigit() else 0
            ps.append([l+(f' {round(w)} kW' if w else '')+(f' × {q}' if q else ''),cls(w) if w else 0 if l in('Type 1','Type 2') else None,None])
    if not ps:
        w=kw(g.get('charging_station:output')); q=g.get('capacity','')
        ps=[['Charger'+(f' {round(w)} kW' if w else '')+(f' × {q}' if q.isdigit() else ''),cls(w) if w else None,None]]
    ta,tb=math.floor(at[0]*5),math.floor(at[1]*5)
    near=sorted((dist(at,(y[1],y[2])),y[0]) for i in(-1,0,1) for j in(-1,0,1) for y in tg[ta+i,tb+j])[:1]
    n=((r['names'] or {}).get('primary') or '').strip()
    x=dict(b=b,n=n if n and n.lower()!=b.lower() else b,s=(g.get('addr:housenumber','')+' '+g.get('addr:street','')).strip(),z=g.get('addr:postcode','').upper(),c=g.get('addr:city') or g.get('addr:town') or g.get('addr:village') or '',at=at,p=ps,o=1)
    if near and near[0][0]<12000: x['w']=near[0][1]
    m=[k for k,(la,lo,rad) in pops.items() if dist(at,(la,lo))<rad and k not in(x.get('w'),x['c'])]
    if m: x['m']=m
    out.append(x);grid[a,o].append(x)
json.dump({'cities':{k:[round(v[0],3),round(v[1],3),round(v[2])] for k,v in pops.items()},'s':out},open(sys.argv[3],'w'),ensure_ascii=False,separators=(',',':'))
print(len(out),dict(S),'no town',sum('w' not in x and not x['c'] for x in out)); print(Counter(x['b'] for x in out).most_common(24)); print({k:round(v[2]) for k,v in list(pops.items())[:6]}); print('London',sum('London' in(x.get('m') or [])+[x['c']] for x in out)); print(out[5],out[4000])
