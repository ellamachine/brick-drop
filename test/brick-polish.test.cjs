const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const base = path.resolve(__dirname, '..');
const html = fs.readFileSync(path.join(base,'index.html'), 'utf8');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m=>m[1]);
function storage(seed={}) {
  const m = new Map(Object.entries(seed));
  return {getItem:k=>m.has(k)?m.get(k):null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),map:m};
}
class Events {
  constructor() { this.listeners = new Map(); }
  addEventListener(n, fn) { if(!this.listeners.has(n)) this.listeners.set(n,new Set()); this.listeners.get(n).add(fn); }
  removeEventListener(n,fn) { this.listeners.get(n)?.delete(fn); }
  emit(n,e={}) { for(const fn of [...(this.listeners.get(n)||[])]) fn({target:this,isTrusted:true,preventDefault(){},...e}); }
}
class El extends Events {
  constructor(id='') {
    super(); this.id=id;this.className='';this.attrs={};this.children=[];this.parentNode=null;this.textContent='';this.checked=false;this.value='0';
    this.style={setProperty(k,v){this[k]=v;}};this.offsetWidth=10;
    this.classList={
      add:(...names)=>{this.className=[...new Set([...this.className.split(/\s+/).filter(Boolean),...names])].join(' ');},
      remove:(...names)=>{this.className=this.className.split(/\s+/).filter(x=>!names.includes(x)).join(' ');},
      contains:n=>this.className.split(/\s+/).includes(n),
      toggle:(n,force)=>{let next=force===undefined?!this.classList.contains(n):!!force;next?this.classList.add(n):this.classList.remove(n);return next;}
    };
  }
  appendChild(e){e.parentNode=this;this.children.push(e);return e;}
  remove(){if(this.parentNode)this.parentNode.children=this.parentNode.children.filter(x=>x!==this);this.parentNode=null;}
  set innerHTML(v){this.children=[];this._innerHTML=v;}
  get innerHTML(){return this._innerHTML||'';}
  setAttribute(k,v){this.attrs[k]=String(v);}
  getAttribute(k){return this.attrs[k]??null;}
  querySelectorAll(){return [];}
  querySelector(){return null;}
  getBoundingClientRect(){
    let r=this.id==='board'?{left:20,top:100,width:320,height:320}:this.id==='boardWrap'?{left:10,top:90,width:340,height:340}:this.id==='holdSlot'?{left:10,top:480,width:72,height:80}:{left:90,top:480,width:80,height:80};
    return {...r,right:r.left+r.width,bottom:r.top+r.height};
  }
}
function fixture({reduced=false,muted=false,filled=0,firstRow7=false}={}) {
  let ms=0,timerSerial=0;
  const timers=new Map();
  const setTimeoutSim=(fn,delay=0)=>{let id=++timerSerial;timers.set(id,{fn,at:ms+Number(delay),period:0});return id;};
  const setIntervalSim=(fn,delay=0)=>{let id=++timerSerial;timers.set(id,{fn,at:ms+Number(delay),period:Number(delay)});return id;};
  const clearSim=id=>timers.delete(id);
  function advance(delta) {
    const end=ms+delta;
    let steps=0;
    while(true){
      let pair=[...timers].sort((a,b)=>a[1].at-b[1].at)[0];
      if(!pair||pair[1].at>end)break;
      assert.ok(++steps<5000,'timer loop');
      const [id,job]=pair;ms=job.at;
      if(job.period)job.at+=job.period;else timers.delete(id);
      job.fn();
    }
    ms=end;
  }
  const doc=new Events();doc.hidden=false;doc.body=new El('body');
  const els=new Map();
  for(const m of html.matchAll(/\bid="([^"]+)"/g)) {const e=new El(m[1]);els.set(m[1],e);doc.body.appendChild(e);}
  doc.getElementById=id=>els.get(id)||null;
  doc.createElement=()=>new El();
  doc.elementFromPoint=()=>null;
  const slots=Array.from({length:3},(_,i)=>{let e=new El('slot'+i);e.className='slot';e.setAttribute('data-i',i);return e;});
  const modes=['classic','zen','timed','daily'].map(mode=>{let e=new El();e.className='mode-option';e.setAttribute('data-mode',mode);return e;});
  doc.querySelectorAll=s=>s==='.slot'?slots:s==='.mode-option'?modes:[];
  doc.querySelector=s=>s==='.mode-option[data-mode="daily"]'?modes[3]:s==='#overlay .card-title'?new El():null;
  const state=Array.from({length:8},()=>Array(8).fill(null));
  if(firstRow7)state[0].fill('wood',0,7);
  else for(let i=0;i<filled;i++){const row=i%8;const col=Math.floor(i/8);state[row][col]='wood';}
  const one={w:1,h:1,cells:[[0,0]],material:'wood'};
  const ls=storage({'brickdrop.tutorialDone':'1','brickdrop.muted':muted?'1':'0','brickdrop.mode':'classic','brickdrop.state.classic':JSON.stringify({board:state,tray:[one,one,one],hold:null,score:0,combo:0,continuesLeft:5,level:1,linesThisLevel:0})});
  const audio={contexts:0,starts:[],stops:[],gains:[],nodes:[]};
  class Param {
    constructor(v=0) {this.value=v;this.ops=[];}
    setValueAtTime(v,t){this.value=v;this.ops.push(['set',v,t]);}
    linearRampToValueAtTime(v,t){assert.ok(Number.isFinite(v));this.value=v;this.ops.push(['linear',v,t]);}
    exponentialRampToValueAtTime(v,t){assert.ok(v>0);this.value=v;this.ops.push(['exponential',v,t]);}
    setTargetAtTime(v,t,c){assert.ok(Number.isFinite(v));this.value=v;this.ops.push(['target',v,t,c]);}
    cancelScheduledValues(t){this.ops.push(['cancel',t]);}
  }
  class Node {
    constructor(type) {this.kind=type;this.gain=new Param();this.frequency=new Param(440);this.detune=new Param();this.Q=new Param();this.threshold=new Param();this.knee=new Param();this.ratio=new Param();this.attack=new Param();this.release=new Param();this.connections=[];audio.nodes.push(this);}
    connect(n){this.connections.push(n);}
    disconnect(){this.connections=[];}
    start(t){audio.starts.push({kind:this.kind,t,f:this.frequency.value,node:this});}
    stop(t){audio.stops.push({t,node:this});if(this.endTimer)clearSim(this.endTimer);this.endTimer=setTimeoutSim(()=>{if(this.onended)this.onended();},Math.max(1,t*1000-ms));}
  }
  class AudioCtx extends Events {
    constructor(){super();this.state='running';this.destination=new Node('out');this.sampleRate=22050;audio.contexts++;}
    get currentTime(){return ms/1000;}
    createGain(){let n=new Node('gain');audio.gains.push(n);return n;}
    createOscillator(){return new Node('osc');}
    createBiquadFilter(){return new Node('filter');}
    createDynamicsCompressor(){return new Node('compressor');}
    createBuffer(ch,len){return {getChannelData:()=>new Float32Array(len)};}
    createBufferSource(){return new Node('buffer');}
    resume(){this.state='running';return Promise.resolve();}
  }
  const ev=new Events();
  const sandbox={document:doc,navigator:{vibrate(){}},localStorage:ls,sessionStorage:storage(),AudioContext:AudioCtx,
    console:{log(){},warn(){},error(){}},performance:{now:()=>ms},
    setTimeout:setTimeoutSim,clearTimeout:clearSim,setInterval:setIntervalSim,clearInterval:clearSim,
    requestAnimationFrame:fn=>setTimeoutSim(()=>fn(ms),16),cancelAnimationFrame:clearSim,
    addEventListener:ev.addEventListener.bind(ev),removeEventListener:ev.removeEventListener.bind(ev),
    matchMedia:s=>({matches:s.includes('prefers-reduced-motion')&&reduced}),innerWidth:360,innerHeight:700};
  sandbox.window=sandbox;
  const context=vm.createContext(sandbox);
  // Only test-time inspection of state. The production HTML contains no test hook.
  const entry=scripts[0].replace('  boot();\n})();','  boot();\n  globalThis.gameTest = {state:()=>({score,board,tray,hold,gameMode,animating,musicBar,musicScheduled,musicTension,voices:musicVoices.size,settings,masterMuted}), updateMusicGain, applyLevelTheme, scheduleMusicLoop};\n})();');
  assert.notEqual(entry,scripts[0]);
  vm.runInContext(entry,context,{filename:'index.html:inline'});
  scripts.slice(1).forEach((s,i)=>vm.runInContext(s,context,{filename:'index.html:script'+i}));
  const click=(el,e={})=>{doc.emit('click',e);el.emit('click',e);};
  const pointer=(slot,x,y)=>{const e={pointerId:1,clientX:x,clientY:y};doc.emit('pointerdown',e);slot.emit('pointerdown',e);};
  return {doc,els,slots,modes,ls,audio,advance,click,pointer,events:ev,game:context.gameTest,timers};
}

