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
  select(){this.selected=true;}
  removeChild(e){e.remove();return e;}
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
function fixture({reduced=false,muted=false,filled=0,firstRow7=false,bridge=null,feedback=null,mode='classic',dailyState=null,level=1,lines=0,goalVersion=undefined,initialScore=0,initialBest=0,online=true,settingsSeed=null,webVoice=null,initialState=null,otherModeStates=null,initialDifficulty='standard',freshAuto=false,extraStorage=null,randomConstant=null,dateSeed=null,shareMock=null}={}) {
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
  const profile=mode==='classic'?'classic.auto':mode;
  const ls=storage({'brickdrop.classicDifficulty':initialDifficulty,'brickdrop.tutorialDone':'1','brickdrop.muted':muted?'1':'0','brickdrop.mode':mode,['brickdrop.best.'+profile]:String(initialBest),['brickdrop.state.'+profile]:JSON.stringify({board:state,tray:[one,one,one],hold:null,score:initialScore,combo:0,continuesLeft:5,level,linesThisLevel:lines,levelGoalVersion:goalVersion})});
  if(freshAuto){ls.removeItem('brickdrop.state.classic.auto');ls.removeItem('brickdrop.best.classic.auto');}
  if(dailyState)ls.setItem('brickdrop.daily',JSON.stringify(dailyState));
  if(settingsSeed)ls.setItem('brickdrop.settings',JSON.stringify(settingsSeed));
  if(initialState)ls.setItem('brickdrop.state.'+profile,JSON.stringify(initialState));
  if(otherModeStates)for(const [key,value] of Object.entries(otherModeStates))ls.setItem('brickdrop.state.'+key,JSON.stringify(value));
  if(extraStorage)for(const [key,value] of Object.entries(extraStorage))ls.setItem(key,value);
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
    decodeAudioData(bytes){if (!webVoice) return Promise.reject(Error('unavailable')); return webVoice.decode(bytes);}
  }
  const ev=new Events();
  const sandbox={document:doc,navigator:{vibrate(){},onLine:online},localStorage:ls,sessionStorage:storage(),AudioContext:AudioCtx,
    console:{log(){},warn(){},error(){}},performance:{now:()=>ms},
    setTimeout:setTimeoutSim,clearTimeout:clearSim,setInterval:setIntervalSim,clearInterval:clearSim,
    requestAnimationFrame:fn=>setTimeoutSim(()=>fn(ms),16),cancelAnimationFrame:clearSim,
    addEventListener:ev.addEventListener.bind(ev),removeEventListener:ev.removeEventListener.bind(ev),
    matchMedia:s=>({matches:s.includes('prefers-reduced-motion')&&reduced}),innerWidth:360,innerHeight:700};
  if(webVoice) {
    sandbox.fetch=(url,opts)=>webVoice.fetch(url,opts);
    sandbox.atob=value=>Buffer.from(value,'base64').toString('binary');
  } else delete AudioCtx.prototype.decodeAudioData;
  let testDate=dateSeed;
  if(dateSeed!==null){sandbox.Date=class extends Date{constructor(...args){super(...(args.length?args:[testDate]));} static now(){return new Date(testDate).getTime();}};}
  if(shareMock){if(shareMock.share)sandbox.navigator.share=shareMock.share;if(shareMock.clipboard)sandbox.navigator.clipboard={writeText:shareMock.clipboard};if(shareMock.copy)doc.execCommand=shareMock.copy;}
  sandbox.confirm=()=>true;
  if(randomConstant!==null){sandbox.Math=Object.create(Math);sandbox.Math.random=()=>randomConstant;}
  if(bridge||feedback)sandbox.Capacitor={isNativePlatform:()=>true,getPlatform:()=> 'android',Plugins:{BrickRewardAds:bridge,BrickFeedback:feedback}};
  sandbox.window=sandbox;
  const context=vm.createContext(sandbox);
  // Only test-time inspection of state. The production HTML contains no test hook.
  const entry=scripts[0].replace('  boot();\n})();','  boot();\n  globalThis.gameTest = {state:()=>({score,board,tray,hold,gameMode,unlockedLevel,completedLevels,cleanRecordEligible,badgeTracking,runBadges,dailyRunDate,animating,musicBar,musicScheduled,musicTension,voices:musicVoices.size,settings,masterMuted,gameOver,continuesLeft,adInProgress,dailyAttemptsRemaining,level,linesThisLevel,levelGoalVersion,timedSeconds,zenSeconds,campaignComplete,home:homeIsOpen(),hapticsHardware,voiceActive:!!voiceSource,celebration:activeLevelCelebration}), updateMusicGain, applyLevelTheme, scheduleMusicLoop, speak, haptic, handleGameBack, pickShape, shapePool, newTray, automaticDifficulty, canPlaceAnywhere, linesRequiredForLevel, getCleanRecord, getWeeklyBest, readBadges, getShareText};\n})();');
  assert.notEqual(entry,scripts[0]);
  vm.runInContext(entry,context,{filename:'index.html:inline'});
  scripts.slice(1).forEach((s,i)=>vm.runInContext(s,context,{filename:'index.html:script'+i}));
  const click=(el,e={})=>{doc.emit('click',e);el.emit('click',e);};
  const pointer=(slot,x,y)=>{const e={pointerId:1,clientX:x,clientY:y};doc.emit('pointerdown',e);slot.emit('pointerdown',e);};
  return {doc,els,slots,modes,ls,audio,advance,click,pointer,events:ev,game:context.gameTest,timers,setDate:value=>{testDate=value;}};
}

test('root and native web copies are exact; all inline scripts parse',()=>{
  for(const file of ['index.html','sw.js','manifest.webmanifest','icon.svg','icon-192.png','icon-512.png','preview.png','assets/env-snow.jpg','assets/env-jungle.jpg','assets/env-volcano.jpg','assets/env-spring.jpg','assets/env-summer.jpg','assets/env-autumn.jpg','assets/env-desert.jpg','assets/env-cosmos.jpg','assets/voice-bank.json','assets/voice-license.txt']){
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
  const saved=JSON.parse(f.ls.getItem('brickdrop.state.classic.auto'));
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
  assert.equal(JSON.parse(f.ls.getItem('brickdrop.state.classic.auto')).board.flat().filter(Boolean).length,29);
  assert.equal(f.game.state().musicTension,'calm');
  assert.ok(f.els.get('themeFade').style.backgroundImage.includes('assets/env-snow.jpg'));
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
  let saved=JSON.parse(f.ls.getItem('brickdrop.state.classic.auto'));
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
    open(n){cacheName=n;return Promise.resolve(cache);},keys(){return Promise.resolve(['unrelated-app','brickdrop-v1',cacheName,'brickdrop-%2Fbrick-drop%2F-v2.3-admob-qa-source','brickdrop-%2Fbrick-drop%2F-v2.4-seasons-feedback']);},delete(n){removed.push(n);return Promise.resolve(true);}
  }});
  vm.runInContext(fs.readFileSync(path.join(base,'sw.js'),'utf8'),context);
  let promise;
  events.get('install')({waitUntil:p=>promise=p});await promise;
  assert.ok(cacheName.endsWith('v3.4-auto'));assert.equal(assets.length,17);assert.ok(assets.includes(scope+'assets/voice-bank.json'));assert.ok(assets.includes(scope+'assets/voice-license.txt')); for(const name of ["snow","jungle","volcano","spring","summer","autumn","desert","cosmos"]) assert.ok(assets.includes(scope+"assets/env-"+name+".jpg"));assert.ok(assets.every(u=>u.startsWith(scope)));assert.ok(assets.includes(scope+'index.html'));
  events.get('activate')({waitUntil:p=>promise=p});await promise;
  assert.deepEqual(removed.sort(),['brickdrop-v1','brickdrop-%2Fbrick-drop%2F-v2.3-admob-qa-source','brickdrop-%2Fbrick-drop%2F-v2.4-seasons-feedback'].sort());
  function dispatch(url,mode='cors',method='GET'){let response;events.get('fetch')({request:{url,mode,method},respondWith:p=>response=p});return response;}
  assert.equal(await dispatch(scope+'icon.svg').then(x=>x.url),scope+'icon.svg');
  for (const name of ['snow','jungle','volcano','spring','summer','autumn','desert','cosmos']) { const url=scope+'assets/env-'+name+'.jpg'; assert.equal(await dispatch(url).then(x=>x.url),url); }
  assert.equal(await dispatch(scope+'unknown','navigate').then(x=>x.url),scope+'index.html');
  await assert.rejects(dispatch(scope+'missing.png'),/offline/);
  assert.equal(dispatch('https://example.test/another-app/'),undefined);
  assert.equal(dispatch('https://elsewhere.test/brick-drop/'),undefined);
  assert.equal(dispatch(scope,'cors','POST'),undefined);
});

