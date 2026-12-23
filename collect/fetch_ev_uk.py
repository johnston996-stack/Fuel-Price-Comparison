"""Downloads UK operators' open data: python3 collect/fetch_ev_uk.py OUTDIR [name…]. Monta also has a feed, but without prices."""
import sys,json,time,urllib.request,urllib.error
S='https://info.smartcharging.uk/public_feed/locations/'
F={'chargy':('https://char.gy/open-ocpi/locations','https://char.gy/open-ocpi/tariffs',50,5),'cps':(S+'2463',S+'2463/tariffs',500,.6),'evolt':(S+'3666',S+'3666/tariffs',500,.6),'pogo':(S+'4009',S+'4009/tariffs',500,.6),'urbanfox':('https://api.urbanfox.network/api/opendata/locations','https://api.urbanfox.network/api/opendata/tariffs',100,.6),'geniepoint':('https://opendata.geniepoint.co.uk/locations','https://opendata.geniepoint.co.uk/tariffs',0,1)}
def get(u):
    for i in range(5):
        try:
            with urllib.request.urlopen(urllib.request.Request(u,headers={'User-Agent':'fuel-price-comparison','Accept':'application/json'}),timeout=60) as r: return json.load(r),r.headers
        except Exception as e:
            print('retry',u,e,flush=True)
            if i==4: raise
            time.sleep(20*(i+1))
def pages(u,n,wait):
    out=[];o=0
    while True:
        d,h=get(u+(f'?limit={n}&offset={o}' if n else '')); out+=d['data']; total=int(h.get('X-Total-Count') or 0); o+=n
        if not n or not d['data'] or o>=total: return out,total
        time.sleep(wait)
for k in sys.argv[2:] or F:
    l,t,n,w=F[k]; L,a=pages(l,n,w); time.sleep(w); R,b=pages(t,n,w)
    json.dump({'locations':L,'tariffs':R},open(f'{sys.argv[1]}/{k}.raw','w')); print(k,len(L),'of',a,'tariffs',len(R),'of',b,flush=True)
