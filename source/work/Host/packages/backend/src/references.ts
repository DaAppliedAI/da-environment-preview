import {z} from 'zod';
import {ResourceRefSchema,BackendRecordSchema} from './schemas.ts';
import {BackendRefusal} from './client.ts';
import type {ResourceRef,BackendRecord} from './client.ts';
import type {NativeBackendGate} from './transport.ts';
import {verifiedBackendFile} from './files.ts';
import {HandlerDocumentReference,Id} from '@dawlad/spec';
const id=z.string().min(1).max(200);
export const ReferenceChangeSchema=z.strictObject({resource:ResourceRefSchema,recipient:id,requestId:id});
export const ReferenceReceiptSchema=z.strictObject({requestId:id,state:z.literal('committed'),operation:z.enum(['share','revoke']),resource:ResourceRefSchema,recipient:id});
export type ReferenceChange=z.infer<typeof ReferenceChangeSchema>;
export type ReferenceReceipt=z.infer<typeof ReferenceReceiptSchema>;
/** Mint reference with documents.reference in the owning app. The file type
 * selects the existing Open with flow; it does not identify an authority. */
export const ReferenceEditorSchema=z.strictObject({reference:HandlerDocumentReference,type:Id});
export const ReferenceEditorResultSchema=z.strictObject({resource:ResourceRefSchema,editor:ReferenceEditorSchema});
export const ReferencePageSchema=z.strictObject({records:z.array(z.strictObject({resource:ResourceRefSchema,title:z.string()})).max(1000),nextOffset:z.number().int().nonnegative().nullable()});
export const ReferenceTextSchema=z.strictObject({resource:ResourceRefSchema,sha256:z.string().regex(/^[a-f0-9]{64}$/),text:z.string().max(32000),offset:z.number().int().nonnegative(),nextOffset:z.number().int().nonnegative().nullable(),totalCharacters:z.number().int().nonnegative(),complete:z.boolean(),matched:z.boolean().optional()});
const same=(a:ResourceRef,b:ResourceRef)=>a.workspaceId===b.workspaceId&&a.owningApp===b.owningApp&&a.object===b.object&&a.id===b.id&&a.revision===b.revision;
export interface BackendReferences {
 context():Promise<{workspaceId:string;objects:string[]}>;
 query(object:string,offset?:number,options?:{signal?:AbortSignal}):Promise<z.infer<typeof ReferencePageSchema>>;
 get(resource:ResourceRef,options?:{signal?:AbortSignal}):Promise<BackendRecord>;
 check(resource:ResourceRef,options?:{signal?:AbortSignal;expectedSha256?:string}):Promise<void>;
 file(resource:ResourceRef,options?:{signal?:AbortSignal}):Promise<{record:BackendRecord;bytes:Uint8Array}>;
 text(resource:ResourceRef,page?:{offset?:number;limit?:number;query?:string},options?:{signal?:AbortSignal}):Promise<z.infer<typeof ReferenceTextSchema>>;
 editor(resource:ResourceRef,options?:{signal?:AbortSignal}):Promise<z.infer<typeof ReferenceEditorResultSchema>>;
 share(input:ReferenceChange,options?:{signal?:AbortSignal}):Promise<ReferenceReceipt>;
 revoke(input:ReferenceChange,options?:{signal?:AbortSignal}):Promise<ReferenceReceipt>;
 receipt(requestId:string):Promise<ReferenceReceipt|null>;
}
/** Native app admission supplies the principal. A saved reference never grants access. */
export function nativeBackendReferences(gate:NativeBackendGate,provider='dawlad.metadata'):BackendReferences {
 const call=async(tool:string,args:Record<string,unknown>,signal?:AbortSignal)=>{
  signal?.throwIfAborted();const reply=await gate({method:'services.call',provider,service:'metadata',tool,arguments:args});
  if(signal?.aborted)throw new BackendRefusal(tool==='backend_reference_share'||tool==='backend_reference_revoke'?'uncertain':'stopped','Stopped. Inspect the original reference receipt before repeating a change.');
  if(reply.availability!=='available')throw new BackendRefusal(['denied','conflict','stopped','unavailable','disconnected'].includes(reply.availability)?reply.availability as 'denied':'uncertain',reply.message||'Reference access could not be confirmed.');
  return reply.result;
 };
 const change=(operation:'share'|'revoke')=>async(input:ReferenceChange,options?:{signal?:AbortSignal})=>{
  ReferenceChangeSchema.parse(input);const result=ReferenceReceiptSchema.parse(await call('backend_reference_'+operation,input,options?.signal));
  if(result.operation!==operation||result.requestId!==input.requestId||result.recipient!==input.recipient||!same(result.resource,input.resource))throw new BackendRefusal('uncertain','Reference receipt does not match the original change.');return result;
 };
 return {
  context:async()=>z.strictObject({workspaceId:id,objects:z.array(id)}).parse(await call('backend_references_context',{})),
  query:async(object,offset=0,options)=>ReferencePageSchema.parse(await call('backend_references_query',{object,offset},options?.signal)),
  get:async(resource,options)=>{const record=BackendRecordSchema.parse(await call('backend_reference_get',{resource},options?.signal));if(!same(record.resource,resource))throw new BackendRefusal('conflict','The selected reference changed. Choose its current revision.');return record;},
  check:async(resource,options)=>{const checked=ResourceRefSchema.parse(await call('backend_reference_check',{resource,...(options?.expectedSha256?{expectedSha256:options.expectedSha256}:{})},options?.signal));if(!same(checked,resource))throw new BackendRefusal('conflict','The selected reference changed.');},
  file:async(resource,options)=>{const result=await verifiedBackendFile(await call('backend_reference_file',{resource},options?.signal) as {record:unknown;base64:string});if(!same(result.record.resource,resource))throw new BackendRefusal('conflict','Referenced file changed.');return result;},
  text:async(resource,page={},options)=>{const result=ReferenceTextSchema.parse(await call('backend_reference_text',{resource,...page},options?.signal));if(!same(result.resource,resource))throw new BackendRefusal('conflict','Referenced text changed.');return result;},
  editor:async(resource,options)=>{const result=ReferenceEditorResultSchema.parse(await call('backend_reference_editor',{resource},options?.signal));if(!same(result.resource,resource))throw new BackendRefusal('conflict','Referenced editor changed.');return result;},
  share:change('share'),revoke:change('revoke'),
  receipt:async(requestId)=>{const result=ReferenceReceiptSchema.nullable().parse(await call('backend_reference_receipt',{requestId}));if(result&&result.requestId!==requestId)throw new BackendRefusal('uncertain','Original reference receipt mismatch.');return result;},
 };
}

