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
const checkRows = ['hidden layer blocks paint','layer order changes and restores','blank study confirms and replaces','dirty replacement cancellation preserves project','keyboard tool shortcuts select actual tools','brush controls and grain change raster','eraser changes selected paint without flattening','reset view restores default yaw','roughness and metallic controls update','roughness and metallic PNGs decode to selected values','reload restores saved materials and blank study'];
const [mode, first, second, third] = process.argv.slice(2);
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
  for(const n of roots.concat(input,['src/app.js','src/model.js'])){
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
  put(out,'tests/coverage-targeted.html',fs.readFileSync(path.join(__dirname,'targeted.html')));
  put(out,'coverage-meta.json',JSON.stringify({checkout,maps}));
  // Use only inside a disposable controlled loopback namespace. Separate files per process.
  put(out,'coverage-preload.cjs',String.raw`const fs=require('node:fs');
const dest=process.env.PATINA_COVERAGE_OUT;
if(!dest)throw Error('PATINA_COVERAGE_OUT required');
process.on('exit',()=>fs.writeFileSync(dest,JSON.stringify(globalThis.__patinaAuthoredCoverage__??{})));
process.once('SIGTERM',()=>process.exit(0));
`);
}
function browser(dom){
  const extract=(id) => {
    const hits=[...dom.matchAll(new RegExp('<pre id="'+id+'"(?: hidden(?:="")?)?>([^<]*)</pre>','g'))];
    A.equal(hits.length,1,'rendered record '+id);
    const value=hits[0][1];A.match(value,/^[A-Za-z0-9+/]+={0,2}$/);
    return JSON.parse(Buffer.from(value,'base64').toString('utf8'));
  };
  A.match(dom,/<title>PASS<\/title>/,'browser title did not pass');
  A.deepEqual(extract('coverage-checks'),checkRows);
  const realms=extract('coverage-data');
  A.ok(Array.isArray(realms));
  A.equal(realms.length,2,'one coverage map before and one after reload');
  for(const realm of realms) A.ok(Object.hasOwn(realm,'src/app.ts')&&Object.hasOwn(realm,'src/model.ts'),'each realm must run the app');
  return realms;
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
  const app=browser(read(second));
  A.ok(Object.hasOwn(server,'server.mjs')&&Object.hasOwn(build,'scripts/build.mjs')&&Object.hasOwn(model,'src/model.ts'));
  const result=merge(maps,[model,server,build,...app]);
  fs.writeFileSync(third,JSON.stringify({mode:'report-only',checkout,...result},null,2)+'\n',{flag:'wx'});
  console.log(JSON.stringify({checkout,total:result.total,files:result.files}));
}else if(mode==='self-test'){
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
  console.log('PASS: whole-app map merge, runtime roots, malformed counters, DOM and assertion count');
}else throw Error('Use stage REPO NEW_STAGE, report STAGE DOM OUTPUT, or self-test');