const settleReward=()=>new Promise(resolve=>setImmediate(resolve));
const allowedTestStatus={testOnly:true,enabled:true,consentReady:true,audienceApproved:true};
function mockReward(status=allowedTestStatus){
  const calls=[],cancelled=[];let resolvePending,rejectPending;
  return {calls,cancelled,
    getStatus:()=>Promise.resolve(status),
    requestLife:arg=>{calls.push(arg);return new Promise((resolve,reject)=>{resolvePending=resolve;rejectPending=reject;});},
    cancelAttempt:arg=>{cancelled.push(arg);return Promise.resolve({earned:false});},
    settle:(status,earned,attemptId)=>resolvePending({attemptId:attemptId||calls.at(-1).attemptId,status,earned}),
    fail:()=>rejectPending(Error('mock no fill'))
  };
}
test('web and native disabled or unknown audience never request ads or grant a fake life',async()=>{
  const web=fixture({filled:64});await settleReward();
  assert.equal(web.game.state().gameOver,true);assert.equal(web.els.get('watchAdBtn').style.display,'none');
  assert.equal(web.els.has('adModal'),false);web.click(web.els.get('watchAdBtn'));await settleReward();
  assert.equal(web.game.state().continuesLeft,5);
  for(const status of [{testOnly:true,enabled:false,consentReady:false,audienceApproved:false},
      {...allowedTestStatus,audienceApproved:false},{...allowedTestStatus,consentReady:false},{...allowedTestStatus,testOnly:false}]){
    const bridge=mockReward(status);const f=fixture({filled:64,bridge});await settleReward();
    assert.equal(f.els.get('watchAdBtn').style.display,'none');f.click(f.els.get('watchAdBtn'));await settleReward();
    assert.equal(bridge.calls.length,0);assert.equal(f.game.state().continuesLeft,5);
  }
});
test('optional game-over reward requires matching earned result; errors, dismissal, duplicate tap, and stale ID do not grant',async()=>{
  const bridge=mockReward();const f=fixture({filled:64,bridge});await settleReward();
  assert.equal(f.game.state().gameOver,true);assert.equal(f.els.get('watchAdBtn').style.display,'');
  f.click(f.els.get('watchAdBtn'));f.click(f.els.get('watchAdBtn'));
  assert.equal(bridge.calls.length,1);bridge.settle('dismissed',false);await settleReward();
  assert.equal(f.game.state().continuesLeft,5);assert.equal(f.game.state().gameOver,true);
  f.click(f.els.get('watchAdBtn'));bridge.fail();await settleReward();
  assert.equal(f.game.state().continuesLeft,5);
  f.click(f.els.get('watchAdBtn'));bridge.settle('earned',true,'wrong-attempt');await settleReward();
  assert.equal(f.game.state().continuesLeft,5);
  f.click(f.els.get('watchAdBtn'));bridge.settle('dismissed',true);await settleReward();
  assert.equal(f.game.state().continuesLeft,5);
  f.click(f.els.get('watchAdBtn'));bridge.settle('earned',true);await settleReward();
  assert.equal(f.game.state().continuesLeft,4);assert.equal(f.game.state().gameOver,false);
  assert.equal(JSON.parse(f.ls.getItem('brickdrop.state.classic.auto')).continuesLeft,4);
  f.click(f.els.get('watchAdBtn'));await settleReward();assert.equal(bridge.calls.length,5);
});
test('restart invalidates late native reward; normal play remains available',async()=>{
  const bridge=mockReward();const f=fixture({filled:64,bridge});await settleReward();
  f.click(f.els.get('watchAdBtn'));assert.equal(bridge.calls.length,1);
  f.click(f.els.get('restartBtn'));assert.equal(bridge.cancelled.length,1);
  bridge.settle('earned',true);await settleReward();
  assert.equal(f.game.state().continuesLeft,5);assert.equal(f.game.state().gameOver,false);
  assert.equal(f.game.state().board.flat().filter(Boolean).length,0);
});
test('Zen uninterrupted past ten minutes; locked daily retains single attempt policy and requests no ad',async()=>{
  const bridge=mockReward();const zen=fixture({bridge,mode:'zen'});await settleReward();zen.advance(601000);
  assert.equal(zen.game.state().adInProgress,false);assert.equal(bridge.calls.length,0);assert.equal(zen.game.state().gameMode,'zen');
  const d=new Date();const day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
  const daily=fixture({bridge,dailyState:{attempts:0,date:day,todayBest:0,history:[]}});await settleReward();
  daily.click(daily.modes[3]);await settleReward();
  assert.equal(daily.game.state().gameMode,'classic');assert.equal(daily.game.state().dailyAttemptsRemaining,0);
  assert.equal(bridge.calls.length,0);
});


test('QA age/privacy correction is native-only, clears readiness, and never submits JS age or consent',async()=>{
  const web=fixture();await settleReward();
  assert.equal(web.els.get('adPrivacyRow').style.display,'none');
  let state={...allowedTestStatus,setupAvailable:true,optionalRewardAvailable:true};
  const bridge=mockReward();const privacyArgs=[];
  bridge.getStatus=()=>Promise.resolve(state);
  bridge.openPrivacySettings=(...args)=>{
    privacyArgs.push(args);
    state={testOnly:true,setupAvailable:true,enabled:false,audienceApproved:false,consentReady:false,optionalRewardAvailable:false};
    return Promise.resolve(state);
  };
  bridge.prepareOptionalReward=()=>Promise.reject(Error('must stay blocked'));
  const f=fixture({filled:64,bridge,muted:true});await settleReward();
  assert.equal(f.els.get('adPrivacyRow').style.display,'');
  assert.equal(f.els.get('watchAdBtn').style.display,'');
  f.click(f.els.get('adPrivacyBtn'));await settleReward();await settleReward();
  assert.deepEqual(privacyArgs,[[]]);
  assert.equal(f.els.get('watchAdBtn').style.display,'none');
  assert.equal(f.els.get('rewardSetupBtn').style.display,'none');
  f.click(f.els.get('watchAdBtn'));await settleReward();assert.equal(bridge.calls.length,0);
  assert.equal(f.game.state().continuesLeft,5);
});
test('a stale native status cannot re-enable ads after a newer denied status',async()=>{
  const bridge={calls:[],statusResolvers:[],
    getStatus(){return new Promise(resolve=>this.statusResolvers.push(resolve));},
    requestLife(arg){this.calls.push(arg);return Promise.resolve({earned:false,status:'unavailable'});}
  };
  const f=fixture({filled:64,bridge});
  assert.equal(bridge.statusResolvers.length,1);
  f.click(f.els.get('settingsBtn'));
  assert.equal(bridge.statusResolvers.length,2);
  bridge.statusResolvers[1]({testOnly:true,enabled:false,audienceApproved:false,consentReady:false});
  await settleReward();
  bridge.statusResolvers[0](allowedTestStatus);
  await settleReward();
  assert.equal(f.els.get('watchAdBtn').style.display,'none');
  f.click(f.els.get('watchAdBtn'));await settleReward();
  assert.equal(bridge.calls.length,0);
});
test('QA source isolation: sample IDs only, SDK-free default/release, native age and UMP gates',()=>{
  const gradle=fs.readFileSync(path.join(base,'android/app/build.gradle'),'utf8');
  const current=fs.readFileSync(path.join(base,'android/app/src/main/AndroidManifest.xml'),'utf8');
  const qa=fs.readFileSync(path.join(base,'android/app/src/admobQa/AndroidManifest.xml'),'utf8');
  const main='android/app/src/main/java/io/github/ellamachine/brickdrop/';
  const qaPath='android/app/src/admobQa/java/io/github/ellamachine/brickdrop/';
  const provider=fs.readFileSync(path.join(base,qaPath,'GoogleTestRewardProvider.java'),'utf8');
  const off=fs.readFileSync(path.join(base,main,'DisabledBrickRewardProvider.java'),'utf8');
  const release=fs.readFileSync(path.join(base,'android/app/src/release/java/io/github/ellamachine/brickdrop/BrickRewardProviderFactory.java'),'utf8');
  assert.ok(gradle.includes("providers.gradleProperty('brickAdmobQa').getOrElse('false') == 'true'"));
  assert.ok(gradle.includes("java.srcDirs = brickAdmobQa ? ['src/admobQa/java'] : ['src/debug/java']"));
  assert.ok(gradle.includes("java.srcDirs = ['src/release/java']"));
  assert.ok(gradle.includes('applicationIdSuffix ".admobqavoice8"'));
  assert.ok(gradle.includes("debugImplementation 'com.google.android.libraries.ads.mobile.sdk:ads-mobile-sdk:1.7.0'"));
  assert.ok(gradle.includes("debugImplementation 'com.google.android.ump:user-messaging-platform:4.0.0'"));
  assert.ok(!current.includes('com.google.android.gms.ads.APPLICATION_ID'));
  assert.ok(qa.includes('ca-app-pub-3940256099942544~3347511713'));
  assert.ok(qa.includes('com.google.android.gms.permission.AD_ID" tools:node="remove"'));
  assert.deepEqual([...new Set([...provider.matchAll(/ca-app-pub-[0-9]+[~\/][0-9]+/g)].map(m=>m[0]))].sort(),
    ['ca-app-pub-3940256099942544/5224354917','ca-app-pub-3940256099942544~3347511713'].sort());
  assert.ok(provider.includes('PublisherPrivacyPersonalizationState.DISABLED'));
  assert.ok(provider.includes('setCoarseLocationCollectionEnabled(false)'));
  assert.ok(provider.includes('putPublisherFirstPartyIdEnabled(false)'));
  assert.ok(provider.includes('ConsentInformation.PrivacyOptionsRequirementStatus.REQUIRED'));
  assert.ok(provider.includes('consentInformation.canRequestAds()'));
  assert.ok(provider.includes('RewardedAd.load(new AdRequest.Builder(TEST_REWARDED_UNIT).build()'));
  assert.ok(provider.includes('attempt.lifecycle.onEarned()'));
  assert.ok(provider.includes('attempt.lifecycle.onDismissed(readyForReward())'));
  assert.ok(!off.includes('com.google.android.libraries.ads'));
  assert.ok(release.includes('new DisabledBrickRewardProvider()'));
  // Source assertions only. No Gradle/JVM compiled or ad requested by this Node test.
});

