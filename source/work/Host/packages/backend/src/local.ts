import {mkdir,writeFile,readFile,copyFile,cp,stat,open,link,unlink} from 'node:fs/promises';
import {resolve} from 'node:path';
import {createHash,randomUUID} from 'node:crypto';
import {z} from 'zod';
import {ObjectKernel, createStandaloneStack, AppPlugin} from '@objectstack/runtime';
import {SysRecordShare} from '@objectstack/plugin-sharing';
import type {IObjectQLEngine} from '@objectstack/spec/contracts';
import {stack, objects, receiptObject,workspaceObject} from './metadata.ts';
import {BackendRefusal} from './client.ts';
import type {BackendClient,BackendRecord,ActionRequest,ActionReceipt} from './client.ts';
import {parseBackendQuery,nativeRecordPredicate} from './query.ts';
import type {AttachmentPut} from './files.ts';
import {referenceOwner} from './reference-owner.ts';

export interface HostBinding {workspaceId:string;appId:string;actorId:string;allowedObjects:readonly string[];}
const canonical = (v:unknown):string => v===null||typeof v!=='object'?JSON.stringify(v):Array.isArray(v)?`[${v.map(canonical).join(',')}]`:`{${Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>`${JSON.stringify(k)}:${canonical(x)}`).join(',')}}`;
const hash=(v:unknown)=>createHash('sha256').update(canonical(v)).digest('hex');
const identifier=z.string().min(1).max(200);
const actionSchema=z.strictObject({action:z.enum(['da_record_create','da_record_update','da_record_undo']),object:identifier,id:identifier,expectedRevision:z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER-1),requestId:identifier,values:z.record(z.string(),z.unknown()).optional(),undoReceiptId:identifier.optional()});

