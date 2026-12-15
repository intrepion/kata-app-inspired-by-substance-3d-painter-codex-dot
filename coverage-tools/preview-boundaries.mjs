import assert from 'node:assert/strict';
import {once} from 'node:events';
import {Server} from 'node:http';

const listen=Server.prototype.listen;
let requested;
Server.prototype.listen=function(port,host,callback){
  requested=[port,host];
  return listen.call(this,0,'127.0.0.1',callback);
};
try{
  for(const [mode,port] of [['defaults',4187],['environment',0]]){
    if(mode==='defaults'){delete process.env.PORT;delete process.env.HOST;}
    else{process.env.PORT='0';process.env.HOST='127.0.0.1';}
    const {server}=await import('./server.mjs?case='+mode);
    try{
      if(!server.listening)await once(server,'listening',{signal:AbortSignal.timeout(3000)});
      assert.deepEqual(requested,[port,'127.0.0.1']);
      const origin='http://127.0.0.1:'+server.address().port;
      for(const [route,status] of [['/',200],['/.private-fixture',404]]){
        const response=await fetch(origin+route,{signal:AbortSignal.timeout(4000)});
        assert.equal(response.status,status);
        await response.arrayBuffer();
      }
    }finally{
      await new Promise((resolve,reject)=>server.close(error=>error?reject(error):resolve()));
    }
  }
}finally{Server.prototype.listen=listen;}