test('native feedback remains controlled by actual Settings without visible test diagnostics', async()=>{
  const calls=[];
  const feedback={
    prepareVoice:()=>{calls.push(['prepare']);return Promise.resolve({ok:true});},
    speak:arg=>{calls.push(['speak',arg]);return Promise.resolve({ok:true,state:'playing-bundled-voice'});},
    cancelVoice:()=>{calls.push(['cancel']);return Promise.resolve({ok:true});},
    haptic:arg=>{calls.push(['haptic',arg]);return Promise.resolve({ok:true,state:'system-accepted'});},
    getStatus:()=>Promise.resolve({hapticsAvailable:true})
  };
  const f=fixture({feedback,firstRow7:true});await settleReward();
  assert.equal(calls.length,0,'no voice or haptic on boot');
  assert.equal(f.els.has('voiceTestBtn'),false);assert.equal(f.els.has('hapticsTestBtn'),false);
  f.click(f.els.get('splashScreen'));f.advance(700);
  assert.equal(calls.filter(c=>c[0]==='prepare').length,1);
  f.click(f.els.get('settingsBtn'));await settleReward();
  assert.equal(f.els.get('hapticsRow').style.display,'');assert.equal(f.els.get('speechToggle').checked,true);
  f.click(f.els.get('closeSettingsBtn'));
  // Actual clear calls the same original voice/haptic event method.
  f.pointer(f.slots[0],320,178);f.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});f.advance(360);
  await settleReward();assert.ok(calls.some(c=>c[0]==='speak'));assert.ok(calls.some(c=>c[0]==='haptic'));
  f.click(f.els.get('muteBtn'));await settleReward();
  const spoken=calls.filter(c=>c[0]==='speak').length;
  f.game.speak('Well done');await settleReward();assert.equal(calls.filter(c=>c[0]==='speak').length,spoken);
  assert.ok(calls.find(c=>c[0]==='cancel'));
  f.click(f.els.get('muteBtn'));
  const vr=f.els.get('voiceVol');vr.value='0';vr.emit('input');f.game.speak('Well done');await settleReward();
  assert.equal(calls.filter(c=>c[0]==='speak').length,spoken);
  vr.value='50';vr.emit('input');f.doc.hidden=true;f.doc.emit('visibilitychange');f.game.speak('Well done');await settleReward();
  assert.equal(calls.filter(c=>c[0]==='speak').length,spoken);
  f.doc.hidden=false;f.doc.emit('visibilitychange');
  const ht=f.els.get('hapticsToggle');ht.checked=false;ht.emit('change');const vibrations=calls.filter(c=>c[0]==='haptic').length;
  f.game.haptic(30);await settleReward();assert.equal(calls.filter(c=>c[0]==='haptic').length,vibrations);
});
test('unsupported native vibration hardware hides haptics without changing saved preference',async()=>{
  const feedback={prepareVoice:()=>Promise.resolve({ok:false}),speak:()=>Promise.resolve({ok:false}),
    haptic:()=>Promise.resolve({ok:false,state:'no-vibration-hardware'}),cancelVoice:()=>Promise.resolve({ok:true}),
    getStatus:()=>Promise.resolve({hapticsAvailable:false})};
  const f=fixture({feedback});f.click(f.els.get('splashScreen'));f.click(f.els.get('settingsBtn'));await settleReward();
  assert.equal(f.els.get('hapticsRow').style.display,'none');assert.equal(f.els.get('hapticsToggle').disabled,true);
  assert.equal(f.game.state().settings.hapticsOn,true);assert.equal(f.els.has('hapticsStatus'),false);
});
test('Classic auto pacing advances one actual placement and leaves Daily targets unchanged',()=>{
  const next=fixture({firstRow7:true,lines:2,goalVersion:3}); next.advance(100);
  assert.match(next.els.get('levelPill2').textContent,/2\/3 LINES/);
  next.click(next.els.get('splashScreen'));next.advance(700);
  next.pointer(next.slots[0],320,178);next.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});
  assert.equal(next.game.state().level,1);assert.equal(next.game.state().animating,true);
  assert.equal(JSON.parse(next.ls.getItem('brickdrop.state.classic.auto')).linesThisLevel,3);
  next.advance(359);assert.equal(next.game.state().level,1);
  next.advance(1);assert.equal(next.game.state().level,2);
  assert.equal(JSON.parse(next.ls.getItem('brickdrop.state.classic.auto')).level,2);
  assert.match(next.els.get('levelPill2').textContent,/0\/4 LINES/);
  next.advance(580);assert.equal(next.game.state().animating,false);
  const date = new Date(); const day = [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
  const daily=fixture({mode:'daily',goalVersion:2,lines:3,dailyState:{attempts:1,date:day,todayBest:0,history:[]}}); daily.advance(100);
  assert.match(daily.els.get('levelPill2').textContent,/3\/6 LINES/);
  const goals=Array.from({length:20},(_,i)=>next.game.linesRequiredForLevel(i+1));
  assert.deepEqual(goals,[3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,24]);
});
test('cold restart recovers an already-cleared goal exactly once, and mode switching invalidates stale clear timer',()=>{
  const cold=fixture({goalVersion:3,lines:3});cold.advance(700);
  assert.equal(cold.game.state().level,2);
  assert.equal(JSON.parse(cold.ls.getItem('brickdrop.state.classic.auto')).level,2);
  assert.equal(cold.game.state().linesThisLevel,0);
  const f=fixture({firstRow7:true,goalVersion:3,lines:1});f.click(f.els.get('splashScreen'));f.advance(700);
  f.pointer(f.slots[0],320,178);f.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});
  f.click(f.els.get('modesBtn'));f.click(f.modes[1]);f.advance(1000);
  assert.equal(f.game.state().gameMode,'zen');
  assert.equal(f.game.state().score,0);
  const saved=JSON.parse(f.ls.getItem('brickdrop.state.classic.auto'));
  assert.equal(saved.score,11);assert.equal(saved.linesThisLevel,2);
});
test('illustrated scene identity retains original three worlds and reduced-motion switches immediately',()=>{
  const snow=fixture({level:1,reduced:true});assert.equal(snow.doc.body.getAttribute('data-scene'),'snow');
  assert.equal(snow.els.get('environmentName').textContent,'SNOW RIDGE');
  const jungle=fixture({level:8,reduced:true});assert.equal(jungle.doc.body.getAttribute('data-scene'),'jungle');
  const lava=fixture({level:15,reduced:true});assert.equal(lava.doc.body.getAttribute('data-scene'),'volcano');
  assert.match(lava.doc.body.style.backgroundImage,/env-volcano.jpg/);
  snow.click(snow.els.get('modesBtn'));snow.click(snow.modes[1]);
  assert.equal(snow.els.get('themeFade').style.backgroundImage,'');
  assert.equal(snow.doc.body.getAttribute('data-scene'),'jungle');
  assert.ok(html.includes('body::before{display:none!important;}'));
});
test('cancelled pointer does not place a piece and preserves the saved score',()=>{
  const f=fixture({firstRow7:true});f.click(f.els.get('splashScreen'));f.advance(700);
  f.pointer(f.slots[0],320,178);
  f.events.emit('pointercancel',{type:'pointercancel',pointerId:1,clientX:320,clientY:178});
  assert.equal(f.game.state().score,0);assert.equal(f.game.state().board[0].filter(Boolean).length,7);
  assert.ok(f.game.state().tray[0]);
});
test('only QA gets explicit reward controls and setup state; declined result never grants life',async()=>{
  const web=fixture({filled:64});await settleReward();
  assert.equal(web.els.get('rewardInfo').style.display,'none');
  assert.equal(web.els.get('rewardSetupBtn').style.display,'none');
  const bridge=mockReward({...allowedTestStatus,enabled:false,consentReady:false,setupAvailable:true,optionalRewardAvailable:true});
  bridge.openPrivacySettings=()=>Promise.resolve({});
  bridge.prepareOptionalReward=()=>Promise.resolve({});
  const qa=fixture({filled:64,bridge});await settleReward();
  assert.equal(qa.els.get('watchAdBtn').style.display,'none');
  assert.equal(qa.els.get('rewardSetupBtn').style.display,'');
  assert.match(qa.els.get('rewardInfo').textContent,/Optional test ad/);
  assert.equal(qa.game.state().continuesLeft,5);
});
test('native source uses bundled MP3 voice and hardware-aware system haptics without forced vibration or Google calls',()=>{
  const java=fs.readFileSync(path.join(base,'android/app/src/main/java/io/github/ellamachine/brickdrop/BrickFeedbackPlugin.java'),'utf8');
  const manifest=fs.readFileSync(path.join(base,'android/app/src/main/AndroidManifest.xml'),'utf8');
  assert.match(java,/public\/assets\/voice-bank\.json/);
  assert.match(java,/MediaDataSource/);
  assert.ok(!java.includes('TextToSpeech'));
  assert.match(java,/PHRASES.contains\(phrase\)/);
  assert.match(java,/prepareAsync\(\)/);
  assert.match(java,/hasVibrator\(\)/);
  assert.match(java,/performHapticFeedback\(feedback\)/);
  assert.ok(!java.includes('FLAG_IGNORE_GLOBAL_SETTING, HapticFeedbackConstants'));
  assert.ok(!manifest.includes('android.permission.VIBRATE'));
  assert.ok(!manifest.includes('android.intent.action.TTS_SERVICE'));
});

test('game over compares against the actual prior best, never tells new or tied best zero points short',()=>{
  const fresh=fixture({filled:64,initialScore:321,initialBest:131});
  assert.match(fresh.els.get('gameoverMsg').textContent,/NEW HIGH SCORE/);
  assert.match(fresh.els.get('scoreDelta').textContent,/190 ABOVE/);
  assert.equal(fresh.ls.getItem('brickdrop.best.classic.auto'),'321');
  const tie=fixture({filled:64,initialScore:321,initialBest:321});
  assert.match(tie.els.get('scoreDelta').textContent,/BEST MATCHED/);
  const first=fixture({filled:64,initialScore:12});
  assert.match(first.els.get('gameoverMsg').textContent,/FIRST PERSONAL BEST/);
});