/** Privileged host composition only. Never expose this constructor or the engine to app code. */
export async function openLocalBackend(dataRoot:string) {
  await mkdir(dataRoot,{recursive:true,mode:0o700});
  const composition=await createStandaloneStack({databaseDriver:'sqlite',databaseUrl:`file:${resolve(dataRoot,'workspace.sqlite')}`,projectRoot:resolve(dataRoot),dev:true,skipSeedData:true,armLifecycleSweep:false});
  const kernel=new ObjectKernel();
  for(const plugin of composition.plugins) await kernel.use(plugin);
  await kernel.use(new AppPlugin({...stack,objects:[...objects,receiptObject,workspaceObject,SysRecordShare]}));
  await kernel.bootstrap();
  const engine=kernel.getService<IObjectQLEngine>('data');
  const identity=await engine.findOne(workspaceObject.name,{where:{id:'native-workspace'}});
  let workspaceId:string;
  if(identity)workspaceId=identifier.parse(identity.workspace_id);
  else{
    // Preserve private pre-identity candidates' references. Their literal ID is
    // legacy only; every fresh workspace receives a distinct durable UUID.
    let legacy=false;for(const object of objects)if(await engine.findOne(object.name,{where:{workspace_id:'local-workspace'}})){legacy=true;break;}
    workspaceId=legacy?'local-workspace':randomUUID();
    await engine.insert(workspaceObject.name,{id:'native-workspace',workspace_id:workspaceId},{context:{isSystem:true}});
  }
  // One queue per managed workspace makes Stop/CAS/duplicate decisions serial before SQLite transactions.
  let tail:Promise<unknown>=Promise.resolve();
  let closed=false;
  const nativeFileRequests=new WeakSet<object>();
  function serial<T>(work:()=>Promise<T>):Promise<T>{const next=tail.then(work,work);tail=next.catch(()=>{});return next;}
  // Add ObjectStack's ownership anchor from the already authoritative native
  // app field. This changes no resource identity, content or content revision.
  await engine.transaction(async context=>{
    for(const object of objects){
      while(true){
        const rows=await engine.find(object.name,{where:{workspace_id:workspaceId,owner_id:{$empty:true}},limit:100},{context});
        if(!rows.length)break;
        for(const row of rows){if(typeof row.owning_app!=='string'||!row.owning_app)throw new BackendRefusal('denied','A legacy record has no native owner.');await engine.update(object.name,{id:row.id,owner_id:row.owning_app},{context});}
      }
    }
  },{isSystem:true},{require:true});
  const references=referenceOwner(engine,hash,serial,()=>closed);
  function bind(binding:HostBinding):BackendClient {
    const guard=(object:string,signal?:AbortSignal)=>{
      if(closed)throw new BackendRefusal('disconnected','Backend is stopped; reopen its retained workspace.');
      if(signal?.aborted)throw new BackendRefusal('stopped','Stopped before dispatch; read the original receipt before retry.');
      if(!binding.allowedObjects.includes(object)||!objects.some(o=>o.name===object))throw new BackendRefusal('denied','Object is outside the current app grant.');
    };
    const scopeKey=hash(binding);
    const where=(id?:string)=>({workspace_id:binding.workspaceId,owning_app:binding.appId,...(id?{resource_id:id}:{})});
    const record=(object:string,row:Record<string,any>):BackendRecord=>({resource:{workspaceId:binding.workspaceId,owningApp:binding.appId,object,id:row.resource_id,revision:row.content_revision},values:{...row,id:row.resource_id}});
    const key=(requestId:string)=>hash({workspace:binding.workspaceId,app:binding.appId,actor:binding.actorId,requestId});
    const findReceipt=async(requestId:string,context?:any)=>engine.findOne(receiptObject.name,{where:{request_key:key(requestId)}},{context});
    return {
      async query(object,params={},options){
        guard(object,options?.signal);
        const parsed=parseBackendQuery(object,params);const {count,object:ignored,...query}=parsed;
        const limit=query.limit??100,offset=query.offset??0;
        const predicate={$and:[where(),...(query.where?[nativeRecordPredicate(query.where)]:[])]};
        const fields=query.fields?.map(field=>field==='id'?'resource_id':field);
        const rows=await engine.find(object,{...query,where:predicate as any,limit,offset,orderBy:query.orderBy?.map(sort=>({...sort,field:sort.field==='id'?'resource_id':sort.field})),...(fields?{fields:[...new Set([...fields,'id','resource_id','content_revision'])]}:{})});
        const total=count===false?undefined:await engine.count(object,{where:predicate as any,...(query.search?{search:query.search}:{})});
        guard(object,options?.signal);
        const records=rows.map(row=>{const item=record(object,row);if(params.$select)item.values=Object.fromEntries(['id',...params.$select].map(field=>[field,item.values[field]]));return item;});
        return {records,...(total===undefined?{}:{total}),hasMore:total===undefined?rows.length===limit:offset+rows.length<total};
      },
      async list(object,options){guard(object,options?.signal);const rows=await engine.find(object,{where:where(),limit:100});guard(object,options?.signal);return rows.map(row=>record(object,row));},
      async get(object,id,options){guard(object,options?.signal);const row=await engine.findOne(object,{where:where(id)});guard(object,options?.signal);return row?record(object,row):null;},
      async receipt(requestId){if(closed)throw new BackendRefusal('disconnected','Backend is stopped.');const row=await findReceipt(requestId);if(row)guard(row.payload.resource.object);return row?.payload??null;},
      async invoke(request,options){
        const nativeFileRequest=nativeFileRequests.has(request);
        const parsed=actionSchema.safeParse(request);
        if(!parsed.success)throw new BackendRefusal('unavailable','Invalid action request; supply a declared action, bounded ids and nonnegative expectedRevision.');
        request=parsed.data;
        if(request.values&&Object.keys(request.values).some(k=>['id','resource_id','workspace_id','owning_app','owner_id','content_revision'].includes(k)))throw new BackendRefusal('denied','Identity, namespace and revision are owned by the host.');
        if(JSON.stringify(request).length>2_000_000)throw new BackendRefusal('unavailable','Action exceeds the 2 MB bound.');
        guard(request.object,options?.signal);
        if(request.object==='da_attachment'&&!nativeFileRequest)throw new BackendRefusal('denied','Use the attachment byte port; a digest alone grants no file access.');
        return serial(async()=>engine.transaction(async context=>{
          const bodyHash=hash(request);const prior=await findReceipt(request.requestId,context);
          if(prior){if(prior.body_hash!==bodyHash)throw new BackendRefusal('conflict','Request identity was already used with different input.');return {...prior.payload,replayed:true};}
          guard(request.object,options?.signal);
          const current=await engine.findOne(request.object,{where:where(request.id)},{context});
          const revision=current?.content_revision??0;
          if(revision!==request.expectedRevision)throw new BackendRefusal('conflict',`Expected revision ${request.expectedRevision}; current revision is ${revision}.`);
          if(request.action==='da_record_create'&&current)throw new BackendRefusal('conflict','Record already exists.');
          if(request.action!=='da_record_create'&&!current)throw new BackendRefusal('unavailable','Record is absent in this app scope.');
          if(request.object==='da_attachment'){
            const document=await engine.findOne('da_document_resource',{where:where(String(request.values?.document_id))},{context});
            if(!document)throw new BackendRefusal('denied','The parent document is not in this app scope.');
            if(document.content_revision!==request.values?.document_revision)throw new BackendRefusal('conflict','Parent document revision changed before attachment commit.');
          }
          let patch=request.values;
          if(request.action==='da_record_undo'){
            const original=await engine.findOne(receiptObject.name,{where:{id:request.undoReceiptId??'',scope_key:scopeKey}},{context});
            if(!original||!original.before)throw new BackendRefusal('unavailable','Undo requires an update receipt in the current actor/app scope.');
            const resource=original.payload.resource;
            if(resource.object!==request.object||resource.id!==request.id||resource.revision!==revision)throw new BackendRefusal('conflict','Undo cannot overwrite a newer revision or another resource.');
            patch=original.before;
          }
          const values={...(request.action==='da_record_undo'?{}:(current??{})),...patch,id:hash([binding.workspaceId,binding.appId,request.object,request.id]),resource_id:request.id,...where(),owner_id:binding.appId,content_revision:revision+1};
          guard(request.object,options?.signal);
          if(current)await engine.update(request.object,values,{context});else await engine.insert(request.object,values,{context});
          const saved=await engine.findOne(request.object,{where:where(request.id)},{context});
          if(!saved)throw new BackendRefusal('uncertain','Write readback is missing; inspect the receipt.');
          const receipt:ActionReceipt={receiptId:key(request.requestId),requestId:request.requestId,state:'committed',resource:record(request.object,saved).resource,record:record(request.object,saved),replayed:false};
          await engine.insert(receiptObject.name,{id:key(request.requestId),request_key:key(request.requestId),scope_key:scopeKey,body_hash:bodyHash,payload:receipt,...(current?{before:current}:{})},{context});
          return receipt;
        // Only this privileged native adapter supplies system fields. The public schema
        // refuses context/authority keys and user values cannot override identity.
        },{isSystem:true},{require:true}));
      },
    };
  }
  /** Immutable bytes are only published after a complete fsync. */
  async function putBlob(bytes:Uint8Array){return serial(async()=>{
      if(closed)throw new BackendRefusal('disconnected','Backend is stopped.');
      if(bytes.length>16_000_000)throw new BackendRefusal('unavailable','Attachment exceeds 16 MB.');
      const sha256=createHash('sha256').update(bytes).digest('hex');
      const directory=resolve(dataRoot,'blobs');await mkdir(directory,{recursive:true,mode:0o700});
      const path=resolve(directory,sha256);
      const temporary=resolve(directory,`.pending-${randomUUID()}`);const file=await open(temporary,'wx',0o600);
      try{await file.writeFile(bytes);await file.sync();}finally{await file.close();}
      try{await link(temporary,path);}catch(e){if((e as NodeJS.ErrnoException).code!=='EEXIST')throw e;}finally{await unlink(temporary);}
      const readback=await readFile(path);if(createHash('sha256').update(readback).digest('hex')!==sha256)throw new BackendRefusal('uncertain','Attachment readback differs.');
      return {sha256,byteLength:bytes.length};
  });}
  async function readBlob(sha256:string){
      if(!/^[a-f0-9]{64}$/.test(sha256))throw new BackendRefusal('denied','Invalid blob identity.');
      const bytes=await readFile(resolve(dataRoot,'blobs',sha256));
      if(createHash('sha256').update(bytes).digest('hex')!==sha256)throw new BackendRefusal('uncertain','Attachment digest differs.');return bytes;
  }
  return {
    bind,putBlob,readBlob,workspaceId,references,
    async getReferencedFile(binding:HostBinding,resource:import('./client.ts').ResourceRef,options?:{signal?:AbortSignal}){
      if(resource.object!=='da_attachment')throw new BackendRefusal('denied','Choose a referenced attachment.');
      const record=await references.get(binding,resource,options),bytes=await readBlob(String(record.values.sha256));
      await references.check(binding,resource,options);return {record,bytes};
    },
    async putAttachment(binding:HostBinding,input:AttachmentPut,options?:{signal?:AbortSignal}){
      if(input.bytes.length>512000)throw new BackendRefusal('unavailable','Attachment exceeds512000 bytes for the native byte port.');
      const client=bind(binding);const document=await client.get('da_document_resource',input.documentId,options);
      if(!document)throw new BackendRefusal('denied','Parent document is outside the current app grant.');
      const blob=await putBlob(input.bytes);
      const request:ActionRequest={action:'da_record_create',object:'da_attachment',id:input.id,expectedRevision:0,requestId:input.requestId,values:{title:input.title,document_id:input.documentId,document_revision:input.expectedDocumentRevision,sha256:blob.sha256,byte_length:blob.byteLength,media_type:input.mediaType}};
      nativeFileRequests.add(request);return client.invoke(request,options);
    },
    async getAttachment(binding:HostBinding,id:string,options?:{signal?:AbortSignal}){
      const client=bind(binding);const attachment=await client.get('da_attachment',id,options);
      if(!attachment)throw new BackendRefusal('denied','Attachment is outside the current app scope.');
      if(!await client.get('da_document_resource',String(attachment.values.document_id),options))throw new BackendRefusal('denied','Parent document is unavailable in this app scope.');
      return {record:attachment,bytes:await readBlob(String(attachment.values.sha256))};
    },
    /** Quiescent backup: stop this candidate before copying; it can then be reopened from the public composition. */
    async closeAndBackup(destination:string){return serial(async()=>{
      try{await stat(destination);throw new BackendRefusal('conflict','Backup destination must be new.');}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
      closed=true;await kernel.shutdown();await mkdir(destination,{mode:0o700,recursive:true});
      await copyFile(resolve(dataRoot,'workspace.sqlite'),resolve(destination,'workspace.sqlite'));
      try{await cp(resolve(dataRoot,'blobs'),resolve(destination,'blobs'),{recursive:true,errorOnExist:true,force:false});}catch(e){if((e as NodeJS.ErrnoException).code!=='ENOENT')throw e;}
      await writeFile(resolve(destination,'backup.json'),JSON.stringify({format:'dawlad.backend.backup.v1',upstream:'18.6.0',contract:'0.1.0',mode:'quiescent-local',createdAt:Date.now()}),{mode:0o600});
      return {destination,format:'dawlad.backend.backup.v1'};
    });},
    close:()=>serial(async()=>{closed=true;await kernel.shutdown();}),
  };
}
