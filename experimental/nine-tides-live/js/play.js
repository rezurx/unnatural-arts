// Nine Tides, live edition: playback, controls and Web Audio engine.
// Original playback by Saturday; rebuilt for unnaturalarts.com so that all nine
// stems play together on one AudioContext clock, each through its own GainNode.
// The visuals read their time from that clock, never from a media element.

async function boot(){
 'use strict';
 const $=s=>document.getElementById(s);
 const names=['Keyboard','Strings','Brass','Percussion','Drums','Bass','Woodwinds','Synth','FX'];
 const labels=['Keys','Strings','Brass','Percussion','Drums','Bass','Winds','Synth','FX'];
 const colours=['#ffbc61','#66d6ff','#ff8661','#ff74aa','#ffe38f','#7f9fff','#69f7c0','#c397ff','#c3deff'];
 const files=['01-keyboard','02-strings','03-brass','04-percussion','05-drums','06-bass','07-woodwinds','08-synth','09-fx'].map(n=>'assets/audio/'+n+'.mp3');
 const MIX_FILE='assets/audio/mix-master.mp3';
 // Approximate sizes, used for the progress bar when a server sends no Content-Length.
 const fallbackBytes=[3507320,3896149,3297821,3896152,1558973,1636924,1962633,3896147,2235770];
 const total=237.6, RAMP=.08;
 // The nine stems summed peak at about 1.13, so the stem bus is trimmed to keep peaks under 0 dBFS.
 // The mastered stereo mix gets the same trim so the two modes sit at a similar loudness.
 const BUS_TRIM=.86;
 const sea=$('sea'), range=$('seek'), wave=$('wave'), tray=$('stems'), trans=$('transform'), masterBtn=$('master');

 function report(s){$('err').textContent=s}

 // ---------- static data: whale points, musical controls, waveform curves ----------
 async function getBytes(url){
  const r=await fetch(url);
  if(!r.ok)throw new Error(url+' returned '+r.status);
  return new Uint8Array(await r.arrayBuffer());
 }
 let stats,curves,geometry;
 try{
  [geometry,stats,curves]=await Promise.all(['assets/whale.bin','assets/features.bin','assets/curves.bin'].map(getBytes));
 }catch(e){
  console.error(e);
  report('The sculpture data could not load. This page has to be served over http(s), not opened as a local file.');
  return;
 }
 const rawModel=new Float32Array(120000*12), v=new DataView(geometry.buffer);
 for(let i=0;i<120000;i++){
   const j=i*12,o=i*15;
   for(let k=0;k<3;k++)rawModel[j+k]=v.getInt16(o+2*k,true)/64000;
   for(let k=0;k<3;k++)rawModel[j+k+3]=v.getInt8(o+6+k)/127;
   rawModel[j+6]=geometry[o+9];for(let k=7;k<12;k++)rawModel[j+k]=geometry[o+k+3]/255;
 }

 // ---------- audio engine ----------
 const engine={
  ctx:null, buffers:new Array(9).fill(null), mixBuffer:null,
  gains:[], analysers:[], bus:null, mixGain:null, master:null, masterAnalyser:null,
  sources:[], mixSource:null, startedAt:0, offset:0, running:false, ready:false
 };
 let loadedBytes=new Array(9).fill(0), knownBytes=fallbackBytes.slice(), decoded=0;
 const loading=$('loading'), loadBar=$('loadbar'), loadText=$('loadtext');
 function showProgress(){
  const got=loadedBytes.reduce((a,b)=>a+b,0), want=knownBytes.reduce((a,b)=>a+b,0);
  const p=Math.min(1,.88*got/want+.12*decoded/9);
  loadBar.style.transform='scaleX('+p.toFixed(3)+')';
  loadText.textContent=decoded<9?(got<want?'Loading the nine stems ':'Decoding the nine stems ')+Math.round(p*100)+'%':'Ready';
  loading.setAttribute('aria-valuenow',String(Math.round(p*100)));
 }
 async function fetchWithProgress(url,i){
  const r=await fetch(url);
  if(!r.ok)throw new Error(url+' returned '+r.status);
  const len=Number(r.headers.get('Content-Length'));
  if(len>0&&i>=0)knownBytes[i]=len;
  if(!r.body||!r.body.getReader)return r.arrayBuffer();
  const reader=r.body.getReader(), parts=[];let n=0;
  for(;;){
   const {done,value}=await reader.read();
   if(done)break;
   parts.push(value);n+=value.length;
   if(i>=0){loadedBytes[i]=n;showProgress()}
  }
  const out=new Uint8Array(n);let o=0;for(const p of parts){out.set(p,o);o+=p.length}
  return out.buffer;
 }
 // Decoding uses an OfflineAudioContext so nothing audible is created before a click.
 const decoder=new (window.OfflineAudioContext||window.webkitOfflineAudioContext)(2,1,48000);
 const decode=ab=>new Promise((ok,fail)=>{const p=decoder.decodeAudioData(ab,ok,fail);if(p&&p.catch)p.catch(fail)});
 const stemsReady=Promise.all(files.map(async(url,i)=>{
  const ab=await fetchWithProgress(url,i);
  engine.buffers[i]=await decode(ab);
  decoded++;showProgress();
 })).then(()=>{
  engine.ready=true;loading.hidden=true;
  if(pendingPlay){pendingPlay=false;play()}
 },e=>{
  console.error(e);
  loadText.textContent='The music could not load.';
  report('The music could not load. Check the connection and reload the page.');
 });
 showProgress();

 function graph(){
  if(engine.ctx)return engine.ctx;
  const ctx=new (window.AudioContext||window.webkitAudioContext)({latencyHint:'interactive'});
  engine.ctx=ctx;
  engine.master=ctx.createGain();
  engine.masterAnalyser=ctx.createAnalyser();engine.masterAnalyser.fftSize=2048;
  engine.master.connect(engine.masterAnalyser);engine.masterAnalyser.connect(ctx.destination);
  engine.bus=ctx.createGain();engine.bus.gain.value=BUS_TRIM;engine.bus.connect(engine.master);
  for(let i=0;i<9;i++){
   const g=ctx.createGain(), a=ctx.createAnalyser();
   a.fftSize=2048;g.gain.value=target(i);
   g.connect(a);a.connect(engine.bus);
   engine.gains.push(g);engine.analysers.push(a);
  }
  engine.mixGain=ctx.createGain();engine.mixGain.gain.value=0;engine.mixGain.connect(engine.bus);
  return ctx;
 }
 // Where the music is right now, in seconds, from the AudioContext clock.
 function audioTime(){
  if(!engine.running)return engine.offset;
  return clamp(engine.offset+Math.max(0,engine.ctx.currentTime-engine.startedAt),0,total);
 }
 // The visuals trail the clock by the output latency so picture and sound line up at the speakers.
 function visualTime(){
  if(!engine.running)return engine.offset;
  const lat=engine.ctx.outputLatency||engine.ctx.baseLatency||0;
  return clamp(audioTime()-lat,engine.offset,total);
 }
 function makeSource(buffer,dest){
  const s=engine.ctx.createBufferSource();s.buffer=buffer;s.connect(dest);return s;
 }
 function stopAll(){
  for(const s of engine.sources.concat(engine.mixSource?[engine.mixSource]:[])){
   try{s.stop()}catch(e){}
   s.disconnect();
  }
  engine.sources=[];engine.mixSource=null;engine.running=false;
 }
 // Start every source together: one start time on the shared clock, one offset.
 function startAll(at){
  stopAll();
  const ctx=engine.ctx, when=ctx.currentTime+.04;
  at=clamp(at,0,total-.01);
  engine.sources=engine.buffers.map((b,i)=>makeSource(b,engine.gains[i]));
  if(engine.mixBuffer)engine.mixSource=makeSource(engine.mixBuffer,engine.mixGain);
  for(const s of engine.sources)s.start(when,at);
  if(engine.mixSource)engine.mixSource.start(when,at);
  engine.startedAt=when;engine.offset=at;engine.running=true;
 }
 function target(i){
  if(solo>=0)return i===solo?1:0;
  return mixOn?0:1;
 }
 function applyGains(){
  if(!engine.ctx)return;
  const t=engine.ctx.currentTime;
  const ramp=(param,to)=>{param.cancelScheduledValues(t);param.setValueAtTime(param.value,t);param.linearRampToValueAtTime(to,t+RAMP)};
  engine.gains.forEach((g,i)=>ramp(g.gain,target(i)));
  ramp(engine.mixGain.gain,(mixOn&&solo<0)?1:0);
 }

 // ---------- player state ----------
 let solo=-1,mixOn=false,open=false,playing=false,finished=false,scrub=false,pos=0,idle=0,changed=true,pendingPlay=false;
 let yaw=0,pitch=0,zoom=1,yawT=0,pitchT=0,zoomT=1,scatter=0,painting=true,last=0,draw,descr='',didDrag=false;
 const levels=new Float32Array(9),strikes=new Float32Array(9),buttons=[];
 const fmt=n=>Math.floor(n/60)+':'+String(Math.floor(n%60)).padStart(2,'0');
 function clamp(v,l=0,h=1){return Math.max(l,Math.min(h,v))}
 function vis(){
  changed=true;
  $('start').style.display=playing?'none':'block';$('pause').style.display=playing?'block':'none';
  $('play').setAttribute('aria-label',playing?'Pause':'Play');
 }
 $('pause').removeAttribute('hidden');
 function play(){
  report('');
  const ctx=graph();
  const r=ctx.resume();if(r&&r.catch)r.catch(()=>{});
  if(!engine.ready){pendingPlay=true;loadText.textContent='Starting as soon as the stems are ready';return}
  if(finished||pos>=total-.035){pos=0;finished=false}
  startAll(pos);applyGains();playing=true;vis();
 }
 function pause(){
  pendingPlay=false;
  if(engine.running)pos=audioTime();
  stopAll();engine.offset=pos;playing=false;vis();showTime(true);
 }
 function toggle(){if(playing||pendingPlay)pause();else play()}
 function seekTo(n){
  pos=clamp(n,0,total-.006);finished=false;engine.offset=pos;
  if(playing&&engine.ready)startAll(pos);
  showTime(true);
 }
 function select(i,start=false){
  if(i===solo&&i>-1)i=-1;
  solo=i;applyGains();
  for(let j=-1;j<9;j++)buttons[j+1].setAttribute('aria-pressed',i===j?'true':'false');
  if(start&&!playing)play();else vis();
  showTime(true);
 }
 async function setMaster(on){
  mixOn=on;masterBtn.setAttribute('aria-pressed',String(on));
  if(on&&!engine.mixBuffer){
   masterBtn.disabled=true;masterBtn.lastElementChild.textContent='Loading';
   try{
    engine.mixBuffer=await decode(await fetchWithProgress(MIX_FILE,-1));
    // Join the running stems on the same clock, at the position they will have reached.
    if(engine.running&&mixOn){
     const ctx=engine.ctx, when=ctx.currentTime+.04, at=engine.offset+when-engine.startedAt;
     if(at<total-.05){engine.mixSource=makeSource(engine.mixBuffer,engine.mixGain);engine.mixSource.start(when,at)}
    }
   }catch(e){console.error(e);report('The mastered mix could not load.');mixOn=false;masterBtn.setAttribute('aria-pressed','false')}
   masterBtn.disabled=false;masterBtn.lastElementChild.textContent='Master';
  }
  if(solo>=0&&mixOn)select(-1);else applyGains();
  showTime(true);
 }
 function nextPhrase(t){
  if(solo<0)return -1;
  let i=Math.floor(t*60)+15;
  for(;i<14252;i++){if(stats[i*27+solo+18]<35)break}
  for(;i<14252;i++){if(stats[i*27+solo+18]>58)return Math.max(0,i/60-.16)}
  for(i=0;i<14250;i++){if(stats[i*27+solo+18]>58)return Math.max(0,i/60-.16)}
  return 0;
 }
 let nextAt=0,prevUI=-1000;
 function showTime(force=false){
  if(force)changed=true;
  const now=performance.now();
  if(!force&&now-prevUI<48)return;
  prevUI=now;$('clock').textContent=pos>=237.59?'3:58':fmt(pos);if(!scrub)range.value=pos;
  let m='';if(solo>=0){
   m=names[solo]+' solo';nextAt=nextPhrase(pos);
   $('jump').hidden=false;
   $('jump').firstElementChild.textContent=(nextAt>pos?'Next phrase ':'First phrase ')+fmt(nextAt);
  }else{
   $('jump').hidden=true;
   m=open?'Nine currents · Select a part to hear it alone':mixOn?'Mastered stereo mix · Choose an instrument to hear it alone':'Drag to orbit · Choose an instrument to hear it alone';
  }
  if(m!==descr){$('tip').textContent=m;descr=m}
  $('tip').style.opacity=(solo===-1&&playing&&pos>5&&!open&&didDrag)?.24:1;
  let g=wave.getContext('2d'),w=wave.width,h=wave.height;
  g.clearRect(0,0,w,h);
  const n=Math.max(2,Math.round(w/6.2)),x=clamp(pos/total)*w,tint=colours[solo]||'#f7cf86';
  g.fillStyle='#9db3c02d';g.fillRect(0,h*.5,w,1);
  for(let i=0;i<n;i++){
   let peak=0,k=Math.floor(i*1536/n),end=Math.ceil((i+1)*1536/n);
   for(;k<end;k++)peak=Math.max(peak,curves[1536*(solo+1)+k]);
   const px=i*w/n,hh=Math.max(2,peak/255*h*.85);
   g.fillStyle=px<=x?tint:'#b3c8d77e';g.fillRect(px,(h-hh)/2,w/n*.51,hh);
  }
  g.fillStyle='#fff6e2';g.fillRect(Math.round(x)-1,0,3,h);
 }

 // ---------- controls ----------
 for(let i=-1;i<9;i++){
  const b=document.createElement('button'),title=i<0?'Full mix':names[i]+' solo';
  b.title=title;b.setAttribute('aria-label',title);b.style.setProperty('--c',colours[i]||'#f3c985');
  b.setAttribute('aria-pressed',i===-1?'true':'false');
  b.innerHTML=i<0?'<svg viewBox="0 0 20 20"><path d="M2 8v4M6 4v12M10 1v18M14 5v10M18 8v4"/></svg>Full mix':labels[i];
  b.onclick=()=>{if(i===-1&&solo===-1){if(!playing)play();return}select(i,true)};
  buttons.push(b);tray.appendChild(b)
 }
 masterBtn.onclick=()=>setMaster(!mixOn);
 $('jump').onclick=()=>{seekTo(nextAt);if(!playing)play()};
 $('play').onclick=toggle;
 range.oninput=()=>{scrub=true;pos=Number(range.value);showTime(true)};
 range.onchange=()=>{scrub=false;seekTo(Number(range.value))};
 range.onpointercancel=()=>{scrub=false;seekTo(pos)};
 trans.onclick=()=>{open=!open;trans.setAttribute('aria-pressed',String(open));trans.lastElementChild.textContent=open?'Reform':'Unravel';showTime(true)};
 $('reset').onclick=()=>{yawT=pitchT=0;zoomT=1;if(open)trans.click()};
 const fs=$('fullscreen');
 if(document.documentElement.requestFullscreen||document.documentElement.webkitRequestFullscreen){
  fs.onclick=()=>{const doc=document,el=doc.documentElement;
   try{const g=(doc.fullscreenElement||doc.webkitFullscreenElement)?(doc.exitFullscreen||doc.webkitExitFullscreen).call(doc):(el.requestFullscreen||el.webkitRequestFullscreen).call(el);if(g)g.catch(()=>{})}catch(e){}}
 }else fs.hidden=true;
 const touch=new Map();let pinch=0;
 function dist(){let a=[...touch.values()];return a.length>=2?Math.hypot(a[0].x-a[1].x,a[0].y-a[1].y):0}
 sea.onpointerdown=e=>{touch.set(e.pointerId,{x:e.clientX,y:e.clientY});sea.setPointerCapture(e.pointerId);pinch=dist()};
 sea.onpointermove=e=>{
  let a=touch.get(e.pointerId);if(!a)return;didDrag=true;
  let dx=e.clientX-a.x,dy=e.clientY-a.y;a.x=e.clientX;a.y=e.clientY;
  if(touch.size>=2){const d=dist();if(pinch>0)zoomT=clamp(zoomT*d/pinch,.55,2.5);pinch=d}
  else{yawT-=dx*5.1/sea.clientWidth;pitchT=clamp(pitchT-dy*4/sea.clientHeight,-1.47,1.47)}
 };
 sea.onpointercancel=sea.onpointerup=sea.onlostpointercapture=e=>touch.delete(e.pointerId);
 sea.onwheel=e=>{e.preventDefault();zoomT=clamp(zoomT*Math.exp(-e.deltaY*.001),.55,2.5)};
 sea.ondblclick=()=>$('reset').click();
 document.addEventListener('keydown',e=>{
  if(e.altKey||e.metaKey||e.ctrlKey||e.target===range)return;
  if(e.code==='Space'&&e.target.tagName!=='BUTTON'){toggle();e.preventDefault()}
  if(e.code==='KeyU')trans.click();
  if(e.code==='KeyR')$('reset').click();
  if(e.code==='ArrowLeft')yawT+=.15;if(e.code==='ArrowRight')yawT-=.15;
  if(e.code==='ArrowDown')pitchT=clamp(pitchT-.14,-1.47,1.47);
  if(e.code==='ArrowUp')pitchT=clamp(pitchT+.14,-1.47,1.47);
  if(e.code==='Equal')zoomT=clamp(zoomT*1.15,.55,2.5);
  if(e.code==='Minus')zoomT=clamp(zoomT/1.15,.55,2.5);
 });
 function resize(){
  let w=sea.clientWidth,h=sea.clientHeight;
  const cap=w<720?1120000:2010000;
  const r=Math.min(window.devicePixelRatio||1,Math.sqrt(cap/Math.max(1,w*h)),2);
  sea.width=Math.max(2,Math.round(w*r));sea.height=Math.max(2,Math.round(h*r));
  wave.width=wave.clientWidth*2;wave.height=wave.clientHeight*2;showTime(true)
 }

 // ---------- frame loop ----------
 function drawFrame(now){
  const dt=clamp((now-last)*.001,.001,.18);last=now;
  const moving=Math.abs(yawT-yaw)+Math.abs(pitchT-pitch)+Math.abs(zoomT-zoom)+Math.abs((open?1:0)-scatter)>.00005;
  if(playing||scrub||changed||moving)idle=0;
  changed=false;
  if(!painting||idle>.84){requestAnimationFrame(drawFrame);return}
  idle+=dt;
  if(playing&&!scrub){
   pos=visualTime();
   if(audioTime()>=total-.01){stopAll();playing=false;finished=true;pos=total;engine.offset=0;vis();showTime(true)}
  }
  if(playing||scrub)showTime();
  const u=clamp(pos*60,0,14255),ix=Math.floor(u),frac=u-ix;
  const read=k=>((1-frac)*stats[ix*27+k]+frac*stats[(ix+1)*27+k])/255;
  const vel=1-Math.exp(-dt*12);
  for(let i=0;i<9;i++){
   const enabled=solo===-1||i===solo;
   const v=enabled?(read(i)*.64+read(i+18)*.36):0;
   levels[i]+=vel*(v-levels[i]);strikes[i]=enabled?read(i+9):0;
   if(playing||scrub)buttons[i+1].style.setProperty('--lv',levels[i].toFixed(2))
  }
  yaw+=vel*(yawT-yaw);pitch+=vel*(pitchT-pitch);zoom+=vel*(zoomT-zoom);
  scatter=clamp(scatter+(open?dt:-dt)*.74);
  const weave=scatter*scatter*(3-2*scatter);
  if(draw){
   try{draw(pos,levels,strikes,yaw,pitch,zoom,weave)}
   catch(e){console.warn(e);draw=createFallback(sea,rawModel,colours);resize()}
  }
  requestAnimationFrame(drawFrame)
 }
 addEventListener('resize',resize);resize();vis();
 sea.addEventListener('webglcontextlost',e=>{e.preventDefault();painting=false});
 sea.addEventListener('webglcontextrestored',()=>{
  try{draw=createSea(sea,rawModel.buffer)}catch(e){draw=createFallback(sea,rawModel,colours)}
  painting=changed=true;
 });
 let renderer='webgl2';
 try{draw=createSea(sea,rawModel.buffer)}catch(e){
   console.warn(e);renderer='2d';draw=createFallback(sea,rawModel,colours)
 }
 requestAnimationFrame(drawFrame);

 // Read-only hook for testing and debugging from the console.
 window.nineTides={
  engine, stemsReady, names,
  get renderer(){return renderer},
  get solo(){return solo}, get playing(){return playing}, get mixOn(){return mixOn},
  get open(){return open},
  audioTime, visualTime, get visualPos(){return pos},
  play, pause, seek:seekTo, select, setMaster
 };
}