test('QA on an explicitly offline device has no test ad attempt, still offers ordinary free restart',async()=>{
 const bridge=mockReward({...allowedTestStatus,setupAvailable:true});bridge.openPrivacySettings=()=>Promise.resolve({});
 const f=fixture({filled:64,bridge,online:false});await settleReward();
 assert.equal(f.els.get('watchAdBtn').style.display,'none');
 assert.match(f.els.get('rewardInfo').textContent,/Offline.*Play again free/);
 f.click(f.els.get('watchAdBtn'));await settleReward();
 assert.equal(bridge.calls.length,0);assert.equal(f.game.state().continuesLeft,5);
 f.click(f.els.get('restartBtn'));assert.equal(f.game.state().gameOver,false);
});

test('Auto journey maps every campaign level to an illustrated world, all eight seen with unchanged game level',()=>{
  const expected=['snow','snow','spring','spring','summer','summer','jungle','jungle','jungle','autumn','autumn','autumn','desert','desert','volcano','volcano','volcano','cosmos','cosmos','cosmos'];
  expected.forEach((name,i)=>{
    const f=fixture({level:i+1,goalVersion:3,reduced:true});
    assert.equal(f.doc.body.getAttribute('data-scene'),name);
    assert.equal(f.game.state().level,i+1);
    assert.match(f.doc.body.style.backgroundImage,new RegExp('assets/env-'+name+'[.]jpg'));
    assert.match(f.els.get('environmentName').getAttribute('aria-label'),/Change scenery/);
  });
  assert.equal(new Set(expected).size,8);
});
test('every free scene can be selected from actual Settings while an in-progress board, score, goal and other preferences remain exact',()=>{
 const prefs={sfxOn:false,sfxVol:.4,musicOn:false,musicVol:.22,speechOn:false,voiceVol:.6,hapticsOn:false,scene:'auto'};
 const f=fixture({filled:29,level:9,lines:3,goalVersion:3,initialScore:123,initialBest:321,settingsSeed:prefs});
 const snapshot=()=>JSON.stringify({board:f.game.state().board,tray:f.game.state().tray,hold:f.game.state().hold,
   score:f.game.state().score,mode:f.game.state().gameMode,level:f.game.state().level,lines:f.game.state().linesThisLevel,
   goalVersion:f.game.state().levelGoalVersion,continues:f.game.state().continuesLeft});
 const before=snapshot(),savedBefore=f.ls.getItem('brickdrop.state.classic.auto');
 f.click(f.els.get('environmentName'));
 assert.ok(f.els.get('settingsOverlay').classList.contains('show'));
 const picker=f.els.get('sceneSelect');assert.equal(picker.value,'auto');
 for(const name of ['spring','summer','autumn','desert','cosmos','snow','jungle','volcano']){
  picker.value=name;picker.emit('change');
  assert.equal(f.doc.body.getAttribute('data-scene'),name);
  assert.equal(snapshot(),before);
  assert.equal(f.ls.getItem('brickdrop.state.classic.auto'),savedBefore);
  const stored=JSON.parse(f.ls.getItem('brickdrop.settings'));
  assert.deepEqual(stored,{...prefs,scene:name});
 }
 picker.value='auto';picker.emit('change');
 assert.equal(f.doc.body.getAttribute('data-scene'),'jungle');
 assert.equal(snapshot(),before);
 assert.equal(f.ls.getItem('brickdrop.state.classic.auto'),savedBefore);
});
test('manual world choice persists across cold startup and mode changes without overriding other settings',()=>{
 const f=fixture({level:1,settingsSeed:{scene:'cosmos',musicOn:false,hapticsOn:false}});
 assert.equal(f.doc.body.getAttribute('data-scene'),'cosmos');
 f.click(f.els.get('modesBtn'));f.click(f.modes[1]);
 assert.equal(f.doc.body.getAttribute('data-scene'),'cosmos');
 assert.equal(f.game.state().settings.musicOn,false);
 assert.equal(f.game.state().settings.hapticsOn,false);
 const cold=fixture({settingsSeed:{scene:'cosmos',voiceVol:.42},reduced:true});
 assert.equal(cold.doc.body.getAttribute('data-scene'),'cosmos');
 assert.equal(cold.game.state().settings.voiceVol,.42);
 assert.equal(cold.els.get('themeFade').style.backgroundImage,'');
});
test('unrecognized scene values cannot create arbitrary URL or prototype selection',()=>{
 const f=fixture({level:3,settingsSeed:{scene:'https://outside.invalid/secret.jpg'}});
 assert.equal(f.doc.body.getAttribute('data-scene'),'spring');
 assert.ok(!f.doc.body.style.backgroundImage.includes('outside.invalid'));
 f.click(f.els.get('settingsBtn'));const p=f.els.get('sceneSelect');assert.equal(p.value,'auto');
 p.value='__proto__';p.emit('change');
 assert.equal(p.value,'auto');
 assert.equal(f.doc.body.getAttribute('data-scene'),'spring');
});
test('manual scenery never changes the exact scoring or line clear and does not request an ad',()=>{
 const auto=fixture({firstRow7:true,reduced:true});
 const world=fixture({firstRow7:true,reduced:true});
 world.click(world.els.get('settingsBtn'));const picker=world.els.get('sceneSelect');picker.value='desert';picker.emit('change');world.click(world.els.get('closeSettingsBtn'));
 for(const f of [auto,world]){
  f.click(f.els.get('splashScreen'));f.advance(700);
  f.pointer(f.slots[0],320,178);f.events.emit('pointerup',{type:'pointerup',pointerId:1,clientX:320,clientY:178});f.advance(10);
  assert.equal(f.game.state().score,11);assert.equal(f.game.state().linesThisLevel,1);
 }
 assert.deepEqual(JSON.parse(auto.ls.getItem('brickdrop.state.classic.auto')),JSON.parse(world.ls.getItem('brickdrop.state.classic.auto')));
 assert.equal(world.game.state().continuesLeft,5);
});

test('first trusted Tap to Play selects one neutral age range and remembered cold choice makes no further modal',async()=>{
  for(const choice of ['adult','underage','unknown']){
    let local=null,dialogCount=0,setupCount=0;
    const state=()=>({testOnly:true,setupAvailable:true,enabled:false,audienceApproved:local==='adult',
      consentReady:false,needsAgeChoice:local===null,optionalRewardAvailable:local==='adult'});
    const bridge=mockReward();bridge.getStatus=()=>Promise.resolve(state());
    bridge.chooseAudience=(...args)=>{assert.deepEqual(args,[]);if(local===null){dialogCount++;local=choice;}return Promise.resolve(state());};
    bridge.prepareOptionalReward=()=>{setupCount++;return Promise.resolve(state());};
    bridge.openPrivacySettings=()=>Promise.resolve(state());
    const first=fixture({bridge,online:false});await settleReward();
    assert.equal(dialogCount,0,'no age or consent request on boot before play');
    first.els.get('splashScreen').emit('click',{isTrusted:false});await settleReward();assert.equal(dialogCount,0);
    first.click(first.els.get('splashScreen'));first.click(first.els.get('splashScreen'));
    await settleReward();await settleReward();assert.equal(dialogCount,1);
    assert.ok(first.els.get('splashScreen').classList.contains('hidden'));
    assert.equal(setupCount,0);assert.equal(bridge.calls.length,0);
    const cold=fixture({bridge,filled:64});await settleReward();
    cold.click(cold.els.get('splashScreen'));await settleReward();await settleReward();
    assert.equal(dialogCount,1,'remembered local choice means no second dialog');
    assert.equal(cold.els.get('rewardSetupBtn').style.display,choice==='adult'?'':'none');
    assert.equal(cold.els.get('watchAdBtn').style.display,'none');
    assert.equal(setupCount,0);assert.equal(bridge.calls.length,0);
  }
});

test('one trusted adult Watch tap checks eligible Google status and directly requests one sample ad if no new form required',async()=>{
  let status={testOnly:true,setupAvailable:true,enabled:false,audienceApproved:true,consentReady:false,optionalRewardAvailable:true};
  const bridge=mockReward();const prepare=[],settings=[];
  bridge.getStatus=()=>Promise.resolve(status);
  bridge.chooseAudience=()=>Promise.resolve(status);
  bridge.prepareOptionalReward=(...args)=>{prepare.push(args);status={...allowedTestStatus,setupAvailable:true,optionalRewardAvailable:true,requiresUserWatchAgain:false};return Promise.resolve(status);};
  bridge.openPrivacySettings=(...args)=>{settings.push(args);return Promise.resolve(status);};
  const f=fixture({filled:64,bridge});await settleReward();
  assert.deepEqual(prepare,[]);assert.deepEqual(settings,[]);
  assert.equal(f.els.get('rewardSetupBtn').style.display,'');
  f.click(f.els.get('rewardSetupBtn'),{isTrusted:false});await settleReward();assert.deepEqual(prepare,[]);
  f.click(f.els.get('rewardSetupBtn'));f.click(f.els.get('rewardSetupBtn'));await settleReward();await settleReward();
  assert.deepEqual(prepare,[[]]);assert.deepEqual(settings,[]);assert.equal(bridge.calls.length,1,'same Watch tap only');
  f.click(f.els.get('watchAdBtn'));assert.equal(bridge.calls.length,1);
  bridge.settle('earned',true);await settleReward();assert.equal(f.game.state().continuesLeft,4);
});

test('required/unknown Google form or ambiguous result never auto shows; renewed trusted Watch remains voluntary',async()=>{
 for(const marker of [true,undefined]){
  let status={testOnly:true,setupAvailable:true,enabled:false,audienceApproved:true,consentReady:false,optionalRewardAvailable:true};
  const bridge=mockReward();bridge.getStatus=()=>Promise.resolve(status);
  bridge.openPrivacySettings=()=>Promise.resolve(status);
  bridge.prepareOptionalReward=()=>{status={...allowedTestStatus,setupAvailable:true,optionalRewardAvailable:true,requiresUserWatchAgain:marker};return Promise.resolve(status);};
  const f=fixture({filled:64,bridge});await settleReward();f.click(f.els.get('rewardSetupBtn'));
  await settleReward();await settleReward();assert.equal(bridge.calls.length,0);assert.equal(f.els.get('watchAdBtn').style.display,'');
  f.click(f.els.get('watchAdBtn'));assert.equal(bridge.calls.length,1);
  bridge.settle('dismissed',false);await settleReward();assert.equal(f.game.state().continuesLeft,5);
 }
});

