# /// script
# requires-python = ">=3.11"
# dependencies = ["moderngl", "numpy", "scipy", "pillow"]
# ///
"""Render the home page picture, assets/banner-uke.jpg.

Run: uv run _scripts/banner/render_banner.py
An optional argument writes the picture somewhere else.

uke.frag is the 3D model, its metal and its lights. This script sets the camera,
draws the streaking stars and adds the glow. Original work; no outside artwork.
"""
import math
import sys
from pathlib import Path

import moderngl
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter as G

HERE=Path(__file__).resolve().parent
OUT=Path(sys.argv[1]) if len(sys.argv)>1 else HERE.parents[1]/'assets'/'banner-uke.jpg'

# ---- the ukulele ----
W,H=1600,640
SS,AA=2,6  # supersampling and passes; use 1,1 for a quick draft
yaw,el=math.radians(58),math.radians(19)
D=np.array([math.sin(yaw)*math.cos(el),math.sin(el),-math.cos(yaw)*math.cos(el)])
N0=(-.05,.50,.86); C=(-.16,-.10,-4.85); TH=.30
w,h=W*SS,H*SS
c=moderngl.create_standalone_context(require=410)
p=c.program(vertex_shader='#version 410\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}',fragment_shader=open(HERE/'uke.frag').read())
va=c.vertex_array(p,[(c.buffer(np.array([-1,-1,3,-1,-1,3],'f4').tobytes()),'2f','a')])
t=[c.texture((w,h),4,dtype='f4') for _ in range(2)]; f=c.framebuffer(t); f.use()
def s(k,v):
    if k in p: p[k].value=v
s('res',(w,h));s('D',tuple(D));s('N0',N0);s('C',C);s('tanh_',TH)
for k in ('NK','YS','ST'): s(k,1.)
acc=[0,0]
for i in range(AA):
    s('jit',((i+.5)/AA-.5,((i*.618)%1)-.5))
    # draw in strips so the graphics chip is never busy for long
    c.enable_only(0)
    for y in range(0,h,80):
        f.scissor=(0,y,w,80); va.render(); c.finish()
    f.scissor=None
    for j in (0,1):
        a=np.frombuffer(t[j].read(),'f4').reshape(h,w,4)[::-1]; a=np.nan_to_num(np.minimum(a,60)); acc[j]=acc[j]+a/AA
def down(a): return a.reshape(H,SS,W,SS,4).mean((1,3))
u,g=map(down,acc)
vp=(D[0]/-D[2]/TH/(W/H),D[1]/-D[2]/TH)  # the point the ukulele flies toward

# ---- stars, glow and final color ----
vx,vy=(vp[0]+1)/2*W,(1-vp[1])/2*H
R=np.random.default_rng(5); S=2
sky=np.zeros((H*S,W*S,3),'f4')
yy,xx=np.mgrid[0:H*S,0:W*S].astype('f4')
def star(x,y,b,col,k,w):
    dx,dy=x-vx,y-vy; r=np.hypot(dx,dy); ux,uy=dx/r,dy/r; L=1.0+k*r
    x0,x1=sorted((x,x+ux*L)); y0,y1=sorted((y,y+uy*L)); m=5*w+2
    a,b_,c_,d_=[int(v) for v in (max((x0-m)*S,0),min((x1+m)*S,W*S),max((y0-m)*S,0),min((y1+m)*S,H*S))]
    if b_<=a or d_<=c_: return
    X=xx[c_:d_,a:b_]/S-x; Y=yy[c_:d_,a:b_]/S-y
    al=X*ux+Y*uy; pe=-X*uy+Y*ux; f=np.clip(al/L,0,1); e=al-np.clip(al,0,L)
    ww=w*(.45+.55*f)  # a streak is thin where it starts and brightest at its leading end
    I=np.exp(-(pe**2+e**2)/(2*ww**2))*(.06+.94*f**1.7)
    sky[c_:d_,a:b_]+=(I*b)[...,None]*col
cols=np.array([[.62,.74,1.],[.8,.88,1.],[1,1,1],[1,.95,.86],[1,.82,.62]],'f4')
def many(n,lo,hi,kr,wr):
    for _ in range(n):
        x,y=R.uniform(-250,W+150),R.uniform(-250,H+250); b=lo*(1-R.random())**(-.75); b=min(b,hi)
        star(x,y,b,cols[R.choice(5,p=[.2,.3,.27,.15,.08])],R.uniform(*kr),R.uniform(*wr))
many(2100,.035,.5,(.015,.05),(.45,.6)); many(380,.10,1.6,(.05,.12),(.5,.75)); many(60,.5,3.5,(.11,.24),(.65,1.05))
sky=sky.reshape(H,S,W,S,3).mean((1,3))
# very faint dust, blurred along the line of flight
n=sum(G(R.normal(size=(H,W)),s)*s for s in (25,50,100)); n=(n-n.min())/np.ptp(n)
sky+=np.clip(n-.45,0,1)[...,None]**1.5*np.array([.013,.015,.024])
a=u[...,3:]; img=sky*(1-a)+u[...,:3]+g[...,:3]
br=np.minimum(g[...,:3]+np.maximum(u[...,:3]-1.1,0)*.5+sky*(1-a)*.25,6)
for s,k in((3,.08),(9,.04),(28,.02),(70,.008)): img+=k*np.stack([G(br[...,i],s) for i in range(3)],-1)*(2.2 if s>8 else 1)
x=img*1.02; y=np.clip((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0,1)**(1/2.2)
y+=R.normal(0,.0045,y.shape[:2])[...,None]
Image.fromarray((np.clip(y,0,1)*255+.5).astype('u1')).save(OUT,quality=90,optimize=True)
