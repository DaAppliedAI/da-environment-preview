import {BackendRefusal} from './client.ts';
import type {BackendClient,ActionReceipt,BackendRecord} from './client.ts';
import {ActionReceiptSchema,BackendRecordSchema,QueryResultSchema,AvailabilitySchema} from './schemas.ts';
import {z} from 'zod';
export type NativeBackendGate=(request:{method:'services.call';provider:string;service:'metadata';tool:string;arguments:Record<string,unknown>})=>Promise<{availability:string;result?:unknown;message?:string}>;
/** An app supplies its existing native gate, never an endpoint, bearer credential or claimed actor. */
export function nativeBackendClient(gate:NativeBackendGate,provider='dawlad.metadata'):BackendClient {
  const call=async(tool:string,args:Record<string,unknown>,signal?:AbortSignal)=>{
    if(signal?.aborted)throw new BackendRefusal('stopped','Stopped before native dispatch.');
    const answer=await gate({method:'services.call',provider,service:'metadata',tool,arguments:args});
    if(signal?.aborted)throw new BackendRefusal(tool==='backend_invoke'?'uncertain':'stopped',tool==='backend_invoke'?'Stopped after native dispatch; the operation may have committed. Read the original request receipt before any retry.':'Stopped while the native read was in progress.');
    const availability=AvailabilitySchema.safeParse(answer.availability);
    if(!availability.success)throw new BackendRefusal('uncertain','Native capability returned an unrecognized availability state.');
    if(availability.data!=='available')throw new BackendRefusal(availability.data,answer.message??'Backend capability is unavailable.');
    return answer.result;
  };
  return {
    query:async(object,params={},options)=>QueryResultSchema.parse(await call('backend_query',{object,params},options?.signal)),
    list:async(object,options)=>z.array(BackendRecordSchema).parse(await call('backend_list',{object},options?.signal)),
    get:async(object,id,options)=>{
      const record=BackendRecordSchema.nullable().parse(await call('backend_get',{object,id},options?.signal));
      if(record&&(record.resource.object!==object||record.resource.id!==id))throw new BackendRefusal('uncertain','Native readback identifies a different resource.');return record;
    },
    invoke:async(request,options)=>{
      const receipt=ActionReceiptSchema.parse(await call('backend_invoke',{request},options?.signal));
      if(receipt.requestId!==request.requestId||receipt.resource.object!==request.object||receipt.resource.id!==request.id)throw new BackendRefusal('uncertain','Native receipt identifies a different request or resource; inspect original state.');return receipt;
    },
    receipt:async(requestId)=>{
      const receipt=ActionReceiptSchema.nullable().parse(await call('backend_receipt',{requestId}));
      if(receipt&&receipt.requestId!==requestId)throw new BackendRefusal('uncertain','Receipt does not identify the original request.');return receipt;
    },
  };
}