test('root and native web copies are exact; all inline scripts parse',()=>{
  for(const file of ['index.html','sw.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png','preview.png']){
    assert.deepEqual(fs.readFileSync(path.join(base,file)),fs.readFileSync(path.join(base,'www',file)),file);
  }
  for(const script of scripts)new vm.Script(script);
  new vm.Script(fs.readFileSync(path.join(base,'sw.js'),'utf8'));
  const m=JSON.parse(fs.readFileSync(path.join(base,'manifest.webmanifest')));
  assert.equal(m.start_url,'./');assert.equal(m.scope,'./');
  assert.ok(html.includes('prefers-reduced-motion:reduce'));
});
test('fresh boot renders 64 cells and does not create audio without trusted input',()=>{
  const f=fixture();
  assert.equal(f.els.get('board').children.length,64);
  assert.equal(f.els.get('boardMeter').getAttribute('aria-valuenow'),'0');
  f.advance(5500);
  f.doc.emit('click',{isTrusted:false});
  f.els.get('splashScreen').emit('click',{isTrusted:false});
  assert.equal(f.audio.contexts,0);assert.equal(f.audio.starts.length,0);
});
test('trusted play initializes one context and one continuous bar scheduler',()=>{
  const f=fixture();f.click(f.els.get('splashScreen'));
  assert.equal(f.audio.contexts,1);
  assert.equal(f.game.state().musicBar,1);
  const starts=f.audio.starts.length;
  f.doc.emit('pointerdown');f.doc.emit('click');
  assert.equal(f.audio.contexts,1);assert.equal(f.game.state().musicBar,1);
  assert.equal(f.audio.starts.length,starts);
  f.advance(3000);
  assert.equal(f.game.state().musicBar,2);
  assert.ok(f.audio.starts.length>starts);
  assert.ok(f.audio.starts.every(x=>Number.isFinite(x.t)&&Number.isFinite(x.f)));
});
test('stored master mute suppresses music and settings changes until explicit unmute',()=>{
  const f=fixture({muted:true});
  f.click(f.els.get('splashScreen'));f.advance(1000);
  assert.equal(f.audio.contexts,1);assert.equal(f.audio.starts.length,0);
  assert.equal(f.els.get('muteBtn').getAttribute('aria-pressed'),'true');
  f.click(f.els.get('muteBtn'));
  assert.equal(f.game.state().musicScheduled,true);assert.equal(f.ls.getItem('brickdrop.muted'),'0');
  assert.equal(f.els.get('muteBtn').getAttribute('aria-pressed'),'false');
  f.click(f.els.get('muteBtn'));
  const count=f.audio.starts.length;f.advance(6000);
  assert.equal(f.game.state().musicScheduled,false);assert.equal(f.audio.starts.length,count);
  assert.equal(f.game.state().voices,0);assert.equal(f.ls.getItem('brickdrop.muted'),'1');
});
test('independent soundtrack toggle, volume and hidden-tab pause stop queued scheduling',()=>{
  const f=fixture();f.click(f.els.get('splashScreen'));
  const music=f.els.get('musicToggle');music.checked=false;music.emit('change');
  assert.equal(f.game.state().musicScheduled,false);
  const prior=f.audio.starts.length;f.advance(3000);assert.equal(f.audio.starts.length,prior);
  music.checked=true;music.emit('change');assert.equal(f.game.state().musicScheduled,true);
  const range=f.els.get('musicVol');range.value='0';range.emit('input');
  assert.equal(f.game.state().musicScheduled,false);
  range.value='35';range.emit('input');assert.equal(f.game.state().musicScheduled,true);
  f.doc.hidden=true;f.doc.emit('visibilitychange');
  const hidden=f.audio.starts.length;f.advance(22000);
  assert.equal(f.audio.starts.length,hidden);assert.equal(f.game.state().musicScheduled,false);
  const bar=f.game.state().musicBar;
  f.doc.hidden=false;f.doc.emit('visibilitychange');
  assert.equal(f.game.state().musicScheduled,true);assert.equal(f.game.state().musicBar,bar+1);
});
test('actual drag/drop event clears seven-cell row and persists exact legacy score',()=>{
  const f=fixture({firstRow7:true,reduced:true});
  assert.equal(f.els.get('boardMeter').getAttribute('aria-valuenow'),'11');
  f.click(f.els.get('splashScreen'));f.advance(700);
  f.pointer(f.slots[0],320,178);
  f.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});
  assert.equal(f.game.state().score,11);assert.equal(f.game.state().animating,true);
  f.advance(1400);
  const saved=JSON.parse(f.ls.getItem('brickdrop.state.classic'));
  assert.equal(saved.score,11);assert.equal(saved.linesThisLevel,1);
  assert.equal(saved.board.flat().filter(Boolean).length,0);
  assert.equal(f.els.get('boardMeter').getAttribute('aria-valuenow'),'0');
  assert.equal(f.game.state().animating,false);
  assert.equal(f.els.get('dragLayer').children.filter(x=>x.className==='particle'||x.className==='ring').length,0);
});
test('board occupancy and tension reflect restored board; theme switch keeps previous mode save',()=>{
  const f=fixture({filled:29});
  assert.equal(f.els.get('boardMeter').getAttribute('aria-valuenow'),'45');
  assert.equal(f.game.state().musicTension,'building');
  assert.equal(f.els.get('boardMeter').classList.contains('building'),true);
  f.click(f.els.get('splashScreen'));f.advance(700);
  f.click(f.els.get('modesBtn'));f.click(f.modes[1]);
  assert.equal(f.game.state().gameMode,'zen');
  assert.equal(JSON.parse(f.ls.getItem('brickdrop.state.classic')).board.flat().filter(Boolean).length,29);
  assert.equal(f.game.state().musicTension,'calm');
  assert.ok(f.els.get('themeFade').style.backgroundImage.includes('radial-gradient'));
  f.advance(800);assert.equal(f.els.get('themeFade').style.backgroundImage,'');
});

