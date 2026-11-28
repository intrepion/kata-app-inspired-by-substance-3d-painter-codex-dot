import {mkdir,copyFile,cp,rm} from 'node:fs/promises';
await rm('dist',{recursive:true,force:true}); await mkdir('dist',{recursive:true});
for(const f of ['index.html','styles.css','favicon.svg','app.json','LICENSE']) await copyFile(f,`dist/${f}`);
await mkdir('dist/src',{recursive:true});
for(const file of ['app.js','model.js'])await copyFile('src/'+file,'dist/src/'+file); console.log('Built static app in dist/');
