import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import vm from 'node:vm';

const code=readFileSync('dist/sw.js','utf8');
const files=JSON.parse(code.match(/const SHELL = (\[.*\]);/)[1]);
assert.ok(files.includes('/index.html'));
assert.ok(files.some(p=>/\/index-.*\.js$/.test(p)));
assert.ok(files.some(p=>/\.css$/.test(p)));
assert.ok(files.every(p=>existsSync('dist'+p)&&!p.endsWith('.map')));
const handlers={}, buckets=new Map([['romp-shell-old',new Map()],['unrelated',new Map()]]);
const key=r=>typeof r==='string'?r:new URL(r.url,'https://romp.test').pathname;
const makeResponse=()=>({ok:true,type:'basic',headers:{get:()=>null},clone(){return this;}});
let online=true,claimed=false;
const caches={
  async open(name){if(!buckets.has(name))buckets.set(name,new Map());const map=buckets.get(name);return{
    async addAll(requests){for(const r of requests)map.set(key(r),makeResponse());},
    async match(r){return map.get(key(r));},
    async put(r,v){map.set(key(r),v);}
  };},async keys(){return [...buckets.keys()];},async delete(name){return buckets.delete(name);}
};
class Request{constructor(path){this.url=new URL(path,'https://romp.test').href;}}
vm.runInNewContext(code,{self:{location:{origin:'https://romp.test'},clients:{async claim(){claimed=true;}},addEventListener(name,handler){handlers[name]=handler;}},URL,Request,caches,fetch:async()=>{if(!online)throw Error('offline');return makeResponse();}});
async function lifecycle(name){let p;handlers[name]({waitUntil(v){p=v;}});await p;}
function fetchEvent(path,options={}){let p;handlers.fetch({request:{url:new URL(path,'https://romp.test').href,method:'GET',mode:'cors',headers:{has:()=>false},...options},respondWith(v){p=v;}});return p;}
await lifecycle('install');await lifecycle('activate');
assert.ok(claimed);assert.ok(!buckets.has('romp-shell-old'));assert.ok(buckets.has('unrelated'));
await fetchEvent('/models/example.task');online=false;
assert.ok(await fetchEvent('/?sim',{mode:'navigate'}));
assert.ok(await fetchEvent(files.find(p=>p.endsWith('.js'))));
assert.ok(await fetchEvent('/models/example.task'));
await assert.rejects(fetchEvent('/models/uncached.task'));
assert.equal(fetchEvent('https://other.test/assets/private'),undefined);
assert.equal(fetchEvent('/assets/upload',{method:'POST'}),undefined);
assert.equal(fetchEvent('/api/data'),undefined);
assert.equal(fetchEvent('/assets/file?token=secret'),undefined);
assert.equal(fetchEvent('/assets/file',{headers:{has:()=>true}}),undefined);
console.log('offline shell, update cleanup, and cache scope ok');