test('late no-form eligibility cannot display an ad after restart, mute, background, offline or timeout',async()=>{
 for(const reason of ['restart','mute','background','offline','timeout']){
  let status={testOnly:true,setupAvailable:true,enabled:false,audienceApproved:true,consentReady:false,optionalRewardAvailable:true};
  let resolve;const bridge=mockReward();bridge.getStatus=()=>Promise.resolve(status);
  bridge.openPrivacySettings=()=>Promise.resolve(status);
  bridge.prepareOptionalReward=()=>new Promise(r=>{resolve=r;});
  const f=fixture({filled:64,bridge});await settleReward();f.click(f.els.get('rewardSetupBtn'));assert.equal(typeof resolve,'function');
  if(reason==='restart'){f.click(f.els.get('restartBtn'));assert.equal(f.game.state().gameOver,false);assert.equal(f.game.state().adInProgress,false);}
  if(reason==='mute')f.click(f.els.get('muteBtn'));
  if(reason==='background'){f.doc.hidden=true;f.doc.emit('visibilitychange');f.doc.hidden=false;f.doc.emit('visibilitychange');}
  if(reason==='offline')f.events.emit('offline'); // explicit invalidation also prevents later online continuation
  if(reason==='timeout')f.advance(30001);
  status={...allowedTestStatus,setupAvailable:true,optionalRewardAvailable:true,requiresUserWatchAgain:false};
  resolve(status);await settleReward();await settleReward();
  assert.equal(bridge.calls.length,0,reason);assert.equal(f.game.state().continuesLeft,5);
 }
});

test('failed/declined fresh Google eligibility never retries automatically or awards life; free play remains',async()=>{
  const status={testOnly:true,setupAvailable:true,enabled:false,audienceApproved:true,consentReady:false,optionalRewardAvailable:true};
  for(const reject of [false,true]){
    const bridge=mockReward(status);let count=0;
    bridge.openPrivacySettings=()=>Promise.resolve(status);
    bridge.prepareOptionalReward=()=>{count++;return reject?Promise.reject(Error('offline')):Promise.resolve(status);};
    const f=fixture({filled:64,bridge});await settleReward();assert.equal(count,0);
    f.click(f.els.get('rewardSetupBtn'));await settleReward();await settleReward();f.events.emit('online');await settleReward();
    assert.equal(count,1);assert.equal(bridge.calls.length,0);
    assert.equal(f.els.get('watchAdBtn').style.display,'none');
    f.click(f.els.get('restartBtn'));assert.equal(f.game.state().gameOver,false);
  }
});

test('unknown, underage, offline, opted out, ordinary play, Zen and non-QA cannot prepare optional reward',async()=>{
  const adult={testOnly:true,setupAvailable:true,enabled:false,audienceApproved:true,consentReady:false,optionalRewardAvailable:true};
  for(const [options,status] of [[{filled:64,online:false},adult],[{},adult],[{filled:64,mode:'zen'},adult],
    [{filled:64},{...adult,audienceApproved:false}],[{filled:64},{...adult,optionalRewardAvailable:false}],
    [{filled:64},{...adult,testOnly:false}]]){
    const bridge=mockReward(status);let count=0;
    bridge.openPrivacySettings=()=>Promise.resolve(status);
    bridge.prepareOptionalReward=()=>{count++;return Promise.resolve(status);};
    const f=fixture({...options,bridge});await settleReward();
    assert.equal(f.els.get('rewardSetupBtn').style.display,'none');
    f.click(f.els.get('rewardSetupBtn'));await settleReward();assert.equal(count,0);assert.equal(bridge.calls.length,0);
  }
});

test('native chooser stores coarse local selection only and does not request consent or ads; no duplicate proprietary modal',()=>{
  const qa=fs.readFileSync(path.join(base,'android/app/src/admobQa/java/io/github/ellamachine/brickdrop/GoogleTestRewardProvider.java'),'utf8');
  assert.match(qa,/audience != BrickAudienceChoice.UNSET/);
  assert.match(qa,/preferences.edit\(\).putString\("audience", selected.name\(\)\).commit\(\)/);
  assert.match(qa,/Prefer not to say/);
  assert.doesNotMatch(qa,/Skip — play without ads/);
  assert.match(qa,/setOnCancelListener\(dialog -> storeAudience\(generation, BrickAudienceChoice.UNKNOWN\)\)/);
  assert.match(qa,/invalidateConsent\(\);[\s\S]+?adultConfirmed = audience.allowsAdultAds/);
  assert.match(qa,/!adultConfirmed \|\| adsDisabled \|\| !locallyOptedIn/);
  assert.match(qa,/loadAndShowConsentFormIfRequired/);
  assert.match(qa,/beforeForm != ConsentInformation.ConsentStatus.NOT_REQUIRED/);
  assert.match(qa,/beforeForm != ConsentInformation.ConsentStatus.OBTAINED/);
  assert.match(html,/intentStillCurrent\(intent\)/);
  assert.doesNotMatch(qa,/beginAutomaticPrivacy|showOptIn/);
  assert.doesNotMatch(html,/beginAutomaticPrivacy/);
  assert.equal((qa.match(/RewardedAd\.load\(/g)||[]).length,1);
  assert.equal((qa.match(/ad\.show\(/g)||[]).length,1);
});

test('voice bank covers every exact existing phrase and each clip has MP3 frames and valid bounded bytes',()=>{
 const bank=JSON.parse(fs.readFileSync(path.join(base,'assets/voice-bank.json'),'utf8'));
 const block=html.match(/var VOICE_WORDS = \{([\s\S]+?)\n  \};/)[1];
 const phrases=[...block.matchAll(/'([^']+)'|"([^"]+)"/g)].map(m=>m[1]||m[2]);
 assert.equal(phrases.length,37);
 assert.equal(bank.version,1);assert.equal(bank.codec,'mp3');
 assert.deepEqual(new Set(Object.keys(bank.clips)),new Set(phrases));
 for(const [phrase,clip] of Object.entries(bank.clips)){
  const b=Buffer.from(clip,'base64');assert.ok(b.length>1000&&b.length<60000,phrase);
  assert.equal(b[0],255);assert.ok((b[1]&224)===224,phrase);
 }
});

test('browser voice harness uses bundled bank only after trusted touch and plays one decoded clip',async()=>{
 const calls=[],bank=JSON.parse(fs.readFileSync(path.join(base,'assets/voice-bank.json'),'utf8'));
 const webVoice={fetch:(url,opts)=>{calls.push(['fetch',url,opts]);return Promise.resolve({ok:true,json:()=>Promise.resolve(bank)});},decode:bytes=>{calls.push(['decode',Buffer.from(bytes).length]);return Promise.resolve({duration:1});}};
 const f=fixture({webVoice});assert.equal(calls.length,0);
 f.click(f.els.get('splashScreen'));f.game.speak('Well done');for(let i=0;i<8;i++)await settleReward();
 assert.equal(calls.filter(c=>c[0]==='fetch').length,1);
 assert.equal(calls[0][1],'assets/voice-bank.json');
 assert.equal(calls.filter(c=>c[0]==='decode').length,1);
 assert.equal(f.game.state().voiceActive,true);
 f.game.speak('Well done');for(let i=0;i<5;i++)await settleReward();
 assert.equal(calls.filter(c=>c[0]==='decode').length,1,'decoded clip reused');
 f.click(f.els.get('muteBtn'));assert.ok(f.audio.stops.length>0);
});

test('native failure falls back to built-in web clip; mute or hide while pending suppresses late playback',async()=>{
 const bank=JSON.parse(fs.readFileSync(path.join(base,'assets/voice-bank.json'),'utf8'));
 for(const suppress of ['none','mute','hide']){
  let finishDecode;const webVoice={fetch:()=>Promise.resolve({ok:true,json:()=>Promise.resolve(bank)}),decode:()=>new Promise(resolve=>{finishDecode=resolve;})};
  const feedback={prepareVoice:()=>Promise.resolve({ok:true}),speak:()=>Promise.resolve({ok:false,state:'bundled-voice-error'}),cancelVoice:()=>Promise.resolve({ok:true}),haptic:()=>Promise.resolve({ok:false,state:'no-vibration-hardware'})};
  const f=fixture({feedback,webVoice});f.click(f.els.get('splashScreen'));f.game.haptic(30);await settleReward();
  assert.equal(f.els.get('hapticsRow').style.display,'none');
  f.game.speak('Well done');for(let i=0;i<8;i++)await settleReward();assert.equal(typeof finishDecode,'function');
  if(suppress==='mute')f.click(f.els.get('muteBtn'));
  if(suppress==='hide'){f.doc.hidden=true;f.doc.emit('visibilitychange');}
  finishDecode({duration:1});for(let i=0;i<5;i++)await settleReward();
  if(suppress==='none')assert.equal(f.game.state().voiceActive,true);
  else assert.equal(f.game.state().voiceActive,false);
 }
});

test('Home pauses active game without changing board, tray, score, hold or mode; can resume or system-back safely',()=>{
 const f=fixture({firstRow7:true,initialScore:103,lines:2,goalVersion:3});
 f.click(f.els.get('splashScreen'));f.advance(700);
 const snapshot=()=>JSON.stringify({board:f.game.state().board,tray:f.game.state().tray,hold:f.game.state().hold,score:f.game.state().score,mode:f.game.state().gameMode,level:f.game.state().level,lines:f.game.state().linesThisLevel});
 const before=snapshot();f.click(f.els.get('modesBtn'));
 assert.equal(f.game.state().home,true);assert.equal(snapshot(),before);
 assert.equal(f.els.get('closeModesBtn').textContent,'RESUME GAME');assert.match(f.els.get('homeSavedSummary').textContent,/103 points/);
 const saved=JSON.parse(f.ls.getItem('brickdrop.state.classic.auto'));assert.equal(saved.score,103);
 f.click(f.els.get('homeSettingsBtn'));assert.ok(f.els.get('settingsOverlay').classList.contains('show'));
 assert.equal(f.game.handleGameBack(),true);assert.equal(f.game.state().home,true);
 assert.equal(f.game.handleGameBack(),false,'system Back on Home may background app');
 f.click(f.els.get('closeModesBtn'));assert.equal(f.game.state().home,false);assert.equal(snapshot(),before);
 assert.equal(f.game.handleGameBack(),true);assert.equal(f.game.state().home,true);
 f.click(f.els.get('closeModesBtn'));assert.equal(snapshot(),before);
 const cold=fixture({initialState:saved,initialBest:103});assert.equal(cold.game.state().score,103);
 assert.deepEqual(JSON.parse(JSON.stringify(cold.game.state().board)),saved.board);
});

test('Home from Game Over preserves results and cancels pending reward, free restart remains explicit',async()=>{
 const bridge=mockReward(),f=fixture({filled:64,initialScore:321,bridge});await settleReward();
 f.click(f.els.get('splashScreen'));f.advance(700);f.click(f.els.get('watchAdBtn'));assert.equal(bridge.calls.length,1);
 f.click(f.els.get('gameOverHomeBtn'));assert.equal(f.game.state().home,true);assert.equal(f.game.state().score,321);
 assert.equal(bridge.cancelled.length,1);bridge.settle('earned',true);await settleReward();assert.equal(f.game.state().continuesLeft,5);
 assert.equal(f.els.get('closeModesBtn').textContent,'RETURN TO RESULTS');f.click(f.els.get('closeModesBtn'));await settleReward();
 assert.ok(f.els.get('overlay').classList.contains('show'));assert.equal(f.game.state().score,321);
 f.click(f.els.get('restartBtn'));assert.equal(f.game.state().score,0);
});

test('Timed remaining seconds pause at Home and persist through cold restore and mode switch',()=>{
 const f=fixture({mode:'timed',initialScore:11});f.click(f.els.get('splashScreen'));f.advance(3000);
 const time=f.game.state().timedSeconds;assert.equal(time,57);
 f.click(f.els.get('modesBtn'));f.advance(6000);assert.equal(f.game.state().timedSeconds,time);
 const saved=JSON.parse(f.ls.getItem('brickdrop.state.timed'));assert.equal(saved.timedRemaining,time);
 f.click(f.els.get('closeModesBtn'));f.advance(2000);assert.equal(f.game.state().timedSeconds,55);
 f.click(f.els.get('modesBtn'));f.click(f.modes[0]);assert.equal(f.game.state().gameMode,'classic');
 f.click(f.els.get('modesBtn'));f.click(f.modes[2]);assert.equal(f.game.state().timedSeconds,55);
 const cold=fixture({mode:'timed',initialState:saved});assert.equal(cold.game.state().timedSeconds,time);
 cold.advance(6000);assert.equal(cold.game.state().timedSeconds,time,'splash does not spend countdown');
 cold.click(cold.els.get('splashScreen'));cold.advance(1000);assert.equal(cold.game.state().timedSeconds,time-1);
});

test('actual level clear creates one original celebration with 18 sparkles; reduced-motion no particles, exact progression',()=>{
 for(const reduced of [false,true]){
  const f=fixture({firstRow7:true,lines:2,goalVersion:3,reduced});f.click(f.els.get('splashScreen'));f.advance(700);
  f.pointer(f.slots[0],320,178);f.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});f.advance(360);
  const state=f.game.state();assert.equal(state.level,2);assert.equal(state.linesThisLevel,0);
  const c=state.celebration;assert.ok(c);assert.equal(c.children.filter(e=>e.classList.contains('level-spark')).length,reduced?0:18);
  const card=c.children.at(-1);assert.equal(card.children[1].textContent,'LEVEL 1 COMPLETE!');
  assert.equal(card.children[2].textContent,'LEVEL 2 UNLOCKED');f.advance(1000);assert.equal(f.game.state().celebration,null);
  assert.equal(f.game.state().level,2);
 }
});

