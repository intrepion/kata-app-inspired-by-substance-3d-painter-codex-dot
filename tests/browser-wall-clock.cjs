'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const {performance} = require('node:perf_hooks');
const {setTimeout: delay} = require('node:timers/promises');

function checkedUrl(value) {
  const url = new URL(value);
  assert.equal(url.origin,'http://127.0.0.1:4187');
  assert.ok(/^\/tests\/(?:browser|coverage-targeted|coverage-regression)\.html$/.test(url.pathname));
  assert.ok(!url.username&&!url.password&&!url.hash&&!url.search);
  return url.href;
}

function pipe(read, write, firstInbound=()=>{}) {
  let prefix='', ids=0, closed, sawBytes=false;
  const pending=new Map();
  const end=err=>{
    closed??=err;
    for(const item of pending.values()){clearTimeout(item.timer);item.reject(closed);}
    pending.clear();
  };
  read.setEncoding('utf8');
  read.on('data',chunk=>{
    try {
      if(!sawBytes&&chunk.length){sawBytes=true;firstInbound();}
      prefix+=chunk;
      for(let i;(i=prefix.indexOf('\0'))>=0;) {
        const msg=JSON.parse(prefix.slice(0,i));prefix=prefix.slice(i+1);
        const item=pending.get(msg.id);if(!item)continue;
        pending.delete(msg.id);clearTimeout(item.timer);
        if(msg.error)item.reject(Error(msg.error.message));else item.resolve(msg.result);
      }
    }catch(e){end(e);}
  });
  read.on('end',()=>end(Error('Chrome debugging pipe closed')));
  read.on('error',end);
  write.on('error',end);
  return function call(method,params={},sessionId,timeout=5000){
    if(closed)return Promise.reject(closed);
    return new Promise((resolve,reject)=>{
      const id=++ids;
      const timer=setTimeout(()=>{pending.delete(id);reject(Error(method+' did not reply'));},timeout);
      pending.set(id,{timer,resolve,reject});
      write.write(JSON.stringify({id,method,params,sessionId})+'\0');
    });
  };
}

async function waitForResult(snapshot, expected, budget=55000, now=()=>performance.now(), sleep=delay) {
  const end=now()+budget;
  let last={};
  while(now()<end) {
    last=await snapshot()??{};
    if(last.href===expected&&(last.title==='PASS'||last.title==='FAIL')) {
      assert.equal(typeof last.html,'string');
      return last.html; // The existing validator still owns PASS/FAIL and assertion counts.
    }
    await sleep(100);
  }
  throw Error('Browser fixture timed out: '+JSON.stringify({title:last.title,result:last.result}));
}

