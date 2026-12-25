import {readFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import test from 'node:test';
import assert from 'node:assert/strict';
import {profile,validate} from './contract.mjs';
import {parseSkill,skillText} from './skills.mjs';
import {connections,toolSession,readTool,protocol} from './tools.mjs';

const bundle=JSON.parse(readFileSync(new URL('catalogue.json',import.meta.url)));
test('profiles select inputs and project Desk membership without changing its source',()=>{
  assert.deepEqual(profile(bundle,'daslides').map(a=>a.id),['daslides']);
  const pair=profile(bundle,'dadesk,dadocs');
  validate(pair);
  assert.deepEqual(pair[1].members,['dadocs']);
  assert.equal(bundle[3].members.length,3);
  for(const request of ['', 'dadesk','dadocs,dadocs','../example','unlisted'])assert.throws(()=>profile(bundle,request));
});
const raw=readFileSync(new URL('skills/plain-language/SKILL.md',import.meta.url),'utf8');
test('portable instruction file round-trips without performing any action',()=>{
  assert.equal(skillText(parseSkill(raw)),raw);
  assert.match(parseSkill(raw+'<i>example</i>').body,/<i>/);
});
for(const [label,value] of Object.entries({
  'duplicate keys':raw.replace('description:','name: example\ndescription:'),
  'file system paths':raw.replace('plain-language','../../folder'),
  'extra authority':raw.replace('description:','allowed-tools: Write\ndescription:'),
  'missing instructions':raw.split('\n\n')[0],
  'oversize input':raw+'Ä'.repeat(17000)
}))test('refuse '+label,()=>assert.throws(()=>parseSkill(value)));
const rpc=(id,method,params)=>({id,method,params,jsonrpc:'2.0'});
const init=rpc(1,'initialize',{protocolVersion:protocol,clientInfo:{name:'reader',version:'1.0.0'},capabilities:{}});
const ready=rpc(undefined,'notifications/initialized');
const call=rpc(3,'tools/call',{name:'read_file_info',arguments:{}});
test('connection requires initialization and rejects substitutions and extra inputs',()=>{
  let count=0;
  const send=toolSession(connections[0],()=>++count);
  assert.ok(send(call).error);
  assert.equal(send(init).result.protocolVersion,protocol);
  assert.ok(send(call).error);
  assert.equal(send(ready),undefined);
  assert.ok(send(rpc(4,'tools/call',{name:'read_file_info',arguments:{path:'other'}})).error);
  assert.ok(send(rpc(5,'tools/call',{name:'list_apps'})).error);
  assert.equal(count,0);
  assert.equal(send(call).result.content[0].text,'1');
});
test('withdrawal refuses tool access and does not return a prior selection',()=>{
  assert.throws(()=>readTool(connections[0],()=>{throw Error('No selection');}));
});
test('a stdio client can list the public catalogue and cannot read user files',()=>{
  const requests=[init,ready,rpc(2,'tools/list'),call,rpc(4,'tools/call',{name:'list_apps',arguments:{}})];
  const r=spawnSync(process.execPath,[fileURLToPath(new URL('catalogue-server.mjs',import.meta.url))],{
    encoding:'utf8',input:requests.map(x=>JSON.stringify(x)).join('\n')+'\n'});
  assert.equal(r.status,0,r.stderr);
  const messages=r.stdout.trim().split('\n').map(x=>JSON.parse(x));
  assert.deepEqual(messages.map(m=>m.id),[1,2,3,4]);
  assert.deepEqual(messages[1].result.tools.map(t=>t.name),['list_apps']);
  assert.equal(messages[2].error.code,-32602);
  const apps=JSON.parse(messages[3].result.content[0].text);
  assert.deepEqual(apps,bundle.map(({id,name,version})=>({id,name,version})));
});
