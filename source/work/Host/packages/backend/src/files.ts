import {BackendRefusal} from './client.ts';
import type {ActionReceipt,BackendRecord} from './client.ts';
import type {NativeBackendGate} from './transport.ts';
import {ActionReceiptSchema,BackendRecordSchema} from './schemas.ts';
import {AvailabilitySchema} from './schemas.ts';
export interface AttachmentPut {documentId:string;expectedDocumentRevision:number;id:string;requestId:string;title:string;mediaType:string;bytes:Uint8Array;}
export interface BackendFilesClient {
  put(input:AttachmentPut,options?:{signal?:AbortSignal}):Promise<ActionReceipt>;
  get(id:string,options?:{signal?:AbortSignal}):Promise<{record:BackendRecord;bytes:Uint8Array}>;
}
const encode=(bytes:Uint8Array)=>{let text='';for(let start=0;start<bytes.length;start+=4096)text+=String.fromCharCode(...bytes.subarray(start,start+4096));return btoa(text);};
export async function verifiedBackendFile(result:{record:unknown;base64:string}){
 const record=BackendRecordSchema.parse(result.record),bytes=Uint8Array.from(atob(result.base64),c=>c.charCodeAt(0));
 const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(n=>n.toString(16).padStart(2,'0')).join('');
 if(digest!==record.values.sha256||bytes.length!==record.values.byte_length)throw new BackendRefusal('uncertain','Attachment bytes differ from authoritative metadata.');return {record,bytes};
}
export function nativeBackendFiles(gate:NativeBackendGate,provider='dawlad.metadata'):BackendFilesClient {
  const call=async(tool:string,args:Record<string,unknown>,signal?:AbortSignal)=>{
    if(signal?.aborted)throw new BackendRefusal('stopped','Stopped before attachment dispatch.');
    const result=await gate({method:'services.call',provider,service:'metadata',tool,arguments:args});
    if(signal?.aborted)throw new BackendRefusal(tool==='backend_attachment_put'?'uncertain':'stopped',tool==='backend_attachment_put'?'Stopped after attachment dispatch; read the original request receipt before retrying.':'Stopped while the attachment read was in progress.');
    const availability=AvailabilitySchema.safeParse(result.availability);if(!availability.success)throw new BackendRefusal('uncertain','Attachment availability could not be interpreted.');
    if(availability.data!=='available')throw new BackendRefusal(availability.data,result.message??'Attachment is unavailable.');return result.result;
  };
  return {
    async put(input,options){
      if(input.bytes.length>512000)throw new BackendRefusal('unavailable','This native attachment port supports up to512000 bytes per file.');
      const {bytes,...metadata}=input;const receipt=ActionReceiptSchema.parse(await call('backend_attachment_put',{...metadata,base64:encode(bytes)},options?.signal));
      if(receipt.requestId!==input.requestId||receipt.resource.object!=='da_attachment'||receipt.resource.id!==input.id)throw new BackendRefusal('uncertain','Attachment receipt identifies a different request or resource.');return receipt;
    },
    async get(id,options){const result=await verifiedBackendFile(await call('backend_attachment_get',{id},options?.signal) as {record:unknown;base64:string});if(result.record.resource.id!==id)throw new BackendRefusal('uncertain','Attachment identity differs from the requested resource.');return result;},
  };
}