test('native Back dispatches a fixed local hook; settings neutral Privacy and no extra age prompt wording',()=>{
 const main=fs.readFileSync(path.join(base,'android/app/src/main/java/io/github/ellamachine/brickdrop/MainActivity.java'),'utf8');
 assert.match(main,/getOnBackPressedDispatcher\(\).addCallback/);assert.match(main,/window.BrickNavigationBack/);assert.match(main,/moveTaskToBack\(true\)/);
 assert.match(html,/aria-label="Home — pause game"/);assert.match(html,/id="gameOverHomeBtn"/);
 assert.doesNotMatch(html,/TEST VOICE|TEST HAPTICS|AGE &amp; AD PRIVACY/);
 assert.match(html,/aria-label="Open privacy settings"/);
});

test('Home controls use independent opaque colors, large hit targets and visible keyboard focus across every scene',()=>{
 const ratio=(a,b)=>{const lum=h=>{const c=h.match(/../g).map(x=>parseInt(x,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2];}; const l=[lum(a),lum(b)].sort((x,y)=>y-x);return(l[0]+.05)/(l[1]+.05);};
 assert.match(html,/\.home-link,#gameOverHomeBtn\{background:#b9efff;color:#10253e;border:2px solid #10253e;[^}]*opacity:1/);
 assert.ok(ratio('b9efff','10253e')>=4.5);
 assert.ok(ratio('a5e3fa','10253e')>=4.5);
 assert.match(html,/\.home-link\{width:48px;height:48px;min-width:44px;min-height:44px/);
 assert.match(html,/\.home-link:focus-visible,#gameOverHomeBtn:focus-visible\{outline:3px solid #fff/);
 assert.match(html,/\.home-link\{width:44px;height:44px;}/);
 assert.equal((html.match(/class="home-icon" aria-hidden="true"/g)||[]).length,2);
 assert.match(html,/id="gameOverHomeBtn"[^>]*><svg class="home-icon"/);
});

test('fresh Auto Classic keeps every prior profile byte-exact, starts once, resumes and stays separate',()=>{
 const older={};
 for(const profile of ['classic','classic.relaxed','classic.expert']){
   older['brickdrop.state.'+profile]=JSON.stringify({board:[['wood']],score:103});
   older['brickdrop.best.'+profile]='222';older['brickdrop.cleanbest.'+profile]='111';
   older['brickdrop.badges.'+profile]=JSON.stringify({'first-line':'2026-12-29'});
   older[profile==='classic'?'brickdrop.levels':'brickdrop.levels.'+profile]=JSON.stringify({unlocked:4,completed:{1:true,2:true,3:true}});
 }
 older['brickdrop.best']='500';older['brickdrop.classicDifficulty']='expert';
 const f=fixture({freshAuto:true,extraStorage:older,dateSeed:'2026-12-30T12:00:00',randomConstant:.91});
 assert.equal(f.game.state().score,0);assert.equal(f.game.state().unlockedLevel,1);assert.equal(f.game.state().level,1);
 assert.equal(f.game.state().levelGoalVersion,3);assert.equal(f.game.linesRequiredForLevel(1),3);
 assert.ok(f.game.state().tray.every(p=>p.cells.length<=3));
 const before=f.ls.getItem('brickdrop.state.classic.auto');assert.ok(before);
 f.click(f.els.get('splashScreen'));f.advance(700);f.click(f.els.get('modesBtn'));
 assert.equal(f.els.get('legacyRecords').hidden,false);
 assert.equal(f.els.get('legacyRecordsList').children.length,3);
 assert.ok(f.els.get('legacyRecordsList').children.every(x=>x.textContent.includes('Saved 103 points')));
 assert.equal(f.els.has('difficultyRelaxed'),false);assert.equal(f.els.has('difficultyExpert'),false);
 f.click(f.modes[1]);f.click(f.els.get('modesBtn'));f.click(f.modes[0]);
 assert.equal(f.game.state().level,1);assert.equal(JSON.stringify(f.game.state().tray),JSON.stringify(JSON.parse(before).tray));
 const cold=fixture({initialState:JSON.parse(before),extraStorage:older,randomConstant:.01});
 assert.equal(JSON.stringify(cold.game.state().tray),JSON.stringify(JSON.parse(before).tray));
 for(const [k,v] of Object.entries(older)){assert.equal(f.ls.getItem(k),v,k);assert.equal(cold.ls.getItem(k),v,k);}
});
test('automatic difficulty increases goals, size caps and weighted distribution fairly across all 20 levels',()=>{
 const stages=['STARTER','RISING','SKILLED','ADVANCED','MASTER'];
 const sample=fixture();
 const configs=Array.from({length:20},(_,i)=>sample.game.automaticDifficulty(i+1));
 assert.ok(configs.every((c,i)=>i===0||c.lines>configs[i-1].lines&&c.maxCells>=configs[i-1].maxCells&&c.factor>configs[i-1].factor));
 assert.deepEqual([...new Set(configs.map(c=>c.label))],stages);
 const means=[];
 for(let level=1;level<=20;level++){
   const f=fixture({level,randomConstant:.91});const cap=configs[level-1].maxCells;
   // Sample deterministic quantiles, not a single lucky draw.
   const sizes=Array.from({length:30},(_,i)=>fixture({level,randomConstant:(i+.5)/30}).game.pickShape().cells.length);
   assert.ok(sizes.every(n=>n<=cap));
   const pool=f.game.shapePool();
   assert.ok(pool.candidates.every(x=>x.sh.cells.length<=cap&&x.w>0));
   means.push(pool.candidates.reduce((sum,x)=>sum+x.w*x.sh.cells.length,0)/pool.total);
   assert.equal(f.game.linesRequiredForLevel(level),configs[level-1].lines);
 }
 assert.ok(means.every((m,i)=>i===0||m>=means[i-1]-1e-9),JSON.stringify(means));assert.ok(means[19]>means[0]+.9);
 for(const level of [1,5,10,15,20]){
   const blocked=fixture({level,filled:63,randomConstant:.9999});
   blocked.game.newTray();assert.ok(blocked.game.state().tray.some(p=>blocked.game.canPlaceAnywhere(p)));
   assert.ok(blocked.game.state().tray.some(p=>p.cells.length===1));
   const full=fixture({level,filled:64,randomConstant:.9999});full.game.newTray();
   assert.ok(!full.game.state().tray.some(p=>full.game.canPlaceAnywhere(p)));
 }
});
test('new unassisted record refuses migrated state and rewarded runs, tracks fresh clean score only in own profile',()=>{
 const old=fixture({firstRow7:true,initialScore:103,initialBest:222,goalVersion:3});
 old.click(old.els.get('modesBtn'));assert.equal(old.game.getCleanRecord(),0);assert.equal(old.ls.getItem('brickdrop.best.classic.auto'),'222');
 const state=JSON.parse(old.ls.getItem('brickdrop.state.classic.auto'));state.cleanRecordEligible=true;
 const clean=fixture({initialState:state,goalVersion:3,reduced:true});
 clean.click(clean.els.get('splashScreen'));clean.advance(700);clean.pointer(clean.slots[0],320,178);clean.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});clean.advance(400);
 assert.equal(clean.game.state().score,114);assert.equal(clean.game.getCleanRecord(),114);assert.equal(clean.ls.getItem('brickdrop.cleanbest.classic.auto'),'114');
 const assisted=JSON.parse(clean.ls.getItem('brickdrop.state.classic.auto'));assisted.continuesLeft=4;assisted.score=999;
 const f=fixture({initialState:assisted,extraStorage:{'brickdrop.cleanbest.classic.auto':'114'}});f.click(f.els.get('modesBtn'));assert.equal(f.game.getCleanRecord(),114);
 f.click(f.modes[1]);assert.equal(f.game.getCleanRecord(),0);assert.equal(f.game.state().cleanRecordEligible,true);
});
test('Daily local result recorded on Game Over once; old 7-day score excluded and locked selection safe',()=>{
 const d=new Date();const day=d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0');
 const f=fixture({mode:'daily',filled:64,initialScore:321,dailyState:{attempts:1,date:day,todayBest:0,history:[{date:'2020-01-01',score:99999}]}});
 assert.equal(f.game.state().dailyAttemptsRemaining,0);const saved=JSON.parse(f.ls.getItem('brickdrop.daily'));assert.equal(saved.todayBest,321);assert.equal(saved.history.length,1);assert.equal(f.game.getWeeklyBest(),321);
 f.click(f.els.get('restartBtn'));assert.equal(JSON.parse(f.ls.getItem('brickdrop.daily')).history.length,1);
 f.click(f.modes[0]);assert.equal(f.game.state().gameMode,'classic');f.click(f.modes[3]);assert.equal(f.game.state().gameMode,'classic');
});

test('actual Auto level clears at each phase boundary unlock next campaign difficulty without altering old progress',()=>{
 for(const level of [2,5,9,14]){
  const config=fixture().game.automaticDifficulty(level);
  const f=fixture({level,firstRow7:true,initialScore:103,lines:config.lines-1,goalVersion:3,extraStorage:{'brickdrop.levels':JSON.stringify({unlocked:4,completed:{1:true,2:true,3:true}})}});
  f.click(f.els.get('splashScreen'));f.advance(700);f.pointer(f.slots[0],320,178);f.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});f.advance(360);
  assert.equal(f.game.state().score,114);assert.equal(f.game.state().level,level+1);assert.equal(f.game.state().unlockedLevel,level+1);
  assert.equal(JSON.parse(f.ls.getItem('brickdrop.levels.classic.auto')).unlocked,level+1);
  assert.equal(JSON.parse(f.ls.getItem('brickdrop.levels')).unlocked,4);
  const next=f.game.automaticDifficulty(level+1);assert.ok(next.maxCells>config.maxCells);assert.ok(f.game.state().tray.every(p=>p.cells.length<=next.maxCells));
  assert.equal(f.els.get('levelPill2').style['--level-fill'],'0%');assert.ok(f.game.state().celebration);
  const saved=JSON.parse(f.ls.getItem('brickdrop.state.classic.auto'));const cold=fixture({initialState:saved,extraStorage:{'brickdrop.levels.classic.auto':f.ls.getItem('brickdrop.levels.classic.auto')}});
  assert.equal(cold.game.state().level,level+1);assert.equal(JSON.stringify(cold.game.state().tray),JSON.stringify(saved.tray));
 }
});
test('retrying an Auto level stays at that earned level and clears only the current campaign run',()=>{
 const f=fixture({level:10,filled:64,initialScore:321,goalVersion:3,extraStorage:{'brickdrop.levels.classic.auto':JSON.stringify({unlocked:10,completed:{1:true,2:true,3:true,4:true,5:true,6:true,7:true,8:true,9:true}}),'brickdrop.best.classic':'888'}});
 assert.equal(f.game.state().gameOver,true);f.click(f.els.get('restartBtn'));
 assert.equal(f.game.state().level,10);assert.equal(f.game.state().linesThisLevel,0);assert.equal(f.game.state().score,0);assert.equal(f.game.state().unlockedLevel,10);
 assert.equal(f.ls.getItem('brickdrop.best.classic'),'888');
 assert.equal(f.game.linesRequiredForLevel(10),12);assert.ok(f.game.state().tray.every(p=>p.cells.length<=6));
});
test('same-date seeded Daily tray independent of Classic difficulty and has no paid continue',async()=>{
 const seed='2026-12-30T12:00:00';
 const trays=[];
 for(const difficulty of ['relaxed','standard','expert']){
  const b=mockReward(), f=fixture({initialDifficulty:difficulty,dateSeed:seed,bridge:b});await settleReward();
  f.click(f.els.get('modesBtn'));f.click(f.modes[3]);await settleReward();
  assert.equal(f.game.state().gameMode,'daily');trays.push(JSON.stringify(f.game.state().tray));assert.equal(f.game.linesRequiredForLevel(1),6);assert.equal(b.calls.length,0);
 }
 assert.equal(trays[0],trays[1]);assert.equal(trays[1],trays[2]);
});
test('Daily stale saved run cannot contaminate new date or be credited as a fresh result',()=>{
 const f=fixture({mode:'daily',initialScore:321,goalVersion:2,dateSeed:'2026-12-29T23:59:59',dailyState:{attempts:1,date:'2026-12-29',todayBest:0,history:[]}});
 f.setDate('2026-12-30T00:00:01');f.click(f.els.get('modesBtn'));
 assert.equal(f.game.state().gameMode,'daily');assert.equal(f.game.state().score,0);assert.equal(f.game.state().dailyAttemptsRemaining,1);
 const stored=JSON.parse(f.ls.getItem('brickdrop.daily'));assert.equal(stored.date,'2026-12-30');assert.equal(stored.todayBest,0);assert.deepEqual(stored.history,[]);
 assert.equal(JSON.parse(f.ls.getItem('brickdrop.state.daily')).score,0);
});
test('real consecutive line clears show exact earned combo bonus, not fabricated competition',()=>{
 const board=Array.from({length:8},()=>Array(8).fill(null));board[0].fill('wood',0,7);board[1].fill('wood',0,7);
 const one={w:1,h:1,cells:[[0,0]],material:'wood'};
 const f=fixture({reduced:true,initialState:{board,tray:[one,one,one],hold:null,score:0,combo:0,continuesLeft:5,level:1,linesThisLevel:0,levelGoalVersion:3,cleanRecordEligible:true}});
 f.click(f.els.get('splashScreen'));f.advance(700);f.pointer(f.slots[0],320,178);f.events.emit('pointerup',{pointerId:1,clientX:320,clientY:178});f.advance(20);
 assert.equal(f.game.state().score,11);assert.equal(f.els.get('comboBadge').textContent,'1 LINE · +10');
 f.pointer(f.slots[1],320,218);f.events.emit('pointerup',{pointerId:1,clientX:320,clientY:218});f.advance(20);
 assert.equal(f.game.state().score,32);assert.equal(f.els.get('comboBadge').textContent,'COMBO ×2 · +20');assert.equal(f.game.getCleanRecord(),32);
});

