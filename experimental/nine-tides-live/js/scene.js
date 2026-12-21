function createSea(canvas,raw){
  'use strict';
  const g=canvas.getContext('webgl2',{alpha:false,antialias:false,depth:false,stencil:false,powerPreference:'high-performance'});
  if(!g)throw new Error('WebGL 2 is required for the live sculpture.');
  const floating=!!g.getExtension('EXT_color_buffer_float');
  const prefix=`#version 300 es
precision highp float;
precision highp int;
uniform float T,L[9],A[9],spread;
uniform vec2 size;
uniform vec3 view;
const float outputGain=${floating?'1.':'2.75'};
const float pi=3.141592653589793;
const float tau=6.283185307179586;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,s,-s,c);}
float sq(float x){return x*x;}
float p4(float x){x*=x;return x*x;}
float p8(float x){return sq(p4(x));}
float sat(float x){return clamp(x,0.,1.);}
float bell(float x){return 1./sq(1.+x*x);}
float hash(uint x){
  x^=x>>16;x*=0x7feb352du;x^=x>>15;x*=0x846ca68bu;x^=x>>16;
  return float(x>>8)*(1./16777216.);
}
float asp(){return size.x/size.y;}
float fit(){return min(1.7/asp(),mix(.89,.695,smoothstep(.53,1.36,asp())));}
const vec3 sun=vec3(1.,.33,.044);
const vec3 ice=vec3(.087,.71,1.);
const vec3 sea=vec3(.009,.23,.97);
const vec3 band[9]=vec3[9](vec3(1.,.43,.038),vec3(.007,.68,1.),vec3(1.,.119,.016),vec3(.92,.056,.47),vec3(1.,.71,.032),vec3(.052,.12,1.),vec3(.107,1.,.55),vec3(.45,.062,1.),vec3(.6,.81,1.));
vec2 moon(){return vec2(.67+.046*sin(.093*T)-.041*sin(view.x),.63+.046*cos(.131*T)+.035*sin(view.y));}
float radius(){return min(.224,.18*asp())*(1.+.016*L[5]);}
`;
  function shader(type,src){
    const h=g.createShader(type);g.shaderSource(h,prefix+src);g.compileShader(h);
    if(!g.getShaderParameter(h,g.COMPILE_STATUS))throw Error(g.getShaderInfoLog(h));
    return h;
  }
  function program(vertex,fragment){
    const p=g.createProgram(),v=shader(g.VERTEX_SHADER,vertex),f=shader(g.FRAGMENT_SHADER,fragment);
    g.attachShader(p,v);g.attachShader(p,f);g.linkProgram(p);g.deleteShader(v);g.deleteShader(f);
    if(!g.getProgramParameter(p,g.LINK_STATUS))throw Error(g.getProgramInfoLog(p));
    let o={p};
    for(let k of ['size','T','spread','view','L[0]','A[0]','bone[0]','mode','mask','a','b','c','d','e','f','h'])o[k]=g.getUniformLocation(p,k);
    return o;
  }
  const screen=`
out vec2 uv;
void main(){
  uv=vec2((gl_VertexID<<1)&2,gl_VertexID&2);
  gl_Position=vec4(uv*2.-1.,0.,1.);
}`;
  const sky=program(screen,`
in vec2 uv;out vec4 color;
float n2(vec2 p){
 vec2 q=floor(p),r=fract(p);r=r*r*(3.-2.*r);
 uint n=uint(int(q.x))+1777u*uint(int(q.y));
 return mix(mix(hash(n),hash(n+1u),r.x),mix(hash(n+1777u),hash(n+1778u),r.x),r.y);
}
float cloud(vec2 p){
 float v=0.,w=.52;
 for(int i=0;i<5;i++){
   v+=w*n2(p);p=mat2(1.67,1.21,-1.21,1.67)*p;w*=.517;
 }
 return v;
}
void main(){
 vec2 p=(uv-.5)*vec2(asp(),1.);
 vec2 u=p*3.+vec2(-T*.027+.19*sin(view.x),T*.008+.11*sin(view.y));
 float w=cloud(u*1.3+3.96);
 float v=cloud(u+1.66*w+vec2(5.9,T*.026));
 float x=cloud(u*2.2+vec2(v*1.7+T*.03,w*2.3));
 float mist=pow(.78*v+.43*x,4.);
 float rayX=(p.x-.29)/(1.8-p.y)+.125*p.y;
 float rays=cloud(vec2(rayX*23.+.06*T,2.+.018*T));
 float hazy=(.4+mist)*(.36+L[7]*.47+L[8]*.17);
 vec3 tint=mix(vec3(.001,.017,.08),vec3(.003,.093,.153),.3+.32*cos(u.y+T*.14));
 vec3 base=vec3(.00044,.00135,.0046)+tint*(1.+L[1]*.29)*(mist*1.28+.28*sq(w));
 base+=vec3(.015,.13,.24)*p4(rays)*hazy*sat(uv.y*.86+.31);
 base+=vec3(.006,.035,.052)*hazy*sq(bell((p.y+.21)*3.6));
 vec2 q=(uv-moon())*vec2(asp(),1.)/radius();
 float r=length(q),dr=r-1.;
 float a=1.58+1.21*sin(.297*T-.9);
 float lit=p4(sat(.56+.48*dot(q,vec2(cos(a),sin(a)))/max(.01,r)));
 base*=.32;
 float disk=smoothstep(-.003,.003,dr);
 float atm=(.35+1.42*lit)*(.0075*bell(1.2*dr)+.035*bell(5.5*dr)+.096*bell(16.*dr));
 base=mix(vec3(.00055,.001,.0045)+.004*mist,base,disk);
 base+=sun*(atm+.54*(.2+lit)*bell(dr*44.))*(.54+.56*L[2]+.22*A[0])*(.53+.62*disk);
 base*=1.-.4*spread;
 float grain=fract(52.98213*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5;
 color=vec4(base*outputGain+grain*(outputGain>1.?0.0025:0.),1.);
}`);
  const dots=`
in vec3 tint;in float shine;
out vec4 frag;
void main(){
  vec2 q=gl_PointCoord*2.-1.;float d=dot(q,q);
  if(d>1.)discard;
  float k=sq(1.-d);
  if(shine>0.)k=shine*(p8(p8(1.-d))*3.+.61*(bell(q.x*41.)+bell(q.y*42.))*(1.-d)+.033*p4(1.-d));
  frag=vec4(tint*k*outputGain,.17*k);
}`;
  const motes=program(`
out vec3 tint;out float shine;
uniform int mode;
void main(){
 uint i=uint(gl_VertexID);
 float a=hash(i*5u),b=hash(i*5u+1u),c=hash(i*5u+2u),d=hash(i*5u+3u),s=hash(i*5u+4u);
 float sc=size.x/1400.;
 float lum=.36+.64*sq(sin(.69*T+d*22.+T*.62*s));
 vec2 p;
 shine=0.;
 if(mode==0){
   p=fract(vec2(a,b)+vec2(.004*T,-.0018*T)*(.32+2.*c)+vec2(-sin(view.x)*.11,sin(view.y)*.18)*c+vec2(.005*sin(T*.48+a*40.),0.));
   float dust=length((p-moon())*vec2(asp(),1.))/radius();
   float intensity=smoothstep(.74,1.0,dust);
   float z=.23+.76*sq(d);
   gl_PointSize=max(1.4,(1.59+2.03*pow(c,18.))*sc);
   tint=mix(ice,sun,p8(b))*(.021+.37*p8(p8(s)))*lum*z*intensity;
   if(s>.993&&d>.58){
     gl_PointSize=(16.+31.*c)*sc;
     shine=1.;tint*=.56+.78*A[0];
   }else if(d>.986){
     gl_PointSize=sc*(4.+18.*s);tint*=.088;
   }
 }else if(mode==1){
   float phase=1.58+1.21*sin(.297*T-.9);
   float phi=tau*a+T*.076;
   vec2 q=vec2(cos(phi),sin(phi));
   float fire=pow(sat(.55+.45*cos(phi-phase)),3.);
   float r=1.+pow(b,4.)*(.12+.19*p8(sin(9.*phi+T*.31)))*s+.004*(d-.5);
   p=moon()+q*radius()*vec2(1./asp(),1.)*r;
   gl_PointSize=clamp(1.5*sc,.8,3.);
   tint=(sun+.18*c)*(.066+.77*fire)*(.26+.68*L[2]+.27*A[0])*(.08+.42*s)*sc;
   if(gl_VertexID==0){p=moon()+vec2(cos(phase)/asp(),sin(phase))*radius();gl_PointSize=102.*sc;shine=1.;tint=sun*(.73+.27*L[2]+.42*A[0]);}
 }else{
   if(mode==3){
     a=float(gl_VertexID%1344)/1343.;
     b=hash(uint(gl_VertexID/1344)+571u);
   }
   float x=fract(a+T*.012)-.5;
   float z=b*2.-1.;
   float u=4.6*x-.089*T+.07*sin(view.x),v=4.8*z;
   float q=sin(2.61*u+v+.58*T),h=sin(3.5*u-1.8*v+.11*T+.89*q);
   float crest=(q*.49+h*.33+.33*cos(3.*v+1.83*u-.87*T)+.18*cos(7.*u+2.71*v+h));
   float y=.254-.116*z+.070*crest*(.84+.21*L[1]+.09*L[5])+.014*sin(view.y);
   x=fract(x+.5+.005*cos(v*2.2+3.*u))-.5;
   float spark=mode==3?0.:pow(s,13.)*(.47+.62*A[3]);
   y+=spark*.018*sin(1.54*T+18.*a+6.*b);
   p=vec2(x+.5,y);
   float spec=bell(11.*(p.x-moon().x)+q*1.85-h*1.6);
   float shineWave=.20+.81*pow(sat(.37+.51*crest),2.);
   float bright=(.15+.77*spec+.14*L[1]+.08*A[4])*(1.-z*z)*shineWave;
   if(mode==3)bright*=.53;
   tint=mix(vec3(.025,.34,.9),sun,sat(spec*.94+.48*p4(d)))*bright*(.29+1.68*spark)*(.65+.39*lum);
   gl_PointSize=max(1.1,sc*(1.34+.97*d+2.8*spark));
   tint*=.93*sat(sc*sc+.15)+.43;
 }
 gl_Position=vec4(2.*p-1.,.94,1.);
}`,dots);
  const whale=program(`
layout(location=0) in vec3 pos;
layout(location=1) in vec3 nor;
layout(location=2) in vec3 meta;
layout(location=3) in vec3 al;
uniform vec4 bone[65];
uniform int mask;
out vec3 tint;out float shine;
vec3 pose(vec3 p){
  p.yz=rot(-.47+.24*sin(T*.31+.22))*p.yz;
  p.xy=rot(-.102+.076*sin(T*.48))*p.xy;
  p.xz=rot(-.22+.19*sin(T*.29)+view.x)*p.xz;
  p.yz=rot(view.y)*p.yz;
  return p;
}
void main(){
 uint id=uint(gl_VertexID);
 float a=hash(4u*id),b=hash(4u*id+1u),c=hash(4u*id+2u),d=hash(4u*id+3u);
 float tm=1.24*T;
 int k=gl_VertexID%9;
 float part=meta.x;
 vec3 p=pos,n=nor;
 if(al.z>0.){
   float dir=sign(p.z);
   mat2 fl=rot(dir*(.30*sin(tm*.63+1.+dir*.31)-.08+.17*L[1]+.11*L[6]));
   vec2 base=vec2(-.028,.06*dir);
   p.yz=fl*(p.yz-base)+base;n.yz=fl*n.yz;
 }
 float u=clamp(p.x+.5,0.,1.);
 float h=u*64.;int ix=min(int(h),63);
 vec4 spine=mix(bone[ix],bone[ix+1],h-float(ix));
 mat2 bend=rot(spine.w);
 p.xy=bend*vec2(0.,p.y)+spine.xy;p.z+=spine.z;
 n.xy=bend*n.xy;
 p=pose(p);n=pose(n);
 p.y+=.006+.012*sin(.69*T);
 vec3 v=normalize(vec3(0.,0.,2.3)-p);
 float facing=dot(n,v);
 float ss=smoothstep(.09*a+.115*(1.-u),.68+.31*b,spread);
 if(facing<-.05&&ss<.03){
   gl_Position=vec4(4.,4.,4.,1.);gl_PointSize=1.;shine=0.;tint=vec3(0.);return;
 }
 vec3 dir=normalize(vec3(-.32,.92,.32));
 float rim=p4(1.-sat(facing)),s=sat(dot(n,dir)),reflection=p8(sat(dot(n,normalize(dir+v))));
 float illum=.19+.64*s+.24*sat(dot(n,vec3(.11,-.88,.41)))+.38*reflection;
 float stripe=sin(pos.y*142.+pos.z*73.+12.*u+1.15*sin(u*42.-T*1.11+pos.z*90.)-1.4*T);
 float vein=p8(p4(.5+.5*stripe));
 float glow=bell(46.*(fract(u*3.-.113*T)-.45));
 float glint=p8(p8(a))*sq(sin(17.*d+T*1.42));
 float filament=p8(p8(.5+.5*cos(82.*pi*meta.z+.82*sin(43.*u-T)+1.8*stripe)));
 float pigment=al.x;
 vec3 base=mix(vec3(.004,.15,1.),vec3(.035,.96,1.),sat(.19*s+.88*pigment*pigment));
 vec3 lit=base*(.057+.58*sq(pigment))*illum;
 lit+=ice*(.26*rim+.22*reflection+.27*al.y+.11*filament+.063*vein);
 lit+=sun*(.13*vein+.36*glint+.12*glow)*(.83+.53*A[0]+.51*L[2]);
 lit+=band[k]*(.022+.26*glint)*L[k]*(.4+A[k]);
 lit*=.26+.83*sq(c)+.65*p8(d);
 if(part==4.)lit=sun*.107;
 if(part==5.)lit=vec3(.0005,.002,.004);
 if(part==6.)lit=vec3(1.,.67,.21)*(.57+.48*A[0]);
 float fx=fit()*view.z;
 float px=fx*size.x/1100.;
 float hot=1.+L[1]*.18+L[2]*.19+L[6]*.18;
 tint=lit*hot*1.14;
 shine=0.;
 gl_PointSize=max(1.17,px*(2.2+1.19*b));
 if(part==6.&&c>.97){shine=1.;gl_PointSize=43.*px;tint=sun*(.39+.27*A[0]);}
 if(ss>0.){
    float j=float(k),theta=tau*j/9.;
    float z=fract(a+T*.042+j*.084);
    float x=(z-.5)*1.28;
    float turn=theta+T*.45+x*6.+1.16*sin(3.3*x-.47*T);
    float s1=.124+.039*sin(8.*x+T*.54)+.054*L[k]+.027*A[k];
    float s2=.022+.063*L[k]+.012*A[k];
    float swirl=tau*b+theta-7.*x+T*.94;
    vec2 ribbon=s1*vec2(cos(turn),sin(turn));
    ribbon+=s2*(.17+1.12*p4(d))*vec2(sin(swirl),cos(swirl))*(.22+sin(1.52*turn));
    ribbon+=vec2(.029*sin(9.*x+T)+.048*sin(4.*x-T*.41),.03*cos(14.*x+.7*T));
    vec3 end=vec3(x,ribbon);
    end.xz=rot(view.x)*end.xz;
    end.yz=rot(view.y)*end.yz;
    float q=4.*ss*(1.-ss);
    p=mix(p,end,ss)+q*(.049+.16*p4(c))*vec3(sin(11.*u+turn-.8*T),sin(turn+6.*ss),cos(13.*u+theta+5.*ss));
    float pulse=bell(13.*(fract(a+T*.086)-.48));
    float level=(.022+L[k]*.53+.38*A[k])*(.27+.64*pulse+.72*p4(c));
    vec3 farColor=band[k]*level*smoothstep(0.,.12,min(z,1.-z));
    tint=mix(tint,farColor,ss);
    gl_PointSize=mix(gl_PointSize,max(1.1,px*(1.6+1.33*b+1.07*A[k])),ss);
    shine*=1.-ss;
 }
 float scale=2.3/(2.3-p.z);
 float weight=clamp(px*px*3.7,.09,1.);
 tint*=weight;
 vec2 screenPos=2.*fx*p.xy*vec2(1.,asp())*scale+vec2(0.,.08);
 gl_Position=vec4(screenPos,-p.z,1.);
 if(mask==1){gl_PointSize=max(3.,8.5*px);gl_Position.z+=.015;}
}`,dots);
  const copy=program(screen,`uniform sampler2D a;in vec2 uv;out vec4 color;
void main(){color=vec4(texture(a,uv).rgb,1.);}`);
  const reduce=program(screen,`uniform sampler2D a;in vec2 uv;out vec4 color;
void main(){
 vec2 stepSize=vec2(1.)/vec2(textureSize(a,0));
 vec3 v=texture(a,uv).rgb*4.;
 v+=texture(a,uv+stepSize).rgb+texture(a,uv-stepSize).rgb;
 v+=texture(a,uv+stepSize*vec2(1.,-1.)).rgb+texture(a,uv+stepSize*vec2(-1.,1.)).rgb;
 color=vec4(v*.125,1.);
}`);
  const finish=program(screen,`
uniform sampler2D a,b,c,d,e,f,h;
in vec2 uv;out vec4 color;
vec3 soften(sampler2D s,vec2 u){
 vec2 z=vec2(.78)/vec2(textureSize(s,0));
 return (texture(s,u+z.xy).rgb+texture(s,u-z.xy).rgb+texture(s,u+z*vec2(-1.,1.)).rgb+texture(s,u+z*vec2(1.,-1.)).rgb)*.25;
}
void main(){
 vec3 raw=texture(a,uv).rgb;
 vec3 halo=texture(b,uv).rgb*.34+soften(c,uv)*.31+soften(d,uv)*.21+soften(e,uv)*.19+soften(f,uv)*.19+soften(h,uv)*.21;
 vec3 sum=(raw+halo)/outputGain;
 vec2 xy=(uv-.5)*vec2(1.,1.16);
 float vignette=1.-.84*smoothstep(.16,.75,dot(xy,xy));
 sum*=vignette*(.95-.14*spread);
 vec3 rated=sqrt(sum/(.85+sum));
 float grain=(fract(52.98213*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))-.5)*.0061;
 color=vec4(clamp(rated*(1.14+.06*rated)-.035+grain,0.,1.),1.);
}`);
  const vao=g.createVertexArray();g.bindVertexArray(vao);
  const vertices=g.createBuffer();g.bindBuffer(g.ARRAY_BUFFER,vertices);
  g.bufferData(g.ARRAY_BUFFER,raw,g.STATIC_DRAW);
  const pointCount=Math.floor(raw.byteLength/48);
  for(let i=0;i<4;i++){
    g.enableVertexAttribArray(i);g.vertexAttribPointer(i,3,g.FLOAT,false,48,12*i);
  }
  g.bindVertexArray(null);
  let w=0,h=0,buffers=[],bg;
  function layer(width,height,depth=false){
    const tex=g.createTexture(),fb=g.createFramebuffer();
    g.bindTexture(g.TEXTURE_2D,tex);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MIN_FILTER,g.LINEAR);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_MAG_FILTER,g.LINEAR);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_S,g.CLAMP_TO_EDGE);
    g.texParameteri(g.TEXTURE_2D,g.TEXTURE_WRAP_T,g.CLAMP_TO_EDGE);
    g.texStorage2D(g.TEXTURE_2D,1,floating?g.RGBA16F:g.RGBA8,width,height);
    g.bindFramebuffer(g.FRAMEBUFFER,fb);
    g.framebufferTexture2D(g.FRAMEBUFFER,g.COLOR_ATTACHMENT0,g.TEXTURE_2D,tex,0);
    let rb=null;
    if(depth){
      rb=g.createRenderbuffer();g.bindRenderbuffer(g.RENDERBUFFER,rb);
      g.renderbufferStorage(g.RENDERBUFFER,g.DEPTH_COMPONENT16,width,height);
      g.framebufferRenderbuffer(g.FRAMEBUFFER,g.DEPTH_ATTACHMENT,g.RENDERBUFFER,rb);
    }
    if(g.checkFramebufferStatus(g.FRAMEBUFFER)!==g.FRAMEBUFFER_COMPLETE)throw Error('Live scene unavailable at this resolution.');
    return {tex,fb,width,height,rb};
  }
  function bind(target){
    g.bindFramebuffer(g.FRAMEBUFFER,target?target.fb:null);
    g.viewport(0,0,target?target.width:w,target?target.height:h);
  }
  function source(layer,index,location){
    g.activeTexture(g.TEXTURE0+index);g.bindTexture(g.TEXTURE_2D,layer.tex);g.uniform1i(location,index);
  }
  function resize(){
    for(const layer of buffers.concat(bg||[])){
      g.deleteTexture(layer.tex);g.deleteFramebuffer(layer.fb);if(layer.rb)g.deleteRenderbuffer(layer.rb);
    }
    w=g.drawingBufferWidth;h=g.drawingBufferHeight;
    buffers=Array.from({length:7},(_,i)=>layer(Math.max(1,w>>i),Math.max(1,h>>i),i===0));
    bg=layer(Math.max(1,w>>1),Math.max(1,h>>1));
  }
  const spine=new Float32Array(65*4);
  function buildSpine(t,levels){
    let x=-.5,y=0,z=0,tm=t*1.24;
    function smooth(f){f=Math.min(1,Math.max(0,f));return f*f*(3-2*f);}
    for(let i=0;i<=64;i++){
      let u=i/64,m=smooth((u-.17)/.82),v=Math.min(u,.89);
      let a=(.023*Math.cos(tm-4*u)+.82*m*Math.sin(tm-6.3*v)+.4*smooth((u-.83)/.11)*Math.sin(tm-7.71))*(.83+.19*levels[1]+.11*levels[5]);
      let b=.014*Math.cos(.5*tm-3*u)+.144*m*Math.sin(.58*tm-4.5*u);
      spine[4*i]=x;spine[4*i+1]=y;spine[4*i+2]=z;spine[4*i+3]=a;
      x+=Math.cos(a)*Math.cos(b)/64;y+=Math.sin(a)/64;z+=Math.cos(a)*Math.sin(b)/64;
    }
  }
  const levelsF=new Float32Array(9),attacksF=new Float32Array(9);
  return function draw(t,levels,attacks,yaw=0,pitch=0,zoom=1,scatter=0){
    if(!g.drawingBufferWidth||!g.drawingBufferHeight||g.isContextLost())return;
    if(w!==g.drawingBufferWidth||h!==g.drawingBufferHeight)resize();
    for(let i=0;i<9;i++){levelsF[i]=levels[i]||0;attacksF[i]=attacks[i]||0;}
    function activate(prg){
      g.useProgram(prg.p);g.uniform2f(prg.size,w,h);g.uniform3f(prg.view,yaw,pitch,zoom);g.uniform1f(prg.T,t);g.uniform1f(prg.spread,scatter);
      g.uniform1fv(prg['L[0]'],levelsF);g.uniform1fv(prg['A[0]'],attacksF);
    }
    bind(bg);activate(sky);
    g.drawArrays(g.TRIANGLES,0,3);
    bind(buffers[0]);g.clear(g.DEPTH_BUFFER_BIT);
    g.useProgram(copy.p);source(bg,0,copy.a);g.drawArrays(g.TRIANGLES,0,3);
    g.enable(g.BLEND);g.blendFunc(g.ONE,g.ONE);
    activate(motes);
    const density=Math.min(1,Math.max(.22,w*h/920000));
    g.uniform1i(motes.mode,0);g.drawArrays(g.POINTS,0,Math.floor(5400*density));
    g.uniform1i(motes.mode,1);g.drawArrays(g.POINTS,0,Math.floor(12500*Math.sqrt(density)));
    g.uniform1i(motes.mode,3);g.drawArrays(g.POINTS,0,1344*38);
    g.uniform1i(motes.mode,2);g.drawArrays(g.POINTS,0,Math.floor(76000*density));
    activate(whale);g.bindVertexArray(vao);
    buildSpine(t,levelsF);g.uniform4fv(whale['bone[0]'],spine);
    let count=pointCount;
    if(scatter<.13){
      g.enable(g.DEPTH_TEST);g.depthFunc(g.LESS);
      g.colorMask(true,true,true,true);g.blendFunc(g.ZERO,g.ONE_MINUS_SRC_ALPHA);
      g.uniform1i(whale.mask,1);g.drawArrays(g.POINTS,0,count);
      g.blendFunc(g.ONE,g.ONE);g.depthMask(false);g.depthFunc(g.LEQUAL);
    }
    g.uniform1i(whale.mask,0);g.drawArrays(g.POINTS,0,count);
    g.bindVertexArray(null);g.disable(g.DEPTH_TEST);g.depthMask(true);g.disable(g.BLEND);
    g.useProgram(reduce.p);
    for(let i=1;i<buffers.length;i++){
      bind(buffers[i]);source(buffers[i-1],0,reduce.a);g.drawArrays(g.TRIANGLES,0,3);
    }
    bind(null);g.useProgram(finish.p);g.uniform1f(finish.spread,scatter);
    for(let i=0;i<7;i++)source(buffers[i],i,finish['abcdefh'[i]]);
    g.drawArrays(g.TRIANGLES,0,3);
  };
}