test('eight-bar score advances without accumulating active voice graphs; compressor is wired',()=>{
  const f=fixture();f.click(f.els.get('splashScreen'));f.advance(24200);
  assert.ok(f.game.state().musicBar>=9);
  assert.ok(f.game.state().voices<=12,'bounded live music voices');
  const compressor=f.audio.nodes.find(n=>n.kind==='compressor');
  assert.ok(compressor);
  assert.equal(compressor.connections[0].kind,'out');
  assert.ok(f.audio.gains.some(n=>n.connections.includes(compressor)));
});
test('hold swap and invalid board drop preserve legacy selected material and score',()=>{
  const f=fixture({reduced:true});
  f.click(f.els.get('splashScreen'));f.advance(700);
  f.pointer(f.slots[0],40,520);
  f.events.emit('pointerup',{pointerId:1,clientX:40,clientY:520});
  let saved=JSON.parse(f.ls.getItem('brickdrop.state.classic'));
  assert.equal(saved.hold.material,'wood');assert.equal(saved.tray[0],null);assert.equal(saved.score,0);
  f.pointer(f.slots[1],600,650);
  f.events.emit('pointerup',{pointerId:1,clientX:600,clientY:650});
  assert.equal(f.game.state().score,0);
  assert.equal(f.game.state().tray[1].material,'wood');
  assert.equal(f.game.state().hold.material,'wood');
});

