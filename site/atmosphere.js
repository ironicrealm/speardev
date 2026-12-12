'use strict';
// Visual coordinates are fractions of the uncropped OCL_07 artwork.
(() => {
  const panel = $('#home'), layer = $('#scenes'), art = scenes[0];
  const canvas = $('#weather'), ctx = canvas.getContext('2d');
  const portrait = matchMedia('(max-aspect-ratio: 6/5)');
  let visible = true, last = 0, t = 0, frame;
  let width, height, left, top, sw, sh, ratio, px=0, py=0, tx=0, ty=0, shine=1;
  const rand = Math.random, sin = Math.sin;
  const wrap = (v,limit) => (v%limit+limit)%limit;
  const rain = Array.from({length:300},()=>[rand(),rand(),.35+rand()*.65]);
  const petals = Array.from({length:21},()=>[rand(),rand(),rand(),rand()*10]);
  const clouds = Array.from({length:14},()=>[rand(),rand(),rand()]);
  // Feathered patches on the hair ends, scarf and hems. All pixels come from the original.
  const areas = [
    [.531,.057,.063,.046,1.35], [.554,.116,.061,.092,2],
    [.483,.131,.038,.071,1.35], [.744,.206,.083,.086,2.4],
    [.645,.211,.054,.065,1.8], [.662,.123,.052,.059,1.4],
    [.701,.259,.055,.064,1.6], [.463,.366,.066,.148,2.9],
    [.513,.470,.115,.084,1.8], [.756,.558,.127,.106,2.1]
  ].map(([x,y,w,h,amp],i)=>{
    const node=document.createElement('canvas');
    node.className='fabric';
    node.setAttribute('aria-hidden','true');
    layer.appendChild(node);
    return {node,x,y,w,h,amp,phase:i*1.72};
  });
  function size(){
    width=panel.clientWidth; height=panel.clientHeight;
    ratio=Math.min(devicePixelRatio,1.5,2200/width);
    canvas.width=Math.round(width*ratio);canvas.height=Math.round(height*ratio);
    ctx.setTransform(ratio,0,0,ratio,0,0);
    if(!art.naturalWidth) return;
    const aw=art.clientWidth,ah=art.clientHeight;
    const cover=Math.max(aw/art.naturalWidth,ah/art.naturalHeight);
    sw=art.naturalWidth*cover; sh=art.naturalHeight*cover;
    const [ox,oy]=getComputedStyle(art).objectPosition.split(' ').map(v=>parseFloat(v)/100);
    left=art.offsetLeft+(aw-sw)*ox;top=art.offsetTop+(ah-sh)*oy;
    areas.forEach(({node,x,y,w,h})=>{
      const cw=w*sw,ch=h*sh;
      node.width=Math.ceil(cw*ratio);node.height=Math.ceil(ch*ratio);
      Object.assign(node.style,{left:(left+(x-w/2)*sw)+'px',top:(top+(y-h/2)*sh)+'px',width:cw+'px',height:ch+'px'});
    });
  }
  function fabric(){
    const wind=sin(t*1.1)*.52+sin(t*1.85)*.31+sin(t*.42)*.62;
    for(const {node,x,y,w,h,amp,phase} of areas){
      const g=node.getContext('2d'), W=node.width,H=node.height;
      const sx=(x-w/2)*art.naturalWidth, sy=(y-h/2)*art.naturalHeight;
      const sW=w*art.naturalWidth, sH=h*art.naturalHeight;
      const a=amp*ratio*Math.min(sw/1500,1.4);
      const step=Math.max(2,Math.ceil(H/28));
      for(let j=0;j<H;j+=step){
        const u=j/H;
        const shift=(.74*wind+sin(t*2.35+phase-u*2.8)*.46)*a;
        g.drawImage(art,sx+shift*sW/W,sy+u*sH,sW,sH*step/H,0,j,W,step);
      }
    }
  }
  function glow(x,y,w,h,c){
    if(x+w<0 || x-w>width || y+h<0 || y-h>height) return;
    ctx.save();ctx.translate(x,y);ctx.scale(w,h);
    const gradient=ctx.createRadialGradient(0,0,0,0,0,1);
    gradient.addColorStop(0,c);gradient.addColorStop(1,'transparent');
    ctx.fillStyle=gradient;ctx.fillRect(-1,-1,2,2);ctx.restore();
  }
  function draw(dt){
    px+=(tx-px)*(1-Math.exp(-dt*3));py+=(ty-py)*(1-Math.exp(-dt*3));
    const dx=px*8,dy=py*5;
    layer.style.transform='translate3d('+dx+'px,'+dy+'px,0)';
    ctx.clearRect(0,0,width,height);
    shine+=(Number(scene===0)-shine)*(1-Math.exp(-dt*9));
    if(shine>.012 && sw){
      fabric();
      const ex=left+sw*.238+dx+layer.offsetLeft,ey=top+sh*.244+dy+layer.offsetTop;
      const pulse=.68+.22*sin(t*2.1)+.09*sin(t*3.4);
      const flare=Math.exp(-Math.pow((t%12.6-4.1)*3,2))+.4*Math.exp(-Math.pow((t%12.6-4.76)*6,2));
      const r=sw*.007;
      ctx.globalCompositeOperation='lighter';
      ctx.globalAlpha=shine;
      glow(ex,ey,r*6,r*5,'rgba(255,17,5,'+(pulse*.55)+')');
      glow(ex,ey,r*(7+flare*22),1.4+flare*2,'rgba(255,40,13,'+(.35+flare*.6)+')');
      glow(ex,ey,r*1.6,r*1.35,'rgba(255,78,45,'+pulse+')');
      glow(ex,ey,r*.92,r*.9,'rgba(255,216,185,'+(pulse+flare)+')');
      ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
    }
    for(const [x,y,z] of clouds){
      const cx=wrap(x*width*2+t*(6+11*z)+px*16,width*2)-width*.5;
      const cy=height*(.64+.32*y)+sin(t*.27+z*11)*14;
      glow(cx,cy,width*(.29+z*.28),height*(.07+y*.12),'rgba(231,196,185,.083)');
    }
    ctx.lineWidth=.85;
    for(const [x,y,z] of rain.slice(0,Math.min(300,width*.18))){
      const X=wrap(x*width-t*z*36+dx*z,width);
      const Y=wrap(y*height+t*z*650,height+40)-32;
      ctx.strokeStyle='rgba(251,222,215,'+(.048+.155*z*z)+')';
      ctx.beginPath();ctx.moveTo(X,Y);ctx.lineTo(X-1.6*z,Y+24*z);ctx.stroke();
    }
    for(const [x,y,z,phase] of petals.slice(0,Math.min(21,8+width*.008))){
      const X=wrap(x*(width+120)-t*(14+z*48)+30*sin(t*.71+phase)+px*36*z,width+120)-60;
      const Y=wrap(y*(height+90)+t*(6+z*14)+19*sin(t*.9+phase)+py*22*z,height+90)-45;
      const scale=(.3+z*z*1.2)*(portrait.matches ? .68 : 1);
      ctx.save();ctx.translate(X,Y);ctx.rotate(-.43+sin(t*1.36+phase)*.72);
      ctx.scale(scale,scale*(.2+.8*Math.abs(sin(t*1.82+phase))));
      ctx.globalAlpha=.48+.43*z;
      ctx.fillStyle=z>.65?'#f62928':'#bf1a21';
      ctx.beginPath();ctx.moveTo(-12,1);ctx.bezierCurveTo(-3,-8,3,1,13,-4);
      ctx.bezierCurveTo(8,3,-2,5,-12,1);ctx.fill();ctx.restore();
    }
  }
  function animate(now){
    if(now-last>30){
      const dt=Math.min(.066,(now-last)*.001);
      last=now;t+=dt;draw(dt);
    }
    frame=requestAnimationFrame(animate);
  }
  // runs only while the opening is on screen
  function sync(){
    cancelAnimationFrame(frame);
    if(visible && !document.hidden && !$('dialog[open]')){
      last=performance.now();frame=requestAnimationFrame(animate);
    }
  }
  panel.addEventListener('pointermove',e=>{
    if(e.pointerType==='mouse'){tx=1-2*e.clientX/width;ty=1-2*e.clientY/height;}
  });
  panel.addEventListener('pointerleave',()=>{tx=ty=0;});
  document.addEventListener('visibilitychange',sync);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;sync();}).observe(panel);
  const observer=new MutationObserver(sync);
  $$('dialog').forEach(el=>observer.observe(el,{attributes:true,attributeFilter:['open']}));
  new ResizeObserver(size).observe(panel);
  art.addEventListener('load',size);
  size();sync();
})();

