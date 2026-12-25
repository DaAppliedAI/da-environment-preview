import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {spawnSync} from 'node:child_process';
import {DatabaseSync} from 'node:sqlite';
import {fileURLToPath} from 'node:url';
import {createRuntimeClient,COMPATIBILITY,SERVICE_TOOLS,openExampleHost} from '../example/built.mjs';
const fresh=()=>mkdtemp(join(tmpdir(),'da-runtime-integration-'));
const request=(requestId='create')=>({action:'da_record_create',object:'da_document_resource',id:'document-1',expectedRevision:0,requestId,values:{title:'Runtime example',body:'Editable work retained.'}});
const client=host=>createRuntimeClient({gate:host.gate,compatibility:host.compatibility});
const refused=code=>error=>error.code===code;

test('rejects incompatible schema before touching a gate',()=>{
  let calls=0;
  for(const field of Object.keys(COMPATIBILITY))assert.throws(()=>createRuntimeClient({gate:async()=>{calls++;},compatibility:{...COMPATIBILITY,[field]:'unsupported'}}),refused('unavailable'));
  assert.equal(calls,0);
});
test('selected-target reviewed schema inventory and live context; malformed context refuses',async()=>{
  const host=await openExampleHost(await fresh());try{
    const result=await client(host).discover();assert.equal(result.workspaceId,host.workspaceId);assert.equal(result.objects.length,6);assert.equal(result.tools.length,6);assert.equal(result.tools.find(t=>t.name==='backend_invoke').inputSchema.additionalProperties,false);
    await host.withdraw();assert.deepEqual((await client(host).discover()).objects,[]);
  }finally{await host.close();}
  const bad=createRuntimeClient({compatibility:COMPATIBILITY,gate:async()=>({availability:'available',result:{workspaceId:'x',objects:[9]}})});await assert.rejects(bad.discover(),refused('uncertain'));
});
test('allowed write, read, query and durable receipt use the real ObjectKernel',async()=>{
  const host=await openExampleHost(await fresh());try{
    const c=client(host),receipt=await c.invoke(request());assert.equal(receipt.state,'committed');assert.equal(receipt.resource.revision,1);
    assert.equal((await c.get('da_document_resource','document-1')).values.body,'Editable work retained.');
    assert.equal((await c.query('da_document_resource',{$top:10})).records.length,1);
    assert.equal((await c.recover('create')).receiptId,receipt.receiptId);
  }finally{await host.close();}
});
test('concurrent same request creates one effect; changed body conflicts',async()=>{
  const host=await openExampleHost(await fresh());try{
    const c=client(host);const [a,b]=await Promise.all([c.invoke(request()),c.invoke(request())]);assert.equal(a.receiptId,b.receiptId);assert.equal([a,b].filter(x=>x.replayed).length,1);assert.equal((await c.list('da_document_resource')).length,1);
    await assert.rejects(c.invoke({...request(),values:{title:'Changed body'}}),refused('conflict'));assert.equal((await c.get('da_document_resource','document-1')).resource.revision,1);
  }finally{await host.close();}
});
test('concurrent stale revisions allow one winner',async()=>{
  const host=await openExampleHost(await fresh());try{
    const c=client(host);await c.invoke(request());const update={...request(),action:'da_record_update',expectedRevision:1};
    const results=await Promise.allSettled([c.invoke({...update,requestId:'a',values:{title:'A'}}),c.invoke({...update,requestId:'b',values:{title:'B'}})]);
    assert.equal(results.filter(x=>x.status==='fulfilled').length,1);assert.equal(results.find(x=>x.status==='rejected').reason.code,'conflict');assert.equal((await c.get(update.object,update.id)).resource.revision,2);
  }finally{await host.close();}
});
test('invalid tool, body, caller identity and unsupported expansion refuse',async()=>{
  const host=await openExampleHost(await fresh());try{
    const c=client(host);await assert.rejects(c.invoke({...request(),actorId:'forged'}),refused('unavailable'));
    await assert.rejects(c.invoke({...request(),values:{title:'Forged',owning_app:'other'}}),refused('denied'));
    const gate={method:'services.call',provider:'dawlad.metadata',service:'metadata',tool:'backend_list',arguments:{object:'da_document_resource'}};
    assert.equal((await host.gate({...gate,actor:'forged'})).availability,'denied');assert.equal((await host.gate({...gate,provider:'other'})).availability,'denied');assert.equal((await host.gate({...gate,tool:'execute_arbitrary'})).availability,'unavailable');
    await assert.rejects(c.query('da_document_resource',{$expand:['other']}),refused('unavailable'));assert.equal((await c.list('da_document_resource')).length,0);
  }finally{await host.close();}
});
test('AbortSignal Stop before dispatch makes zero gate calls and effects',async()=>{
  const host=await openExampleHost(await fresh());try{
    let calls=0;const c=createRuntimeClient({compatibility:COMPATIBILITY,gate:async r=>{calls++;return host.gate(r);}});const stop=new AbortController();stop.abort();
    await assert.rejects(c.invoke(request('abort'),{signal:stop.signal}),refused('stopped'));assert.equal(calls,0);assert.equal(await c.recover('abort'),null);assert.equal((await client(host).list('da_document_resource')).length,0);
  }finally{await host.close();}
});
test('Stop after dispatch reports uncertainty; reconcile before retry',async()=>{
  const host=await openExampleHost(await fresh());try{
    const stop=new AbortController();const c=createRuntimeClient({compatibility:COMPATIBILITY,gate:async r=>{const result=await host.gate(r);if(r.tool==='backend_invoke')stop.abort();return result;}});
    await assert.rejects(c.invoke(request('after'),{signal:stop.signal}),refused('uncertain'));const receipt=await c.recover('after');assert.equal(receipt.state,'committed');assert.equal((await client(host).list('da_document_resource')).length,1);
  }finally{await host.close();}
});
test('withdrawal invalidates a previously shown action, including after reopen',async()=>{
  const root=await fresh();let host=await openExampleHost(root);const c=client(host);await c.discover();await c.invoke(request());await host.withdraw();await assert.rejects(c.invoke({...request('withdrawn'),id:'document-2'}),refused('denied'));await host.close();
  host=await openExampleHost(root);try{assert.deepEqual((await client(host).discover()).objects,[]);await assert.rejects(client(host).invoke({...request('withdrawn-restart'),id:'document-3'}),refused('denied'));}finally{await host.close();}
  const db=new DatabaseSync(join(root,'workspace.sqlite'),{readOnly:true});assert.equal(db.prepare('SELECT COUNT(*) AS n FROM da_document_resource').get().n,1);assert.equal(db.prepare('SELECT COUNT(*) AS n FROM da_backend_receipt').get().n,1);db.close();
});
test('different actor cannot recover original actor receipt; app namespaces stay separate',async()=>{
  const root=await fresh();let host=await openExampleHost(root);await client(host).invoke(request());await host.close();
  host=await openExampleHost(root,{actorId:'different-actor'});assert.equal(await client(host).recover('create'),null);await host.close();
  host=await openExampleHost(root,{appId:'example.other'});try{assert.equal(await client(host).get('da_document_resource','document-1'),null);assert.equal((await client(host).list('da_document_resource')).length,0);}finally{await host.close();}
});
test('process killed after commit: restart reads receipt and replay preserves one effect',async()=>{
  const root=await fresh();const child=spawnSync(process.execPath,[fileURLToPath(new URL('./worker.mjs',import.meta.url)),'commit-kill',root],{encoding:'utf8',timeout:60000});
  assert.equal(child.signal,'SIGKILL',child.stdout+child.stderr);
  const host=await openExampleHost(root);try{const c=client(host),receipt=await c.recover('create');assert(receipt);const replay=await c.invoke(request());assert.equal(replay.receiptId,receipt.receiptId);assert.equal(replay.replayed,true);assert.equal((await c.list('da_document_resource')).length,1);assert.equal((await c.get('da_document_resource','document-1')).resource.revision,1);}finally{await host.close();}
});
test('persisted Stop survives a new process: no new record or receipt',async()=>{
  const root=await fresh();const worker=fileURLToPath(new URL('./worker.mjs',import.meta.url));
  for(const mode of ['seed-stop','verify-stop']){const child=spawnSync(process.execPath,[worker,mode,root],{encoding:'utf8',timeout:60000});assert.equal(child.status,0,child.stdout+child.stderr);}
});

test('update and exact-revision undo preserve the original editable body',async()=>{
  const host=await openExampleHost(await fresh());try{
    const c=client(host);await c.invoke(request());const update=await c.invoke({...request('update'),action:'da_record_update',expectedRevision:1,values:{title:'Updated'}});
    const undo=await c.invoke({...request('undo'),action:'da_record_undo',expectedRevision:2,values:undefined,undoReceiptId:update.receiptId});
    assert.equal(undo.resource.revision,3);assert.equal(undo.record.values.title,'Runtime example');assert.equal(undo.record.values.body,'Editable work retained.');
    await assert.rejects(c.invoke({...request('stale-undo'),action:'da_record_undo',expectedRevision:3,values:undefined,undoReceiptId:update.receiptId}),refused('conflict'));
  }finally{await host.close();}
});