test('service worker precaches scoped assets, preserves unrelated caches and only navigations receive offline shell',async()=>{
  const events=new Map();
  const data=new Map();
  const removed=[];
  let cacheName,assets;
  const cache={addAll(a){assets=[...a];for(const url of a)data.set(url,{url});return Promise.resolve();},match(req){return Promise.resolve(data.get(typeof req==='string'?req:req.url));},put(req,res){data.set(req.url,res);return Promise.resolve();}};
  const scope='https://example.test/brick-drop/';
  const worker={registration:{scope},addEventListener(n,f){events.set(n,f);},skipWaiting(){return Promise.resolve();},clients:{claim(){return Promise.resolve();}}};
  const context=vm.createContext({self:worker,URL,fetch:()=>Promise.reject(new Error('offline')),caches:{
    open(n){cacheName=n;return Promise.resolve(cache);},keys(){return Promise.resolve(['unrelated-app','brickdrop-v1',cacheName,'brickdrop-%2Fbrick-drop%2F-older']);},delete(n){removed.push(n);return Promise.resolve(true);}
  }});
  vm.runInContext(fs.readFileSync(path.join(base,'sw.js'),'utf8'),context);
  let promise;
  events.get('install')({waitUntil:p=>promise=p});await promise;
  assert.equal(assets.length,7);assert.ok(assets.every(u=>u.startsWith(scope)));assert.ok(assets.includes(scope+'index.html'));
  events.get('activate')({waitUntil:p=>promise=p});await promise;
  assert.deepEqual(removed.sort(),['brickdrop-v1','brickdrop-%2Fbrick-drop%2F-older'].sort());
  function dispatch(url,mode='cors',method='GET'){let response;events.get('fetch')({request:{url,mode,method},respondWith:p=>response=p});return response;}
  assert.equal(await dispatch(scope+'icon.svg').then(x=>x.url),scope+'icon.svg');
  assert.equal(await dispatch(scope+'unknown','navigate').then(x=>x.url),scope+'index.html');
  await assert.rejects(dispatch(scope+'missing.png'),/offline/);
  assert.equal(dispatch('https://example.test/another-app/'),undefined);
  assert.equal(dispatch('https://elsewhere.test/brick-drop/'),undefined);
  assert.equal(dispatch(scope,'cors','POST'),undefined);
});
