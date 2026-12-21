function createFallback(sea,model,colors){
 if(!sea.getContext('2d')){
   const alt=document.createElement('canvas');
   alt.id="paint";alt.setAttribute("aria-hidden","true");
   alt.style.cssText="position:absolute;inset:0;width:100%;height:100%;pointer-events:none";
   sea.after(alt);
   sea.style.opacity=0;
   const sizeRef=sea;
   let paint=createFallback(alt,model,colors);
   return (...args)=>{if(alt.width!==sizeRef.width||alt.height!==sizeRef.height){alt.width=sizeRef.width;alt.height=sizeRef.height}paint(...args)}
 }
 const ctx=sea.getContext('2d'),sky=document.createElement('canvas');
 function backdrop(w,h){
  sky.width=w;sky.height=h;
  const c=sky.getContext('2d'),grad=c.createRadialGradient(.51*w,h*.42,1,.5*w,h*.45,Math.max(w,h)*.65);
  grad.addColorStop(0,'#144265');grad.addColorStop(.68,'#071425');grad.addColorStop(1,'#010409');
  c.fillStyle=grad;c.fillRect(0,0,w,h);
  c.fillStyle='#e0f3ff';
  let x=66;function random(){x=(Math.imul(1664525,x)+1013904223)>>>0;return x/4294967296}
  for(let i=0;i<3000;i++){const s=random();c.globalAlpha=.57*s*s;c.fillRect(random()*w,random()*h,1+s,1+s)}
  c.globalAlpha=1;
  const X=w*.68,Y=h*.338,R=Math.min(w*.145,h*.216),haze=c.createRadialGradient(X,Y,.3*R,X,Y,1.78*R);
  haze.addColorStop(0,'#09122a');haze.addColorStop(.535,'#142137');haze.addColorStop(.563,'#ffe3ab');haze.addColorStop(.58,'#955a31');haze.addColorStop(1,'#75462a00');
  c.fillStyle=haze;c.fillRect(0,0,w,h)
 }
 const pi=Math.PI,cos=Math.cos,sin=Math.sin;
 return (t,l,b,yaw,pitch,zoom,s)=>{
  const w=sea.width,h=sea.height;
  if(sky.width!==w||sky.height!==h)backdrop(w,h);
  ctx.globalCompositeOperation="source-over";ctx.globalAlpha=1;ctx.drawImage(sky,0,0);
  const cy=cos(yaw),sy=sin(yaw),cp=cos(pitch-.29),sp=sin(pitch-.29);
  const scale=Math.min(w*.86,w*.67+h*.08,h*1.5)*zoom;
  ctx.globalCompositeOperation="lighter";
  for(let j=0;j<55;j++){
   ctx.beginPath();
   ctx.strokeStyle=colors[j%9];ctx.globalAlpha=.04+l[j%9]*.12;
   for(let x=-4;x<w+10;x+=6){let u=x/w-.5;
    ctx.lineTo(x,h*(.693+.046*sin(u*6+t*.5+j*.026)+.033*sin(u*13-t*.63+j*.09)+.029*cos(j*.15+u*19-t*.33)))}
   ctx.stroke();
  }
  let count=42000,sz=Math.max(1,scale/733);
  for(let j=0;j<9;j++){
   for(let i=j;i<count;i+=9){
    let o=i*12,x=model[o],y=model[o+1],z=model[o+2],a=x+.5;
    let f=Math.max(0,(a-.18)*1.24),v=t*1.24-6*a;
    y+=.14*f*f*sin(v);z+=.05*f*f*cos(.7*v);
    let xr=cy*x-sy*z,zt=sy*x+cy*z,yr=cp*y-sp*zt,zr=sp*y+cp*zt;
    if(s>0){
     const phase=i*3.14159+rnd01(i)*4,xx=((i*.41372+t*.038)%1-.5)*1.32;
     const az=j*.6981+t*.46+xx*7,rad=.19+.037*sin(14*xx+t*1.7)+l[j]*.06;
     let off=sin(phase+xx*4+t)*(.024+l[j]*.03),yy=cos(az)*rad+off,zz=sin(az)*rad;
     let xo=xx*cy-zz*sy,zo=xx*sy+zz*cy;
     let chaos=.32*s*(1-s);
     xr+=(xo-xr)*s+chaos*sin(phase);yr+=(yy*cp-zo*sp-yr)*s+chaos*cos(phase);zr+=(yy*sp+zo*cp-zr)*s;
    }
    let depth=1.9/(1.9-zr),cx=w*.5+xr*scale*depth,Y=h*.46-yr*scale*depth;
    let lum=model[o+9],rim=1-Math.abs(sp*model[o+4]+cp*(sy*model[o+3]+cy*model[o+5]));
    ctx.fillStyle=s>.22?colors[j]:(model[o+6]>=4||i%51===0?'#ffa74f':lum>.48?'#84e7ff':'#1a8ee9');
    ctx.globalAlpha=Math.min(1,(1-s)*(.084+lum*.34+.39*rim*rim+l[j]*.13)+s*(.12+l[j]*.54+b[j]*.28));
    ctx.fillRect(cx,Y,sz,sz);
   }
  }
 };
 function rnd01(i){return ((i*16807)%2147483647)/2147483647}
}
