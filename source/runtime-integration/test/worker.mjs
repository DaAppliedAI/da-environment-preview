import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {join} from 'node:path';
import {createRuntimeClient,openExampleHost} from '../example/built.mjs';
const [mode,root]=process.argv.slice(2);
const host=await openExampleHost(root);const c=createRuntimeClient({gate:host.gate,compatibility:host.compatibility});
const request={action:'da_record_create',object:'da_document_resource',id:'document-1',expectedRevision:0,requestId:'create',values:{title:'Runtime example',body:'Editable work retained.'}};
if(mode==='commit-kill'){await c.invoke(request);process.kill(process.pid,'SIGKILL');}
else if(mode==='seed-stop'){await c.invoke(request);await host.stop();await host.close();}
else if(mode==='verify-stop'){
  const original=await c.recover('create');assert(original);
  await assert.rejects(c.invoke({...request,id:'stopped-record',requestId:'stopped-request'}),e=>e.code==='stopped');
  assert.equal(await c.recover('stopped-request'),null);await host.close();
  const db=new DatabaseSync(join(root,'workspace.sqlite'),{readOnly:true});
  const records=db.prepare('SELECT COUNT(*) AS n FROM da_document_resource').get();
  const receipts=db.prepare('SELECT COUNT(*) AS n FROM da_backend_receipt').get();
  assert.equal(records.n,1);assert.equal(receipts.n,1);db.close();
  console.log(JSON.stringify({mode,actionWrites:0,records:records.n,receipts:receipts.n,originalReceiptId:original.receiptId}));
}else throw Error('Unknown worker mode.');
