import sys,json,math,re,os
from collections import Counter,defaultdict
import numpy as np, pyarrow.parquet as pq, shapely
from shapely.ops import linemerge
T,W=sys.argv[1:3]
def enc(ps):
    o=[];pa=pb=0
    for x,y in ps:
        a,b=round(y*2e4),round(x*2e4)
        for v in(a-pa,b-pb):
            v=~(v<<1) if v<0 else v<<1
            while v>=32:o.append(chr((32|(v&31))+63));v>>=5
            o.append(chr(v+63))
        pa,pb=a,b
    return ''.join(o)
def dump(p,o):
    os.makedirs(os.path.dirname(p),exist_ok=True); json.dump(o,open(p,'w'),separators=(',',':'),ensure_ascii=False)
L={r['country']:shapely.from_wkb(r['geometry']) for r in pq.read_table(T+'/uk/land.parquet').to_pylist()}
gb=L['GB']
rings=lambda g,tol,mn:[[enc(r.coords) for r in [p.exterior,*[h for h in p.interiors if shapely.Polygon(h).area>5e-4]]] for p in shapely.simplify(g,tol).geoms if p.area>mn]
topo=json.load(open(T+'/geo/world-atlas-2.0.2/package/countries-10m.json'))
import subprocess
js="const t=require(process.argv[1]+'/geo/topojson-client-3.1.0/package/dist/topojson-client.js'),w=JSON.parse(require('fs').readFileSync(process.argv[1]+'/geo/world-atlas-2.0.2/package/countries-10m.json'));console.log(JSON.stringify(t.feature(w,w.objects.countries).features.filter(f=>['France','Belgium','Netherlands','Luxembourg','Switzerland','Austria','Italy','Spain','Portugal','Andorra','Czechia','Poland','Denmark','Sweden','Isle of Man','Germany','Norway','Jersey','Guernsey','Faeroe Is.'].includes(f.properties.name)).map(f=>[f.properties.name,f.geometry])))"
F=json.loads(subprocess.run(['node','-e',js,T],capture_output=True,text=True,check=True).stdout)
box=shapely.box(-30,38,24,70); oth=[]
for n,g in F:
    g=shapely.intersection(shapely.make_valid(shapely.geometry.shape(g)),box)
    oth+=[p for p in getattr(g,'geoms',[g]) if p.geom_type=='Polygon' and p.area>1e-3]
oth=[q for p in oth for q in [p.simplify(.008)] if q.geom_type=='Polygon' and q.area>1e-3]
O=[[enc(p.exterior.coords)] for p in oth]+rings(L['IE'],.001,1e-4)
t=pq.read_table(T+'/uk/roads.parquet'); g=shapely.from_wkb(t['geometry'].to_numpy(zero_copy_only=False)); c=np.array(t['class'].to_pylist())
near=gb.simplify(.002).buffer(.012); shapely.prepare(near)
def lines(k,tol,mn):
    G=g[c==k]; G=G[shapely.intersects(near,G)]
    G=list({x.wkb:x for x in G}.values()); m=linemerge(shapely.MultiLineString(G)); m=list(getattr(m,'geoms',[m]))
    m=[l for l in shapely.simplify(np.array(m),tol) if l.length>mn]; return m
M=[lines('motorway',.0003,.0008),lines('trunk',.0003,.0008),lines('primary',.0004,.001)]
dump(W+'/map.json',{'denmark':rings(gb,.0004,5e-5),'others':O,'roads':[[enc(l.coords) for l in m] for m in M]})
print('map.json',os.path.getsize(W+'/map.json')//1000,'KB',[len(m) for m in M],flush=True)
# places
P=[];V=[]
FIX={'Belfast City District':'Belfast'}
for r in pq.read_table(T+'/uk/places.parquet').to_pylist():
    n=(r['names'] or {}).get('primary'); k=r['class']
    if not n or k not in('city','town','village'): continue
    q=shapely.from_wkb(r['geometry']); n=FIX.get(n,n); pop=r['population'] or 0
    (V if k=='village' else P).append([n,round(q.y,3),round(q.x,3),pop,k])
TOP=['London','Birmingham','Manchester','Glasgow','Edinburgh','Cardiff','Belfast','Newcastle upon Tyne','Leeds','Aberdeen','Inverness','Plymouth','Norwich','Bristol','Liverpool']
P.sort(key=lambda p:(p[0] not in TOP or p[4]!='city',TOP.index(p[0]) if p[0] in TOP else 0,-p[3]))
seen=set(); towns=[]
for n,a,b,pop,k in P:
    if (n,round(a,1),round(b,1)) in seen: continue
    seen.add((n,round(a,1),round(b,1)))
    towns.append([n,a,b,0 if n in TOP and k=='city' else 7 if pop>180000 else 8 if pop>70000 or k=='city' else 9 if pop>20000 else 10])
dump(W+'/towns.json',towns); print('towns',len(towns),Counter(x[3] for x in towns))
# tiles of one degree: secondary, tertiary, villages
tile=defaultdict(lambda:{'r':[[],[]],'t':[]})
for i,(k,tol) in enumerate((('secondary',.0003),('tertiary',.0003))):
    for l in lines(k,tol,.0006):
        m=l.interpolate(.5,normalized=True) if l.length<.3 else None
        if m is not None: tile[(math.floor(m.y*2),math.floor(m.x))]['r'][i].append(enc(l.coords)); continue
        x0,y0,x1,y1=l.bounds
        for a in range(math.floor(y0*2),math.floor(y1*2)+1):
            for b in range(math.floor(x0),math.floor(x1)+1):
                q=shapely.intersection(l,shapely.box(b,a/2,b+1,(a+1)/2))
                for s in getattr(q,'geoms',[q]):
                    if s.geom_type=='LineString' and s.length: tile[(a,b)]['r'][i].append(enc(s.coords))
for n,a,b,pop,_ in sorted(V,key=lambda v:-v[3]): tile[(math.floor(a*2),math.floor(b))]['t'].append([n,a,b,12])
for (a,b),v in tile.items(): dump(f'{W}/roads/{a}_{b}.json',v)
s=sorted(os.path.getsize(f'{W}/roads/{f}') for f in os.listdir(W+'/roads')); print('tiles',len(s),'median',s[len(s)//2]//1000,'max',s[-1]//1000,'KB total',sum(s)//1000)
dump(W+'/tiles.json',sorted(f'{a}_{b}' for a,b in tile))
