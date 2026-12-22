# A baked club drawn over its aerial photo (mosaic.py first), and its bunkers
# measured against the sand in it (REAL-COURSES.md → "Lining OSM up").
#   python3 golf3d/tools/trace-kit/photo-check.py <club> <mosaic> ov green tee trees sand
# ov the whole course, green/tee a close-up of each, trees where the game
# plants them, sand a line per hole: the median offset (metres east, north:
# the hole's photo.shift), then every bunker's own [east, north, m² in the
# photo, m² in the game], None where there is no sand to find.
import json,math,os,statistics as st,sys
from PIL import Image,ImageDraw;Image.MAX_IMAGE_PIXELS=None
P='/tmp/golf3d-auto/photo/';JS=os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..','js')
club,mos=sys.argv[1:3];J=json.load(open(f'{P}{mos}.json'));E0,N1,R=J['E0'],J['N1'],J['R']
s=open(f'{JS}/club-{club}.js').read();D=json.JSONDecoder().raw_decode(s[s.index('var raw = ')+10:])[0];F=D['frame']
def px(x,z): return ((F['e']-x*F['m']-E0)/R,(N1-(F['n']+z*F['m']))/R)
def draw(m,k=1,ox=0,oy=0,lab=True):
    d=ImageDraw.Draw(m);P=lambda x,z:((px(x,z)[0]-ox)*k,(px(x,z)[1]-oy)*k)
    def el(x,z,rx,rz,c,w=2):
        a,b=P(x,z);s=F['m']/R*k;d.ellipse([a-rx*s,b-rz*s,a+rx*s,b+rz*s],outline=c,width=w)
    for f in D['fairways']: el(f[0],f[1],f[2],f[2],(255,255,120),1)
    for p in D['ponds']:
        for l in p: el(l[0],l[1],l[2],l[2],(60,160,255),1)
    for q in D['streams']: d.line([P(*a) for a in q['pts']],fill=(0,220,255),width=2)
    for b in D['bunkers']: el(b[1],b[2],b[3],b[4],(255,80,255),2)
    for h in D['holes']:
        g=h['green'];el(g[0],g[1],g[2],g[3],(255,40,40),2);el(h['tee'][0],h['tee'][1],h['teeR'],h['teeR'],(255,140,0),2)
        if lab: d.text(P(*h['tee']),'T%d'%h['n'],fill=(255,255,255),font_size=26);d.text(P(*g[:2]),str(h['n']),fill=(255,255,0),font_size=30)
    return m
def sand():
    import numpy as np
    from scipy import ndimage as nd
    A=Image.open(f'{P}{mos}.png').convert('RGB')
    for h in D['holes']:
        rows=[]
        for i,b in enumerate(D['bunkers']):
            if b[0]!=h['n']: continue
            x,y=px(b[1],b[2]);H=int(16/R);c=np.asarray(A.crop((int(x)-H,int(y)-H,int(x)+H,int(y)+H))).astype(int)
            w=(c[:,:,0]>165)&(c[:,:,1]>145)&(c[:,:,2]>118);w=nd.binary_opening(w,iterations=2);l,n=nd.label(w);best=None
            want=math.pi*b[3]*b[4]*30
            for k in range(1,n+1):
                m=l==k;a=m.sum()*R*R
                if a<12 or a>900: continue
                cy,cx=nd.center_of_mass(m);d=((cx-H)*R,-(cy-H)*R);s=math.hypot(*d)+4*abs(math.log(a/want))
                if best is None or s<best[0]: best=(s,round(float(d[0]),1),round(float(d[1]),1),round(a),round(want))
            rows.append(best and best[1:])
        ok=[r for r in rows if r and math.hypot(r[0],r[1])<9]
        print(h['n'],(round(float(st.median(r[0] for r in ok)),1),round(float(st.median(r[1] for r in ok)),1)) if ok else None,rows)
if __name__=='__main__':
    m=Image.open(f'{P}{mos}.png').convert('RGB');out=f'{P}{club}'
    for what in sys.argv[3:]:
        if what=='sand': sand()
        elif what in('ov','trees'):
            L=[px(h[k][0],h[k][1]) for h in D['holes'] for k in('tee','green')];a=max(0,min(p[0] for p in L)-250);b=max(0,min(p[1] for p in L)-250);c=max(p[0] for p in L)+250;e=max(p[1] for p in L)+250
            k=1700/max(c-a,e-b);im=m.crop((int(a),int(b),int(c),int(e))).resize((int((c-a)*k),int((e-b)*k)));draw(im,k,a,b)
            if what=='trees':
                d=ImageDraw.Draw(im)
                for q in D['trees']:
                    x,y=px(q[0],q[1]);x=(x-a)*k;y=(y-b)*k;d.ellipse([x-3,y-3,x+3,y+3],fill=[(0,255,120),(255,255,255),(255,160,0)][q[3]])
            im.save(f'{out}-{what}.png')
        else:
            o=330;S=Image.new('RGB',(6*o,3*o))
            for i,h in enumerate(D['holes']):
                a,b=px(*h[what][:2]);H=35/R;im=m.crop((int(a-H),int(b-H),int(a+H),int(b+H))).resize((o,o));draw(im,o/(2*H),int(a-H),int(b-H),False);ImageDraw.Draw(im).text((6,4),str(h['n']),fill=(255,255,255),font_size=30);S.paste(im,((i%6)*o,(i//6)*o))
            S.save(f'{out}-{what}.png')
