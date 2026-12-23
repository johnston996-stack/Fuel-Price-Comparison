"""Collects charging prices into site/data/ev.json. Runs after fuel.js.

Prices: Spirii's open AFIR feed (22 operators) and OK's own price page.
Locations for everyone else: OpenStreetMap, saved in chargers.json.
"""
import json,re,sys,math,time,gzip,html,urllib.request
from pathlib import Path
from collections import Counter,defaultdict
from datetime import datetime,date
from zoneinfo import ZoneInfo
HERE=Path(__file__).parent; DATA=HERE.parent/'site'/'data'
CPH=ZoneInfo('Europe/Copenhagen')
CPO=[1,4,7,8,10,16,20,25,36,37,44,47,50,56,57,59,83,84,90,99,106,140]
def get(url):
    for n in range(3):
        try:
            r=urllib.request.Request(url,headers={'User-Agent':'tankpriser/1.0','Accept-Encoding':'gzip'})
            b=urllib.request.urlopen(r,timeout=60).read()
            return gzip.decompress(b) if b[:2]==b'\x1f\x8b' else b
        except Exception as e: err=e; time.sleep(3*(n+1))
    raise err
def ok_prices():
    """Guide prices for normal, fast and ultra-fast; all three or none."""
    t=html.unescape(re.sub(r'<[^>]+>',' ',get('https://www.ok.dk/privat/produkter/opladning/ude/ladestander-priser').decode()))
    p=[re.search(k+r'[^)]*\)\s*(\d+,\d\d)\s*kr',t) for k in('Normallader','Hurtiglader','Lynlader')]
    v=[float(m[1].replace(',','.')) for m in p if m]
    if len(v)!=3 or not all(1<x<15 for x in v): raise ValueError("OK's price page has changed")
    return v
try: OK_PRICE=ok_prices()
except Exception as e: print('::warning::OK charging prices:',e); OK_PRICE=[None]*3
print('OK',OK_PRICE)
PRIV=re.compile(r'\bprivate?\b|\bkun\s+(for\s+)?(medarbejder|ansatte|beboer|gæster|kunder|personale|lejere)|employees?\s+only|ikke\s+offentlig|lukket\s+(hegn|varegård|parkering|område)|⛔|\btest\b',re.I)
val=lambda x:x.get('value') if isinstance(x,dict) else x
def ml(x):
    v=(x or {}).get('values') or []; return (v[0].get('value') or '').strip() if v else ''
def find(o,k):
    if isinstance(o,dict):
        if k in o:return o[k]
        o=o.values()
    elif not isinstance(o,list):return None
    for v in o:
        r=find(v,k)
        if r is not None:return r
def mins(t): h,m=t.split(':')[:2]; return min(1440,int(h)*60+int(m))
def tariff(ep):
    w=[];fb=start=None;fee=[]
    for p in ep:
        v=p.get('value')
        if v is None: continue
        if p.get('taxIncluded') is False: r=p.get('taxRate') or 0; v*=1+(r if r<=1 else r/100)
        k=val(p.get('priceType')); o=p.get('overallPeriod')
        if k=='pricePerKWh':
            if not o: fb=v if fb is None else fb; continue
            a=date.fromisoformat(o['overallStartTime'][:10]); b=o.get('overallEndTime'); b=b and date.fromisoformat(b[:10]); n=0
            for q in o.get('validPeriod') or []:
                for d in q.get('recurringTimePeriodOfDay') or []: w.append((a,b,mins(d['startTimeOfPeriod']),mins(d['endTimeOfPeriod']),v)); n+=1
            if not n: w.append((a,b,0,1440,v))
        elif k=='flatRate': start=v
        elif k=='pricePerMinute': fee.append((v,(p.get('timeBasedApplicability') or {}).get('fromMinute') or 0))
    return w,fb,start,fee
def at(t,when):
    w,fb,_,_=t; d=when.date(); m=when.hour*60+when.minute
    c=[x for x in w if x[0]<=d and(x[1] is None or d<=x[1]) and ((x[2]<=m<x[3]) if x[2]<x[3] else (m>=x[2] or m<x[3]))]
    return max(c,key=lambda x:x[0])[4] if c else fb