/** Explicit person action only. No copy, native ACL mutation, model/tool
 * registration, automatic retry, or fake conversion from ResourceRef. Native
 * document authority independently checks its own ACL and exact revision. */
export function referencedEditor(client:BackendReferences,gate:(request:unknown)=>Promise<unknown>){
 const opening=new Map<string,Promise<Record<string,unknown>>>();
 return async(resource:ResourceRef,options?:{signal?:AbortSignal})=>{
  const original=ResourceRefSchema.parse(resource),key=JSON.stringify(original);
  if(opening.has(key))return opening.get(key)!;
  const operation=(async()=>{
   const selected=await client.editor(original,options);await client.check(original,options);options?.signal?.throwIfAborted();
   let reply:Record<string,unknown>;
   try{reply=await gate({method:'handlers.openWith',...selected.editor,placement:'tab'}) as Record<string,unknown>}
   catch(error){
    const code=String((error as {code?:string;message?:string})?.code||(error as Error)?.message||'');
    if(code==='handler.access_revoked')throw new BackendRefusal('denied','The original document is not available to this app. Open it in its owning app.');
    if(code==='handler.stale_revision')throw new BackendRefusal('conflict','The original document changed. Return to its owning app to choose the current version.');
    throw error;
   }
   if(options?.signal?.aborted)throw new BackendRefusal('uncertain','Opening the original may have completed after Stop. Check its original window before trying again.');
   if(!reply||!['open','no-handler','choice-required','handler-busy'].includes(String(reply.kind)))throw new BackendRefusal('uncertain','The original editor did not confirm its state.');
   if(reply.kind==='open'&&(typeof reply.dispatchId!=='string'||JSON.stringify(HandlerDocumentReference.parse(reply.reference))!==JSON.stringify(selected.editor.reference)))throw new BackendRefusal('uncertain','The editor did not confirm the original document.');
   return reply;
  })();opening.set(key,operation);try{return await operation}finally{if(opening.get(key)===operation)opening.delete(key)}
 };
}
