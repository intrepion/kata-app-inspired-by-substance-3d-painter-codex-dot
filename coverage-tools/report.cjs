const A = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const cp = require('node:child_process');
const ts = require('typescript');
const {createInstrumenter} = require('istanbul-lib-instrument');
const {createCoverageMap} = require('istanbul-lib-coverage');

const roots = ['src/app.ts','src/model.ts','server.mjs','scripts/build.mjs'];
const input = ['package.json','index.html','styles.css','favicon.svg','app.json','LICENSE','tests/model.test.mjs'];
const variable = '__patinaAuthoredCoverage__';
const checkRows = ['corrupt local draft recovers to the ceramic study','hidden layer blocks paint','layer order changes and restores','blank study confirms and replaces','dirty replacement cancellation preserves project','keyboard tool shortcuts select actual tools','brush controls and grain change raster','eraser changes selected paint without flattening','reset view restores default yaw','roughness and metallic controls update','roughness and metallic PNGs decode to selected values',"layer controls honor both limits and preserve the restored layer count","focused controls keep shortcuts from switching the current tool","Save shortcut exports the current editable project","declining a project import keeps the current project","wrong-sized project image is rejected without replacing the project","real UV pointer stroke paints and erases","real sphere pointer stroke resumes after leaving its surface","orbit drag updates yaw while UV drag in orbit mode does not paint","sphere keyboard stamp exits orbit and paints","UV keyboard moves in both axes",'canceling rename keeps the layer labels','keyboard undo restores the prior finish','keyboard redo reapplies the finish','failed autosave preserves the last saved project','oversized project does not replace the surface','failed canvas encoding does not initiate a download','pointer gestures outside the sphere do not paint','a hidden layer blocks a full pointer stroke','unhandled modified keys do not change the tool','missing pixel ratio uses one backing pixel per CSS pixel','late pointer and file events cannot interrupt import','confirmed sample load restores the ceramic study','reload restores saved materials and blank study'];
const legacyRows=["Study renders with three texture layers","Keyboard painting changes texture","Undo restores raster pixels","Redo restores raster pixels","Add layer creates fourth layer","Opacity updates selected layer","Remove layer retains three layers","Metal preset sets material properties","Keyboard orbit changes preview","Keyboard orbit autosaves view","Project export embeds raster layers","Project import restores editable state","PNG map export produces image blob","Invalid import keeps current project","Rename updates the editable layer","Autosave restores the imported project and renamed layer after reload"];
const [mode, first, second, third, fourth] = process.argv.slice(2);
const planned = 'df1870850f50ca72065afff31bb7761f029754cb';
const exact = (x) => JSON.parse(JSON.stringify(x));
const normalize = (x) => x.replace(/\r\n/g,'\n');
const read = (p) => fs.readFileSync(p,'utf8');
const json = (p) => JSON.parse(read(p));
const put = (dir,n,body) => {
  const to=path.join(dir,n);fs.mkdirSync(path.dirname(to),{recursive:true});fs.writeFileSync(to,body);
};
const opts={target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.ESNext,strict:true};
function transpile(source,name){
  const r=ts.transpileModule(source,{compilerOptions:opts,fileName:name,reportDiagnostics:true});
  A.deepEqual(r.diagnostics,[]);return r.outputText;
}
function stage(repo,out){
  // On the exact baseline or a reviewed descendant, validate tool boundary separately.
  const checkout=cp.execFileSync('git',['rev-parse','HEAD'],{cwd:repo,encoding:'utf8'}).trim();
  cp.execFileSync('git',['merge-base','--is-ancestor',planned,checkout],{cwd:repo});
  for(const n of roots.concat(input,['src/app.js','src/model.js','tests/browser.html'])){
    const expected=cp.execFileSync('git',['rev-parse',planned+':'+n],{cwd:repo,encoding:'utf8'}).trim();
    const actual=cp.execFileSync('git',['hash-object','--no-filters',n],{cwd:repo,encoding:'utf8'}).trim();
    A.equal(actual,expected,n+' differs from baseline');
  }
  fs.mkdirSync(out);const maps={};
  for(const n of input) put(out,n,fs.readFileSync(path.join(repo,n)));
  for(const name of roots){
    const src=read(path.join(repo,name));const typed=name.endsWith('.ts');const target=name.replace(/\.ts$/,'.js');
    if(typed) A.equal(normalize(transpile(src,name)),normalize(read(path.join(repo,target))),name+' compiled parity');
    const i=createInstrumenter({esModules:true,parserPlugins:typed?['typescript']:[],coverageVariable:variable,
      coverageGlobalScope:'globalThis',coverageGlobalScopeFunc:false});
    const code=i.instrumentSync(src,name);maps[name]=exact(i.lastFileCoverage());
    put(out,target,typed?transpile(code,name):code);
  }
  const moreModel=read(path.join(__dirname,'model-boundaries.mjs'));
  put(out,'tests/model.test.mjs',read(path.join(repo,'tests/model.test.mjs'))+'\n'+moreModel);
  put(out,'tests/coverage-targeted.html',fs.readFileSync(path.join(__dirname,'targeted.html')));
  const regression=read(path.join(repo,'tests/browser.html'));
  put(out,'tests/coverage-regression.html',addCoverageCapture(regression));
  put(out,'coverage-meta.json',JSON.stringify({checkout,maps}));
  put(out,'preview-boundaries.mjs',read(path.join(__dirname,'preview-boundaries.mjs')));
  // Use only inside a disposable controlled loopback namespace. Separate files per process.
  put(out,'coverage-preload.cjs',String.raw`const fs=require('node:fs');
const dest=process.env.PATINA_COVERAGE_OUT;
if(!dest)throw Error('PATINA_COVERAGE_OUT required');
process.on('exit',()=>fs.writeFileSync(dest,JSON.stringify(globalThis.__patinaAuthoredCoverage__??{})));
process.once('SIGTERM',()=>process.exit(0));
`);
}
function addCoverageCapture(html) {
  const reload="await new Promise(r=>{frame.onload=r;frame.src='../?qa=1&reload=1';});";
  const done="frame.contentWindow.localStorage.removeItem('kata-patina-v1-qa');";
  const finish="document.title=rows.some(x=>x.startsWith('FAIL')||x.startsWith('ERROR'))?'FAIL':'PASS';";
  const once=(code,anchor,replace)=>{
    A.equal(code.split(anchor).length,2,'exact regression capture anchor: '+anchor);
    return code.replace(anchor,replace);
  };
  let staged=once(html,reload,"const beforeReload=structuredClone(w.__patinaAuthoredCoverage__);"+reload);
  staged=once(staged,done,"const afterReload=structuredClone(frame.contentWindow.__patinaAuthoredCoverage__);"
    +"const receipt=document.createElement('pre');receipt.id='coverage-data';receipt.hidden=true;"
    +"const bytes=new TextEncoder().encode(JSON.stringify([beforeReload,afterReload]));"
    +"let raw='';for(let i=0;i<bytes.length;i+=4096)raw+=String.fromCharCode(...bytes.subarray(i,i+4096));"
    +"receipt.textContent=btoa(raw);document.body.append(receipt);"+done);
  const invalidImport="await tick();check('Invalid import keeps current project'";
  const invalidWait="const invalidEnd=performance.now()+6000;"
    +"for(;;){const status=d.getElementById('status').textContent;"
    +"const inert=d.querySelector('main').inert;"
    +"if(status.startsWith('Could not open: Not a Patina Lab project.')&&!inert)break;"
    +"if(performance.now()>=invalidEnd)throw Error('Invalid import did not settle: '+JSON.stringify({status,inert,material:d.getElementById('material-name').textContent}));"
    +"await new Promise(r=>setTimeout(r,25));}";
  staged=once(staged,invalidImport,invalidWait+"check('Invalid import keeps current project'");
  A.ok(staged.includes(finish),'unchanged legacy PASS/FAIL result');
  return staged;
}
function browser(dom,legacy=false){
  const extract=(id) => {
    const hits=[...dom.matchAll(new RegExp('<pre id="'+id+'"(?: hidden(?:="")?)?>([^<]*)</pre>','g'))];
    A.equal(hits.length,1,'rendered record '+id);
    const value=hits[0][1];A.match(value,/^[A-Za-z0-9+/]+={0,2}$/);
    return JSON.parse(Buffer.from(value,'base64').toString('utf8'));
  };
  A.match(dom,/<title>PASS<\/title>/,'browser title did not pass');
  if(legacy) {
    const result=[...dom.matchAll(/<pre id="result">([^<]*)<\/pre>/g)];
    A.equal(result.length,1,'exact legacy DOM result');
    A.deepEqual(result[0][1].split('\n'),[...legacyRows.map(x=>'PASS '+x),'All 16 checks passed.']);
  } else A.deepEqual(extract('coverage-checks'),checkRows);
  const realms=extract('coverage-data');
  A.ok(Array.isArray(realms));
  A.equal(realms.length,2,'one coverage map before and one after reload');
  for(const realm of realms) A.ok(Object.hasOwn(realm,'src/app.ts')&&Object.hasOwn(realm,'src/model.ts'),'each realm must run the app');
  return realms;
}
function zeroHitBranches(seed,aggregate) {
  const compact={};
  for(const name of roots) {
    const source=seed[name], running=aggregate[name];
    A.deepEqual(running.branchMap,source.branchMap,name+' authored branch IDs after merge');
    A.deepEqual(Object.keys(running.b),Object.keys(source.b),name+' authored branch keys after merge');
    compact[name]=[];
    for(const [id,branch] of Object.entries(source.branchMap)) {
      A.equal(running.b[id].length,branch.locations.length,name+' outcome count after merge');
      running.b[id].forEach((hits,i)=>{
        if(hits!==0)return;
        const {start,end}=branch.locations[i];
        compact[name].push([id,i,branch.type,start.line,start.column,end.line,end.column]);
      });
    }
  }
  return compact;
}
function merge(maps,parts) {
  A.deepEqual(Object.keys(maps).sort(),[...roots].sort(),'whole authored inventory');
  const total=createCoverageMap(exact(maps));const seen=new Set();
  for(const part of parts){
    for(const [name,c] of Object.entries(part)){
      A.ok(Object.hasOwn(maps,name),'unexpected root '+name);A.equal(c.path,name);
      for(const k of ['statementMap','branchMap','fnMap'])A.deepEqual(c[k],maps[name][k],name+' '+k);
      for(const k of ['s','b','f']){
        A.deepEqual(Object.keys(c[k]),Object.keys(maps[name][k]));
        for(const [id,v] of Object.entries(c[k])){
          const values=k==='b'?v:[v];
          if(k==='b') A.equal(values.length,maps[name][k][id].length);
          for(const n of values) A.ok(Number.isSafeInteger(n)&&n>=0);
        }
      }
      if(Object.values(c.s).some(n=>n>0))seen.add(name);
      total.addFileCoverage(c);
    }
  }
  A.deepEqual([...seen].sort(),[...roots].sort(),'each authored root must execute');
  return {total:total.getCoverageSummary().toJSON(),files:Object.fromEntries(roots.map(n=>[n,total.fileCoverageFor(n).toSummary().toJSON()])),raw:total.toJSON()};
}
if(mode==='stage')stage(path.resolve(first),path.resolve(second));
else if(mode==='report'){
  const {checkout,maps}=json(path.join(first,'coverage-meta.json'));
  const model=json(path.join(first,'model.json')),server=json(path.join(first,'server.json')),build=json(path.join(first,'build.json'));
  const existing=browser(read(third),true);
  const app=browser(read(second));
  A.ok(Object.hasOwn(server,'server.mjs')&&Object.hasOwn(build,'scripts/build.mjs')&&Object.hasOwn(model,'src/model.ts'));
  const preview=json(path.join(first,'server-defaults.json'));
  A.ok(Object.hasOwn(preview,'server.mjs'));
  const node=[model,server,build,preview];
  const perSuite={targeted:merge(maps,[...node,...app]).total,regression:merge(maps,[...node,...existing]).total};
  const result=merge(maps,[...node,...existing,...app]);
  const zeroHits=zeroHitBranches(maps,result.raw);
  fs.writeFileSync(fourth,JSON.stringify({mode:'report-only',checkout,perSuite,zeroHits,...result},null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({checkout,total:result.total,files:result.files,perSuite,zeroHits}));
}else if(mode==='self-test'){
  if(first) {
    A.ok(second,'staged fixture output required');
    const original=read(first), changed=addCoverageCapture(original);
    A.ok(changed.includes('Undo restores raster pixels')&&changed.includes('Redo restores raster pixels'));
    fs.writeFileSync(second,changed,{flag:'wx'});
  }
  const encode=x=>Buffer.from(JSON.stringify(x)).toString('base64');
  const maps={};const parts=roots.map(n=>{
    const i=createInstrumenter();i.instrumentSync('function f(x){return x?1:0} f(true);',n);const data=exact(i.lastFileCoverage());maps[n]=data;
    const c=exact(data);c.s['0']=1;return {[n]:c};
  });
  A.equal(merge(maps,parts).total.lines.covered,4);
  A.throws(()=>merge(maps,parts.slice(1)),/each authored root/);
  const bad=exact(parts);bad[0][roots[0]].b['0'].push(1);A.throws(()=>merge(maps,bad));
  const realms=[{...parts[0],...parts[1]},{...parts[0],...parts[1]}];
  const dom='<title>PASS</title><pre id="coverage-checks">'+encode(checkRows)+'</pre><pre id="coverage-data">'+encode(realms)+'</pre>';
  A.deepEqual(browser(dom),realms);A.throws(()=>browser(dom.replace(encode(realms),encode(realms.slice(1)))));A.throws(()=>browser(dom.replace('PASS','FAIL')));
  A.throws(()=>browser(dom.replace(encode(checkRows),encode(checkRows.slice(1)))));
  const legacy='<title>PASS</title><pre id="result">'+[...legacyRows.map(x=>'PASS '+x),'All 16 checks passed.'].join('\n')+'</pre><pre id="coverage-data" hidden="">'+encode(realms)+'</pre>';
  A.deepEqual(browser(legacy,true),realms);
  A.throws(()=>browser(legacy.replace('All 16','All 15'),true));
  const left=exact(parts),right=exact(parts);
  left[0][roots[0]].b['0']=[1,0];right[0][roots[0]].b['0']=[0,1];
  A.equal(merge(maps,[...left,...right]).total.branches.covered,2);
  A.equal(merge(maps,[...left,...left]).total.branches.covered,1);
  const missing=zeroHitBranches(maps,merge(maps,left).raw);
  A.equal(missing[roots[0]].length,1);
  A.deepEqual(missing[roots[0]][0].slice(0,3),['0',1,'cond-expr']);
  const changed=exact(merge(maps,left).raw);
  changed[roots[0]].branchMap['0'].type='unexpected';
  A.throws(()=>zeroHitBranches(maps,changed),/authored branch IDs/);
  console.log('PASS: whole-app map merge, runtime roots, malformed counters, DOM and assertion count');
}else throw Error('Use stage REPO NEW_STAGE, report STAGE TARGETED_DOM REGRESSION_DOM OUTPUT, or self-test');