cls=lambda kw:0 if kw<=22.5 else 1 if kw<100 else 2
LAB={'iec62196T2':'Type 2','iec62196T2COMBO':'CCS','chademo':'CHAdeMO'}
NAME={'Spirii ApS':'Spirii','DEAS A/S':'DEAS','EDF Danmark A/S':'EDF','EBO Consult A/S':'EBO','CL Electric A/S':'CL Electric'}
now=None;out=[];stat=Counter()
failed=[]
for cpo in CPO:
    st={}
    try:
        D,S=[json.loads(get(f'https://api.spirii.com/v2/afir/energy-infrastructure-{k}?cpoId={cpo}&countryIsos=DK')) for k in('tables','statuses')]
        time.sleep(.25)
    except Exception as e: failed.append(cpo); print(f'::warning::Spirii feed {cpo}:',e); continue
    for x in find(S,'energyInfrastructureSiteStatus') or []:
        for y in x.get('energyInfrastructureStationStatus') or []:
            for z in y.get('refillPointStatus') or []:
                q=z['aegiElectricChargingPointStatus']; u=q.get('energyRateUpdate') or []
                st[q['reference']['idG']]=u[0].get('energyPrice') if u else None
    pub=find(D,'publicationTime')
    n=datetime.fromisoformat(pub.replace('Z','+00:00')).astimezone(CPH) if pub else now; now=max(now,n) if now else n
    for tb in find(D,'energyInfrastructureTable') or []:
      for s in tb.get('energyInfrastructureSite') or []:
        c=find(s['locationReference'],'coordinatesForDisplay'); a=find(s['locationReference'],'address') or {}
        name=ml(s.get('name')); op=ml(find(s.get('operator'),'name')); op=NAME.get(op,op)
        if not c or PRIV.search(name): stat['private/noloc']+=1; continue
        g=defaultdict(int); fees=set(); vary=None
        for sn in s.get('energyInfrastructureStation') or []:
            for r in sn.get('refillPoint') or []:
                p=r.get('aegiElectricChargingPoint')
                if not p: continue
                kw=max([(k.get('maxPowerAtSocket') or 0)/1000 for k in p.get('connector') or []]+[0])
                typ=next((LAB[val(k['connectorType'])] for k in sorted(p.get('connector') or [],key=lambda k:-(k.get('maxPowerAtSocket') or 0)) if val(k.get('connectorType')) in LAB),'Charger')
                ep=st.get(p['idG'])
                if ep is None:
                    ep=next((r['energyPrice'] for e in p.get('electricEnergy') or [] for r in e.get('energyRate') or [] if val(r.get('ratePolicy')) in(None,'adHoc') and r.get('energyPrice') and (r.get('applicableCurrency') or ['DKK'])[0]=='DKK'),None)
                price=None
                if ep:
                    t=tariff(ep); price=at(t,n)
                    if price is not None: price=round(price,2)
                    if price is not None and not .3<=price<=15: stat['odd price %s'%price]+=1; price=None
                    if price is not None:
                        if t[2]: fees.add('Start fee %s kr'%(('%.2f'%t[2]).replace('.',',')))
                        for v,m in t[3]:
                            if v: fees.add(('%.2f'%v).replace('.',',')+' kr/min'+(' after %d min'%m if m else ' extra'))
                        if len({x[4] for x in t[0]})>1: vary=1
                if kw==0: kw=22 if val(p.get('currentType'))=='ac' else 50
                g[(typ,round(kw),cls(kw),price)]+=1
        if not g: stat['nocp']+=1; continue
        street='';
        for l in a.get('addressLine') or []: street=street or ml(l.get('text'))
        out.append(dict(b=op,n=name if name and name.lower()!=street.lower() else op+' '+ml(a.get('city')),s=street,z=a.get('postcode') or '',c=ml(a.get('city')),at=[round(c['latitude'],5),round(c['longitude'],5)],
          p=[[f'{k[0]} {k[1]} kW × {v}',k[2],k[3]] for k,v in sorted(g.items(),key=lambda i:(i[0][1],i[0][3] or 0))],f=sorted(fees),v=vary or 0))
print('Spirii',len(out),dict(stat))
if len(out)<500: sys.exit('Too few charging prices; the site keeps its last good copy')
# OpenStreetMap for everyone else
dist=lambda a,b:math.hypot((a[0]-b[0])*111320,(a[1]-b[1])*62500)
grid=defaultdict(list)
cell=lambda p:(int(p[0]*200),int(p[1]*100))
def near(p,r):
    a,b=cell(p); return [x for i in(-1,0,1) for j in(-1,0,1) for x in grid[a+i,b+j] if dist(x['at'],p)<=r]
