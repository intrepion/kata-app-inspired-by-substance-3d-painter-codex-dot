'use strict';
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {performance} = require('node:perf_hooks');
const {setTimeout: delay} = require('node:timers/promises');

function checkedUrl(value) {
  const url = new URL(value);
  assert.equal(url.origin,'http://127.0.0.1:4187');
  assert.ok(/^\/tests\/(?:browser|coverage-targeted|coverage-regression)\.html$/.test(url.pathname));
  assert.ok(!url.username&&!url.password&&!url.hash&&!url.search);
  return url.href;
}

function pipe(read, write) {
  let prefix='', ids=0, closed;
  const pending=new Map();
  const end=err=>{
    closed??=err;
    for(const item of pending.values()){clearTimeout(item.timer);item.reject(closed);}
    pending.clear();
  };
  read.setEncoding('utf8');
  read.on('data',chunk=>{
    try {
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
  const call=pipe(chrome.stdio[4],chrome.stdio[3]);
  const spawned=new Promise((resolve,reject)=>{chrome.once('spawn',resolve);chrome.once('error',reject);});
  const reaped=new Promise(resolve=>chrome.once('close',resolve));
  try{
    await spawned;
    const version=await call('Browser.getVersion',{},undefined,15000);
    assert.match(version?.product??'',/Chrome\//,'Chrome debugging pipe readiness');
    console.error('Chrome debugging pipe ready after '+Math.round(performance.now()-started)+' ms');
    const {targetId}=await call('Target.createTarget',{url:'about:blank'});
    const {sessionId}=await call('Target.attachToTarget',{targetId,flatten:true});
    const nav=await call('Page.navigate',{url:expected},sessionId);
    assert.ok(!nav.errorText,nav.errorText);
    const html=await waitForResult(async()=>{
      const expression="({href:location.href,title:document.title,result:document.getElementById('result')?.textContent,html:/^(PASS|FAIL)$/.test(document.title)?document.documentElement.outerHTML:null})";
      const result=await call('Runtime.evaluate',{expression,returnByValue:true},sessionId);
      if(result.exceptionDetails)throw Error('Could not read the test fixture document');
      return result.result?.value;
    },expected,Math.max(0,Math.min(55000,62000-(performance.now()-started))));
    process.stdout.write(html+'\n');
  }finally{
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
  const inbound=new PassThrough(),outbound=new PassThrough();
  const call=pipe(inbound,outbound);
  outbound.once('data',buf=>{
    const msg=JSON.parse(buf.toString().slice(0,-1));
    const reply=JSON.stringify({id:msg.id,result:{ok:true}})+'\0';
    inbound.write(reply.slice(0,12));inbound.write(reply.slice(12));
  });
  assert.deepEqual(await call('Synthetic.ping'),{ok:true});
  await assert.rejects(call('Synthetic.noReply',{},undefined,1),/Synthetic.noReply did not reply/);
  const pending=call('Synthetic.unfinished');
  inbound.end();
  await assert.rejects(pending,/pipe closed/);
  console.log('PASS: loopback URL, wall-clock pass/fail/timeout, split pipe frames, closed pipe');
}
const action=process.argv[2]==='--self-test'?selfTest():run(process.argv[2],process.argv[3]);
action.catch(e=>{console.error(e);process.exitCode=1;});