// Original ambient score and field audio. No external files or microphone access.
(() => {
  const sound = $('#sound');
  sound.hidden = !window.AudioContext;
  let audio, master, timer, offTimer, enabled=false, start=0, chord=0;
  let noise, echo;
  function envelope(node,when,peak,attack,duration,output){
    const level=audio.createGain();
    level.gain.setValueAtTime(0,when);
    level.gain.linearRampToValueAtTime(peak,when+attack);
    level.gain.exponentialRampToValueAtTime(.00001,when+duration);
    node.connect(level).connect(output);
    return level;
  }
  function tone(frequency,when,peak,attack,duration){
    const osc=audio.createOscillator();
    osc.frequency.value=frequency;
    envelope(osc,when,peak,attack,duration,master).connect(echo);
    osc.start(when);osc.stop(when+duration+.01);
  }
  function air(when,type,frequency,peak,attack,duration,q){
    const src=audio.createBufferSource(),filter=audio.createBiquadFilter();
    src.buffer=noise;src.loop=true;
    filter.type=type;filter.frequency.value=frequency;filter.Q.value=q;
    src.connect(filter);
    src.start(when,Math.random()*5);
    if(duration){
      envelope(filter,when,peak,attack,duration,master);
      src.stop(when+duration+.01);
    }else{
      const level=audio.createGain();level.gain.value=peak;
      filter.connect(level).connect(master);
    }
  }
  function score(){
    const progression=[[38,45,53,64],[34,41,53,60],[41,48,57,64],[36,43,50,62]];
    const notes=progression[chord%4];
    const hz=n=>440*Math.pow(2,(n-69)/12);
    notes.forEach((note,i)=>{
      tone(hz(note),start+i*.17,.037-i*.005,2.4,15);
      tone(hz(note)*1.003,start+i*.23,.013,3.8,14);
    });
    tone(hz(notes[3]+12),start+2.35,.012,.08,5.8);
    tone(hz(notes[2]+12),start+4.9,.015,.1,6.8);
    if(chord%3===0){
      // Distant thunder with a rolling tail.
      air(start+3.1,'lowpass',146,1.05,.48,6.9,.75);
      air(start+3.72,'lowpass',98,1.26,.85,7.6,1);
      air(start+4.8,'lowpass',185,.45,.33,5.5,.4);
    }
    if(chord%3===1){
      // A short, wordless Para-RAID channel opening.
      const r=start+1;
      air(r,'bandpass',1670,.051,.009,.29,1.4);
      tone(880,r+.05,.014,.018,.27);tone(1320,r+.18,.01,.015,.22);
      air(r+.29,'bandpass',985,.048,.22,2.6,2.2);
      [0,.16,.28,.59,.78,1.18].forEach((v,i)=>air(r+.4+v,'bandpass',580+170*(i%3),.06,.034,.32,5));
      air(r+2.1,'bandpass',2000,.05,.01,.23,1.7);
      tone(660,r+2.17,.012,.02,.28);
    }
    start+=8;chord++;
  }
  function schedule(){
    if(!enabled)return;
    if(start<audio.currentTime) start=audio.currentTime+.05;
    if(start<audio.currentTime+1) score();
  }
  function init(){
    audio=new AudioContext();
    master=audio.createGain();master.gain.value=0;
    const limiter=audio.createDynamicsCompressor();
    master.connect(limiter).connect(audio.destination);
    echo=audio.createDelay();echo.delayTime.value=.52;
    const feedback=audio.createGain();feedback.gain.value=.24;
    echo.connect(feedback);feedback.connect(echo);feedback.connect(master);
    noise=audio.createBuffer(2,audio.sampleRate*7,audio.sampleRate);
    for(let i=0;i<2;i++){
      const data=noise.getChannelData(i);
      for(let j=0;j<data.length;j++) data[j]=Math.random()*2-1;
    }
    air(audio.currentTime,'lowpass',640,.13,0,0,.4);
    air(audio.currentTime,'bandpass',4100,.014,0,0,.85);
  }
  function remembered(){
    try{return localStorage.getItem('spear-sound')!=='off';}catch{return true;}
  }
  function remember(on){
    try{localStorage.setItem('spear-sound',on?'on':'off');}catch{}
  }
  async function set(on){
    clearInterval(timer);clearTimeout(offTimer);
    if(!audio) init();
    enabled=on;
    if(enabled){
      await audio.resume();
      if(!enabled)return;
      schedule();timer=setInterval(schedule,500);
    }else{
      offTimer=setTimeout(()=>{if(!enabled)audio.suspend();},240);
    }
    const now=audio.currentTime;
    master.gain.cancelScheduledValues(now);
    master.gain.setValueAtTime(master.gain.value,now);
    master.gain.linearRampToValueAtTime(enabled ? .8 : 0,now+(enabled ? 1.6 : .2));
  }
  function show(on){
    sound.setAttribute('aria-pressed',String(on));
    $('#sound-label').textContent=on?'Sound on':'Sound off';
  }
  let wanted=remembered();
  show(wanted);
  sound.onclick=()=>{
    // on but not started yet: this click starts it
    if(wanted && !enabled){set(true);return;}
    wanted=!wanted;
    remember(wanted);show(wanted);set(wanted);
  };
  // browsers only allow sound after the first click or key press
  const wake=e=>{
    if(e.target.closest && e.target.closest('#sound')) return;
    ['pointerdown','keydown','touchend'].forEach(n=>removeEventListener(n,wake,true));
    if(wanted && !enabled) set(true);
  };
  ['pointerdown','keydown','touchend'].forEach(n=>addEventListener(n,wake,true));
})();
