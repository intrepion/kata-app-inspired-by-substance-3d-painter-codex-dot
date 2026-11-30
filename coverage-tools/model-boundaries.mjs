
test('a stroke crossing the opposite longitude seam takes the short route',()=>{
  const points=strokePoints({u:.02,v:.5},{u:.98,v:.5},2);
  assert.ok(points.length>0&&points.length<15);
  assert.ok(points.every(p=>p.u<.03||p.u>.97));
});
test('blank names are rejected while absent orientation restores a neutral view',()=>{
  assert.throws(()=>validateProject({...good,name:'   '}),/Invalid project name/);
  assert.equal(validateProject({...good,yaw:undefined}).yaw,0);
});
test('Undo on the initial snapshot does not move or share mutable state',()=>{
  const history=new History({label:'Initial'});
  const value=history.undo();value.label='Edited outside history';
  assert.equal(history.index,0);
  assert.deepEqual(history.undo(),{label:'Initial'});
});