function badgeFixtureState({score=0,lines=0,level=1,continuesLeft=5,tracked=true,clean=true,board=null,runBadges={}}={}){
 if(!board){board=Array.from({length:8},()=>Array(8).fill(null));board[0].fill('wood',0,7);}
 const one={w:1,h:1,cells:[[0,0]],material:'wood'};
 return {board,tray:[one,one,one],hold:null,score,combo:0,continuesLeft,level,linesThisLevel:lines,levelGoalVersion:3,cleanRecordEligible:clean,badgeTracking:tracked,runBadges};
}
function placeFirst(f,x=320,y=178){f.click(f.els.get('splashScreen'));f.advance(700);f.pointer(f.slots[0],x,y);f.events.emit('pointerup',{pointerId:1,clientX:x,clientY:y});f.advance(360);}
test('real first and 500-point badges earned from logical placement, durable state first, no duplicate on cold replay and profile isolation',()=>{
 const f=fixture({initialState:badgeFixtureState({score:489}),dateSeed:'2026-12-30T12:00:00',reduced:true});
 placeFirst(f);assert.equal(f.game.state().score,500);
 const earned=JSON.parse(f.ls.getItem('brickdrop.badges.classic.auto'));assert.deepEqual(earned,{'first-line':'2026-12-30','score-500':'2026-12-30'});
 assert.deepEqual(JSON.parse(f.ls.getItem('brickdrop.state.classic.auto')).runBadges,earned);
 assert.match(f.els.get('badgeToast').textContent,/2 new badges/);
 f.click(f.els.get('modesBtn'));f.click(f.els.get('recordsBtn'));assert.equal(f.els.get('recordsCount').textContent,'2/10');assert.equal(f.els.get('badgeGrid').children.filter(e=>e.classList.contains('earned')).length,2);
 assert.equal(f.game.handleGameBack(),true);assert.equal(f.els.get('recordsOverlay').classList.contains('show'),false);assert.equal(f.game.state().home,true);
 f.click(f.modes[1]);assert.deepEqual(JSON.parse(JSON.stringify(f.game.readBadges())),{});
 f.click(f.els.get('modesBtn'));f.click(f.modes[0]);assert.deepEqual(JSON.parse(JSON.stringify(f.game.readBadges())),earned);
 const saved=JSON.parse(f.ls.getItem('brickdrop.state.classic.auto'));
 for(const prior of [undefined,JSON.stringify(earned)]){
  const cold=fixture({initialState:saved,dateSeed:'2026-12-31T12:00:00',extraStorage:prior?{'brickdrop.badges.classic.auto':prior}:null});
  assert.deepEqual(JSON.parse(cold.ls.getItem('brickdrop.badges.classic.auto')),earned);
  assert.equal(cold.els.get('badgeToast').classList.contains('show'),false);
  cold.click(cold.els.get('modesBtn'));assert.deepEqual(JSON.parse(cold.ls.getItem('brickdrop.badges.classic.auto')),earned);
 }
});
test('actual double line and consecutive combo badges reflect only player clears',()=>{
 const cross=Array.from({length:8},()=>Array(8).fill(null));for(let i=1;i<8;i++){cross[0][i]='wood';cross[i][0]='wood';}
 const f=fixture({initialState:badgeFixtureState({board:cross}),reduced:true});placeFirst(f,40,178);
 assert.equal(f.game.state().score,21);assert.ok(f.game.readBadges()['first-line']);assert.ok(f.game.readBadges()['double-line']);assert.equal(f.game.readBadges()['triple-line'],undefined);
 const rows=Array.from({length:8},()=>Array(8).fill(null));rows[0].fill('wood',0,7);rows[1].fill('wood',0,7);
 const c=fixture({initialState:badgeFixtureState({board:rows}),reduced:true});placeFirst(c);c.pointer(c.slots[1],320,218);c.events.emit('pointerup',{pointerId:1,clientX:320,clientY:218});c.advance(30);
 assert.equal(c.game.state().score,32);assert.ok(c.game.readBadges()['chain-two']);assert.equal(c.game.readBadges()['chain-three'],undefined);
});
test('legacy and previously assisted runs cannot invent badges; Zen automatic clears earn nothing',()=>{
 for(const seed of [badgeFixtureState({score:489,tracked:false}),badgeFixtureState({score:489,continuesLeft:4}),badgeFixtureState({score:489,clean:false})]){
  const f=fixture({initialState:seed,reduced:true});placeFirst(f);assert.equal(f.game.state().score,500);assert.equal(f.ls.getItem('brickdrop.badges.classic.auto'),null);
 }
 const full=Array.from({length:8},()=>Array(8).fill('wood'));
 const zen=fixture({mode:'zen',initialState:badgeFixtureState({board:full}),reduced:true});zen.advance(500);
 assert.ok(zen.game.state().board.some(row=>row.some(x=>x===null)));assert.equal(zen.ls.getItem('brickdrop.badges.zen'),null);
});
test('actual level 5 completion earns campaign badge once; old campaign state cannot backfill medals',()=>{
 for(const tracked of [true,false]){
  const f=fixture({initialState:badgeFixtureState({level:5,lines:6,tracked}),reduced:true});placeFirst(f);
  assert.equal(f.game.state().level,6);assert.equal(!!f.game.readBadges()['level-5'],tracked);assert.equal(f.game.readBadges()['level-10'],undefined);
 }
});
test('share exact difficulty, score, honest assistance and local date; only trusted completed result, no URL or automatic fallback on cancel',async()=>{
 const requests=[],copies=[],full=Array.from({length:8},()=>Array(8).fill('wood'));
 for(const [tracked,clean,left,word] of [[true,true,5,'Unassisted run'],[true,true,4,'Continued run'],[false,false,5,'Assistance status unknown']]){
  const f=fixture({initialDifficulty:'expert',initialState:badgeFixtureState({board:full,score:321,tracked,clean,continuesLeft:left}),dateSeed:'2026-12-30T12:00:00',shareMock:{share:x=>{requests.push(x);return Promise.reject(Error('cancelled'))},clipboard:x=>{copies.push(x);return Promise.resolve()}}});
  f.els.get('shareBtn').emit('click',{isTrusted:false});assert.equal(requests.length,0);
  f.click(f.els.get('shareBtn'));await settleReward();assert.equal(requests.length,1);
  assert.match(requests[0].text,/Classic · Auto · level 1/);assert.match(requests[0].text,/Score: 321/);assert.ok(requests[0].text.includes(word));
  assert.match(requests[0].text,/Shared 2026-12-30/);assert.match(requests[0].text,/not a verified leaderboard/);
  assert.equal(requests[0].url,undefined);assert.doesNotMatch(requests[0].text,/https?:/);assert.equal(copies.length,0);requests.length=0;
 }
 const active=fixture({shareMock:{share:x=>{requests.push(x);return Promise.resolve()}}});active.click(active.els.get('shareBtn'));assert.equal(requests.length,0);
});
test('Daily result shares original challenge date after midnight; clipboard fallback reports actual outcome only',async()=>{
 const full=Array.from({length:8},()=>Array(8).fill('wood'));const copied=[];
 const f=fixture({mode:'daily',initialState:badgeFixtureState({board:full,score:321}),dateSeed:'2026-12-29T23:59:59',dailyState:{attempts:1,date:'2026-12-29',todayBest:0,history:[]},shareMock:{clipboard:x=>{copied.push(x);return Promise.resolve()}}});
 f.setDate('2026-12-30T00:00:01');f.click(f.els.get('shareBtn'));await settleReward();assert.equal(copied.length,1);assert.match(copied[0],/Daily Challenge · 2026-12-29/);assert.match(copied[0],/Shared 2026-12-30/);assert.doesNotMatch(copied[0],/https?:/);
 const fail=fixture({initialState:badgeFixtureState({board:full,score:321}),shareMock:{clipboard:()=>Promise.reject(Error('denied')),copy:()=>false}});
 fail.click(fail.els.get('shareBtn'));await settleReward();assert.ok(fail.doc.body.children.some(e=>e.id==='shareToast'&&e.textContent==='Copy unavailable on this device'));
 const ok=fixture({initialState:badgeFixtureState({board:full,score:321}),shareMock:{copy:()=>true}});ok.click(ok.els.get('shareBtn'));assert.ok(ok.doc.body.children.some(e=>e.id==='shareToast'&&e.textContent==='Copied to clipboard!'));
});

