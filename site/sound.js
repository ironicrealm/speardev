'use strict';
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
