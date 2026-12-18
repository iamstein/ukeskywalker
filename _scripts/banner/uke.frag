#version 410
// Original 3D model of a ukulele, drawn by ray marching.
uniform vec2 res; uniform vec2 jit; uniform vec3 D; uniform vec3 N0; uniform vec3 C; uniform float tanh_;
// For small icons: neck width, neck length and string thickness (all 1 in the big picture).
uniform float NK,YS,ST;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
const float PI=3.14159265;
const vec2 HO=vec2(0,-.42); const float NY=2.05, SY=-1.12, SL=3.17;
float h1(float n){return fract(sin(n*127.1)*43758.5453);}
float h2(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float h3(vec3 p){p=fract(p*.3183099+.1);p*=17.;return fract(p.x*p.y*p.z*(p.x+p.y+p.z));}
float vn(vec3 x){vec3 i=floor(x),f=fract(x);f=f*f*(3.-2.*f);
 return mix(mix(mix(h3(i),h3(i+vec3(1,0,0)),f.x),mix(h3(i+vec3(0,1,0)),h3(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h3(i+vec3(0,0,1)),h3(i+vec3(1,0,1)),f.x),mix(h3(i+vec3(0,1,1)),h3(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
float smin(float a,float b,float k){float h=clamp(.5+.5*(b-a)/k,0.,1.);return mix(b,a,h)-k*h*(1.-h);}
float body2(vec2 p){return smin(length(p-vec2(0,-1.))-.71,length(p-vec2(0,.03))-.535,.17);}
float box(vec3 p,vec3 b,float r){vec3 q=abs(p)-b+r;return length(max(q,0.))+min(max(q.x,max(q.y,q.z)),0.)-r;}
float cap(vec3 p,vec3 a,vec3 b,float r){vec3 pa=p-a,ba=b-a;return length(pa-ba*clamp(dot(pa,ba)/dot(ba,ba),0.,1.))-r;}
vec3 hs(vec3 p){p-=vec3(0,2.08,.2);float a=.2;p.yz=mat2(cos(a),sin(a),-sin(a),cos(a))*p.yz;return p;} // headstock frame
vec3 toNeck(vec3 p){return vec3(p.x/NK,p.y>.5?.5+(p.y-.5)/YS:p.y,p.z);}
vec3 fromNeck(vec3 p){return vec3(p.x*NK,p.y>.5?.5+(p.y-.5)*YS:p.y,p.z);}
vec3 hsi(vec3 p){float a=.2;p.yz=mat2(cos(a),-sin(a),sin(a),cos(a))*p.yz;return p+vec3(0,2.08,.2);}
// strings: bridge, nut, post
void str(int k,out vec3 a,out vec3 b,out vec3 c){float f=float(k)-1.5;
 a=vec3(f*.098,SY,.335);b=vec3(f*.084,NY,.318);
 c=hsi((k==0||k==3)?vec3(sign(f)*.125,.2,.09):vec3(sign(f)*.1,.47,.09));
 a=fromNeck(a);b=fromNeck(b);c=fromNeck(c);}
const float VA=.70; // angle between engine vents
vec2 vent(vec3 p){vec2 q=p.xy-vec2(0,-1.);float a=atan(q.x,-q.y);float k=clamp(round(a/VA),-1.,1.);return vec2(a-k*VA,k);}
float gmat;
void u(inout float d,float e,float m){if(e<d){d=e;gmat=m;}}
float map(vec3 p){
 float d=1e9;gmat=0.;
 float b2=body2(p.xy);
 vec2 w=vec2(b2+.035,abs(p.z)-.27+.035);
 float b=min(max(w.x,w.y),0.)+length(max(w,0.))-.035;
 b=max(b,-max(length(p.xy-HO)-.205,-(p.z-.0)));
 if(b<.12){vec2 v=vent(p);float r=length(p.xy-vec2(0,-1.));
  vec2 q=abs(vec2(v.x*.71,p.z))-vec2(.215,.058)+.05;float s=length(max(q,0.))+min(max(q.x,q.y),0.)-.05;
  if(p.y<-.9)b=max(b,-max(s,.6-r));
  // seam lines round the side
  b+=.007*smoothstep(.010,.0,abs(abs(p.z)-.19))*step(-.06,b2);
 }
 u(d,b,1.);
 // rosette ring and edge binding, slightly raised
 u(d,max(abs(length(p.xy-HO)-.235)-.022,abs(p.z-.27)-.010)-.003,2.);
 float body=d,bm=gmat;d=1e9;p=toNeck(p);
 // neck and fretboard
 if(p.y>-.1){
  float t=clamp((p.y)/2.1,0.,1.),hw=mix(.205,.168,t);
  vec3 q=p-vec3(0,1.28,.17);float nk=length(max(abs(vec2(q.x,min(q.z,0.)*1.1))-vec2(hw-.12,.0),0.))-.12;
  nk=max(max(nk,q.z-.10),abs(q.y)-.82);u(d,nk*.9,3.);
  u(d,box(p-vec3(0,1.03,.285),vec3(hw,1.03,.022),.008),4.);
  float y=clamp(p.y,.0,2.0);float k=clamp(round(-12.*log2(max(1.-(NY-y)/SL,.02))),1.,17.);
  float fy=NY-SL*(1.-exp2(-k/12.));if(ST<1.5)u(d,cap(p,vec3(-hw+.012,fy,.307),vec3(hw-.012,fy,.307),.0105),5.);
  u(d,box(p-vec3(0,NY+.012,.29),vec3(.172,.022,.036),.008),2.);
 }
 if(p.y>1.9){vec3 q=hs(p);
  float hw=mix(.175,.265,smoothstep(.02,.22,q.y));float top=.66+.035*cos(q.x*13.)-.02;
  float e=max(max(abs(q.x)-hw,abs(q.z-.015)-.05),max(-q.y,q.y-top));u(d,e*.8-.008,6.);
  for(int i=0;i<2;i++){float yy=i==0?.2:.47,xx=i==0?.125:.1;vec3 s=vec3(abs(q.x),q.y-yy,q.z);
   u(d,max(length(s.xy-vec2(xx,0))-.05,abs(s.z-.07)-.012)-.004,5.);
   u(d,max(length(s.xy-vec2(xx,0))-.024+.006*smoothstep(.02,.0,abs(s.z-.1)),abs(s.z-.09)-.045)-.003,5.);
   u(d,cap(s,vec3(.2,0,-.0),vec3(.36,0,-.0),.017),5.);
   u(d,box(s-vec3(.395,0,0),vec3(.055,.078,.032),.028),2.);}
 }
 // bridge and saddle
 if(p.y<-.9){u(d,box(p-vec3(0,-1.155,.292),vec3(.27,.07,.028),.012),4.);u(d,box(p-vec3(0,SY,.318),vec3(.2,.011,.018),.005),5.);
  for(int i=0;i<4;i++){vec3 a,bb,c;str(i,a,bb,c);u(d,length(p-vec3(a.x/NK,-1.185,.322))-.019,5.);}}
 d*=min(1.,YS);if(body<d){d=body;gmat=bm;}
 return d;
}
// irregular hull plating: groove distance, plate id, plate size
vec3 plate(vec2 p,float seed,float sz){
 vec2 c=floor(p/sz),lo=c*sz,s=vec2(sz);float id=h2(c+seed);
 for(int i=0;i<6;i++){if(i>1&&h1(id*91.+float(i))<.30)break;float t=.3+.4*h1(id*57.3+float(i)*3.1);
  if(s.x>s.y){float m=lo.x+s.x*t;if(p.x<m){s.x*=t;id=h1(id*13.7+1.);}else{lo.x=m;s.x*=1.-t;id=h1(id*17.3+2.);}}
  else{float m=lo.y+s.y*t;if(p.y<m){s.y*=t;id=h1(id*11.9+3.);}else{lo.y=m;s.y*=1.-t;id=h1(id*19.1+4.);}}}
 vec2 e=min(p-lo,lo+s-p);return vec3(min(e.x,e.y),id,min(s.x,s.y));}
vec2 suv(vec3 p,vec3 n,float m){ // surface coordinates for plating
 if(m==1.&&abs(n.z)<.6){vec2 c=p.y<-.48?vec2(0,-1.):vec2(0,.03);vec2 q=p.xy-c;return vec2(atan(q.x,-q.y*sign(-.48-p.y))*.65+(p.y<-.48?0.:5.),p.z+3.);}
 if(m==6.)return hs(toNeck(p)).xy+vec2(9.); return p.xy;}
float hgt(vec2 q,float m){
 q*=vec2(1.,.62);float sc=m==6.?.42:(m==3.?.42:.74);vec3 a=plate(q,m*3.+1.,sc);
 float h=(a.y-.5)*.0016;h-=.0032*(1.-smoothstep(.0008,.0032,a.x));
 vec3 b=plate(q+17.3,m+40.,sc*.36);if(a.y>.66)h-=.0016*(1.-smoothstep(.0006,.0022,b.x))-(b.y-.5)*.0012;
 // small machined details on some plates
 if(a.y>.80&&a.x>.018){vec2 g=fract(q*vec2(1.,34.));if(b.y>.55)h+=.0022*smoothstep(.25,.4,abs(g.y-.5))*step(.012,b.x);}
 else if(a.x>.008&&a.x<.02){vec2 g=abs(fract(q*24.)-.5);h+=.0009*smoothstep(.12,.07,length(g));} // rivets
 return h;}
vec3 nrm(vec3 p){vec2 e=vec2(.0006,0);return normalize(vec3(map(p+e.xyy)-map(p-e.xyy),map(p+e.yxy)-map(p-e.yxy),map(p+e.yyx)-map(p-e.yyx)));}
float shad(vec3 p,vec3 l){float r=1.,t=.012;for(int i=0;i<70;i++){float h=map(p+l*t);r=min(r,14.*h/t);t+=clamp(h,.008,.12);if(r<.005||t>3.5)break;}return clamp(r,0.,1.);}
float ao(vec3 p,vec3 n){float s=0.,w=1.;for(int i=1;i<6;i++){float d=.028*float(i*i)*.5+.01;s+=w*(d-map(p+n*d));w*=.62;}return clamp(1.-3.2*s,0.,1.);}
vec3 SC(int k){return k==0?vec3(1.,.035,.05):k==1?vec3(.05,1.,.12):k==2?vec3(.06,.27,1.):vec3(.5,.07,1.);}
float ggx(vec3 n,vec3 v,vec3 l,float r,float f0){vec3 h=normalize(v+l);float a=r*r,nh=max(dot(n,h),0.),nl=max(dot(n,l),0.),nv=max(dot(n,v),.02);
 float d=a*a/(PI*pow(nh*nh*(a*a-1.)+1.,2.));float k=a*.5;float g=1./((nl*(1.-k)+k)*(nv*(1.-k)+k));float f=f0+(1.-f0)*pow(1.-max(dot(v,h),0.),5.);return d*g*f*.25*nl;}
vec3 env(vec3 r,vec3 L,vec3 F){ // soft studio-like surroundings for reflections
 float a=max(dot(r,L),0.),b=max(dot(r,F),0.);return vec3(.018,.022,.032)+vec3(1.,.96,.9)*(.75*smoothstep(.55,.98,a))+vec3(.4,.6,1.)*(.5*smoothstep(.3,.95,b));}
void seg(vec3 ro,vec3 rd,vec3 a,vec3 b,out float dist,out float tt){ // nearest approach of ray and segment
 vec3 u_=b-a,w=ro-a;float B=dot(rd,u_),c=dot(u_,u_),d=dot(rd,w),e=dot(u_,w);float den=c-B*B;float s=clamp((e-B*d)/max(den,1e-6),0.,1.);
 tt=max(dot(a+u_*s-ro,rd),0.);dist=length(ro+rd*tt-a-u_*s);}
void main(){
 vec2 uv=((gl_FragCoord.xy+jit)/res*2.-1.)*vec2(res.x/res.y,1.)*tanh_;
 vec3 Y=normalize(D),Z=normalize(N0-Y*dot(N0,Y)),X=cross(Y,Z);mat3 M=mat3(X,Y,Z);
 vec3 ro=transpose(M)*(-C),rd=transpose(M)*normalize(vec3(uv,-1.));
 vec3 L=normalize(transpose(M)*vec3(-.42,.80,.42)),F=normalize(transpose(M)*vec3(.55,-.50,.55)),RM=normalize(transpose(M)*vec3(.7,.35,-.62));
 float t=0.;bool hit=false;vec3 ce=vec3(0,.55,.05);float bb=dot(ce-ro,rd);float cc=dot(ce-ro,ce-ro)-2.55*2.55;float ds=bb*bb-cc;
 if(ds>0.){t=max(bb-sqrt(ds),0.);float te=bb+sqrt(ds);for(int i=0;i<320;i++){float h=map(ro+rd*t);if(h<.00035*t*.3){hit=true;break;}t+=h*.72;if(t>te)break;}}
 vec3 col=vec3(0);float tg=hit?t:1e5;
 if(hit){
  vec3 p=ro+rd*t;map(p);float m=gmat;vec3 n=nrm(p),v=-rd;
  float b2=body2(p.xy);bool front=m==1.&&n.z>.6;bool inhole=m==1.&&length(p.xy-HO)<.215&&p.z<.262&&p.z>-.1;
  vec2 ve=vent(p);bool eng=m==1.&&p.y<-.9&&length(p.xy-vec2(0,-1.))<.685&&abs(ve.x*.71)<.222&&abs(p.z)<.064;
  vec3 alb=vec3(.175,.185,.20);float ro_=.42,f0=.32;
  bool hull=(m==1.&&!inhole&&!eng)||m==6.||m==3.;float lit=0.;
  if(hull){vec2 q=suv(p,n,m);vec3 T=abs(n.z)>.6?vec3(1,0,0):normalize(vec3(-n.y,n.x,0)+1e-5),B=abs(n.z)>.6?vec3(0,1,0):vec3(0,0,1);
   if(abs(n.z)<=.6&&m==1.&&p.y<-.48)T=-T*-1.;
   float e=.0011,h=hgt(q,m);vec2 g=vec2(hgt(q+vec2(e,0),m)-h,hgt(q+vec2(0,e),m)-h)/e;
   bool bind=m==1.&&abs(n.z)>.5&&b2>-.050;bool edge=m==1.&&abs(n.z)>.12&&abs(n.z)<.95;
   if(!bind&&!edge)n=normalize(n-clamp(g.x,-1.2,1.2)*T*.75-clamp(g.y,-1.2,1.2)*B*.75);
   vec2 Q=q*vec2(1.,.62);vec3 a=plate(Q,m*3.+1.,m==6.?.42:(m==3.?.42:.74));
   alb*=.80+.38*a.y;alb=mix(alb,alb*vec3(1.04,1.,.94),h1(a.y*7.));
   float gr=fbm(p*5.+3.),fi=fbm(p*38.),st=fbm(vec3(p.x*26.,p.y*2.2,p.z*26.));
   alb*=mix(.62,1.12,smoothstep(.25,.65,gr))*mix(.86,1.08,fi);alb*=mix(.80,1.05,smoothstep(.3,.6,st));
   alb*=mix(.30,1.,smoothstep(.0,.0045,a.x))*mix(.82,1.,smoothstep(.0,.04,a.x)); // dirt in the seams
   float chip=smoothstep(.62,.7,fbm(p*22.+9.))*smoothstep(.03,.0,a.x);alb=mix(alb,vec3(.5,.51,.52),chip*.45);
   ro_=mix(.30,.58,fi)+.08*(a.y-.5);
   if(bind||edge){alb=vec3(.30,.31,.325)*mix(.7,1.05,fi);ro_=.27;f0=.5;alb*=mix(.25,1.,smoothstep(-.050,-.046,b2)+step(abs(n.z),.95));}
   vec2 wq=q*vec2(46.,46.);float hh=h2(floor(wq)+3.);vec2 wf=abs(fract(wq)-.5);
   if(!bind&&!edge&&hh>.988&&a.x>.01&&m==1.)lit=step(wf.x,.17)*step(wf.y,.13)*(hh-.985)*90.;
  }
  if(m==2.){alb=vec3(.33,.34,.355);ro_=.27;f0=.55;alb*=.8+.3*fbm(p*30.);float rr=length(p.xy-HO);if(p.y<0.&&p.z>.2&&rr<.27){float an=atan(p.x,p.y-HO.y);float c=step(.5,fract(an*48./(2.*PI)));float md=step(.222,rr)*step(rr,.248);alb*=mix(.75,mix(.16,1.1,c),md);}}
  if(m==4.){alb=vec3(.045,.048,.054)*(.7+.6*fbm(vec3(p.x*40.,p.y*4.,p.z*40.)));ro_=.42;f0=.035;}
  if(m==5.){alb=vec3(.52,.52,.51);ro_=.22;f0=.7;}
  if(ST<1.5&&m==4.&&p.y>0.&&n.z>.8){ // position dots
   for(int i=0;i<5;i++){float k=i==0?5.:i==1?7.:i==2?10.:i==3?12.:15.;float y=NY-SL*(1.-.5*(exp2(-k/12.)+exp2(-(k-1.)/12.)));
    float r=k==12.?length(vec2(abs(p.x)-.063,p.y-y)):length(p.xy-vec2(0,y));alb=mix(alb,vec3(.7,.72,.74),smoothstep(.0225,.019,r));}}
  if(ST>1.5&&m==4.){alb*=.25;ro_=.7;f0=.01;}
  if(inhole){alb=vec3(.03);ro_=.8;f0=.03;}
  float A=ao(p,n),S=shad(p+n*.002,L);float met=hull?.55:(m==5.||m==2.?.8:.0);
  vec3 dif=alb*(1.-met*.6),sp=mix(vec3(f0),alb*1.1,met);
  vec3 kp=vec3(-.9,1.5,2.0);float kd=length(kp-p);float kf=clamp(5.2/(kd*kd),.12,1.5);float nl=max(dot(n,L),0.)*kf;
  col=dif*nl*S*vec3(1.,.96,.90)*2.1;col+=sp*kf*ggx(n,v,normalize(kp-p),ro_,1.)*S*vec3(1.,.96,.90)*1.15;
  col+=dif*max(dot(n,F),0.)*vec3(.35,.50,.85)*.42*A;col+=sp*ggx(n,v,F,max(ro_,.35),1.)*vec3(.4,.6,1.)*.45*A;
  col+=sp*ggx(n,v,RM,max(ro_,.3),1.)*vec3(.75,.87,1.)*.8*A;
  col+=dif*vec3(.035,.042,.058)*A;vec3 r=reflect(rd,n);float fr=pow(1.-max(dot(n,v),0.),5.);
  col+=env(r,L,F)*(sp+(1.-sp)*fr*.5)*mix(.75,.2,ro_)*A*mix(.35,1.,S);
  // light from the glowing strings
  for(int k=0;k<4;k++){vec3 a,b,c;str(k,a,b,c);for(int j=0;j<2;j++){vec3 s0=j==0?a:b,s1=j==0?b:c;vec3 ba=s1-s0;float s=clamp(dot(p-s0,ba)/dot(ba,ba),0.,1.);
    vec3 l=s0+ba*s-p;float dd=dot(l,l);l/=sqrt(dd);float occ=inhole?.5:1.;
    col+=SC(k)*(dif*max(dot(n,l)*.85+.15,0.)+sp*ggx(n,v,l,max(ro_,.2),1.)*.5)*.0050/(dd+.0045)*occ*mix(.5,1.,A)*(m==4.?.22:1.)*(ST>1.5?.3:1.);}}
  // engine light on nearby metal
  for(int k=-9;k<=9;k++){float an=float(k)*.112;vec3 q=vec3(sin(an)*.80,-1.-cos(an)*.80,0.);vec3 l=q-p;float dd=dot(l,l);l/=sqrt(dd);
   if(!eng)col+=vec3(.35,.62,1.)*dif*max(dot(n,l)+.1,0.)*.006/(dd+.012);}
  if(eng){float r=length(p.xy-vec2(0,-1.));float dp=smoothstep(.69,.60,r);vec2 q=vec2(ve.x*.71/.40,p.z/.062);
   float c=1.-.35*dot(q,q);float bars=mix(1.,.22,smoothstep(.36,.46,abs(fract(ve.x/.062)-.5)));
   col=mix(vec3(.12,.3,.9),vec3(1.1,1.75,2.6),clamp(c,0.,1.))*(dp*2.4+.25)*bars;}
  col+=lit*vec3(1.,.82,.5);
 }
 // glowing strings
 vec3 gl=vec3(0);float cov=0.;
 for(int k=0;k<4;k++){vec3 a,b,c;str(k,a,b,c);vec3 cc_=SC(k);
  for(int j=0;j<2;j++){float d,tt;seg(ro,rd,j==0?a:b,j==0?b:c,d,tt);if(tt<tg+.01){
   float core=smoothstep(.0115*ST,.006*ST,d);cov=max(cov,core);gl+=mix(cc_*1.5,vec3(ST>1.5?0.:.45)+cc_*1.7,smoothstep(.0055*ST,.001*ST,d)*mix(1.,.35,step(1.5,ST)))*core;gl+=(ST>1.5?.45:1.)*cc_*(.20*exp(-d*d/(.0005*ST))+.018*exp(-d/.035));}}}
 // engine glow just behind the vents
 for(int k=-9;k<=9;k++){float an=float(k)*.112;vec3 dir=vec3(sin(an)*.5,-1.,0);dir=normalize(dir);vec3 q0=vec3(sin(an)*.72,-1.-cos(an)*.72,0.);
  for(int i=0;i<9;i++){float f=float(i)/8.;vec3 q=q0+dir*(.0+f*.30);float tt=dot(q-ro,rd);float d2=dot(ro+rd*tt-q,ro+rd*tt-q);
   float oc=smoothstep(-.10,.06,tg-tt);float rr=.0034+.011*f;gl+=mix(vec3(.75,.95,1.25),vec3(.10,.28,1.),pow(f,.6))*.036*exp(-d2/rr)*pow(1.-f,2.2)*oc*1.6;}}
 o0=vec4(col,hit?1.:0.);o1=vec4(gl,cov);
}