test('native system bars choose visible light glyphs on opaque navy and one inset owner, no fake or immersive controls',()=>{
 const config=JSON.parse(fs.readFileSync(path.join(base,'capacitor.config.json'),'utf8'));
 assert.deepEqual(config.plugins.SystemBars,{style:'DARK',hidden:false,insetsHandling:'disable'});
 const main=fs.readFileSync(path.join(base,'android/app/src/main/java/io/github/ellamachine/brickdrop/MainActivity.java'),'utf8');
 const policy=fs.readFileSync(path.join(base,'android/app/src/main/java/io/github/ellamachine/brickdrop/SystemBarPolicy.java'),'utf8');
 const theme=fs.readFileSync(path.join(base,'android/app/src/main/res/values/styles.xml'),'utf8');
 assert.match(main,/EdgeToEdge.enable\(this,/);assert.equal((main.match(/SystemBarStyle.dark\(SystemBarPolicy.BACKGROUND_ARGB\)/g)||[]).length,2);assert.match(main,/Type.systemBars\(\)\s*\| WindowInsetsCompat.Type.displayCutout\(\)/);
 assert.match(main,/ViewCompat.setOnApplyWindowInsetsListener/);assert.match(main,/setInsets\(barTypes, Insets.NONE\)/);assert.doesNotMatch(main,/WindowInsetsCompat.CONSUMED|controller.hide\(|IMMERSIVE|setSystemUiVisibility/);
 assert.match(main,/controller.show\(WindowInsetsCompat.Type.systemBars\(\)\)/);
 assert.match(main,/setAppearanceLightStatusBars\(SystemBarPolicy.USE_DARK_GLYPHS\)/);assert.match(main,/setAppearanceLightNavigationBars\(SystemBarPolicy.USE_DARK_GLYPHS\)/);
 assert.match(policy,/BACKGROUND_ARGB = 0xFF0A0E1E/);assert.match(policy,/USE_DARK_GLYPHS = false/);assert.match(policy,/Math.max\(bottom, imeBottom\)/);
 assert.match(main,/onResume\(\)[\s\S]*?refreshSystemBarAppearance/);assert.match(main,/onWindowFocusChanged\(boolean hasFocus\)[\s\S]*?if \(hasFocus\) refreshSystemBarAppearance/);
 assert.equal((theme.match(/android:windowLightNavigationBar">false</g)||[]).length,2);
 assert.equal((theme.match(/android:windowLightStatusBar">false</g)||[]).length,2);
});
