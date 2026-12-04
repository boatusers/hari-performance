import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { runInNewContext } from 'node:vm';
const source=await readFile(new URL('../public/sw.js',import.meta.url),'utf8');

function fakeWorker(){
  const handlers={},deleted=[],saved=new Set(),cache={
    addAll:files=>{files.forEach(f=>saved.add(f));return Promise.resolve();},
    match:path=>saved.has(path)?Promise.resolve(new Response('offline shell')):Promise.resolve(null),
  };
  runInNewContext(source,{
    self:{location:{origin:'https://hari.test'},addEventListener:(name,fn)=>handlers[name]=fn,
      skipWaiting:async()=>{},clients:{claim:async()=>{}}},
    caches:{open:async()=>cache,keys:async()=>['hari-performance-v1','another-app','hari-performance-v2'],
      delete:async k=>deleted.push(k)},
    URL,Response,Set,fetch:async()=>{throw Error('offline')},
  });
  return {handlers,deleted,saved};
}
test('legacy offline shell upgrades without removing other applications’ caches',async()=>{
  const {handlers,deleted,saved}=fakeWorker();let pending;
  handlers.install({waitUntil:p=>pending=p});await pending;
  assert.ok(saved.has('/legacy-tools.js'));assert.ok(!saved.has('/studio.html'));
  handlers.activate({waitUntil:p=>pending=p});await pending;
  assert.deepEqual(deleted,['hari-performance-v1']);
});
test('only the allowlisted local GET assets fall back to the static shell',async()=>{
  const {handlers}=fakeWorker();let pending;
  handlers.install({waitUntil:p=>pending=p});await pending;
  const call=(url,method='GET')=>{let response;handlers.fetch({request:{url,method},respondWith:p=>response=p});return response};
  assert.equal(await (await call('https://hari.test/alumnos.html')).text(),'offline shell');
  assert.equal(call('https://hari.test/studio.html'),undefined);
  assert.equal(call('https://example.test/'),undefined);
  assert.equal(call('https://hari.test/','POST'),undefined);
});
