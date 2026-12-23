import io,sys,re,json,urllib.request as U,time
from concurrent.futures import ThreadPoolExecutor as P
import pyarrow.parquet as pq, pyarrow as pa, pyarrow.compute as pc
B='https://overturemaps-us-west-2.s3.us-west-2.amazonaws.com/'; R='2026-12-16.0'
def get(u,h={}):
    for i in range(4):
        try:
            with U.urlopen(U.Request(u,headers=h),timeout=60) as r: return r.read()
        except Exception as e:
            if i==3: raise
            time.sleep(1+i)
keys=[];tok=''
while True:
    x=get(B+f'?list-type=2&prefix=release/{R}/theme=base/type=infrastructure/'+(f'&continuation-token={U.quote(tok)}' if tok else '')).decode()
    keys+=list(zip(re.findall(r'<Key>([^<]+)',x),map(int,re.findall(r'<Size>(\d+)',x))))
    m=re.search(r'<NextContinuationToken>([^<]+)',x)
    if not m: break
    tok=m[1]
print(len(keys),'files',sum(s for _,s in keys)/1e9,'GB',flush=True)
class F(io.RawIOBase):
    def __init__(s,k,n): s.u=B+U.quote(k);s.n=n;s.p=0;s.got=0
    def readable(s): return True
    def seekable(s): return True
    def tell(s): return s.p
    def seek(s,o,w=0): s.p=o if w==0 else s.p+o if w==1 else s.n+o; return s.p
    def read(s,n=-1):
        if n<0: n=s.n-s.p
        if n<=0 or s.p>=s.n: return b''
        d=get(s.u,{'Range':f'bytes={s.p}-{min(s.p+n,s.n)-1}'}); s.p+=len(d); return d
BX=(-8.7,49.8,1.9,60.95)
def hits(k):
    f=pq.ParquetFile(F(*k),pre_buffer=False); md=f.metadata; ix={md.schema.column(i).path:i for i in range(md.num_columns)}; o=[]
    for g in range(md.num_row_groups):
        r=md.row_group(g); s=lambda c:r.column(ix['bbox.'+c]).statistics
        if s('xmin').min<=BX[2] and s('xmax').max>=BX[0] and s('ymin').min<=BX[3] and s('ymax').max>=BX[1]: o.append(g)
    return k,o
with P(16) as ex: H=[h for h in ex.map(hits,keys) if h[1]]
print('groups',sum(len(o) for _,o in H),flush=True)
def rd(a):
    k,g=a; f=pq.ParquetFile(F(*k),pre_buffer=True); m=f.read_row_group(g,columns=['class','bbox']); b=m['bbox'].combine_chunks()
    m=pc.and_(pc.equal(m['class'],'charging_station'),pc.and_(pc.and_(pc.less_equal(b.field('xmin'),BX[2]),pc.greater_equal(b.field('xmax'),BX[0])),pc.and_(pc.less_equal(b.field('ymin'),BX[3]),pc.greater_equal(b.field('ymax'),BX[1]))))
    if not pc.any(m).as_py(): return None
    return f.read_row_group(g,columns=['geometry','names','source_tags','sources']).filter(m)
with P(8) as ex: L=[x for x in ex.map(rd,[(k,g) for k,o in H for g in o]) if x is not None]
t=pa.concat_tables(L); pq.write_table(t,sys.argv[1]); print(t.num_rows)
for r in t.slice(0,3).to_pylist(): r.pop('geometry'); print(r)
