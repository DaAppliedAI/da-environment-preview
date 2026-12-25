import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile,mkdtemp} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {tmpdir} from 'node:os';
import {COMPATIBILITY,openExampleHost} from '../example/built.mjs';
const root=process.env.DA_RUNTIME_BUILD?resolve(process.env.DA_RUNTIME_BUILD):resolve(dirname(fileURLToPath(import.meta.url)),'..');
test('one pinned target identity across API, types, schema, example, deploy and docs',async()=>{
  const target=JSON.parse(await readFile(join(root,'target.json'),'utf8'));assert.deepEqual(COMPATIBILITY,target.identity);
  for(const [file,key]of [['schemas/service-tools.json','compatibility'],['CAPABILITIES.json','compatibility'],['dist/source-pins.json','identity'],['build.json','identity']])assert.deepEqual(JSON.parse(await readFile(join(root,file),'utf8'))[key],COMPATIBILITY);
  const types=await readFile(join(root,'dist/index.d.ts'),'utf8');assert(types.includes("source:'"+COMPATIBILITY.source+"'"));assert(!types.includes('{{'));assert(types.includes(COMPATIBILITY.candidateSha256));
  for(const file of ['README.md','API.md','NATIVE-WIRING.md','TARGET.md']){const text=await readFile(join(root,file),'utf8');assert(text.includes(COMPATIBILITY.source));assert(text.includes(COMPATIBILITY.candidateSha256));assert(!text.includes('{{'));}
  const host=await openExampleHost(await mkdtemp(join(tmpdir(),'runtime-target-')));try{assert.deepEqual(host.compatibility,COMPATIBILITY);const caps=JSON.parse(await readFile(join(root,'CAPABILITIES.json'),'utf8'));for(const text of [caps.discovery.developerInventory,caps.transport.portable,caps.storage]){assert(!text.includes('actual r7'));assert(text.includes(COMPATIBILITY.source));}assert(caps.historicalProvenance.includes('product-96401fd0-r7'));}finally{await host.close();}
});