async function trustedGesture(call,sessionId,request,last) {
  assert.equal(request.id,last+1);
  const points=request.points;
  assert.ok(Array.isArray(points)&&points.length>=2&&points.length<=8);
  for(const point of points) {
    assert.ok(Array.isArray(point)&&point.length===2&&point.every(Number.isInteger));
    assert.ok(point[0]>=0&&point[0]<1440&&point[1]>=0&&point[1]<1050);
  }
  const send=(type,[x,y],args={})=>call('Input.dispatchMouseEvent',{type,x,y,...args},sessionId);
  await send('mouseMoved',points[0]);
  await send('mousePressed',points[0],{button:'left',buttons:1,clickCount:1});
  for(const point of points.slice(1))await send('mouseMoved',point,{button:'left',buttons:1});
  await send('mouseReleased',points.at(-1),{button:'left',buttons:0,clickCount:1});
  return request.id;
}
function parseResources(cpu,mem,pressure,self,child) {
  const cpuFields=cpu.match(/^cpu\s+((?:[0-9]+\s+){7}[0-9]+)/m)?.[1].trim().split(/\s+/).map(Number)??null;
  const available=Number(mem.match(/^MemAvailable:\s+([0-9]+)\s+kB/m)?.[1])||null;
  const cpuSome=Number(pressure.match(/^some avg10=([0-9.]+)/m)?.[1]??NaN);
  const status=s=>({
    state:s.match(/^State:\s+([A-Z])/m)?.[1]??null,
    rssKiB:Number(s.match(/^VmRSS:\s+([0-9]+)\s+kB/m)?.[1])||null,
    threads:Number(s.match(/^Threads:\s+([0-9]+)/m)?.[1])||null
  });
  return {cpuFields,available,cpuSomeAvg10:Number.isFinite(cpuSome)?cpuSome:null,
    node:status(self),chrome:status(child)};
}
function startupTrace(testPath, started, child) {
  if(process.platform!=='linux')return {mark(){},stop(){}};
  const read=p=>{try{return fs.readFileSync(p,'utf8')}catch{return ''}};
  const mark=(stage,extra={})=>{
    const elapsedMs=Math.round(performance.now()-started);
    const pid=child.pid;
    const resources=parseResources(read('/proc/stat'),read('/proc/meminfo'),read('/proc/pressure/cpu'),
      read('/proc/self/status'),Number.isSafeInteger(pid)&&pid>0?read('/proc/'+pid+'/status'):'');
    console.error('Chrome startup diagnostic '+JSON.stringify({testPath,stage,elapsedMs,resources,
      load:os.loadavg().map(x=>Math.round(x*100)/100),...extra}));
  };
  const samples=[5000,10000].map(expected=>{
    const timer=setTimeout(()=>mark('waiting',{expectedMs:expected}),expected);
    timer.unref();return timer;
  });
  return {mark,stop(){samples.forEach(clearTimeout)}};
}
async function run(value,profile) {
  const expected=checkedUrl(value);
  assert.ok(profile);
  const started=performance.now();
  console.error('Starting Chrome for '+new URL(expected).pathname);
  const chrome=spawn('google-chrome',[
    '--headless','--no-sandbox','--disable-gpu','--disable-dev-shm-usage',
    '--disable-background-networking','--no-first-run','--remote-debugging-pipe',
    '--user-data-dir='+profile,'about:blank'
  ],{stdio:['ignore','ignore','inherit','pipe','pipe']});
  const diag=startupTrace(new URL(expected).pathname,started,chrome);
  diag.mark('spawn-requested');
  chrome.once('exit',(code,signal)=>diag.mark('child-exit',{code,signal}));
  const call=pipe(chrome.stdio[4],chrome.stdio[3],()=>diag.mark('first-pipe-bytes'));
  const spawned=new Promise((resolve,reject)=>{chrome.once('spawn',resolve);chrome.once('error',reject);});
  const reaped=new Promise(resolve=>chrome.once('close',resolve));
  try{
    await spawned;
    diag.mark('spawned');
    const version=await call('Browser.getVersion',{},undefined,15000);
    diag.mark('version-reply');
    diag.stop();
    assert.match(version?.product??'',/Chrome\//,'Chrome debugging pipe readiness');
    console.error('Chrome debugging pipe ready after '+Math.round(performance.now()-started)+' ms');
    const {targetId}=await call('Target.createTarget',{url:'about:blank'});
    diag.mark('target-created');
    const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
    const gestures=new URL(expected).pathname==='/tests/coverage-targeted.html';
    let lastGesture=0;
    if(gestures)await call('Emulation.setDeviceMetricsOverride',{width:1440,height:1050,deviceScaleFactor:1,mobile:false},sessionId);
    const nav=await call('Page.navigate',{url:expected},sessionId);
    assert.ok(!nav.errorText,nav.errorText);
    const html=await waitForResult(async()=>{
      const expression="({href:location.href,title:document.title,result:document.getElementById('result')?.textContent,gesture:window.__patinaGesture,html:/^(PASS|FAIL)$/.test(document.title)?document.documentElement.outerHTML:null})";
      const result=await call('Runtime.evaluate',{expression,returnByValue:true},sessionId);
      if(result.exceptionDetails)throw Error('Could not read the test fixture document');
      const value=result.result?.value;
      if(gestures&&value?.href===expected&&value.gesture&&value.gesture.id!==lastGesture) {
        lastGesture=await trustedGesture(call,sessionId,value.gesture,lastGesture);
        await call('Runtime.evaluate',{expression:'window.__patinaGestureDone='+lastGesture},sessionId);
      }
      return value;
    },expected,Math.max(0,Math.min(55000,62000-(performance.now()-started))));
    process.stdout.write(html+'\n');
  }catch(err){
    diag.mark('failed',{errorType:err.name});
    throw err;
  }finally{
    diag.stop();
    if(chrome.pid&&chrome.exitCode===null&&chrome.signalCode===null) {
      chrome.kill('SIGTERM');
      const ended=await Promise.race([reaped.then(()=>true),delay(2000).then(()=>false)]);
      if(!ended)chrome.kill('SIGKILL');
    }
  }
}

async function selfTest(){
  const {PassThrough}=require('node:stream');
  const good=checkedUrl('http://127.0.0.1:4187/tests/browser.html');
  assert.throws(()=>checkedUrl('http://example.com/tests/browser.html'));
  assert.throws(()=>checkedUrl('http://127.0.0.1:4187/tests/app.html'));
  let clock=0,reads=0;
  const snap=()=>[{}, {href:good,title:'Running'},{href:good,title:'PASS',html:'<title>PASS</title>'}][reads++];
  const ticker=async()=> {clock+=100;};
  assert.equal(await waitForResult(snap,good,500,()=>clock,ticker),'<title>PASS</title>');
  assert.equal(await waitForResult(()=>({href:good,title:'FAIL',html:'<title>FAIL</title>'}),good,500,()=>clock,ticker),'<title>FAIL</title>');
  await assert.rejects(waitForResult(()=>({href:good,title:'Running',result:'Still working'}),good,300,()=>clock,ticker),/Still working/);
  const sent=[];
  const mock=async (...x)=>sent.push(x);
  assert.equal(await trustedGesture(mock,'synthetic',{id:1,points:[[100,100],[120,120],[150,140]]},0),1);
  assert.deepEqual(sent.map(x=>x[1].type),['mouseMoved','mousePressed','mouseMoved','mouseMoved','mouseReleased']);
  await assert.rejects(()=>trustedGesture(mock,'synthetic',{id:2,points:[[100,100],[1440,100]]},1));
  assert.deepEqual(parseResources('cpu 10 2 3 4 5 6 7 8 9','MemAvailable: 42 kB',
    'some avg10=0.17 avg60=0.01','State: S (sleeping)\nVmRSS: 20 kB\nThreads: 3',''),{
    cpuFields:[10,2,3,4,5,6,7,8],available:42,cpuSomeAvg10:.17,node:{state:'S',rssKiB:20,threads:3},
    chrome:{state:null,rssKiB:null,threads:null}
  });
  const inbound=new PassThrough(),outbound=new PassThrough();let first=0;
  const call=pipe(inbound,outbound,()=>first++);
  outbound.once('data',buf=>{
    const msg=JSON.parse(buf.toString().slice(0,-1));
    const reply=JSON.stringify({id:msg.id,result:{ok:true}})+'\0';
    inbound.write(reply.slice(0,12));inbound.write(reply.slice(12));
  });
  assert.deepEqual(await call('Synthetic.ping'),{ok:true});
  assert.equal(first,1);
  await assert.rejects(call('Synthetic.noReply',{},undefined,1),/Synthetic.noReply did not reply/);
  const pending=call('Synthetic.unfinished');
  inbound.end();
  await assert.rejects(pending,/pipe closed/);
  console.log('PASS: loopback URL, wall-clock pass/fail/timeout, split pipe frames, closed pipe');
}
const action=process.argv[2]==='--self-test'?selfTest():run(process.argv[2],process.argv[3]);
action.catch(e=>{console.error(e);process.exitCode=1;});
