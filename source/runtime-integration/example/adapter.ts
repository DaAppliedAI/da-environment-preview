import {readFile,writeFile,rename} from 'node:fs/promises';
import {resolve} from 'node:path';
import Ajv from 'ajv';
import {openLocalBackend} from '../../work/Host/packages/backend/src/local.ts';
import {objects} from '../../work/Host/packages/backend/src/metadata.ts';
import {BackendRefusal} from '../../work/Host/packages/backend/src/client.ts';
import {COMPATIBILITY,SERVICE_TOOLS} from '../src/index.ts';

/** Privileged disposable example host; do not ship this constructor to an untrusted renderer. */
export async function openExampleHost(root:string,{appId='example.runtime',actorId='synthetic-owner'}={}) {
  const [major,minor]=process.versions.node.split('.').map(Number);if(major!==24||minor<23)throw Error('Node >=24.23.0 <25 required; Mac kit Node 24.18.1 is unqualified.');
  const backend=await openLocalBackend(root);
  const statePath=resolve(root,'example-policy.json');
  let policy:{version:1;stopped:boolean;allowed:string[]};
  try{policy=JSON.parse(await readFile(statePath,'utf8'));if(policy.version!==1||typeof policy.stopped!=='boolean'||!Array.isArray(policy.allowed)||!policy.allowed.every(x=>typeof x==='string'&&objects.some(o=>o.name===x)))throw Error('Invalid retained example policy.');}
  catch(error){if((error as NodeJS.ErrnoException).code!=='ENOENT'){await backend.close();throw error;}policy={version:1,stopped:false,allowed:objects.map(o=>o.name)};}
  const controller=new AbortController();if(policy.stopped)controller.abort();
  const allowed=[...policy.allowed];
  const binding={workspaceId:backend.workspaceId,appId,actorId,allowedObjects:allowed};
  const client=backend.bind(binding);
  const ajv=new Ajv({strict:false});
  const validators=new Map(SERVICE_TOOLS.map(t=>[t.name,ajv.compile(t.inputSchema)]));
  let closed=false;
  const savePolicy=async()=>{const pending=statePath+'.pending';await writeFile(pending,JSON.stringify(policy,null,2)+'\n',{mode:0o600});await rename(pending,statePath);};
  await savePolicy();
  return {
    compatibility:COMPATIBILITY,
    /** The gate rechecks current policy; app/actor are closure-owned and cannot be supplied by a call. */
    async gate(request:any){
      try{
        if(closed)throw new BackendRefusal('disconnected','Example host is closed.');
        if(!request||Object.keys(request).some(k=>!['method','provider','service','tool','arguments'].includes(k))||request.method!=='services.call'||request.provider!=='dawlad.metadata'||request.service!=='metadata')throw new BackendRefusal('denied','Only the declared metadata gate is supported.');
        const validate=validators.get(request.tool);if(!validate||!validate(request.arguments))throw new BackendRefusal('unavailable','Tool or input is outside the declared schema.');
        let result;
        switch(request.tool){
          case 'backend_references_context':result={workspaceId:backend.workspaceId,objects:[...allowed]};break;
          case 'backend_query':result=await client.query!(request.arguments.object,request.arguments.params,{signal:controller.signal});break;
          case 'backend_list':result=await client.list(request.arguments.object,{signal:controller.signal});break;
          case 'backend_get':result=await client.get(request.arguments.object,request.arguments.id,{signal:controller.signal});break;
          case 'backend_invoke':result=await client.invoke(request.arguments.request,{signal:controller.signal});break;
          case 'backend_receipt':result=await client.receipt(request.arguments.requestId);break;
        }
        return {availability:'available',result};
      }catch(error){if(error instanceof BackendRefusal)return {availability:error.code,message:error.message};throw error;}
    },
    /** Monotonic for this fixture. No resume API: Stop survives a new process. Reads of receipts remain possible. */
    async stop(){policy.stopped=true;controller.abort();await savePolicy();},
    async withdraw(){allowed.splice(0);policy.allowed=[];await savePolicy();},
    workspaceId:backend.workspaceId,
    async close(){closed=true;await backend.close();},
  };
}
