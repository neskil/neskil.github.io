# The newest 0.16 m aerial photo round a baked club, in one picture.
#   python3 golf3d/tools/trace-kit/mosaic.py <club> [E0 N0 E1 N1] [--year 2022]
# --year takes that flight only (→ <club>-2022.png), for a course that has
# since been dug up or closed.
# → /tmp/golf3d-auto/photo/<club>.png and .json (E0, N1, R metres a pixel).
# With a box (SWEREF 99 TM) it works for a club not baked yet, for tracing.
import json,sys,subprocess,urllib.request,os,re
from PIL import Image;Image.MAX_IMAGE_PIXELS=None
YEAR=None
if '--year' in sys.argv: i=sys.argv.index('--year');YEAR=sys.argv[i+1];del sys.argv[i:i+2]
c=sys.argv[1];OUT='/tmp/golf3d-auto/photo';os.makedirs(OUT,exist_ok=True)
KIT=os.path.dirname(os.path.abspath(__file__));REPO=os.path.abspath(os.path.join(KIT,'..','..','..'))
if len(sys.argv)>2: E0,N0,E1,N1=map(float,sys.argv[2:6])
else:
    s=open(f'{REPO}/golf3d/js/club-{c}.js').read();D=json.JSONDecoder().raw_decode(s[s.index('var raw = ')+10:])[0]
    F=D['frame'];E1=F['e'];N0=F['n'];E0=E1-(D['nx']-1)*D['d']*F['m'];N1=N0+(D['nz']-1)*D['d']*F['m']
o=json.loads(subprocess.check_output(['node','-e',f"const P=require('{REPO}/laser-forest/js/places.js');console.log(JSON.stringify([P.toWgs({N0},{E0}),P.toWgs({N1},{E1})]))"]))
bb=f"{o[0][1]},{o[0][0]},{o[1][1]},{o[1][0]}"
fs=json.loads(subprocess.check_output(['curl','-sS',f'https://api.lantmateriet.se/stac-bild/v1/search?bbox={bb}&limit=80']))['features']
it=[]
for f in fs:
    h=f['assets'].get('data',{}).get('href','')
    m=re.search(r'/se0_16m_sweref/(\d{4})\w*/o(\d+)_(\d+)_25_mr',h)
    if m and YEAR in (None,m[1]): it.append((m[1],int(m[2])*100,int(m[3])*100,h,f['properties']['datetime']))
if YEAR: c+='-'+YEAR
R=0.32;W=int((E1-E0)/R);H=int((N1-N0)/R);M=Image.new('RGB',(W,H));done=set()
for y,n,e,h,dt in sorted(it,reverse=True):
    if (n,e) in done: continue
    a=[max(E0,e),max(N0,n),min(E1,e+2500),min(N1,n+2500)]
    if a[2]-a[0]<2 or a[3]-a[1]<2: continue
    done.add((n,e));out=OUT+f'/{c}_{n}_{e}.png'
    subprocess.run(['python3','-I',KIT+'/cogwin.py',h,*map(str,a),'1',out],check=True,stdout=subprocess.DEVNULL)
    j=json.load(open(out+'.json'));im=Image.open(out).convert('RGB').resize((round(j['w']*j['res']/R),round(j['h']*j['res']/R)))
    M.paste(im,(round((j['E0']-E0)/R),round((N1-j['N1'])/R)));print(y,dt[:10],n,e)
M.save(OUT+f'/{c}.png',compress_level=1);json.dump({'E0':E0,'N1':N1,'R':R},open(OUT+f'/{c}.json','w'))
