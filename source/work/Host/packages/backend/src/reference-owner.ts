import {SharingService} from '@objectstack/plugin-sharing';
import type {IObjectQLEngine} from '@objectstack/spec/contracts';
import {BackendRefusal} from './client.ts';
import type {ResourceRef} from './client.ts';
import type {HostBinding} from './local.ts';
import {objects,receiptObject} from './metadata.ts';
import {ReferenceChangeSchema,ReferenceEditorSchema} from './references.ts';
import {ResourceRefSchema} from './schemas.ts';
import {createHash} from 'node:crypto';
type Options={signal?:AbortSignal};
/** Privileged composition over the same ObjectStack engine and request ledger.
 * Native apps are the principals in this local, single-workspace adapter. They
 * are not enterprise users, and frame arguments cannot supply their identity. */
export function referenceOwner(engine:IObjectQLEngine,hash:(v:unknown)=>string,serial:<T>(f:()=>Promise<T>)=>Promise<T>,isClosed:()=>boolean){
 const hashes=new Map<string,string>();
 const textOf=(resource:ResourceRef,row:any)=>typeof row.body==='string'?row.body:JSON.stringify(Object.fromEntries(Object.keys(objects.find(o=>o.name===resource.object)!.fields).filter(k=>!['workspace_id','owning_app','owner_id','content_revision','resource_id'].includes(k)).sort().map(k=>[k,row[k]])));
 const rememberHash=(resource:ResourceRef,body:string)=>{
  const value=createHash('sha256').update(body).digest('hex'),key=hash(resource);hashes.delete(key);hashes.set(key,value);
  if(hashes.size>128)hashes.delete(hashes.keys().next().value!);return value;
 };
 const sharing=(tx?:any)=>new SharingService({tenancy:()=>({posture:'single'}),engine:{
  getSchema:object=>objects.find(o=>o.name===object),
  find:(object,query)=>engine.find(object,query,{context:tx??query?.context}),
  findOne:(object,query)=>engine.findOne(object,query,{context:tx??query?.context}),
  insert:(object,data,options)=>engine.insert(object,data,{...options,...(tx?{context:tx}:{})}),
  update:(object,idOrData,dataOrOptions,options)=>typeof idOrData==='string'?engine.update(object,{...dataOrOptions,id:idOrData},{...options,...(tx?{context:tx}:{})}):engine.update(object,idOrData,{...dataOrOptions,...(tx?{context:tx}:{})}),
  delete:(object,options)=>engine.delete(object,{...options,...(tx?{context:tx}:{})}),
 }});
 const guard=(binding:HostBinding,object:string,options?:Options)=>{
  if(isClosed())throw new BackendRefusal('disconnected','Backend is stopped.');
  if(options?.signal?.aborted)throw new BackendRefusal('stopped','Stopped before the reference operation.');
  if(!binding.allowedObjects.includes(object)||!objects.some(o=>o.name===object))throw new BackendRefusal('denied','Reference object is outside the current app grant.');
 };
 const filter=async(binding:HostBinding,object:string,tx?:any)=>{
  const value=await sharing(tx).buildReadFilter(object,{userId:binding.appId,tenantId:binding.workspaceId});
  if(!value)throw new BackendRefusal('denied','An enforcing owner/share filter is required.');return value;
 };
 const read=async(binding:HostBinding,input:ResourceRef,options?:Options,tx?:any,metadataOnly:boolean|'editor'=false)=>{
  const ref=ResourceRefSchema.parse(input);guard(binding,ref.object,options);
  if(ref.workspaceId!==binding.workspaceId)throw new BackendRefusal('denied','Reference belongs to another workspace.');
  const row=await engine.findOne(ref.object,{where:{$and:[{workspace_id:binding.workspaceId,owning_app:ref.owningApp,resource_id:ref.id},await filter(binding,ref.object,tx)]},...(metadataOnly?{fields:['id','resource_id','content_revision',...(metadataOnly==='editor'?['document_reference']:[]),...(ref.object==='da_attachment'?['document_id','document_revision','sha256']:[])]}:{})},{context:tx});
  guard(binding,ref.object,options);
  if(!row)throw new BackendRefusal('denied','Reference is absent or no longer shared with this app.');
  if(row.content_revision!==ref.revision)throw new BackendRefusal('conflict','Reference revision changed. Choose the current revision.');
  if(ref.object==='da_attachment')await read(binding,{...ref,object:'da_document_resource',id:row.document_id,revision:row.document_revision},options,tx,true);
  return row;
 };
 const requestKey=(binding:HostBinding,requestId:string)=>hash({kind:'reference-change/1',workspace:binding.workspaceId,app:binding.appId,actor:binding.actorId,requestId});
 return {
  async query(binding:HostBinding,object:string,offset=0,options?:Options){
   guard(binding,object,options);if(!Number.isSafeInteger(offset)||offset<0)throw new BackendRefusal('unavailable','Invalid reference page.');
   return serial(async()=>engine.transaction(async tx=>{
    const rows=await engine.find(object,{where:{$and:[{workspace_id:binding.workspaceId},await filter(binding,object,tx)]},fields:['id','resource_id','owning_app','content_revision','title',...(object==='da_attachment'?['document_id','document_revision']:[])],orderBy:[{field:'id',order:'asc'}],offset,limit:100},{context:tx});
    const records=[];
    for(const row of rows){
     if(object==='da_attachment')try{await read(binding,{workspaceId:binding.workspaceId,owningApp:row.owning_app,object:'da_document_resource',id:row.document_id,revision:row.document_revision},options,tx,true)}catch(error){if(error instanceof BackendRefusal&&['denied','conflict'].includes(error.code))continue;throw error;}
     records.push({resource:{workspaceId:binding.workspaceId,owningApp:row.owning_app,object,id:row.resource_id,revision:row.content_revision},title:String(row.title)});
    }
    guard(binding,object,options);return {records,nextOffset:rows.length===100?offset+rows.length:null};
   },{isSystem:true,tenantId:binding.workspaceId},{require:true}));
  },
  async get(binding:HostBinding,resource:ResourceRef,options?:Options){return serial(()=>engine.transaction(async tx=>{const row=await read(binding,resource,options,tx);return {resource,values:{...row,id:row.resource_id} as Record<string,unknown>};},{isSystem:true,tenantId:binding.workspaceId},{require:true}));},
  async editor(binding:HostBinding,resource:ResourceRef,options?:Options){return serial(()=>engine.transaction(async tx=>{
   if(resource.object!=='da_document_resource')throw new BackendRefusal('unavailable','This record has no declared original editor.');
   const row=await read(binding,resource,options,tx,'editor'),parsed=ReferenceEditorSchema.safeParse(row.document_reference);
   if(!parsed.success)throw new BackendRefusal('unavailable','The owning app has not linked an original editor for this record.');
   return {resource,editor:parsed.data};
  },{isSystem:true,tenantId:binding.workspaceId},{require:true}));},
  async check(binding:HostBinding,resource:ResourceRef,options?:Options,expectedSha256?:string){return serial(()=>engine.transaction(async tx=>{
   const row=await read(binding,resource,options,tx,true);
   if(expectedSha256!==undefined){
    const actual=resource.object==='da_attachment'?row.sha256:hashes.get(hash(resource))??rememberHash(resource,textOf(resource,await read(binding,resource,options,tx)));
    if(actual!==expectedSha256)throw new BackendRefusal('conflict','Previously read source content changed. Choose the current source.');
   }
   return resource;
  },{isSystem:true,tenantId:binding.workspaceId},{require:true}));},
  async text(binding:HostBinding,resource:ResourceRef,page:{offset?:number;limit?:number;query?:string},options?:Options){
   const offset=page.offset??0,limit=page.limit??12000;
   if(!Number.isSafeInteger(offset)||offset<0||!Number.isSafeInteger(limit)||limit<1||limit>32000||page.query!==undefined&&typeof page.query!=='string')throw new BackendRefusal('unavailable','Invalid text page.');
   return serial(()=>engine.transaction(async tx=>{
    const row=await read(binding,resource,options,tx);
    if(resource.object==='da_attachment')throw new BackendRefusal('unavailable','Use the selected original file; attachment metadata is not extracted document text.');
    const body=textOf(resource,row),sha256=rememberHash(resource,body);
    let start=offset;
    if(page.query){const found=body.toLocaleLowerCase().indexOf(page.query.toLocaleLowerCase(),start);if(found<0)return {resource,sha256,text:'',offset:start,nextOffset:null,totalCharacters:body.length,complete:false,matched:false};start=Math.max(start,found-256);}
    const text=body.slice(start,start+limit);guard(binding,resource.object,options);
    return {resource,sha256,text,offset:start,nextOffset:start+text.length<body.length?start+text.length:null,totalCharacters:body.length,complete:start===0&&text.length===body.length};
   },{isSystem:true,tenantId:binding.workspaceId},{require:true}));
  },
  async receipt(binding:HostBinding,requestId:string){
   if(isClosed())throw new BackendRefusal('disconnected','Backend is stopped.');
   const row=await engine.findOne(receiptObject.name,{where:{request_key:requestKey(binding,requestId)}});return row?.payload??null;
  },
  async change(binding:HostBinding,operation:'share'|'revoke',input:unknown,options?:Options){
   const request=ReferenceChangeSchema.parse(input);guard(binding,request.resource.object,options);
   if(request.resource.owningApp!==binding.appId)throw new BackendRefusal('denied','Only the native owning app can change a reference share.');
   return serial(async()=>engine.transaction(async tx=>{
    const key=requestKey(binding,request.requestId),body=hash({operation,request});
    const prior=await engine.findOne(receiptObject.name,{where:{request_key:key}},{context:tx});
    if(prior){if(prior.body_hash!==body)throw new BackendRefusal('conflict','Original reference request changed.');return prior.payload;}
    const row=await read(binding,request.resource,options,tx),service=sharing(tx),principal={userId:binding.appId,tenantId:binding.workspaceId};
    if(operation==='share')await service.grant({object:request.resource.object,recordId:row.id,recipientType:'user',recipientId:request.recipient,accessLevel:'read',source:'manual'},principal);
    else for(const share of await service.listShares(request.resource.object,row.id,principal))if(share.recipient_type==='user'&&share.recipient_id===request.recipient&&share.source==='manual')await service.revoke(share.id,principal,{object:request.resource.object,recordId:row.id});
    guard(binding,request.resource.object,options);
    const result={state:'committed',operation,...request};
    await engine.insert(receiptObject.name,{id:key,request_key:key,scope_key:hash(binding),body_hash:body,payload:result},{context:tx});return result;
   },{isSystem:true,tenantId:binding.workspaceId},{require:true}));
  },
 };
}