for x in out: grid[cell(x['at'])].append(x)
FEED={x['b'].lower().split()[0] for x in out}
ALIAS=[('clever','Clever'),('e.on','E.ON'),('e-on','E.ON'),('eon','E.ON'),('norlys','Norlys'),('ewii','EWII'),('circle k','Circle K'),('spirii','Spirii'),('monta','Monta'),('tesla','Tesla'),('shell','Shell Recharge'),('q8','Q8'),('allego','Allego'),('uno-x','Uno-X'),('eviny','Eviny'),('powergo','PowerGo'),('ionity','IONITY'),('lidl','Lidl'),('fastned','Fastned'),('sperto','Sperto'),('ok','OK'),('lectricit','EDF'),('edf','EDF'),('verdo','Verdo'),('aura','Aura')]
def opn(g):
    v=g.get('operator') or g.get('brand') or g.get('network') or ''
    l=v.lower()
    return next((n for k,n in ALIAS if (l==k or l.startswith(k+' ') or (k!='ok' and l.startswith(k)) or (k=='lectricit' and k in l))),v)
def kw(s):
    m=re.findall(r'(\d+(?:[.,]\d+)?)\s*(kw|kva|w)?',(s or '').lower()); 
    v=[float(a.replace(',','.'))/(1000 if u=='w' or (not u and float(a.replace(',','.'))>1000) else 1) for a,u in m]; return max(v) if v else 0
S2=Counter()
for lat,lon,label,g in json.loads((HERE/'chargers.json').read_text('utf-8')):
    if g.get('access') in('private','no','employees','residents','permit') or g.get('motorcar')=='no' or (g.get('bicycle')=='yes' and g.get('motorcar')!='yes'): S2['not public']+=1; continue
    pos=[lat,lon]; op=opn(g)
    if any(x['b']==op or not op or x['b'].lower().split()[0]==op.lower().split()[0] for x in near(pos,150 if op.lower().split(' ')[0] in FEED else 60)): S2['dup']+=1; continue
    ps=[]
    for k,l in(('type2','Type 2'),('type2_cable','Type 2'),('type2_combo','CCS'),('chademo','CHAdeMO')):
        n=g.get('socket:'+k)
        if n and n!='no':
            w=kw(g.get(f'socket:{k}:output')) or (kw(g.get('charging_station:output')) if k!='chademo' else 0)
            q=int(n) if n.isdigit() else 0
            c=(cls(w) if w else 0 if 'type2'==k or k=='type2_cable' else None)
            ps.append([l+(f' {round(w)} kW' if w else '')+(f' × {q}' if q else ''),c,OK_PRICE[c] if op=='OK' and c is not None else None])
    if not ps:
        w=kw(g.get('charging_station:output')); q=g.get('capacity','')
        ps=[['Charger'+(f' {round(w)} kW' if w else '')+(f' × {q}' if q.isdigit() else ''),cls(w) if w else None,OK_PRICE[cls(w)] if op=='OK' and w else None]]
    b=op or 'Unknown operator'
    n=label.strip()
    x=dict(b=b,n=n if n and n.lower()!=b.lower() else b,s=(g.get('addr:street','')+' '+g.get('addr:housenumber','')).strip(),z=g.get('addr:postcode',''),c=g.get('addr:city',''),at=pos,p=ps,f=[],v=0,o=1)
    if any(y.get('o') and y['b']==b for y in near(pos,60)): S2['same site']+=1; continue
    out.append(x); grid[cell(pos)].append(x)
print('OpenStreetMap',dict(S2),'total',len(out),'with a price',sum(any(q[2] for q in x['p']) for x in out))
fuel=json.loads((DATA/'stations.json').read_text('utf-8'))['s']
for x in out:
    if not x['c']:
        q=min(fuel,key=lambda y:dist(y['at'],x['at']))
        if dist(q['at'],x['at'])<12000: x['wz']=q['z']; x['w']=re.sub(r'\s+[a-zæøå]$',lambda m:m[0].upper(),q['c'])
(DATA/'ev.json').write_text(json.dumps({'t':now.isoformat(),'s':out},ensure_ascii=False,separators=(',',':')),'utf-8')
